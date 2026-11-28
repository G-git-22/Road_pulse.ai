import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { config, defaultThresholds } from '../config.ts';
import type {
  AdvisoryResponse,
  DriverEvent,
  RiskEpisode,
  SafetyAdvisory,
  TelemetryPacket,
  UserRole,
} from '../../../shared/contracts.ts';

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export class RoadPulseDB {
  public db: DatabaseSync;
  private dbPath: string;

  constructor(dbPath = config.sqlitePath) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
    this.seedDefaults();
  }

  private initSchema(): void {
    const schemaPath = path.resolve(process.cwd(), 'db/schema.sqlite.sql');
    const sql = fs.readFileSync(schemaPath, 'utf-8');
    this.db.exec(sql);
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();

    const roles: Array<{ name: UserRole; desc: string; perms: string[] }> = [
      {
        name: 'SUPER_ADMIN',
        desc: 'Full system configuration, user management, data-source & simulation controls',
        perms: ['*'],
      },
      {
        name: 'FLEET_MANAGER',
        desc: 'Fleet operations, vehicle/driver monitoring, advisories, analytics, reports',
        perms: ['read:all', 'write:advisories', 'write:simulation', 'read:analytics'],
      },
      {
        name: 'SAFETY_ANALYST',
        desc: 'Event investigation, collective risk episodes, Risk Horizon, evidence review',
        perms: ['read:all', 'write:episodes', 'read:analytics'],
      },
      {
        name: 'VIEWER',
        desc: 'Read-only access to permitted operational dashboards',
        perms: ['read:all'],
      },
    ];

    const insertRole = this.db.prepare(
      `INSERT OR IGNORE INTO roles (role_name, description, permissions_json) VALUES (?, ?, ?)`
    );
    for (const r of roles) {
      insertRole.run(r.name, r.desc, JSON.stringify(r.perms));
    }

    const users = [
      { id: 'USR_ADMIN', email: 'admin@roadpulse.ai', name: 'Aarav Mehta (Super Admin)', role: 'SUPER_ADMIN', pass: 'RoadPulse@2026' },
      { id: 'USR_FLEET', email: 'fleet@roadpulse.ai', name: 'Priya Nair (Fleet Manager)', role: 'FLEET_MANAGER', pass: 'Fleet@2026' },
      { id: 'USR_ANALYST', email: 'analyst@roadpulse.ai', name: 'Vikram Rao (Safety Analyst)', role: 'SAFETY_ANALYST', pass: 'Analyst@2026' },
      { id: 'USR_VIEWER', email: 'viewer@roadpulse.ai', name: 'Demo Viewer', role: 'VIEWER', pass: 'Viewer@2026' },
    ];
    const insertUser = this.db.prepare(
      `INSERT OR IGNORE INTO users (id, email, name, password_hash, role, active, created_at_utc) VALUES (?, ?, ?, ?, ?, 1, ?)`
    );
    for (const u of users) {
      insertUser.run(u.id, u.email, u.name, hashPassword(u.pass), u.role, now);
    }

    const insertFleet = this.db.prepare(
      `INSERT OR IGNORE INTO fleets (fleet_id, name, region, created_at_utc) VALUES (?, ?, ?, ?)`
    );
    insertFleet.run('FLT_ORR_LOGISTICS', 'Southern Corridor Heavy Logistics', 'Bengaluru ORR', now);
    insertFleet.run('FLT_EXPRESS_CARGO', 'NH-44 Express Freight', 'Bengaluru South', now);

    const drivers = [
      { id: 'DRV_311', name: 'Rajesh Kumar', fleet: 'FLT_ORR_LOGISTICS', cat: 'HGV', hb: 0.4, std: 5.5, idx: 86 },
      { id: 'DRV_312', name: 'Suresh Babu', fleet: 'FLT_ORR_LOGISTICS', cat: 'HGV', hb: 0.3, std: 4.8, idx: 92 },
      { id: 'DRV_313', name: 'Karthik Gowda', fleet: 'FLT_ORR_LOGISTICS', cat: 'LCV', hb: 0.6, std: 6.2, idx: 84 },
      { id: 'DRV_314', name: 'Manoj Sharma', fleet: 'FLT_EXPRESS_CARGO', cat: 'HGV', hb: 0.35, std: 7.1, idx: 89 },
      { id: 'DRV_315', name: 'Deepak Verma', fleet: 'FLT_EXPRESS_CARGO', cat: 'HGV', hb: 0.5, std: 5.9, idx: 87 },
    ];
    const insertDriver = this.db.prepare(
      `INSERT OR IGNORE INTO drivers (driver_id, name, fleet_id, license_category, baseline_harsh_braking_per_hr, baseline_speed_std_kmh, safety_index, driving_hours, updated_at_utc)
       VALUES (?, ?, ?, ?, ?, ?, ?, 18.5, ?)`
    );
    for (const d of drivers) {
      insertDriver.run(d.id, d.name, d.fleet, d.cat, d.hb, d.std, d.idx, now);
    }

    const vehicles = [
      { id: 'TRUCK_031', fleet: 'FLT_ORR_LOGISTICS', drv: 'DRV_311', cat: 'Heavy Freight Truck', reg: 'KA-01-HG-4031' },
      { id: 'TRUCK_032', fleet: 'FLT_ORR_LOGISTICS', drv: 'DRV_312', cat: 'Heavy Freight Truck', reg: 'KA-01-HG-4032' },
      { id: 'TRUCK_033', fleet: 'FLT_ORR_LOGISTICS', drv: 'DRV_313', cat: 'Medium Cargo Van', reg: 'KA-05-MC-4033' },
      { id: 'TRUCK_034', fleet: 'FLT_EXPRESS_CARGO', drv: 'DRV_314', cat: 'Express Tractor-Trailer', reg: 'KA-53-EX-4034' },
      { id: 'TRUCK_035', fleet: 'FLT_EXPRESS_CARGO', drv: 'DRV_315', cat: 'Heavy Freight Truck', reg: 'KA-53-HG-4035' },
    ];
    const insertVehicle = this.db.prepare(
      `INSERT OR IGNORE INTO vehicles (vehicle_id, fleet_id, driver_id, category, registration, active, last_seen_utc)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    );
    for (const v of vehicles) {
      insertVehicle.run(v.id, v.fleet, v.drv, v.cat, v.reg, now);
    }

    this.db.prepare(
      `INSERT OR IGNORE INTO system_settings (key, value_json, updated_at_utc) VALUES (?, ?, ?)`
    ).run('risk_thresholds', JSON.stringify(defaultThresholds), now);

    const scenarios = [
      { id: 'normal_driving', name: 'Scenario 1 — Normal Driving', desc: 'Vehicles travel smoothly across corridors with no collective risk episodes.' },
      { id: 'isolated_harsh_braking', name: 'Scenario 2 — Isolated Harsh Braking', desc: 'TRUCK_031 executes a harsh braking manoeuvre (-4.23 m/s², ABS active). Generates driver event only, not collective risk.' },
      { id: 'collective_road_risk', name: 'Scenario 3 — Collective Road Risk', desc: 'TRUCK_031, TRUCK_035, and TRUCK_033 execute correlated braking on SEG_102, creating an elevated collective episode.' },
      { id: 'emerging_risk', name: 'Scenario 4 — Emerging Risk (Risk Horizon)', desc: 'Progressive braking & lateral signals build up on SEG_103, triggering Risk Horizon trend escalation.' },
      { id: 'safety_relay', name: 'Scenario 5 — Safety Relay & Response', desc: 'Collective episode active on SEG_102 while TRUCK_034 approaches; advisory is issued and speed response is monitored.' },
      { id: 'false_positive_challenge', name: 'Scenario 6 — False-Positive Geographic Separation', desc: 'Simultaneous braking on SEG_101 and SEG_201 (>4 km apart); system keeps them strictly separate.' },
      { id: 'sensor_anomaly', name: 'Scenario 7 — Sensor Anomaly & Quality Guard', desc: 'TRUCK_031 emits implausible steering/yaw spikes; quality monitor flags anomaly without false collective escalation.' },
      { id: 'risk_resolution', name: 'Scenario 8 — Risk Resolution & Recovery', desc: 'Active episode receives normal traffic flow and transitions cleanly toward RESOLVED status.' },
    ];
    const insertScenario = this.db.prepare(
      `INSERT OR IGNORE INTO simulation_scenarios (scenario_id, name, description, config_json) VALUES (?, ?, ?, ?)`
    );
    for (const s of scenarios) {
      insertScenario.run(s.id, s.name, s.desc, JSON.stringify({ seed: 2026 }));
    }

    // Auto-hydrate exported cloud snapshot if database is fresh & empty (skip for :memory: tests)
    if (this.dbPath !== ':memory:') {
      this.hydrateFromExportIfEmpty();
    }
  }

  private hydrateFromExportIfEmpty(): void {
    try {
      const countRow = this.db.prepare(`SELECT COUNT(*) as cnt FROM driver_events`).get() as { cnt: number };
      if (countRow.cnt > 0) return;
      const exportPath = path.resolve(process.cwd(), 'exports/roadpulse_local_export.json');
      if (!fs.existsSync(exportPath)) return;
      const data = JSON.parse(fs.readFileSync(exportPath, 'utf-8')) as {
        driver_events?: Array<Record<string, unknown>>;
        risk_episodes?: Array<Record<string, unknown>>;
        safety_advisories?: Array<Record<string, unknown>>;
        advisory_responses?: Array<Record<string, unknown>>;
      };
      for (const ev of data.driver_events ?? []) {
        this.db.prepare(
          `INSERT OR IGNORE INTO driver_events (event_id, vehicle_id, driver_id, trip_id, road_segment_id, timestamp_utc, end_timestamp_utc, sample_count, event_type, severity, supporting_telemetry_json, detection_method, explanation, data_quality_status, latitude, longitude, is_simulated)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          String(ev.event_id), String(ev.vehicle_id), ev.driver_id as string | null, ev.trip_id as string | null,
          ev.road_segment_id as string | null, String(ev.timestamp_utc), String(ev.end_timestamp_utc),
          Number(ev.sample_count ?? 1), String(ev.event_type), String(ev.severity),
          String(ev.supporting_telemetry_json ?? '{}'), String(ev.detection_method ?? ''),
          String(ev.explanation ?? ''), String(ev.data_quality_status ?? 'VALID'),
          Number(ev.latitude ?? 0), Number(ev.longitude ?? 0), Number(ev.is_simulated ?? 1)
        );
      }
      for (const ep of data.risk_episodes ?? []) {
        this.db.prepare(
          `INSERT OR IGNORE INTO risk_episodes (episode_id, road_segment_id, spatial_cell, centroid_lat, centroid_lon, start_time_utc, last_updated_utc, resolved_time_utc, supporting_vehicle_count, supporting_vehicles_json, supporting_event_count, contributing_event_ids_json, event_types_json, severity, status, trend_state, trend_score, evidence_summary, ai_explanation, notes_json, is_simulated)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          String(ep.episode_id), String(ep.road_segment_id), String(ep.spatial_cell),
          Number(ep.centroid_lat), Number(ep.centroid_lon), String(ep.start_time_utc), String(ep.last_updated_utc),
          ep.resolved_time_utc as string | null, Number(ep.supporting_vehicle_count), String(ep.supporting_vehicles_json),
          Number(ep.supporting_event_count), String(ep.contributing_event_ids_json), String(ep.event_types_json),
          String(ep.severity), String(ep.status), String(ep.trend_state), Number(ep.trend_score),
          String(ep.evidence_summary), String(ep.ai_explanation), String(ep.notes_json ?? '[]'), Number(ep.is_simulated ?? 1)
        );
      }
    } catch {
      // ignore hydration errors on fresh test DBs
    }
  }

  public insertTelemetry(pkt: TelemetryPacket, qualityScore: number): void {
    this.db.prepare(
      `INSERT OR IGNORE INTO telemetry_records (
        event_id, timestamp_utc, vehicle_id, driver_id, trip_id, road_segment_id,
        latitude, longitude, heading_deg, speed_kmh, longitudinal_acceleration_mps2,
        lateral_acceleration_mps2, vertical_acceleration_mps2, brake_position_percent,
        brake_pressure_bar, abs_active, steering_angle_deg, yaw_rate_dps,
        source, is_simulated, quality_flags_json, quality_score
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      pkt.event_id,
      pkt.timestamp_utc,
      pkt.vehicle_id,
      pkt.driver_id ?? null,
      pkt.trip_id ?? null,
      pkt.road_segment_id ?? null,
      pkt.latitude,
      pkt.longitude,
      pkt.heading_deg ?? null,
      pkt.speed_kmh,
      pkt.longitudinal_acceleration_mps2 ?? null,
      pkt.lateral_acceleration_mps2 ?? null,
      pkt.vertical_acceleration_mps2 ?? null,
      pkt.brake_position_percent ?? null,
      pkt.brake_pressure_bar ?? null,
      pkt.abs_active == null ? null : pkt.abs_active ? 1 : 0,
      pkt.steering_angle_deg ?? null,
      pkt.yaw_rate_dps ?? null,
      pkt.source,
      pkt.is_simulated ? 1 : 0,
      JSON.stringify(pkt.quality_flags ?? []),
      qualityScore
    );

    // Retention policy: keep last 2500 raw telemetry rows in local SQLite
    this.db.exec(`
      DELETE FROM telemetry_records WHERE event_id IN (
        SELECT event_id FROM telemetry_records ORDER BY timestamp_utc DESC LIMIT -1 OFFSET 2500
      );
    `);
  }

  public upsertDriverEvent(evt: DriverEvent): void {
    this.db.prepare(
      `INSERT OR REPLACE INTO driver_events (
        event_id, vehicle_id, driver_id, trip_id, road_segment_id,
        timestamp_utc, end_timestamp_utc, sample_count, event_type, severity,
        supporting_telemetry_json, detection_method, explanation, data_quality_status,
        latitude, longitude, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      evt.event_id,
      evt.vehicle_id,
      evt.driver_id,
      evt.trip_id,
      evt.road_segment_id,
      evt.timestamp_utc,
      evt.end_timestamp_utc,
      evt.sample_count,
      evt.event_type,
      evt.severity,
      JSON.stringify(evt.supporting_telemetry),
      evt.detection_method,
      evt.explanation,
      evt.data_quality_status,
      evt.latitude,
      evt.longitude,
      evt.is_simulated ? 1 : 0
    );
  }

  public upsertRiskEpisode(ep: RiskEpisode): void {
    this.db.prepare(
      `INSERT OR REPLACE INTO risk_episodes (
        episode_id, road_segment_id, spatial_cell, centroid_lat, centroid_lon,
        start_time_utc, last_updated_utc, resolved_time_utc, supporting_vehicle_count,
        supporting_vehicles_json, supporting_event_count, contributing_event_ids_json,
        event_types_json, severity, status, trend_state, trend_score,
        evidence_summary, ai_explanation, notes_json, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      ep.episode_id,
      ep.road_segment_id,
      ep.spatial_cell,
      ep.centroid_lat,
      ep.centroid_lon,
      ep.start_time_utc,
      ep.last_updated_utc,
      ep.resolved_time_utc,
      ep.supporting_vehicle_count,
      JSON.stringify(ep.supporting_vehicles),
      ep.supporting_event_count,
      JSON.stringify(ep.contributing_event_ids),
      JSON.stringify(ep.event_types),
      ep.severity,
      ep.status,
      ep.trend_state,
      ep.trend_score,
      ep.evidence_summary,
      ep.ai_explanation,
      JSON.stringify(ep.notes),
      ep.is_simulated ? 1 : 0
    );

    const linkStmt = this.db.prepare(
      `INSERT OR IGNORE INTO risk_episode_events (episode_id, event_id, added_at_utc) VALUES (?, ?, ?)`
    );
    for (const eid of ep.contributing_event_ids) {
      linkStmt.run(ep.episode_id, eid, ep.last_updated_utc);
    }
  }

  public upsertAdvisory(adv: SafetyAdvisory): void {
    this.db.prepare(
      `INSERT OR REPLACE INTO safety_advisories (
        advisory_id, episode_id, target_vehicle_id, road_segment_id, distance_m,
        severity, title, message, recommended_action, issued_at_utc,
        delivery_status, acknowledged, acknowledged_at_utc, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      adv.advisory_id,
      adv.episode_id,
      adv.target_vehicle_id,
      adv.road_segment_id,
      adv.distance_m,
      adv.severity,
      adv.title,
      adv.message,
      adv.recommended_action,
      adv.issued_at_utc,
      adv.delivery_status,
      adv.acknowledged ? 1 : 0,
      adv.acknowledged_at_utc,
      adv.is_simulated ? 1 : 0
    );
  }

  public upsertAdvisoryResponse(resp: AdvisoryResponse): void {
    this.db.prepare(
      `INSERT OR REPLACE INTO advisory_responses (
        response_id, advisory_id, episode_id, vehicle_id, speed_before_kmh,
        speed_after_kmh, speed_delta_kmh, harsh_braking_after, entered_risk_zone,
        observation_started_utc, observation_updated_utc, outcome_summary, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      resp.response_id,
      resp.advisory_id,
      resp.episode_id,
      resp.vehicle_id,
      resp.speed_before_kmh,
      resp.speed_after_kmh,
      resp.speed_delta_kmh,
      resp.harsh_braking_after ? 1 : 0,
      resp.entered_risk_zone ? 1 : 0,
      resp.observation_started_utc,
      resp.observation_updated_utc,
      resp.outcome_summary,
      resp.is_simulated ? 1 : 0
    );
  }

  public addNotification(category: string, severity: string, title: string, message: string, entityType?: string, entityId?: string): Record<string, unknown> {
    const id = `NTF_${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();
    this.db.prepare(
      `INSERT INTO notifications (id, category, severity, title, message, entity_type, entity_id, read, created_at_utc)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(id, category, severity, title, message, entityType ?? null, entityId ?? null, now);
    return { id, category, severity, title, message, entity_type: entityType ?? null, entity_id: entityId ?? null, read: false, created_at_utc: now };
  }

  public addAuditLog(actorUserId: string | null, actorEmail: string | null, action: string, targetType: string, targetId: string | null, details: unknown): void {
    const id = `AUD_${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();
    this.db.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, actor_email, action, target_type, target_id, details_json, created_at_utc)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, actorUserId, actorEmail, action, targetType, targetId, JSON.stringify(details ?? {}), now);
  }

  public resetOperationalData(): void {
    this.db.exec(`
      DELETE FROM advisory_responses;
      DELETE FROM safety_advisories;
      DELETE FROM risk_episode_events;
      DELETE FROM risk_episodes;
      DELETE FROM driver_events;
      DELETE FROM telemetry_records;
      DELETE FROM notifications;
    `);
  }
}
