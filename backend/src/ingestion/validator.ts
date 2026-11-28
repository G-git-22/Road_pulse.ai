import { z } from 'zod';
import type { DataQualityStatus, TelemetryPacket } from '../../../shared/contracts.ts';

const DriverMonitoringSchema = z
  .object({
    eyes_closed: z.boolean().nullable().optional(),
    blink_duration_ms: z.number().min(0).max(10000).nullable().optional(),
    head_pose_yaw_deg: z.number().min(-90).max(90).nullable().optional(),
    head_pose_pitch_deg: z.number().min(-90).max(90).nullable().optional(),
    phone_detected: z.boolean().nullable().optional(),
    face_visibility_pct: z.number().min(0).max(100).nullable().optional(),
  })
  .nullable()
  .optional();

const TelemetrySchema = z.object({
  event_id: z.string().min(1),
  timestamp_utc: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Invalid ISO-8601 UTC timestamp',
  }),
  source_timezone: z.string().optional(),
  vehicle_id: z.string().min(1),
  driver_id: z.string().nullable().optional(),
  trip_id: z.string().nullable().optional(),
  road_segment_id: z.string().nullable().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  heading_deg: z.number().min(0).max(360).nullable().optional(),
  speed_kmh: z.number().min(0).max(260),
  longitudinal_acceleration_mps2: z.number().min(-30).max(30).nullable().optional(),
  lateral_acceleration_mps2: z.number().min(-30).max(30).nullable().optional(),
  vertical_acceleration_mps2: z.number().min(-30).max(30).nullable().optional(),
  brake_position_percent: z.number().min(0).max(100).nullable().optional(),
  brake_pressure_bar: z.number().min(0).max(300).nullable().optional(),
  abs_active: z.boolean().nullable().optional(),
  traction_control_active: z.boolean().nullable().optional(),
  seatbelt_fastened: z.boolean().nullable().optional(),
  steering_angle_deg: z.number().min(-720).max(720).nullable().optional(),
  steering_rate_deg_per_sec: z.number().min(-1080).max(1080).nullable().optional(),
  yaw_rate_dps: z.number().min(-360).max(360).nullable().optional(),
  driver_monitoring: DriverMonitoringSchema,
  source: z.enum(['simulation', 'condense']),
  quality_flags: z.array(z.string()).default([]),
  is_simulated: z.boolean().default(true),
});

export interface ValidationResult {
  accepted: boolean;
  packet: TelemetryPacket | null;
  qualityScore: number;
  qualityStatus: DataQualityStatus;
  flags: string[];
  reason?: string;
}

export class TelemetryValidator {
  private seenEventIds = new Set<string>();
  private lastPacketByVehicle = new Map<string, { tsMs: number; lat: number; lon: number; speed: number; sameCount: number }>();

  public validate(raw: unknown): ValidationResult {
    const parsed = TelemetrySchema.safeParse(raw);
    if (!parsed.success) {
      return {
        accepted: false,
        packet: null,
        qualityScore: 0,
        qualityStatus: 'ANOMALY_SUSPECTED',
        flags: ['SCHEMA_VALIDATION_FAILED'],
        reason: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      };
    }

    const pkt: TelemetryPacket = {
      ...parsed.data,
      quality_flags: [...(parsed.data.quality_flags ?? [])],
      is_simulated: parsed.data.source === 'simulation' ? true : parsed.data.is_simulated,
    };

    if (this.seenEventIds.has(pkt.event_id)) {
      return {
        accepted: false,
        packet: null,
        qualityScore: 0,
        qualityStatus: 'DEGRADED',
        flags: ['DUPLICATE_EVENT_ID'],
        reason: `Duplicate event_id ${pkt.event_id}`,
      };
    }
    this.seenEventIds.add(pkt.event_id);
    if (this.seenEventIds.size > 10000) {
      const first = this.seenEventIds.values().next().value;
      if (first) this.seenEventIds.delete(first);
    }

    const flags = [...pkt.quality_flags];
    let score = 100;

    // Timestamp monotonicity, gap, GPS jump & frozen-signal check (Telemetry Reliability Intelligence)
    const tsMs = Date.parse(pkt.timestamp_utc);
    const prev = this.lastPacketByVehicle.get(pkt.vehicle_id);
    let sameCount = 0;

    if (prev) {
      const dtMs = tsMs - prev.tsMs;
      if (dtMs < 0) {
        flags.push('TIMESTAMP_OUT_OF_ORDER');
        score -= 15;
      } else if (dtMs > 15_000) {
        flags.push('TIMESTAMP_GAP');
        score -= 10;
      }

      // GPS jump check (> 500m in <= 2s is physically implausible for commercial trucks)
      const approxDistKm = Math.hypot(pkt.latitude - prev.lat, pkt.longitude - prev.lon) * 111;
      if (dtMs > 0 && dtMs <= 2500 && approxDistKm > 0.5) {
        flags.push('GPS_JUMP_DETECTED');
        score -= 30;
      }

      // Frozen signal check: identical coordinates while speed > 15 km/h
      if (
        pkt.speed_kmh > 15 &&
        pkt.latitude === prev.lat &&
        pkt.longitude === prev.lon &&
        pkt.speed_kmh === prev.speed
      ) {
        sameCount = prev.sameCount + 1;
        if (sameCount >= 3) {
          flags.push('FROZEN_TELEMETRY_SIGNAL');
          score -= 20;
        }
      }
    }
    this.lastPacketByVehicle.set(pkt.vehicle_id, {
      tsMs,
      lat: pkt.latitude,
      lon: pkt.longitude,
      speed: pkt.speed_kmh,
      sameCount,
    });

    if (Math.abs(pkt.latitude) < 0.001 && Math.abs(pkt.longitude) < 0.001) {
      flags.push('GPS_NULL_ISLAND');
      score -= 35;
    }

    if (pkt.longitudinal_acceleration_mps2 != null && Math.abs(pkt.longitudinal_acceleration_mps2) > 12) {
      flags.push('LONGITUDINAL_ACCEL_SPIKE');
      score -= 35;
    }
    if (pkt.lateral_acceleration_mps2 != null && Math.abs(pkt.lateral_acceleration_mps2) > 10) {
      flags.push('LATERAL_ACCEL_SPIKE');
      score -= 35;
    }
    if (pkt.yaw_rate_dps != null && Math.abs(pkt.yaw_rate_dps) > 90) {
      flags.push('YAW_RATE_SPIKE');
      score -= 30;
    }
    if (
      pkt.steering_angle_deg != null &&
      Math.abs(pkt.steering_angle_deg) > 180 &&
      pkt.speed_kmh > 40
    ) {
      flags.push('IMPLAUSIBLE_HIGH_SPEED_STEERING');
      score -= 30;
    }

    if (pkt.longitudinal_acceleration_mps2 == null) {
      flags.push('MISSING_LONGITUDINAL_ACCEL');
      score -= 10;
    }

    if (
      pkt.abs_active === true &&
      pkt.brake_position_percent != null &&
      pkt.brake_position_percent < 5
    ) {
      flags.push('ABS_BRAKE_MISMATCH');
      score -= 20;
    }

    // Camera visibility check for Driver Monitoring
    if (
      pkt.driver_monitoring?.face_visibility_pct != null &&
      pkt.driver_monitoring.face_visibility_pct < 50
    ) {
      flags.push('LOW_DRIVER_CAMERA_VISIBILITY');
      score -= 10;
    }

    score = Math.max(0, Math.min(100, score));
    pkt.quality_flags = Array.from(new Set(flags));

    let qualityStatus: DataQualityStatus = 'VALID';
    if (score < 60) {
      qualityStatus = 'ANOMALY_SUSPECTED';
    } else if (score < 90) {
      qualityStatus = 'DEGRADED';
    }

    return {
      accepted: true,
      packet: pkt,
      qualityScore: score,
      qualityStatus,
      flags: pkt.quality_flags,
    };
  }

  public reset(): void {
    this.seenEventIds.clear();
    this.lastPacketByVehicle.clear();
  }
}
