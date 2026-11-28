import crypto from 'node:crypto';
import { Router } from 'express';
import {
  loginRateLimiter,
  requireAuth,
  requireRole,
  signToken,
  type AuthenticatedRequest,
} from '../auth/auth.ts';
import { verifyPassword } from '../db/database.ts';
import { config, ROAD_SEGMENTS } from '../config.ts';
import { answerSafetyQuery } from '../engines/aiExplainer.ts';
import type { RoadPulsePipeline } from '../pipeline.ts';
import type { ScenarioId } from '../simulator/simulator.ts';
import type { TelemetryPacket, UserRole } from '../../../shared/contracts.ts';

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function createApiRouter(pipeline: RoadPulsePipeline): Router {
  const router = Router();
  const db = pipeline.db;

  // --- SYSTEM & HEALTH ---
  router.get('/system/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'roadpulse-ai-backend',
      timestamp_utc: new Date().toISOString(),
      stream: pipeline.getStreamStatus(),
    });
  });

  router.get('/system/stream-status', requireAuth, (_req, res) => {
    res.json(pipeline.getStreamStatus());
  });

  router.post(
    '/system/mode',
    requireAuth,
    requireRole('SUPER_ADMIN', 'FLEET_MANAGER'),
    (req: AuthenticatedRequest, res) => {
      const mode = req.body?.mode;
      if (mode !== 'simulation' && mode !== 'condense') {
        res.status(400).json({ error: 'Invalid mode. Must be simulation or condense.' });
        return;
      }
      pipeline.switchMode(mode);
      db.addAuditLog(req.user!.id, req.user!.email, 'SWITCH_DATA_MODE', 'system', mode, { mode });
      res.json(pipeline.getStreamStatus());
    }
  );

  router.post('/condense/ingest', (req: AuthenticatedRequest, res, next) => {
    const webhookSecret = config.condense.webhookSecret;
    const authHeader = req.headers.authorization ?? '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerSecret = typeof req.headers['x-condense-secret'] === 'string' ? req.headers['x-condense-secret'] : '';

    if (webhookSecret && (bearer === webhookSecret || headerSecret === webhookSecret)) {
      next();
      return;
    }
    requireAuth(req, res, () => requireRole('SUPER_ADMIN')(req, res, next));
  }, (req, res) => {
    if (pipeline.getMode() !== 'condense') {
      pipeline.switchMode('condense');
    }
    const items = Array.isArray(req.body) ? req.body : [req.body ?? {}];
    const results = items.map((rawItem: Record<string, unknown>) => {
      const normalized = {
        ...rawItem,
        event_id: rawItem.event_id ?? `CND_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp_utc: rawItem.timestamp_utc ?? rawItem.event_start_utc ?? new Date().toISOString(),
        vehicle_id: rawItem.vehicle_id ?? rawItem.asset_id,
        latitude: rawItem.latitude ?? rawItem.lat,
        longitude: rawItem.longitude ?? rawItem.lon,
        brake_position_percent: rawItem.brake_position_percent ?? rawItem.brake_pedal_position_pct,
        yaw_rate_dps: rawItem.yaw_rate_dps ?? rawItem.yaw_rate_deg_per_sec,
      };
      return pipeline.condense.ingestExternalMessage(normalized as Partial<TelemetryPacket>);
    });
    const acceptedCount = results.filter((r) => r.accepted).length;
    res.status(acceptedCount > 0 ? 202 : 400).json({
      accepted: acceptedCount > 0,
      accepted_count: acceptedCount,
      total: results.length,
      results,
    });
  });

  router.get('/road-segments', requireAuth, (_req, res) => {
    res.json(ROAD_SEGMENTS);
  });

  // --- AUTHENTICATION ---
  router.post('/auth/login', loginRateLimiter, (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }
    const userRow = db.db
      .prepare(`SELECT id, email, name, password_hash, role, active FROM users WHERE email = ?`)
      .get(email.trim().toLowerCase()) as
      | { id: string; email: string; name: string; password_hash: string; role: UserRole; active: number }
      | undefined;

    if (!userRow || !userRow.active || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid credentials or inactive account' });
      return;
    }

    const now = new Date().toISOString();
    db.db.prepare(`UPDATE users SET last_login_utc = ? WHERE id = ?`).run(now, userRow.id);
    db.addAuditLog(userRow.id, userRow.email, 'USER_LOGIN', 'user', userRow.id, { role: userRow.role });

    const user = { id: userRow.id, email: userRow.email, name: userRow.name, role: userRow.role };
    const token = signToken(user);
    res.json({ token, user });
  });

  router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    db.addAuditLog(req.user!.id, req.user!.email, 'USER_LOGOUT', 'user', req.user!.id, {});
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // --- VEHICLES ---
  router.get('/vehicles', requireAuth, (req, res) => {
    const fleet = typeof req.query.fleet === 'string' ? req.query.fleet : null;
    const risk = typeof req.query.risk === 'string' ? req.query.risk : null;
    const search = typeof req.query.q === 'string' ? req.query.q.toLowerCase() : null;
    let list = pipeline.getVehicles();
    if (fleet) list = list.filter((v) => v.fleet_id === fleet);
    if (risk) list = list.filter((v) => v.risk_state === risk);
    if (search) {
      list = list.filter(
        (v) =>
          v.vehicle_id.toLowerCase().includes(search) ||
          (v.driver_name ?? '').toLowerCase().includes(search) ||
          (v.road_segment_id ?? '').toLowerCase().includes(search)
      );
    }
    res.json(list);
  });

  router.get('/vehicles/:id', requireAuth, (req, res) => {
    const v = pipeline.getVehicles().find((item) => item.vehicle_id === req.params.id);
    if (!v) {
      res.status(404).json({ error: 'Vehicle not found' });
      return;
    }
    res.json(v);
  });

  router.get('/vehicles/:id/events', requireAuth, (req, res) => {
    const events = pipeline.getEvents().filter((e) => e.vehicle_id === req.params.id);
    res.json(events);
  });

  // --- DRIVERS ---
  router.get('/drivers', requireAuth, (_req, res) => {
    const rows = db.db.prepare(`SELECT * FROM drivers ORDER BY driver_id`).all() as Array<{
      driver_id: string;
      name: string;
      fleet_id: string;
      license_category: string;
      baseline_harsh_braking_per_hr: number;
      baseline_speed_std_kmh: number;
      safety_index: number;
      driving_hours: number;
      updated_at_utc: string;
    }>;
    const events = pipeline.getEvents();
    const enriched = rows.map((d) => {
      const dEvents = events.filter((e) => e.driver_id === d.driver_id);
      const score = pipeline.driverEngine.computeDriverScore(
        d.driver_id,
        dEvents,
        d.baseline_harsh_braking_per_hr,
        30
      );
      return { ...d, ...score };
    });
    res.json(enriched);
  });

  router.get('/drivers/:id', requireAuth, (req, res) => {
    const row = db.db.prepare(`SELECT * FROM drivers WHERE driver_id = ?`).get(String(req.params.id)) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Driver not found' });
      return;
    }
    res.json(row);
  });

  router.get('/drivers/:id/score', requireAuth, (req, res) => {
    const row = db.db
      .prepare(`SELECT * FROM drivers WHERE driver_id = ?`)
      .get(String(req.params.id)) as { driver_id: string; baseline_harsh_braking_per_hr: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Driver not found' });
      return;
    }
    const dEvents = pipeline.getEvents().filter((e) => e.driver_id === row.driver_id);
    res.json(
      pipeline.driverEngine.computeDriverScore(row.driver_id, dEvents, row.baseline_harsh_braking_per_hr, 30)
    );
  });

  // --- TELEMETRY ---
  router.get('/telemetry/latest', requireAuth, (_req, res) => {
    const rows = db.db
      .prepare(`SELECT * FROM telemetry_records ORDER BY timestamp_utc DESC LIMIT 50`)
      .all();
    res.json(rows);
  });

  router.get('/telemetry/history', requireAuth, (req, res) => {
    const vehicleId = typeof req.query.vehicle_id === 'string' ? req.query.vehicle_id : null;
    const limit = Math.min(500, Number(req.query.limit ?? 120));
    const rows = vehicleId
      ? db.db
          .prepare(`SELECT * FROM telemetry_records WHERE vehicle_id = ? ORDER BY timestamp_utc DESC LIMIT ?`)
          .all(vehicleId, limit)
      : db.db.prepare(`SELECT * FROM telemetry_records ORDER BY timestamp_utc DESC LIMIT ?`).all(limit);
    res.json(rows);
  });

  // --- DRIVER EVENTS ---
  router.get('/events', requireAuth, (req, res) => {
    const severity = typeof req.query.severity === 'string' ? req.query.severity : null;
    const type = typeof req.query.type === 'string' ? req.query.type : null;
    let list = pipeline.getEvents();
    if (severity) list = list.filter((e) => e.severity === severity);
    if (type) list = list.filter((e) => e.event_type === type);
    res.json(list);
  });

  router.get('/events/:id', requireAuth, (req, res) => {
    const evt = pipeline.getEvents().find((e) => e.event_id === req.params.id);
    if (!evt) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    res.json(evt);
  });

  // --- COLLECTIVE RISK EPISODES & RISK HORIZON ---
  router.get('/risk/episodes', requireAuth, (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : null;
    let list = pipeline.collectiveEngine.getEpisodes();
    if (status) list = list.filter((ep) => ep.status === status);
    res.json(list);
  });

  router.get('/risk/episodes/:id', requireAuth, (req, res) => {
    const ep = pipeline.collectiveEngine.getEpisode(String(req.params.id));
    if (!ep) {
      res.status(404).json({ error: 'Episode not found' });
      return;
    }
    const events = pipeline.getEvents().filter((e) => ep.contributing_event_ids.includes(e.event_id));
    const advisories = pipeline.relayEngine.getAdvisories().filter((a) => a.episode_id === ep.episode_id);
    const responses = pipeline.relayEngine.getResponses().filter((r) => r.episode_id === ep.episode_id);
    const degradedCount = events.filter((e) => e.data_quality_status !== 'VALID').length;
    res.json({
      episode: ep,
      events,
      advisories,
      responses,
      data_quality: {
        total_contributing_events: events.length,
        degraded_or_flagged_events: degradedCount,
        limitation:
          'Correlated telemetry does not confirm a physical road defect, collision, or causal accident prevention.',
      },
    });
  });

  router.patch(
    '/risk/episodes/:id',
    requireAuth,
    requireRole('SUPER_ADMIN', 'FLEET_MANAGER', 'SAFETY_ANALYST'),
    (req: AuthenticatedRequest, res) => {
      const { status, note } = req.body ?? {};
      const updated = pipeline.collectiveEngine.updateEpisodeStatus(String(req.params.id), { status, note });
      if (!updated) {
        res.status(404).json({ error: 'Episode not found' });
        return;
      }
      db.upsertRiskEpisode(updated);
      db.addAuditLog(req.user!.id, req.user!.email, 'UPDATE_EPISODE', 'risk_episode', updated.episode_id, {
        status,
        note,
      });
      if (updated.status === 'RESOLVED') {
        pipeline.ws?.broadcast('risk.episode.resolved', updated);
      } else {
        pipeline.ws?.broadcast('risk.episode.updated', updated);
      }
      res.json(updated);
    }
  );

  router.get('/risk/horizon', requireAuth, (_req, res) => {
    res.json({
      segments: pipeline.getHorizonStatus(),
      hotspots: pipeline.horizonEngine.discoverHotspots(
        pipeline.getEvents(),
        pipeline.collectiveEngine.getEpisodes()
      ),
    });
  });

  // --- SAFETY RELAY & RESPONSE MONITORING ---
  router.get('/advisories', requireAuth, (_req, res) => {
    res.json(pipeline.relayEngine.getAdvisories());
  });

  router.get('/advisories/responses', requireAuth, (_req, res) => {
    res.json(pipeline.relayEngine.getResponses());
  });

  router.get('/advisories/:id', requireAuth, (req, res) => {
    const adv = pipeline.relayEngine.getAdvisories().find((a) => a.advisory_id === req.params.id);
    if (!adv) {
      res.status(404).json({ error: 'Advisory not found' });
      return;
    }
    res.json(adv);
  });

  router.post(
    '/advisories/:id/ack',
    requireAuth,
    requireRole('SUPER_ADMIN', 'FLEET_MANAGER', 'SAFETY_ANALYST'),
    (req: AuthenticatedRequest, res) => {
      const adv = pipeline.relayEngine.acknowledgeAdvisory(String(req.params.id));
      if (!adv) {
        res.status(404).json({ error: 'Advisory not found' });
        return;
      }
      db.upsertAdvisory(adv);
      db.addAuditLog(req.user!.id, req.user!.email, 'ACK_ADVISORY', 'advisory', adv.advisory_id, {});
      res.json(adv);
    }
  );

  // --- ANALYTICS & REPORTS ---
  router.get('/analytics/fleet', requireAuth, (_req, res) => {
    const vehicles = pipeline.getVehicles();
    const events = pipeline.getEvents();
    const episodes = pipeline.collectiveEngine.getEpisodes();
    const advisories = pipeline.relayEngine.getAdvisories();
    const responses = pipeline.relayEngine.getResponses();

    const avgQuality =
      vehicles.length > 0
        ? Math.round((vehicles.reduce((s, v) => s + v.data_quality_score, 0) / vehicles.length) * 10) / 10
        : 100;

    const severityDist = {
      NORMAL: events.filter((e) => e.severity === 'NORMAL').length,
      WATCH: events.filter((e) => e.severity === 'WATCH').length,
      ELEVATED: events.filter((e) => e.severity === 'ELEVATED').length,
      HIGH: events.filter((e) => e.severity === 'HIGH').length,
    };

    const eventTypeDist: Record<string, number> = {};
    for (const e of events) {
      eventTypeDist[e.event_type] = (eventTypeDist[e.event_type] ?? 0) + 1;
    }

    const speedReducedCount = responses.filter((r) => (r.speed_delta_kmh ?? 0) <= -3).length;

    res.json({
      total_vehicles: vehicles.length,
      active_vehicles: vehicles.filter((v) => !v.stale).length,
      high_risk_vehicles: vehicles.filter((v) => v.risk_state === 'HIGH' || v.risk_state === 'ELEVATED').length,
      active_episodes: episodes.filter((e) => e.status === 'OPEN' || e.status === 'INVESTIGATING').length,
      total_episodes: episodes.length,
      total_events: events.length,
      advisories_issued: advisories.length,
      advisory_speed_reduction_count: speedReducedCount,
      avg_telemetry_quality: avgQuality,
      severity_distribution: severityDist,
      event_type_distribution: eventTypeDist,
      hotspots: pipeline.horizonEngine.discoverHotspots(events, episodes),
    });
  });

  router.get('/analytics/export/csv', requireAuth, (_req, res) => {
    const episodes = pipeline.collectiveEngine.getEpisodes();
    const header = 'episode_id,road_segment_id,severity,status,supporting_vehicles,supporting_events,start_time_utc,last_updated_utc,is_simulated\n';
    const rows = episodes
      .map(
        (e) =>
          `${e.episode_id},${e.road_segment_id},${e.severity},${e.status},${e.supporting_vehicle_count},${e.supporting_event_count},${e.start_time_utc},${e.last_updated_utc},${e.is_simulated}`
      )
      .join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="roadpulse-episodes-report.csv"');
    res.send(header + rows);
  });

  // --- TRIPS & HEATMAP ---
  router.get('/trips', requireAuth, (_req, res) => {
    const vehicles = pipeline.getVehicles();
    const events = pipeline.getEvents();
    const tripList = vehicles.map((v) => {
      const tEvents = events.filter((e) => e.vehicle_id === v.vehicle_id);
      return {
        trip_id: v.trip_id ?? `TRIP_${v.vehicle_id}`,
        vehicle_id: v.vehicle_id,
        driver_id: v.driver_id,
        driver_name: v.driver_name,
        road_segment_id: v.road_segment_id,
        current_speed_kmh: v.speed_kmh,
        event_count: tEvents.length,
        high_severity_count: tEvents.filter((e) => e.severity === 'HIGH').length,
        seatbelt_fastened: v.seatbelt_fastened,
        status: v.stale ? 'IDLE' : 'ACTIVE',
      };
    });
    res.json(tripList);
  });

  router.get('/trips/:id/report', requireAuth, (req, res) => {
    const tripId = String(req.params.id);
    const v = pipeline.getVehicles().find((item) => item.trip_id === tripId);
    const events = pipeline.getEvents().filter((e) => e.trip_id === tripId || (v && e.vehicle_id === v.vehicle_id));
    res.json({
      trip_id: tripId,
      vehicle: v ?? null,
      total_events: events.length,
      events,
      generated_at_utc: new Date().toISOString(),
    });
  });

  router.get('/analytics/heatmap', requireAuth, (_req, res) => {
    const events = pipeline.getEvents();
    const points = events.map((e) => ({
      lat: e.latitude,
      lon: e.longitude,
      weight: e.severity === 'HIGH' ? 1.0 : e.severity === 'ELEVATED' ? 0.7 : 0.4,
      road_segment_id: e.road_segment_id,
      event_type: e.event_type,
    }));
    res.json({ points, count: points.length });
  });

  // --- AI ASSISTANT & NATURAL LANGUAGE SAFETY QUERY ---
  router.post('/ai/query', requireAuth, async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question : '';
    if (!question.trim()) {
      res.status(400).json({ error: 'Question is required' });
      return;
    }
    const driverRows = db.db.prepare(`SELECT driver_id, baseline_harsh_braking_per_hr FROM drivers`).all() as Array<{
      driver_id: string;
      baseline_harsh_braking_per_hr: number;
    }>;
    const events = pipeline.getEvents();
    const driverScores = driverRows.map((d) =>
      pipeline.driverEngine.computeDriverScore(
        d.driver_id,
        events.filter((e) => e.driver_id === d.driver_id),
        d.baseline_harsh_braking_per_hr,
        30
      )
    );
    const result = await answerSafetyQuery(question, {
      episodes: pipeline.collectiveEngine.getEpisodes(),
      events,
      advisories: pipeline.relayEngine.getAdvisories(),
      responses: pipeline.relayEngine.getResponses(),
      vehicles: pipeline.getVehicles(),
      driverScores,
    });
    res.json(result);
  });

  // --- SIMULATION LAB ---
  router.get('/simulation/scenarios', requireAuth, (_req, res) => {
    const rows = db.db.prepare(`SELECT * FROM simulation_scenarios`).all();
    res.json(rows);
  });

  router.post(
    '/simulation/start',
    requireAuth,
    requireRole('SUPER_ADMIN', 'FLEET_MANAGER'),
    (req: AuthenticatedRequest, res) => {
      const { scenario, seed, playbackSpeed, vehicleCount } = req.body ?? {};
      pipeline.startSimulation({
        scenario: scenario as ScenarioId,
        seed: seed ? Number(seed) : undefined,
        playbackSpeed: playbackSpeed ? Number(playbackSpeed) : undefined,
        vehicleCount: vehicleCount ? Number(vehicleCount) : undefined,
      });
      db.addAuditLog(req.user!.id, req.user!.email, 'START_SIMULATION', 'simulation', scenario ?? 'default', {
        scenario,
        seed,
        playbackSpeed,
        vehicleCount,
      });
      res.json(pipeline.getStreamStatus());
    }
  );

  router.post(
    '/simulation/pause',
    requireAuth,
    requireRole('SUPER_ADMIN', 'FLEET_MANAGER'),
    (_req, res) => {
      pipeline.simulator.pause();
      res.json(pipeline.getStreamStatus());
    }
  );

  router.post(
    '/simulation/resume',
    requireAuth,
    requireRole('SUPER_ADMIN', 'FLEET_MANAGER'),
    (_req, res) => {
      pipeline.simulator.resume();
      res.json(pipeline.getStreamStatus());
    }
  );

  router.post(
    '/simulation/stop',
    requireAuth,
    requireRole('SUPER_ADMIN', 'FLEET_MANAGER'),
    (_req, res) => {
      pipeline.simulator.stop();
      res.json(pipeline.getStreamStatus());
    }
  );

  router.post(
    '/simulation/reset',
    requireAuth,
    requireRole('SUPER_ADMIN', 'FLEET_MANAGER'),
    (req: AuthenticatedRequest, res) => {
      pipeline.resetAll();
      db.addAuditLog(req.user!.id, req.user!.email, 'RESET_SIMULATION', 'simulation', 'all', {});
      res.json(pipeline.getStreamStatus());
    }
  );

  // --- NOTIFICATIONS, SETTINGS, USERS, AUDIT ---
  router.get('/notifications', requireAuth, (_req, res) => {
    const rows = db.db.prepare(`SELECT * FROM notifications ORDER BY created_at_utc DESC LIMIT 50`).all();
    res.json(rows);
  });

  router.post('/notifications/:id/read', requireAuth, (req, res) => {
    db.db.prepare(`UPDATE notifications SET read = 1 WHERE id = ?`).run(String(req.params.id));
    res.json({ ok: true });
  });

  router.get('/settings', requireAuth, (_req, res) => {
    res.json({ thresholds: pipeline.getThresholds(), stream: pipeline.getStreamStatus() });
  });

  router.patch(
    '/settings/thresholds',
    requireAuth,
    requireRole('SUPER_ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const updated = pipeline.updateThresholds(req.body ?? {});
      db.addAuditLog(req.user!.id, req.user!.email, 'UPDATE_THRESHOLDS', 'settings', 'risk_thresholds', updated);
      res.json({ thresholds: updated });
    }
  );

  router.get('/users', requireAuth, requireRole('SUPER_ADMIN'), (_req, res) => {
    const rows = db.db
      .prepare(`SELECT id, email, name, role, active, last_login_utc, created_at_utc FROM users ORDER BY created_at_utc`)
      .all();
    res.json(rows);
  });

  router.post('/users', requireAuth, requireRole('SUPER_ADMIN'), (req: AuthenticatedRequest, res) => {
    const { email, name, password, role } = req.body ?? {};
    if (!email || !name || !password || !role) {
      res.status(400).json({ error: 'email, name, password, and role are required' });
      return;
    }
    const id = `USR_${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const now = new Date().toISOString();
    try {
      db.db
        .prepare(
          `INSERT INTO users (id, email, name, password_hash, role, active, created_at_utc) VALUES (?, ?, ?, ?, ?, 1, ?)`
        )
        .run(id, String(email).toLowerCase(), String(name), hashPassword(String(password)), String(role), now);
      db.addAuditLog(req.user!.id, req.user!.email, 'CREATE_USER', 'user', id, { email, role });
      res.status(201).json({ id, email, name, role, active: 1, created_at_utc: now });
    } catch {
      res.status(409).json({ error: 'User with this email already exists' });
    }
  });

  router.patch('/users/:id', requireAuth, requireRole('SUPER_ADMIN'), (req: AuthenticatedRequest, res) => {
    const { role, active, name } = req.body ?? {};
    const userId = String(req.params.id);
    const existing = db.db.prepare(`SELECT id FROM users WHERE id = ?`).get(userId);
    if (!existing) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (role !== undefined) db.db.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(role, userId);
    if (active !== undefined) db.db.prepare(`UPDATE users SET active = ? WHERE id = ?`).run(active ? 1 : 0, userId);
    if (name !== undefined) db.db.prepare(`UPDATE users SET name = ? WHERE id = ?`).run(name, userId);
    db.addAuditLog(req.user!.id, req.user!.email, 'UPDATE_USER', 'user', userId, { role, active, name });
    res.json({ ok: true });
  });

  router.get('/audit-logs', requireAuth, requireRole('SUPER_ADMIN', 'SAFETY_ANALYST'), (_req, res) => {
    const rows = db.db.prepare(`SELECT * FROM audit_logs ORDER BY created_at_utc DESC LIMIT 100`).all();
    res.json(rows);
  });

  return router;
}
