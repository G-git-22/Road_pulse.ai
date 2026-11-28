import crypto from 'node:crypto';
import type { RiskThresholds } from '../config.ts';
import type {
  DataQualityStatus,
  DriverEvent,
  DriverEventType,
  RiskSeverity,
  TelemetryPacket,
} from '../../../shared/contracts.ts';

interface ActiveManoeuvre {
  event_id: string;
  event_type: DriverEventType;
  start_ts_ms: number;
  last_ts_ms: number;
  sample_count: number;
  peak_severity: RiskSeverity;
  last_event: DriverEvent;
}

export interface DriverScoreSummary {
  driver_id: string;
  safety_index: number;
  smoothness_index: number;
  is_prototype_index: true;
  label: string;
  category: 'EXEMPLARY' | 'SAFE' | 'MODERATE_RISK' | 'HIGH_RISK';
  observation_minutes: number;
  total_events: number;
  harsh_braking_count: number;
  harsh_accel_count: number;
  lateral_events_count: number;
  positive_indicators: string[];
  baseline_deviation_note: string;
  improvement_suggestions: string[];
}

const SEVERITY_RANK: Record<RiskSeverity, number> = {
  NORMAL: 0,
  WATCH: 1,
  ELEVATED: 2,
  HIGH: 3,
};

export class DriverBehaviourEngine {
  private activeManoeuvreByVehicle = new Map<string, ActiveManoeuvre>();
  private lastCooldownByKey = new Map<string, number>();
  private recentEventsByVehicle = new Map<string, DriverEvent[]>();
  private smoothSampleStreak = new Map<string, number>();
  private speedHistoryByVehicle = new Map<string, number[]>();
  private prevSteeringByVehicle = new Map<string, { angle: number; tsMs: number }>();
  private attentionStreakByVehicle = new Map<string, number>();
  private lastBrakingTsByVehicle = new Map<string, number>();

  public processTelemetry(
    pkt: TelemetryPacket,
    qualityStatus: DataQualityStatus,
    thresholds: RiskThresholds
  ): { event: DriverEvent | null; isUpdate: boolean; positiveRecognition: string | null } {
    const tsMs = Date.parse(pkt.timestamp_utc);

    const speeds = this.speedHistoryByVehicle.get(pkt.vehicle_id) ?? [];
    speeds.push(pkt.speed_kmh);
    if (speeds.length > 15) speeds.shift();
    this.speedHistoryByVehicle.set(pkt.vehicle_id, speeds);

    // Derive steering rate from actual measured timestamp difference (not fixed 1s assumption)
    let steeringRate = pkt.steering_rate_deg_per_sec ?? null;
    const prevSteer = this.prevSteeringByVehicle.get(pkt.vehicle_id);
    if (steeringRate == null && pkt.steering_angle_deg != null && prevSteer) {
      const dtSec = (tsMs - prevSteer.tsMs) / 1000;
      if (dtSec > 0.05) {
        steeringRate = (pkt.steering_angle_deg - prevSteer.angle) / dtSec;
      }
    }
    if (pkt.steering_angle_deg != null) {
      this.prevSteeringByVehicle.set(pkt.vehicle_id, { angle: pkt.steering_angle_deg, tsMs });
    }

    // Guard: if telemetry quality is ANOMALY_SUSPECTED, do not treat sensor spike as a genuine manoeuvre
    if (qualityStatus === 'ANOMALY_SUSPECTED') {
      return { event: null, isUpdate: false, positiveRecognition: null };
    }

    // Low-speed movement (TRUCK_032 test case) must not automatically be classified as dangerous
    if (pkt.speed_kmh < 5 && (pkt.longitudinal_acceleration_mps2 ?? 0) > -3.5) {
      return { event: null, isUpdate: false, positiveRecognition: null };
    }

    let detectedType: DriverEventType | null = null;
    let severity: RiskSeverity = 'NORMAL';
    let method = 'Single-signal threshold';
    let explanation = '';

    const longAcc = pkt.longitudinal_acceleration_mps2 ?? 0;
    const latAcc = Math.abs(pkt.lateral_acceleration_mps2 ?? 0);
    const vertAcc = Math.abs(pkt.vertical_acceleration_mps2 ?? 0);
    const steer = Math.abs(pkt.steering_angle_deg ?? 0);
    const steerRateAbs = Math.abs(steeringRate ?? 0);
    const yaw = Math.abs(pkt.yaw_rate_dps ?? 0);
    const brakePos = pkt.brake_position_percent ?? 0;
    const brakePress = pkt.brake_pressure_bar ?? 0;
    const absActive = Boolean(pkt.abs_active);

    // 1. Multi-signal Harsh Braking / Sudden Deceleration
    if (longAcc <= thresholds.harshBrakingMps2) {
      this.lastBrakingTsByVehicle.set(pkt.vehicle_id, tsMs);
      const hasBrakeConfirm = brakePos >= 60 || brakePress >= 70 || absActive;
      // Check Potential Conflict-Avoidance Pattern (braking + adjacent lateral/steering evasion)
      if ((latAcc >= 1.8 || steer >= 22 || yaw >= 14) && pkt.speed_kmh >= 20) {
        detectedType = 'POTENTIAL_CONFLICT_AVOIDANCE';
        method = 'Compound braking + lateral/steering evasion fusion';
        severity = 'HIGH';
        explanation = `${pkt.vehicle_id} executed combined braking (${longAcc.toFixed(2)} m/s²) and directional steering (${steer.toFixed(1)}°). Cautious indicator: potential conflict-avoidance pattern; cannot confirm near miss without surrounding-object trajectories.`;
      } else {
        detectedType = hasBrakeConfirm ? 'HARSH_BRAKING' : 'SUDDEN_DECELERATION';
        method = hasBrakeConfirm
          ? 'Multi-signal fusion (longitudinal deceleration + brake application/ABS)'
          : 'Longitudinal deceleration threshold';
        severity = longAcc <= -4.0 || absActive ? 'HIGH' : 'ELEVATED';
        explanation =
          `${pkt.vehicle_id} recorded ${longAcc.toFixed(2)} m/s² longitudinal deceleration` +
          (brakePos > 0 ? ` with ${brakePos.toFixed(0)}% brake position` : '') +
          (absActive ? ' and ABS activation' : '') +
          '.';
      }
    }
    // 2. Potential Conflict-Avoidance: steering/lateral evasion shortly after braking
    else if (
      (latAcc >= 2.2 || steer >= 25) &&
      tsMs - (this.lastBrakingTsByVehicle.get(pkt.vehicle_id) ?? 0) <= 4000
    ) {
      detectedType = 'POTENTIAL_CONFLICT_AVOIDANCE';
      method = 'Temporal braking-to-steering compound pattern';
      severity = 'ELEVATED';
      explanation = `${pkt.vehicle_id} showed directional evasion (steer=${steer.toFixed(1)}°, lat=${latAcc.toFixed(2)} m/s²) within 4s of braking. Cannot confirm near miss without object context.`;
    }
    // 3. Vehicle Stability Intelligence (PDF Priority 1)
    else if (
      (steer >= 25 && (latAcc >= 1.2 || yaw >= 12 || steerRateAbs >= 18)) ||
      latAcc >= thresholds.lateralInstabilityMps2
    ) {
      detectedType = 'STABILITY_PATTERN';
      method = 'Multi-signal Vehicle Stability Intelligence (steering + rate + lateral accel + yaw)';
      severity = latAcc >= 3.2 || yaw >= 22 ? 'HIGH' : 'ELEVATED';
      explanation = `${pkt.vehicle_id} exhibited a candidate abrupt vehicle-dynamics pattern (steer=${steer.toFixed(1)}°, lat=${latAcc.toFixed(2)} m/s², yaw=${yaw.toFixed(1)}°/s). Note: does not prove skidding or loss of control.`;
    }
    // 4. Road Surface Anomaly Intelligence (PDF Priority 2)
    else if (vertAcc >= 3.5 && pkt.speed_kmh >= 15) {
      detectedType = 'POSSIBLE_SURFACE_ANOMALY';
      method = 'Filtered vertical-acceleration impact peak with speed context';
      severity = vertAcc >= 5.0 ? 'ELEVATED' : 'WATCH';
      explanation = `${pkt.vehicle_id} recorded a vertical impact peak (${vertAcc.toFixed(2)} m/s²) at ${pkt.speed_kmh.toFixed(1)} km/h. Output indicates a possible road-surface anomaly, not a confirmed pothole or defect.`;
    }
    // 5. Harsh Acceleration
    else if (longAcc >= thresholds.harshAccelMps2) {
      detectedType = 'HARSH_ACCELERATION';
      method = 'Longitudinal acceleration threshold';
      severity = longAcc >= 3.8 ? 'HIGH' : 'WATCH';
      explanation = `${pkt.vehicle_id} recorded rapid positive acceleration (${longAcc.toFixed(2)} m/s²).`;
    }
    // 6. Driver Attention Intelligence (PDF Priority 3) with persistence & camera-quality gating
    else if (pkt.driver_monitoring) {
      const vis = pkt.driver_monitoring.face_visibility_pct ?? 100;
      const rawAttentionFlag =
        Boolean(pkt.driver_monitoring.phone_detected) ||
        Boolean(pkt.driver_monitoring.eyes_closed) ||
        (pkt.driver_monitoring.blink_duration_ms ?? 0) >= 450 ||
        Math.abs(pkt.driver_monitoring.head_pose_yaw_deg ?? 0) >= 24;

      if (vis >= 50 && rawAttentionFlag) {
        const streak = (this.attentionStreakByVehicle.get(pkt.vehicle_id) ?? 0) + 1;
        this.attentionStreakByVehicle.set(pkt.vehicle_id, streak);
        if (streak >= 2) {
          detectedType = 'ATTENTION_INDICATOR';
          method = `Persistent driver-monitoring indicator (face visibility ${vis.toFixed(0)}%)`;
          severity = pkt.driver_monitoring.phone_detected ? 'ELEVATED' : 'WATCH';
          explanation = `${pkt.vehicle_id} triggered a persistent attention-related indicator (visibility=${vis.toFixed(0)}%). Indicator only — not a medical or definitive driver-state diagnosis.`;
        }
      } else {
        this.attentionStreakByVehicle.set(pkt.vehicle_id, 0);
      }
    }
    // 7. Seatbelt Compliance Intelligence
    if (!detectedType && pkt.seatbelt_fastened === false && pkt.speed_kmh > 10) {
      detectedType = 'SEATBELT_UNFASTENED';
      method = 'Safety-system seatbelt sensor while vehicle moving';
      severity = 'WATCH';
      explanation = `${pkt.vehicle_id} reported unfastened seatbelt while moving at ${pkt.speed_kmh.toFixed(1)} km/h.`;
    }
    // 8. Excessive Speed Variation (NOT speed-limit violation when limit is null)
    if (!detectedType && speeds.length >= 6) {
      const minS = Math.min(...speeds);
      const maxS = Math.max(...speeds);
      if (maxS - minS >= 28) {
        detectedType = 'EXCESSIVE_SPEED_VARIATION';
        method = 'Rolling window speed-range variance';
        severity = 'WATCH';
        explanation = `${pkt.vehicle_id} showed ${(maxS - minS).toFixed(1)} km/h speed oscillation over recent samples.`;
      }
    }

    if (!detectedType) {
      if (pkt.speed_kmh >= 25 && Math.abs(longAcc) < 1.0 && latAcc < 1.0) {
        const streak = (this.smoothSampleStreak.get(pkt.vehicle_id) ?? 0) + 1;
        this.smoothSampleStreak.set(pkt.vehicle_id, streak);
        if (streak === 12) {
          return {
            event: null,
            isUpdate: false,
            positiveRecognition: `${pkt.vehicle_id} maintained smooth acceleration and lateral stability over 12 consecutive intervals.`,
          };
        }
      } else {
        this.smoothSampleStreak.set(pkt.vehicle_id, 0);
      }
      return { event: null, isUpdate: false, positiveRecognition: null };
    }

    this.smoothSampleStreak.set(pkt.vehicle_id, 0);

    // Event grouping & deduplication
    const active = this.activeManoeuvreByVehicle.get(pkt.vehicle_id);
    if (
      active &&
      active.event_type === detectedType &&
      tsMs - active.last_ts_ms <= thresholds.eventCooldownMs
    ) {
      active.last_ts_ms = tsMs;
      active.sample_count += 1;
      if (SEVERITY_RANK[severity] > SEVERITY_RANK[active.peak_severity]) {
        active.peak_severity = severity;
      }
      active.last_event = {
        ...active.last_event,
        end_timestamp_utc: pkt.timestamp_utc,
        sample_count: active.sample_count,
        severity: active.peak_severity,
        supporting_telemetry: {
          speed_kmh: pkt.speed_kmh,
          longitudinal_acceleration_mps2: pkt.longitudinal_acceleration_mps2 ?? null,
          lateral_acceleration_mps2: pkt.lateral_acceleration_mps2 ?? null,
          vertical_acceleration_mps2: pkt.vertical_acceleration_mps2 ?? null,
          brake_position_percent: pkt.brake_position_percent ?? null,
          brake_pressure_bar: pkt.brake_pressure_bar ?? null,
          abs_active: pkt.abs_active ?? null,
          steering_angle_deg: pkt.steering_angle_deg ?? null,
          yaw_rate_dps: pkt.yaw_rate_dps ?? null,
        },
      };
      return { event: active.last_event, isUpdate: true, positiveRecognition: null };
    }

    const cooldownKey = `${pkt.vehicle_id}:${detectedType}`;
    const lastCooldown = this.lastCooldownByKey.get(cooldownKey) ?? 0;
    if (tsMs - lastCooldown < thresholds.eventCooldownMs) {
      return { event: null, isUpdate: false, positiveRecognition: null };
    }
    this.lastCooldownByKey.set(cooldownKey, tsMs);

    const evt: DriverEvent = {
      event_id: `EVT_${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      vehicle_id: pkt.vehicle_id,
      driver_id: pkt.driver_id ?? null,
      trip_id: pkt.trip_id ?? null,
      road_segment_id: pkt.road_segment_id ?? null,
      timestamp_utc: pkt.timestamp_utc,
      end_timestamp_utc: pkt.timestamp_utc,
      sample_count: 1,
      event_type: detectedType,
      severity,
      supporting_telemetry: {
        speed_kmh: pkt.speed_kmh,
        longitudinal_acceleration_mps2: pkt.longitudinal_acceleration_mps2 ?? null,
        lateral_acceleration_mps2: pkt.lateral_acceleration_mps2 ?? null,
        vertical_acceleration_mps2: pkt.vertical_acceleration_mps2 ?? null,
        brake_position_percent: pkt.brake_position_percent ?? null,
        brake_pressure_bar: pkt.brake_pressure_bar ?? null,
        abs_active: pkt.abs_active ?? null,
        steering_angle_deg: pkt.steering_angle_deg ?? null,
        yaw_rate_dps: pkt.yaw_rate_dps ?? null,
      },
      detection_method: method,
      explanation,
      data_quality_status: qualityStatus,
      latitude: pkt.latitude,
      longitude: pkt.longitude,
      is_simulated: pkt.is_simulated,
    };

    this.activeManoeuvreByVehicle.set(pkt.vehicle_id, {
      event_id: evt.event_id,
      event_type: detectedType,
      start_ts_ms: tsMs,
      last_ts_ms: tsMs,
      sample_count: 1,
      peak_severity: severity,
      last_event: evt,
    });

    const list = this.recentEventsByVehicle.get(pkt.vehicle_id) ?? [];
    list.push(evt);
    if (list.length > 50) list.shift();
    this.recentEventsByVehicle.set(pkt.vehicle_id, list);

    return { event: evt, isUpdate: false, positiveRecognition: null };
  }

  public computeDriverScore(
    driverId: string,
    events: DriverEvent[],
    baselineHarshPerHr: number,
    observationMinutes = 30
  ): DriverScoreSummary {
    const harshBraking = events.filter(
      (e) => e.event_type === 'HARSH_BRAKING' || e.event_type === 'SUDDEN_DECELERATION'
    ).length;
    const harshAccel = events.filter((e) => e.event_type === 'HARSH_ACCELERATION').length;
    const lateral = events.filter(
      (e) =>
        e.event_type === 'ABRUPT_LATERAL_MANOEUVRE' ||
        e.event_type === 'UNSTABLE_VEHICLE_DYNAMICS' ||
        e.event_type === 'STABILITY_PATTERN'
    ).length;

    const penalty = harshBraking * 6.5 + harshAccel * 3.5 + lateral * 5.5;
    const safetyIndex = Math.max(25, Math.min(100, Math.round((100 - penalty) * 10) / 10));
    const smoothnessIndex = Math.max(30, Math.min(100, Math.round((100 - (harshBraking * 4 + lateral * 5 + harshAccel * 3)) * 10) / 10));

    let category: DriverScoreSummary['category'] = 'SAFE';
    if (safetyIndex >= 90) category = 'EXEMPLARY';
    else if (safetyIndex >= 75) category = 'SAFE';
    else if (safetyIndex >= 55) category = 'MODERATE_RISK';
    else category = 'HIGH_RISK';

    const positive: string[] = [];
    if (harshBraking === 0) positive.push('Zero harsh braking episodes in current observation window');
    if (lateral === 0) positive.push('Stable lateral lane-keeping dynamics');
    if (events.length === 0) positive.push('Consistent speed profile');

    const obsHrs = Math.max(0.25, observationMinutes / 60);
    const rate = harshBraking / obsHrs;
    const baselineNote =
      rate > baselineHarshPerHr * 1.5
        ? `Current harsh-braking rate (${rate.toFixed(1)}/hr) exceeds driver's personal baseline (${baselineHarshPerHr.toFixed(1)}/hr). Note: baseline deviation alone does not confirm unsafe intent.`
        : `Behaviour remains within driver's personal historical baseline (${baselineHarshPerHr.toFixed(1)} harsh events/hr).`;

    const suggestions: string[] = [];
    if (harshBraking > 0) suggestions.push('Increase following distance to anticipate traffic slowdowns earlier.');
    if (harshAccel > 0) suggestions.push('Apply progressive throttle modulation on corridor merges.');
    if (lateral > 0) suggestions.push('Reduce entry speed before curved segments.');
    if (suggestions.length === 0) suggestions.push('Maintain current smooth driving discipline.');

    return {
      driver_id: driverId,
      safety_index: safetyIndex,
      smoothness_index: smoothnessIndex,
      is_prototype_index: true,
      label: 'Prototype Safety Index (not a validated collision probability)',
      category,
      observation_minutes: observationMinutes,
      total_events: events.length,
      harsh_braking_count: harshBraking,
      harsh_accel_count: harshAccel,
      lateral_events_count: lateral,
      positive_indicators: positive,
      baseline_deviation_note: baselineNote,
      improvement_suggestions: suggestions,
    };
  }

  public reset(): void {
    this.activeManoeuvreByVehicle.clear();
    this.lastCooldownByKey.clear();
    this.recentEventsByVehicle.clear();
    this.smoothSampleStreak.clear();
    this.speedHistoryByVehicle.clear();
    this.prevSteeringByVehicle.clear();
    this.attentionStreakByVehicle.clear();
    this.lastBrakingTsByVehicle.clear();
  }
}
