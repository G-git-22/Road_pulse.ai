-- ROADPULSE AI — SQLite Local Development Schema (Node.js node:sqlite)

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS roles (
  role_name TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  permissions_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL REFERENCES roles(role_name),
  active INTEGER NOT NULL DEFAULT 1,
  last_login_utc TEXT,
  created_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fleets (
  fleet_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  region TEXT NOT NULL,
  created_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drivers (
  driver_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  fleet_id TEXT NOT NULL REFERENCES fleets(fleet_id),
  license_category TEXT NOT NULL,
  baseline_harsh_braking_per_hr REAL NOT NULL DEFAULT 0.5,
  baseline_speed_std_kmh REAL NOT NULL DEFAULT 6.0,
  safety_index REAL NOT NULL DEFAULT 88.0,
  driving_hours REAL NOT NULL DEFAULT 12.0,
  updated_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vehicles (
  vehicle_id TEXT PRIMARY KEY,
  fleet_id TEXT NOT NULL REFERENCES fleets(fleet_id),
  driver_id TEXT REFERENCES drivers(driver_id),
  category TEXT NOT NULL,
  registration TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  last_seen_utc TEXT
);

CREATE TABLE IF NOT EXISTS trips (
  trip_id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id),
  driver_id TEXT REFERENCES drivers(driver_id),
  start_time_utc TEXT NOT NULL,
  end_time_utc TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
);

CREATE TABLE IF NOT EXISTS telemetry_records (
  event_id TEXT PRIMARY KEY,
  timestamp_utc TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  driver_id TEXT,
  trip_id TEXT,
  road_segment_id TEXT,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  heading_deg REAL,
  speed_kmh REAL NOT NULL,
  longitudinal_acceleration_mps2 REAL,
  lateral_acceleration_mps2 REAL,
  vertical_acceleration_mps2 REAL,
  brake_position_percent REAL,
  brake_pressure_bar REAL,
  abs_active INTEGER,
  steering_angle_deg REAL,
  yaw_rate_dps REAL,
  source TEXT NOT NULL,
  is_simulated INTEGER NOT NULL DEFAULT 1,
  quality_flags_json TEXT NOT NULL DEFAULT '[]',
  quality_score REAL NOT NULL DEFAULT 100.0
);

CREATE INDEX IF NOT EXISTS idx_telemetry_ts ON telemetry_records(timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_vehicle ON telemetry_records(vehicle_id, timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_segment ON telemetry_records(road_segment_id, timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS driver_events (
  event_id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL,
  driver_id TEXT,
  trip_id TEXT,
  road_segment_id TEXT,
  timestamp_utc TEXT NOT NULL,
  end_timestamp_utc TEXT NOT NULL,
  sample_count INTEGER NOT NULL DEFAULT 1,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  supporting_telemetry_json TEXT NOT NULL,
  detection_method TEXT NOT NULL,
  explanation TEXT NOT NULL,
  data_quality_status TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  is_simulated INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_driver_events_ts ON driver_events(timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_driver_events_vehicle ON driver_events(vehicle_id, timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_driver_events_segment ON driver_events(road_segment_id, timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_driver_events_type_sev ON driver_events(event_type, severity);

CREATE TABLE IF NOT EXISTS risk_episodes (
  episode_id TEXT PRIMARY KEY,
  road_segment_id TEXT NOT NULL,
  spatial_cell TEXT NOT NULL,
  centroid_lat REAL NOT NULL,
  centroid_lon REAL NOT NULL,
  start_time_utc TEXT NOT NULL,
  last_updated_utc TEXT NOT NULL,
  resolved_time_utc TEXT,
  supporting_vehicle_count INTEGER NOT NULL,
  supporting_vehicles_json TEXT NOT NULL,
  supporting_event_count INTEGER NOT NULL,
  contributing_event_ids_json TEXT NOT NULL,
  event_types_json TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL,
  trend_state TEXT NOT NULL,
  trend_score REAL NOT NULL,
  evidence_summary TEXT NOT NULL,
  ai_explanation TEXT NOT NULL,
  notes_json TEXT NOT NULL DEFAULT '[]',
  is_simulated INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_episodes_segment_status ON risk_episodes(road_segment_id, status);
CREATE INDEX IF NOT EXISTS idx_episodes_severity ON risk_episodes(severity, last_updated_utc DESC);

CREATE TABLE IF NOT EXISTS risk_episode_events (
  episode_id TEXT NOT NULL REFERENCES risk_episodes(episode_id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES driver_events(event_id) ON DELETE CASCADE,
  added_at_utc TEXT NOT NULL,
  PRIMARY KEY (episode_id, event_id)
);

CREATE TABLE IF NOT EXISTS safety_advisories (
  advisory_id TEXT PRIMARY KEY,
  episode_id TEXT NOT NULL REFERENCES risk_episodes(episode_id),
  target_vehicle_id TEXT NOT NULL,
  road_segment_id TEXT NOT NULL,
  distance_m REAL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  issued_at_utc TEXT NOT NULL,
  delivery_status TEXT NOT NULL,
  acknowledged INTEGER NOT NULL DEFAULT 0,
  acknowledged_at_utc TEXT,
  is_simulated INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_advisories_vehicle ON safety_advisories(target_vehicle_id, issued_at_utc DESC);
CREATE INDEX IF NOT EXISTS idx_advisories_episode ON safety_advisories(episode_id);

CREATE TABLE IF NOT EXISTS advisory_responses (
  response_id TEXT PRIMARY KEY,
  advisory_id TEXT NOT NULL REFERENCES safety_advisories(advisory_id),
  episode_id TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  speed_before_kmh REAL NOT NULL,
  speed_after_kmh REAL,
  speed_delta_kmh REAL,
  harsh_braking_after INTEGER NOT NULL DEFAULT 0,
  entered_risk_zone INTEGER NOT NULL DEFAULT 0,
  observation_started_utc TEXT NOT NULL,
  observation_updated_utc TEXT NOT NULL,
  outcome_summary TEXT NOT NULL,
  is_simulated INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  created_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_email TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details_json TEXT NOT NULL,
  created_at_utc TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(created_at_utc DESC);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS simulation_scenarios (
  scenario_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  config_json TEXT NOT NULL
);
