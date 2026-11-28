import { config, defaultThresholds, ROAD_SEGMENTS, type RiskThresholds } from './config.ts';
import type { RoadPulseDB } from './db/database.ts';
import { TelemetryValidator } from './ingestion/validator.ts';
import { CondenseAdapter } from './ingestion/condenseAdapter.ts';
import { TelemetrySimulator, type ScenarioId } from './simulator/simulator.ts';
import { DriverBehaviourEngine } from './engines/driverBehaviour.ts';
import { CollectiveRiskEngine } from './engines/collectiveRisk.ts';
import { RiskHorizonEngine, type HorizonSegmentStatus } from './engines/riskHorizon.ts';
import { SafetyRelayEngine } from './engines/safetyRelay.ts';
import { buildDeterministicEpisodeExplanation } from './engines/aiExplainer.ts';
import type { WSHub } from './ws/wsHub.ts';
import type {
  DataSourceMode,
  DriverEvent,
  StreamStatus,
  TelemetryPacket,
  VehicleState,
} from '../../shared/contracts.ts';

export class RoadPulsePipeline {
  public db: RoadPulseDB;
  public ws: WSHub | null;
  public validator = new TelemetryValidator();
  public condense = new CondenseAdapter();
  public simulator = new TelemetrySimulator();
  public driverEngine = new DriverBehaviourEngine();
  public collectiveEngine = new CollectiveRiskEngine();
  public horizonEngine = new RiskHorizonEngine();
  public relayEngine = new SafetyRelayEngine();

  private mode: DataSourceMode = config.initialDataSourceMode;
  private streamStatus: StreamStatus =
    config.initialDataSourceMode === 'simulation' ? 'SIMULATION CONNECTED' : 'CONDENSE DISCONNECTED';
  private vehicles = new Map<string, VehicleState>();
  private events: DriverEvent[] = [];
  private horizonStatus: HorizonSegmentStatus[] = [];
  private thresholds: RiskThresholds = { ...defaultThresholds };
  private expirationTimer: NodeJS.Timeout | null = null;

  constructor(db: RoadPulseDB, ws: WSHub | null = null) {
    this.db = db;
    this.ws = ws;
    this.loadSettings();
    this.seedInitialVehicles();
    this.horizonStatus = this.horizonEngine.evaluate([], [], new Date().toISOString());

    this.expirationTimer = setInterval(() => {
      const expired = this.collectiveEngine.expireStaleEpisodes(Date.now(), this.thresholds);
      for (const ep of expired) {
        this.db.upsertRiskEpisode(ep);
        this.ws?.broadcast('risk.episode.resolved', ep);
        const ntf = this.db.addNotification(
          'EPISODE_RESOLVED',
          'NORMAL',
          `Episode ${ep.episode_id} Resolved`,
          `Risk episode on ${ep.road_segment_id} resolved after expiration window.`,
          'episode',
          ep.episode_id
        );
        this.ws?.broadcast('notification.created', ntf);
      }
    }, 10_000);
  }

  private loadSettings(): void {
    const row = this.db.db
      .prepare(`SELECT value_json FROM system_settings WHERE key = 'risk_thresholds'`)
      .get() as { value_json?: string } | undefined;
    if (row?.value_json) {
      try {
        this.thresholds = { ...defaultThresholds, ...JSON.parse(row.value_json) };
      } catch {
        this.thresholds = { ...defaultThresholds };
      }
    }
  }

  private seedInitialVehicles(): void {
    const rows = this.db.db
      .prepare(
        `SELECT v.vehicle_id, v.driver_id, v.fleet_id, v.category, d.name as driver_name
         FROM vehicles v LEFT JOIN drivers d ON v.driver_id = d.driver_id`
      )
      .all() as Array<{
      vehicle_id: string;
      driver_id: string | null;
      fleet_id: string;
      category: string;
      driver_name: string | null;
    }>;

    const now = new Date().toISOString();
    rows.forEach((r, idx) => {
      const seg = ROAD_SEGMENTS[idx % ROAD_SEGMENTS.length];
      this.vehicles.set(r.vehicle_id, {
        vehicle_id: r.vehicle_id,
        driver_id: r.driver_id,
        driver_name: r.driver_name,
        trip_id: `TRIP_${9081 + idx}`,
        fleet_id: r.fleet_id,
        category: r.category,
        speed_kmh: 0,
        longitudinal_acceleration_mps2: 0,
        lateral_acceleration_mps2: 0,
        vertical_acceleration_mps2: 0,
        brake_position_percent: 0,
        brake_pressure_bar: 0,
        abs_active: false,
        traction_control_active: false,
        seatbelt_fastened: true,
        steering_angle_deg: 0,
        steering_rate_deg_per_sec: 0,
        yaw_rate_dps: 0,
        driver_monitoring: null,
        latitude: seg.startLat,
        longitude: seg.startLon,
        heading_deg: 55,
        road_segment_id: seg.id,
        progress_on_segment: 0.2,
        risk_state: 'NORMAL',
        last_timestamp_utc: now,
        source: this.mode,
        is_simulated: this.mode === 'simulation',
        data_quality_score: 100,
        quality_flags: [],
        stale: true,
      });
    });
  }

  public getThresholds(): RiskThresholds {
    return this.thresholds;
  }

  public updateThresholds(next: Partial<RiskThresholds>): RiskThresholds {
    this.thresholds = { ...this.thresholds, ...next };
    this.db.db
      .prepare(`INSERT OR REPLACE INTO system_settings (key, value_json, updated_at_utc) VALUES (?, ?, ?)`)
      .run('risk_thresholds', JSON.stringify(this.thresholds), new Date().toISOString());
    return this.thresholds;
  }

  public getMode(): DataSourceMode {
    return this.mode;
  }

  public getStreamStatus(): {
    mode: DataSourceMode;
    status: StreamStatus;
    simulation: ReturnType<TelemetrySimulator['getState']>;
    condense: ReturnType<CondenseAdapter['getInfo']>;
  } {
    return {
      mode: this.mode,
      status: this.streamStatus,
      simulation: this.simulator.getState(),
      condense: this.condense.getInfo(),
    };
  }

  public switchMode(nextMode: DataSourceMode): void {
    if (nextMode === this.mode) return;
    this.mode = nextMode;
    if (nextMode === 'simulation') {
      this.condense.stop();
      this.streamStatus = 'SIMULATION CONNECTED';
      this.ws?.broadcast('stream.status.changed', this.getStreamStatus());
    } else {
      this.simulator.stop();
      this.condense.start(
        (raw) => this.ingestRawTelemetry(raw),
        (status) => {
          this.streamStatus = status;
          this.ws?.broadcast('stream.status.changed', this.getStreamStatus());
        }
      );
      this.streamStatus = this.condense.getInfo().status;
      this.ws?.broadcast('stream.status.changed', this.getStreamStatus());
    }
  }

  public startSimulation(opts: {
    scenario?: ScenarioId;
    seed?: number;
    playbackSpeed?: number;
    vehicleCount?: number;
  }): void {
    this.mode = 'simulation';
    this.condense.stop();
    this.streamStatus = 'SIMULATION CONNECTED';
    this.simulator.start(opts, (pkt) => this.ingestRawTelemetry(pkt));
    this.ws?.broadcast('stream.status.changed', this.getStreamStatus());
  }

  public resetAll(): void {
    this.simulator.reset();
    this.validator.reset();
    this.driverEngine.reset();
    this.collectiveEngine.reset();
    this.relayEngine.reset();
    this.events = [];
    this.db.resetOperationalData();
    this.seedInitialVehicles();
    this.horizonStatus = this.horizonEngine.evaluate([], [], new Date().toISOString());
    this.ws?.broadcast('stream.status.changed', this.getStreamStatus());
  }

  public ingestRawTelemetry(raw: unknown): { accepted: boolean; reason?: string; qualityScore?: number } {
    const validation = this.validator.validate(raw);
    if (!validation.accepted || !validation.packet) {
      return { accepted: false, reason: validation.reason, qualityScore: validation.qualityScore };
    }

    const pkt: TelemetryPacket = validation.packet;
    this.ws?.broadcast('telemetry.received', {
      event_id: pkt.event_id,
      vehicle_id: pkt.vehicle_id,
      timestamp_utc: pkt.timestamp_utc,
      source: pkt.source,
    });

    // Persist telemetry
    this.db.insertTelemetry(pkt, validation.qualityScore);

    // Compute progress on segment for Safety Relay lookahead
    const seg = ROAD_SEGMENTS.find((s) => s.id === pkt.road_segment_id);
    let progress = 0.5;
    if (seg) {
      const totalSpan = Math.hypot(seg.endLat - seg.startLat, seg.endLon - seg.startLon) || 1;
      const curSpan = Math.hypot(pkt.latitude - seg.startLat, pkt.longitude - seg.startLon);
      progress = Math.max(0, Math.min(1, curSpan / totalSpan));
    }

    // Driver Behaviour Event Engine
    const { event, isUpdate } = this.driverEngine.processTelemetry(
      pkt,
      validation.qualityStatus,
      this.thresholds
    );

    if (event) {
      if (isUpdate) {
        const idx = this.events.findIndex((e) => e.event_id === event.event_id);
        if (idx >= 0) this.events[idx] = event;
      } else {
        this.events.unshift(event);
        if (this.events.length > 500) this.events.pop();
      }
      this.db.upsertDriverEvent(event);

      if (!isUpdate) {
        if (pkt.source === 'condense') {
          this.condense.recordTransformedEvent();
        }
        this.ws?.broadcast('driver.event.created', event);
        if (event.severity === 'HIGH') {
          const ntf = this.db.addNotification(
            'CRITICAL_EVENT',
            'HIGH',
            `${event.event_type.replace(/_/g, ' ')} — ${event.vehicle_id}`,
            event.explanation,
            'event',
            event.event_id
          );
          this.ws?.broadcast('notification.created', ntf);
        }

        // Collective Road-Risk Engine
        const col = this.collectiveEngine.ingestEvent(event, this.thresholds);
        if (col.episode) {
          col.episode.ai_explanation = buildDeterministicEpisodeExplanation(col.episode, this.events);
          this.db.upsertRiskEpisode(col.episode);
          if (col.action === 'created') {
            this.ws?.broadcast('risk.episode.created', col.episode);
            const ntf = this.db.addNotification(
              'NEW_EPISODE',
              col.episode.severity,
              `Collective Risk Episode on ${col.episode.road_segment_id}`,
              col.episode.evidence_summary,
              'episode',
              col.episode.episode_id
            );
            this.ws?.broadcast('notification.created', ntf);
          } else if (col.action === 'updated') {
            this.ws?.broadcast('risk.episode.updated', col.episode);
          }
        }
      }
    }

    // Update live vehicle state
    const existingV = this.vehicles.get(pkt.vehicle_id);
    const vehicleRisk = event
      ? event.severity
      : validation.qualityStatus === 'ANOMALY_SUSPECTED'
      ? 'WATCH'
      : 'NORMAL';

    const updatedVehicle: VehicleState = {
      vehicle_id: pkt.vehicle_id,
      driver_id: pkt.driver_id ?? existingV?.driver_id ?? null,
      driver_name: existingV?.driver_name ?? null,
      trip_id: pkt.trip_id ?? existingV?.trip_id ?? null,
      fleet_id: existingV?.fleet_id ?? 'FLT_ORR_LOGISTICS',
      category: existingV?.category ?? 'Heavy Freight Truck',
      speed_kmh: pkt.speed_kmh,
      longitudinal_acceleration_mps2: pkt.longitudinal_acceleration_mps2 ?? null,
      lateral_acceleration_mps2: pkt.lateral_acceleration_mps2 ?? null,
      vertical_acceleration_mps2: pkt.vertical_acceleration_mps2 ?? null,
      brake_position_percent: pkt.brake_position_percent ?? null,
      brake_pressure_bar: pkt.brake_pressure_bar ?? null,
      abs_active: Boolean(pkt.abs_active),
      traction_control_active: Boolean(pkt.traction_control_active),
      seatbelt_fastened: pkt.seatbelt_fastened ?? true,
      steering_angle_deg: pkt.steering_angle_deg ?? null,
      steering_rate_deg_per_sec: pkt.steering_rate_deg_per_sec ?? null,
      yaw_rate_dps: pkt.yaw_rate_dps ?? null,
      driver_monitoring: pkt.driver_monitoring ?? null,
      latitude: pkt.latitude,
      longitude: pkt.longitude,
      heading_deg: pkt.heading_deg ?? existingV?.heading_deg ?? 0,
      road_segment_id: pkt.road_segment_id ?? null,
      progress_on_segment: progress,
      risk_state: vehicleRisk,
      last_timestamp_utc: pkt.timestamp_utc,
      source: pkt.source,
      is_simulated: pkt.is_simulated,
      data_quality_score: validation.qualityScore,
      quality_flags: validation.flags,
      stale: false,
    };
    this.vehicles.set(pkt.vehicle_id, updatedVehicle);
    this.ws?.broadcast('vehicle.updated', updatedVehicle);

    // Risk Horizon evaluation
    const episodes = this.collectiveEngine.getEpisodes();
    this.horizonStatus = this.horizonEngine.evaluate(this.events, episodes, pkt.timestamp_utc);
    this.ws?.broadcast('risk.horizon.updated', this.horizonStatus);

    // Safety Relay evaluation & response monitoring
    const relay = this.relayEngine.evaluateApproachingVehicles(
      episodes,
      this.getVehicles(),
      this.thresholds
    );
    for (const adv of relay.createdAdvisories) {
      this.db.upsertAdvisory(adv);
      this.simulator.markAdvisoryReceived(adv.target_vehicle_id);
      this.ws?.broadcast('safety.advisory.created', adv);
      this.ws?.broadcast('safety.advisory.delivered', adv);
      const ntf = this.db.addNotification(
        'ADVISORY_ISSUED',
        adv.severity,
        `Safety Advisory -> ${adv.target_vehicle_id}`,
        adv.message,
        'advisory',
        adv.advisory_id
      );
      this.ws?.broadcast('notification.created', ntf);
    }
    for (const resp of relay.updatedResponses) {
      this.db.upsertAdvisoryResponse(resp);
      this.ws?.broadcast('advisory.response.updated', resp);
    }

    this.ws?.broadcast('telemetry.processed', {
      event_id: pkt.event_id,
      vehicle_id: pkt.vehicle_id,
      quality_score: validation.qualityScore,
    });

    return { accepted: true, qualityScore: validation.qualityScore };
  }

  public getVehicles(): VehicleState[] {
    const nowMs = Date.now();
    return Array.from(this.vehicles.values()).map((v) => ({
      ...v,
      stale:
        v.speed_kmh === 0 && v.last_timestamp_utc
          ? nowMs - Date.parse(v.last_timestamp_utc) > 15_000
          : nowMs - Date.parse(v.last_timestamp_utc) > 20_000,
    }));
  }

  public getEvents(): DriverEvent[] {
    return this.events;
  }

  public getHorizonStatus(): HorizonSegmentStatus[] {
    return this.horizonStatus;
  }

  public stop(): void {
    if (this.expirationTimer) clearInterval(this.expirationTimer);
    this.simulator.stop();
    this.condense.stop();
  }
}
