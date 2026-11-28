-- ROADPULSE AI — PostgreSQL + PostGIS Production Schema
-- Run against PostgreSQL 15+ with PostGIS extension enabled.

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS roles (
  role_name VARCHAR(32) PRIMARY KEY,
  description TEXT NOT NULL,
  permissions JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(32) NOT NULL REFERENCES roles(role_name),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_utc TIMESTAMPTZ,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fleets (
  fleet_id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  region VARCHAR(128) NOT NULL,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drivers (
  driver_id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  fleet_id VARCHAR(64) NOT NULL REFERENCES fleets(fleet_id),
  license_category VARCHAR(32) NOT NULL,
  baseline_harsh_braking_per_hr DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  baseline_speed_std_kmh DOUBLE PRECISION NOT NULL DEFAULT 6.0,
  safety_index DOUBLE PRECISION NOT NULL DEFAULT 88.0,
  driving_hours DOUBLE PRECISION NOT NULL DEFAULT 12.0,
  updated_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicles (
  vehicle_id VARCHAR(64) PRIMARY KEY,
  fleet_id VARCHAR(64) NOT NULL REFERENCES fleets(fleet_id),
  driver_id VARCHAR(64) REFERENCES drivers(driver_id),
  category VARCHAR(64) NOT NULL,
  registration VARCHAR(64) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_utc TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS trips (
  trip_id VARCHAR(64) PRIMARY KEY,
  vehicle_id VARCHAR(64) NOT NULL REFERENCES vehicles(vehicle_id),
  driver_id VARCHAR(64) REFERENCES drivers(driver_id),
  start_time_utc TIMESTAMPTZ NOT NULL,
  end_time_utc TIMESTAMPTZ,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
);

CREATE TABLE IF NOT EXISTS telemetry_records (
  event_id VARCHAR(64) PRIMARY KEY,
  timestamp_utc TIMESTAMPTZ NOT NULL,
  vehicle_id VARCHAR(64) NOT NULL,
  driver_id VARCHAR(64),
  trip_id VARCHAR(64),
  road_segment_id VARCHAR(64),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  geom GEOGRAPHY(POINT, 4326),
  heading_deg DOUBLE PRECISION,
  speed_kmh DOUBLE PRECISION NOT NULL,
  longitudinal_acceleration_mps2 DOUBLE PRECISION,
  lateral_acceleration_mps2 DOUBLE PRECISION,
  vertical_acceleration_mps2 DOUBLE PRECISION,
  brake_position_percent DOUBLE PRECISION,
  brake_pressure_bar DOUBLE PRECISION,
  abs_active BOOLEAN,
  steering_angle_deg DOUBLE PRECISION,
  yaw_rate_dps DOUBLE PRECISION,
  source VARCHAR(32) NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  quality_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  quality_score DOUBLE PRECISION NOT NULL DEFAULT 100.0
);

CREATE INDEX IF NOT EXISTS idx_pg_telemetry_ts ON telemetry_records(timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_pg_telemetry_vehicle ON telemetry_records(vehicle_id, timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_pg_telemetry_geom ON telemetry_records USING GIST(geom);

CREATE TABLE IF NOT EXISTS driver_events (
  event_id VARCHAR(64) PRIMARY KEY,
  vehicle_id VARCHAR(64) NOT NULL,
  driver_id VARCHAR(64),
  trip_id VARCHAR(64),
  road_segment_id VARCHAR(64),
  timestamp_utc TIMESTAMPTZ NOT NULL,
  end_timestamp_utc TIMESTAMPTZ NOT NULL,
  sample_count INTEGER NOT NULL DEFAULT 1,
  event_type VARCHAR(64) NOT NULL,
  severity VARCHAR(16) NOT NULL,
  supporting_telemetry JSONB NOT NULL,
  detection_method TEXT NOT NULL,
  explanation TEXT NOT NULL,
  data_quality_status VARCHAR(32) NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  geom GEOGRAPHY(POINT, 4326),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_pg_driver_events_ts ON driver_events(timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_pg_driver_events_segment ON driver_events(road_segment_id, timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS risk_episodes (
  episode_id VARCHAR(64) PRIMARY KEY,
  road_segment_id VARCHAR(64) NOT NULL,
  spatial_cell VARCHAR(64) NOT NULL,
  centroid_lat DOUBLE PRECISION NOT NULL,
  centroid_lon DOUBLE PRECISION NOT NULL,
  centroid_geom GEOGRAPHY(POINT, 4326),
  start_time_utc TIMESTAMPTZ NOT NULL,
  last_updated_utc TIMESTAMPTZ NOT NULL,
  resolved_time_utc TIMESTAMPTZ,
  supporting_vehicle_count INTEGER NOT NULL,
  supporting_vehicles JSONB NOT NULL,
  supporting_event_count INTEGER NOT NULL,
  contributing_event_ids JSONB NOT NULL,
  event_types JSONB NOT NULL,
  severity VARCHAR(16) NOT NULL,
  status VARCHAR(32) NOT NULL,
  trend_state VARCHAR(32) NOT NULL,
  trend_score DOUBLE PRECISION NOT NULL,
  evidence_summary TEXT NOT NULL,
  ai_explanation TEXT NOT NULL,
  notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS risk_episode_events (
  episode_id VARCHAR(64) NOT NULL REFERENCES risk_episodes(episode_id) ON DELETE CASCADE,
  event_id VARCHAR(64) NOT NULL REFERENCES driver_events(event_id) ON DELETE CASCADE,
  added_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (episode_id, event_id)
);

CREATE TABLE IF NOT EXISTS safety_advisories (
  advisory_id VARCHAR(64) PRIMARY KEY,
  episode_id VARCHAR(64) NOT NULL REFERENCES risk_episodes(episode_id),
  target_vehicle_id VARCHAR(64) NOT NULL,
  road_segment_id VARCHAR(64) NOT NULL,
  distance_m DOUBLE PRECISION,
  severity VARCHAR(16) NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  issued_at_utc TIMESTAMPTZ NOT NULL,
  delivery_status VARCHAR(32) NOT NULL,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_at_utc TIMESTAMPTZ,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS advisory_responses (
  response_id VARCHAR(64) PRIMARY KEY,
  advisory_id VARCHAR(64) NOT NULL REFERENCES safety_advisories(advisory_id),
  episode_id VARCHAR(64) NOT NULL,
  vehicle_id VARCHAR(64) NOT NULL,
  speed_before_kmh DOUBLE PRECISION NOT NULL,
  speed_after_kmh DOUBLE PRECISION,
  speed_delta_kmh DOUBLE PRECISION,
  harsh_braking_after BOOLEAN NOT NULL DEFAULT FALSE,
  entered_risk_zone BOOLEAN NOT NULL DEFAULT FALSE,
  observation_started_utc TIMESTAMPTZ NOT NULL,
  observation_updated_utc TIMESTAMPTZ NOT NULL,
  outcome_summary TEXT NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS notifications (
  id VARCHAR(64) PRIMARY KEY,
  category VARCHAR(64) NOT NULL,
  severity VARCHAR(16) NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  entity_type VARCHAR(64),
  entity_id VARCHAR(64),
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(64) PRIMARY KEY,
  actor_user_id VARCHAR(64),
  actor_email VARCHAR(255),
  action VARCHAR(128) NOT NULL,
  target_type VARCHAR(64) NOT NULL,
  target_id VARCHAR(64),
  details JSONB NOT NULL,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_settings (
  key VARCHAR(128) PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS simulation_scenarios (
  scenario_id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  config JSONB NOT NULL
);
