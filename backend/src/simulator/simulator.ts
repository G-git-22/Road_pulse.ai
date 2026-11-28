import { ROAD_SEGMENTS } from '../config.ts';
import type { DriverMonitoringTelemetry, TelemetryPacket } from '../../../shared/contracts.ts';

export type ScenarioId =
  | 'normal_driving'
  | 'isolated_harsh_braking'
  | 'collective_road_risk'
  | 'emerging_risk'
  | 'safety_relay'
  | 'false_positive_challenge'
  | 'sensor_anomaly'
  | 'risk_resolution';

interface SimVehicle {
  vehicle_id: string;
  driver_id: string;
  trip_id: string;
  segmentIndex: number;
  progress: number;
  speed_kmh: number;
  target_speed_kmh: number;
  long_accel: number;
  lat_accel: number;
  vert_accel: number;
  brake_pos: number;
  brake_press: number;
  abs_active: boolean;
  tc_active: boolean;
  seatbelt_fastened: boolean;
  steering_deg: number;
  prev_steering_deg: number;
  yaw_dps: number;
  driver_monitoring: DriverMonitoringTelemetry;
  advisoryReceived?: boolean;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeHeadingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos((lat2 * Math.PI) / 180);
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export class TelemetrySimulator {
  private running = false;
  private paused = false;
  private scenario: ScenarioId = 'normal_driving';
  private seed = 2026;
  private rng = mulberry32(2026);
  private tickCount = 0;
  private playbackSpeed = 1;
  private vehicleCount = 5;
  private vehicles: SimVehicle[] = [];
  private timer: NodeJS.Timeout | null = null;
  private onPacket: ((pkt: TelemetryPacket) => void) | null = null;
  private simTimeMs = Date.now();

  constructor() {
    this.initVehicles();
  }

  private initVehicles(): void {
    const baseVehicles: Array<Partial<SimVehicle> & { vehicle_id: string; driver_id: string }> = [
      { vehicle_id: 'TRUCK_031', driver_id: 'DRV_311', segmentIndex: 1, progress: 0.25, speed_kmh: 67.4 },
      { vehicle_id: 'TRUCK_032', driver_id: 'DRV_312', segmentIndex: 1, progress: 0.55, speed_kmh: 18.5 },
      { vehicle_id: 'TRUCK_033', driver_id: 'DRV_313', segmentIndex: 1, progress: 0.12, speed_kmh: 58.0 },
      { vehicle_id: 'TRUCK_034', driver_id: 'DRV_314', segmentIndex: 3, progress: 0.30, speed_kmh: 82.0 },
      { vehicle_id: 'TRUCK_035', driver_id: 'DRV_315', segmentIndex: 1, progress: 0.42, speed_kmh: 64.0 },
    ];

    this.vehicles = [];
    for (let i = 0; i < this.vehicleCount; i++) {
      const base = baseVehicles[i];
      const vId = base?.vehicle_id ?? `TRUCK_0${36 + (i - 5)}`;
      const dId = base?.driver_id ?? `DRV_${316 + (i - 5)}`;
      this.vehicles.push({
        vehicle_id: vId,
        driver_id: dId,
        trip_id: `TRIP_${9081 + i}`,
        segmentIndex: base?.segmentIndex ?? (i % ROAD_SEGMENTS.length),
        progress: base?.progress ?? (i * 0.17) % 0.85,
        speed_kmh: base?.speed_kmh ?? 50 + (i % 4) * 6,
        target_speed_kmh: base?.speed_kmh ?? 50 + (i % 4) * 6,
        long_accel: 0,
        lat_accel: 0.1,
        vert_accel: 0.05,
        brake_pos: 0,
        brake_press: 0,
        abs_active: false,
        tc_active: false,
        seatbelt_fastened: true,
        steering_deg: 0,
        prev_steering_deg: 0,
        yaw_dps: 0,
        driver_monitoring: {
          eyes_closed: false,
          blink_duration_ms: 140,
          head_pose_yaw_deg: 2,
          head_pose_pitch_deg: -1,
          phone_detected: false,
          face_visibility_pct: 95,
        },
      });
    }

    if (this.scenario === 'safety_relay') {
      const v34 = this.vehicles.find((v) => v.vehicle_id === 'TRUCK_034');
      if (v34) {
        v34.segmentIndex = 0;
        v34.progress = 0.55;
        v34.speed_kmh = 74;
        v34.target_speed_kmh = 74;
      }
    } else if (this.scenario === 'false_positive_challenge') {
      const v35 = this.vehicles.find((v) => v.vehicle_id === 'TRUCK_035');
      if (v35) {
        v35.segmentIndex = 4;
        v35.progress = 0.35;
        v35.speed_kmh = 66;
      }
    } else if (this.scenario === 'emerging_risk') {
      this.vehicles.forEach((v, idx) => {
        if (idx < 4) {
          v.segmentIndex = 2;
          v.progress = 0.15 + idx * 0.18;
        }
      });
    }
  }

  public getState() {
    return {
      running: this.running,
      paused: this.paused,
      scenario: this.scenario,
      seed: this.seed,
      tickCount: this.tickCount,
      playbackSpeed: this.playbackSpeed,
      vehicleCount: this.vehicleCount,
    };
  }

  public start(
    opts: { scenario?: ScenarioId; seed?: number; playbackSpeed?: number; vehicleCount?: number },
    onPacket: (pkt: TelemetryPacket) => void
  ): void {
    this.stop();
    this.scenario = opts.scenario ?? this.scenario;
    this.seed = opts.seed ?? this.seed;
    this.playbackSpeed = Math.max(0.5, Math.min(8, opts.playbackSpeed ?? this.playbackSpeed));
    this.vehicleCount = Math.max(5, Math.min(20, opts.vehicleCount ?? this.vehicleCount));
    this.rng = mulberry32(this.seed);
    this.tickCount = 0;
    this.simTimeMs = Date.now();
    this.onPacket = onPacket;
    this.initVehicles();
    this.running = true;
    this.paused = false;
    this.scheduleLoop();
  }

  public pause(): void {
    this.paused = true;
  }

  public resume(): void {
    if (this.running) this.paused = false;
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    this.paused = false;
  }

  public reset(): void {
    this.rng = mulberry32(this.seed);
    this.tickCount = 0;
    this.simTimeMs = Date.now();
    this.initVehicles();
  }

  public markAdvisoryReceived(vehicleId: string): void {
    const v = this.vehicles.find((item) => item.vehicle_id === vehicleId);
    if (v) v.advisoryReceived = true;
  }

  public stepOnce(): TelemetryPacket[] {
    this.tickCount += 1;
    const dtSec = 1.0;
    this.simTimeMs += dtSec * 1000;
    const timestamp_utc = new Date(this.simTimeMs).toISOString();
    const packets: TelemetryPacket[] = [];

    for (const v of this.vehicles) {
      this.applyScenarioPhysics(v, dtSec);
      const seg = ROAD_SEGMENTS[v.segmentIndex];
      const lat = seg.startLat + (seg.endLat - seg.startLat) * v.progress;
      const lon = seg.startLon + (seg.endLon - seg.startLon) * v.progress;
      const heading = computeHeadingDeg(seg.startLat, seg.startLon, seg.endLat, seg.endLon);
      const steeringRate = Number(((v.steering_deg - v.prev_steering_deg) / dtSec).toFixed(2));

      const pkt: TelemetryPacket = {
        event_id: `SIM_${this.seed}_${this.tickCount}_${v.vehicle_id}`,
        timestamp_utc,
        source_timezone: 'UTC',
        vehicle_id: v.vehicle_id,
        driver_id: v.driver_id,
        trip_id: v.trip_id,
        road_segment_id: seg.id,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lon.toFixed(6)),
        heading_deg: Number(heading.toFixed(1)),
        speed_kmh: Number(v.speed_kmh.toFixed(2)),
        longitudinal_acceleration_mps2: Number(v.long_accel.toFixed(2)),
        lateral_acceleration_mps2: Number(v.lat_accel.toFixed(2)),
        vertical_acceleration_mps2: Number(v.vert_accel.toFixed(2)),
        brake_position_percent: Number(v.brake_pos.toFixed(2)),
        brake_pressure_bar: Number(v.brake_press.toFixed(2)),
        abs_active: v.abs_active,
        traction_control_active: v.tc_active,
        seatbelt_fastened: v.seatbelt_fastened,
        steering_angle_deg: Number(v.steering_deg.toFixed(2)),
        steering_rate_deg_per_sec: steeringRate,
        yaw_rate_dps: Number(v.yaw_dps.toFixed(2)),
        driver_monitoring: { ...v.driver_monitoring },
        source: 'simulation',
        quality_flags: [],
        is_simulated: true,
      };
      packets.push(pkt);
      this.onPacket?.(pkt);
    }

    return packets;
  }

  private scheduleLoop(): void {
    if (this.timer) clearInterval(this.timer);
    const intervalMs = Math.max(150, Math.round(1000 / this.playbackSpeed));
    this.timer = setInterval(() => {
      if (this.running && !this.paused) {
        this.stepOnce();
      }
    }, intervalMs);
  }

  private applyScenarioPhysics(v: SimVehicle, dtSec: number): void {
    v.prev_steering_deg = v.steering_deg;

    let desiredAccel = (v.target_speed_kmh - v.speed_kmh) * 0.12 + (this.rng() - 0.5) * 0.35;
    let latAccel = (this.rng() - 0.5) * 0.45;
    let vertAccel = (this.rng() - 0.5) * 0.35;
    let steering = (this.rng() - 0.5) * 6;
    let yaw = (this.rng() - 0.5) * 3;
    let brakePos = 0;
    let brakePress = 0;
    let abs = false;
    let tc = false;
    let seatbelt = true;

    const dm: DriverMonitoringTelemetry = {
      eyes_closed: false,
      blink_duration_ms: 130 + Math.round(this.rng() * 50),
      head_pose_yaw_deg: Number(((this.rng() - 0.5) * 8).toFixed(1)),
      head_pose_pitch_deg: Number(((this.rng() - 0.5) * 5).toFixed(1)),
      phone_detected: false,
      face_visibility_pct: 94,
    };

    const t = this.tickCount;

    if (this.scenario === 'isolated_harsh_braking') {
      if (v.vehicle_id === 'TRUCK_031' && t >= 3 && t <= 5) {
        desiredAccel = -4.23;
        brakePos = 89.64;
        brakePress = 107.57;
        abs = true;
      }
    } else if (this.scenario === 'collective_road_risk') {
      if (v.vehicle_id === 'TRUCK_031' && t >= 2 && t <= 4) {
        desiredAccel = -4.23;
        brakePos = 89.64;
        brakePress = 107.57;
        abs = true;
      } else if (v.vehicle_id === 'TRUCK_035' && t >= 4 && t <= 6) {
        desiredAccel = -3.95;
        brakePos = 84.2;
        brakePress = 98.4;
        abs = true;
      } else if (v.vehicle_id === 'TRUCK_033' && t >= 6 && t <= 8) {
        desiredAccel = -3.65;
        brakePos = 76.0;
        brakePress = 88.0;
      }
    } else if (this.scenario === 'emerging_risk') {
      // Progressive braking + surface vertical impact anomalies on SEG_103
      if (v.vehicle_id === 'TRUCK_031' && t >= 2 && t <= 3) {
        desiredAccel = -3.45;
        vertAccel = 4.2;
        brakePos = 72;
        brakePress = 82;
      } else if (v.vehicle_id === 'TRUCK_032' && t >= 5 && t <= 6) {
        desiredAccel = -3.75;
        vertAccel = -4.4;
        brakePos = 79;
        brakePress = 91;
      } else if (v.vehicle_id === 'TRUCK_033' && t >= 8 && t <= 10) {
        desiredAccel = -4.1;
        latAccel = 2.1;
        steering = -30.06;
        yaw = 14.5;
        tc = true;
        brakePos = 88;
        brakePress = 102;
        abs = true;
      }
    } else if (this.scenario === 'safety_relay') {
      if (v.vehicle_id === 'TRUCK_031' && t >= 2 && t <= 3) {
        desiredAccel = -4.2;
        brakePos = 89;
        brakePress = 105;
        abs = true;
      } else if (v.vehicle_id === 'TRUCK_035' && t >= 3 && t <= 4) {
        desiredAccel = -3.9;
        brakePos = 83;
        brakePress = 96;
        abs = true;
      } else if (v.vehicle_id === 'TRUCK_033' && t >= 5 && t <= 7) {
        // Attention indicator persistence on TRUCK_033
        dm.phone_detected = true;
        dm.head_pose_yaw_deg = 26;
      } else if (v.vehicle_id === 'TRUCK_034' && v.advisoryReceived) {
        v.target_speed_kmh = 46;
        desiredAccel = -1.6;
        brakePos = 28;
        brakePress = 32;
      }
    } else if (this.scenario === 'false_positive_challenge') {
      if ((v.vehicle_id === 'TRUCK_031' || v.vehicle_id === 'TRUCK_035') && t >= 3 && t <= 5) {
        desiredAccel = -4.1;
        brakePos = 86;
        brakePress = 100;
        abs = true;
      }
    } else if (this.scenario === 'sensor_anomaly') {
      if (v.vehicle_id === 'TRUCK_031' && t >= 3 && t <= 4) {
        latAccel = 14.8;
        yaw = 132.0;
        steering = 240.0;
      }
    } else if (this.scenario === 'risk_resolution') {
      if (v.vehicle_id === 'TRUCK_031' && t >= 1 && t <= 2) {
        desiredAccel = -4.1;
        brakePos = 86;
        brakePress = 100;
        abs = true;
      } else if (v.vehicle_id === 'TRUCK_035' && t >= 2 && t <= 3) {
        desiredAccel = -3.9;
        brakePos = 82;
        brakePress = 94;
        abs = true;
      } else {
        v.target_speed_kmh = 58;
      }
    }

    if (v.vehicle_id === 'TRUCK_032' && this.scenario === 'normal_driving') {
      v.target_speed_kmh = 18;
    }

    v.long_accel = desiredAccel;
    v.lat_accel = latAccel;
    v.vert_accel = vertAccel;
    v.steering_deg = steering;
    v.yaw_dps = yaw;
    v.tc_active = tc;
    v.seatbelt_fastened = seatbelt;
    v.driver_monitoring = dm;

    if (desiredAccel < -1.5 && brakePos === 0) {
      brakePos = Math.min(100, Math.abs(desiredAccel) * 20);
      brakePress = brakePos * 1.15;
    }
    v.brake_pos = brakePos;
    v.brake_press = brakePress;
    v.abs_active = abs;

    const newSpeed = Math.max(2, Math.min(115, v.speed_kmh + v.long_accel * dtSec * 3.6));
    v.speed_kmh = newSpeed;

    const seg = ROAD_SEGMENTS[v.segmentIndex];
    const distKm = (v.speed_kmh / 3600) * dtSec * 4.5;
    v.progress += distKm / seg.lengthKm;
    if (v.progress >= 1) {
      v.progress = v.progress - 1;
      if (v.segmentIndex < 3) {
        v.segmentIndex = (v.segmentIndex + 1) % 4;
      }
    }
  }
}
