# ROADPULSE AI — Canonical Telemetry Data Dictionary

| Field | Type | Unit | Required | Validation / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `event_id` | string | — | Yes | Unique packet ID; duplicates dropped |
| `timestamp_utc` | ISO-8601 string | UTC | Yes | Internal UTC; checked for monotonicity |
| `vehicle_id` | string | — | Yes | e.g. `TRUCK_031` |
| `driver_id` | string \| null | — | No | e.g. `DRV_311` |
| `trip_id` | string \| null | — | No | Active trip identifier |
| `road_segment_id` | string \| null | — | No | Corridor segment ID (`SEG_101`..`SEG_201`) |
| `latitude` | number | deg | Yes | `[-90, 90]`; `0,0` flagged `GPS_NULL_ISLAND` |
| `longitude` | number | deg | Yes | `[-180, 180]` |
| `speed_kmh` | number | km/h | Yes | `[0, 260]` |
| `longitudinal_acceleration_mps2` | number \| null | m/s² | No | `\|a\| > 12` flagged `LONGITUDINAL_ACCEL_SPIKE` |
| `lateral_acceleration_mps2` | number \| null | m/s² | No | `\|a\| > 10` flagged `LATERAL_ACCEL_SPIKE` |
| `brake_position_percent` | number \| null | % | No | `[0, 100]` |
| `brake_pressure_bar` | number \| null | bar | No | `[0, 300]` |
| `abs_active` | boolean \| null | — | No | Cross-checked against brake position |
| `steering_angle_deg` | number \| null | deg | No | `\|angle\| > 180` at speed > 40 km/h flagged |
| `yaw_rate_dps` | number \| null | deg/s | No | `\|yaw\| > 90` flagged `YAW_RATE_SPIKE` |
| `source` | `'simulation' \| 'condense'` | — | Yes | Strictly separates simulated vs live data |
| `quality_flags` | string[] | — | Yes | Populated by `TelemetryValidator` |
