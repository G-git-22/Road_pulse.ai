export type UserRole = 'SUPER_ADMIN' | 'FLEET_MANAGER' | 'SAFETY_ANALYST' | 'VIEWER';

export type DataSourceMode = 'simulation' | 'condense';

export type StreamStatus =
  | 'SIMULATION CONNECTED'
  | 'CONDENSE CONNECTED'
  | 'CONDENSE DISCONNECTED'
  | 'CONNECTION ERROR';

export type RiskSeverity = 'NORMAL' | 'WATCH' | 'ELEVATED' | 'HIGH';

export type EpisodeStatus = 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'EXPIRED';

export type RiskTrendState = 'EMERGING' | 'INCREASING' | 'STABLE' | 'DECREASING' | 'RESOLVED';

export type DriverEventType =
  | 'HARSH_BRAKING'
  | 'HARSH_ACCELERATION'
  | 'SUDDEN_DECELERATION'
  | 'EXCESSIVE_SPEED_VARIATION'
  | 'ABRUPT_LATERAL_MANOEUVRE'
  | 'UNUSUAL_STEERING_VARIATION'
  | 'UNSTABLE_VEHICLE_DYNAMICS'
  | 'REPEATED_RISKY_BEHAVIOUR'
  | 'STABILITY_PATTERN'
  | 'POSSIBLE_SURFACE_ANOMALY'
  | 'ATTENTION_INDICATOR'
  | 'POTENTIAL_CONFLICT_AVOIDANCE'
  | 'SEATBELT_UNFASTENED';

export type DataQualityStatus = 'VALID' | 'DEGRADED' | 'ANOMALY_SUSPECTED';

export interface DriverMonitoringTelemetry {
  eyes_closed?: boolean | null;
  blink_duration_ms?: number | null;
  head_pose_yaw_deg?: number | null;
  head_pose_pitch_deg?: number | null;
  phone_detected?: boolean | null;
  face_visibility_pct?: number | null;
}

export interface TelemetryPacket {
  event_id: string;
  timestamp_utc: string;
  source_timezone?: string;
  vehicle_id: string;
  driver_id?: string | null;
  trip_id?: string | null;
  road_segment_id?: string | null;
  latitude: number;
  longitude: number;
  heading_deg?: number | null;
  speed_kmh: number;
  longitudinal_acceleration_mps2?: number | null;
  lateral_acceleration_mps2?: number | null;
  vertical_acceleration_mps2?: number | null;
  brake_position_percent?: number | null;
  brake_pressure_bar?: number | null;
  abs_active?: boolean | null;
  traction_control_active?: boolean | null;
  seatbelt_fastened?: boolean | null;
  steering_angle_deg?: number | null;
  steering_rate_deg_per_sec?: number | null;
  yaw_rate_dps?: number | null;
  driver_monitoring?: DriverMonitoringTelemetry | null;
  source: DataSourceMode;
  quality_flags: string[];
  is_simulated: boolean;
}

export interface RoadSegmentDef {
  id: string;
  name: string;
  corridor: string;
  startLat: number;
  startLon: number;
  endLat: number;
  endLon: number;
  lengthKm: number;
  lanes: number;
  speedLimitKmh: number | null;
  x3dStart: [number, number];
  x3dEnd: [number, number];
}

export interface VehicleState {
  vehicle_id: string;
  driver_id: string | null;
  driver_name: string | null;
  trip_id: string | null;
  fleet_id: string;
  category: string;
  speed_kmh: number;
  longitudinal_acceleration_mps2: number | null;
  lateral_acceleration_mps2: number | null;
  vertical_acceleration_mps2: number | null;
  brake_position_percent: number | null;
  brake_pressure_bar: number | null;
  abs_active: boolean;
  traction_control_active: boolean;
  seatbelt_fastened: boolean;
  steering_angle_deg: number | null;
  steering_rate_deg_per_sec: number | null;
  yaw_rate_dps: number | null;
  driver_monitoring: DriverMonitoringTelemetry | null;
  latitude: number;
  longitude: number;
  heading_deg: number;
  road_segment_id: string | null;
  progress_on_segment: number;
  risk_state: RiskSeverity;
  last_timestamp_utc: string;
  source: DataSourceMode;
  is_simulated: boolean;
  data_quality_score: number;
  quality_flags: string[];
  stale: boolean;
}

export interface DriverEvent {
  event_id: string;
  vehicle_id: string;
  driver_id: string | null;
  trip_id: string | null;
  road_segment_id: string | null;
  timestamp_utc: string;
  end_timestamp_utc: string;
  sample_count: number;
  event_type: DriverEventType;
  severity: RiskSeverity;
  supporting_telemetry: Record<string, number | boolean | string | null>;
  detection_method: string;
  explanation: string;
  data_quality_status: DataQualityStatus;
  latitude: number;
  longitude: number;
  is_simulated: boolean;
}

export interface RiskEpisode {
  episode_id: string;
  road_segment_id: string;
  spatial_cell: string;
  centroid_lat: number;
  centroid_lon: number;
  start_time_utc: string;
  last_updated_utc: string;
  resolved_time_utc: string | null;
  supporting_vehicle_count: number;
  supporting_vehicles: string[];
  supporting_event_count: number;
  contributing_event_ids: string[];
  event_types: DriverEventType[];
  severity: RiskSeverity;
  status: EpisodeStatus;
  trend_state: RiskTrendState;
  trend_score: number;
  evidence_summary: string;
  ai_explanation: string;
  notes: string[];
  is_simulated: boolean;
}

export interface SafetyAdvisory {
  advisory_id: string;
  episode_id: string;
  target_vehicle_id: string;
  road_segment_id: string;
  distance_m: number | null;
  severity: RiskSeverity;
  title: string;
  message: string;
  recommended_action: string;
  issued_at_utc: string;
  delivery_status: 'PENDING' | 'DELIVERED' | 'FAILED';
  acknowledged: boolean;
  acknowledged_at_utc: string | null;
  is_simulated: boolean;
}

export interface AdvisoryResponse {
  response_id: string;
  advisory_id: string;
  episode_id: string;
  vehicle_id: string;
  speed_before_kmh: number;
  speed_after_kmh: number | null;
  speed_delta_kmh: number | null;
  harsh_braking_after: boolean;
  entered_risk_zone: boolean;
  observation_started_utc: string;
  observation_updated_utc: string;
  outcome_summary: string;
  is_simulated: boolean;
}

export type WSEventType =
  | 'telemetry.received'
  | 'telemetry.processed'
  | 'vehicle.updated'
  | 'driver.event.created'
  | 'risk.episode.created'
  | 'risk.episode.updated'
  | 'risk.episode.resolved'
  | 'risk.horizon.updated'
  | 'safety.advisory.created'
  | 'safety.advisory.delivered'
  | 'advisory.response.updated'
  | 'stream.status.changed'
  | 'notification.created';

export interface WSMessage<T = unknown> {
  seq: number;
  type: WSEventType;
  timestamp_utc: string;
  payload: T;
}
