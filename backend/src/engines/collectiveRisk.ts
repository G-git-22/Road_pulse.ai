import crypto from 'node:crypto';
import type { RiskThresholds } from '../config.ts';
import type {
  DriverEvent,
  RiskEpisode,
  RiskSeverity,
} from '../../../shared/contracts.ts';

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toSpatialCell(lat: number, lon: number): string {
  // ~1.1km grid cell
  return `CELL_${lat.toFixed(2)}_${lon.toFixed(2)}`;
}

export class CollectiveRiskEngine {
  private buffer: DriverEvent[] = [];
  private episodes = new Map<string, RiskEpisode>();

  public loadEpisodes(existing: RiskEpisode[]): void {
    this.episodes.clear();
    for (const ep of existing) {
      this.episodes.set(ep.episode_id, ep);
    }
  }

  public getEpisodes(): RiskEpisode[] {
    return Array.from(this.episodes.values()).sort(
      (a, b) => Date.parse(b.last_updated_utc) - Date.parse(a.last_updated_utc)
    );
  }

  public getEpisode(id: string): RiskEpisode | undefined {
    return this.episodes.get(id);
  }

  public ingestEvent(
    evt: DriverEvent,
    thresholds: RiskThresholds
  ): { episode: RiskEpisode | null; action: 'created' | 'updated' | 'none' } {
    // Only correlate valid/degraded road-relevant events (never ANOMALY_SUSPECTED or driver-internal attention/seatbelt flags)
    if (
      evt.data_quality_status === 'ANOMALY_SUSPECTED' ||
      evt.event_type === 'ATTENTION_INDICATOR' ||
      evt.event_type === 'SEATBELT_UNFASTENED'
    ) {
      return { episode: null, action: 'none' };
    }

    const evtMs = Date.parse(evt.timestamp_utc);
    // Prune rolling window
    this.buffer = this.buffer.filter(
      (e) => evtMs - Date.parse(e.timestamp_utc) <= thresholds.collectiveWindowMs
    );
    this.buffer.push(evt);

    const segmentId = evt.road_segment_id ?? toSpatialCell(evt.latitude, evt.longitude);

    // Correlate events on same road segment AND within spatial proximity threshold
    const correlated = this.buffer.filter((e) => {
      const eSeg = e.road_segment_id ?? toSpatialCell(e.latitude, e.longitude);
      if (eSeg !== segmentId) return false;
      const distKm = haversineKm(e.latitude, e.longitude, evt.latitude, evt.longitude);
      return distKm <= thresholds.collectiveMaxDistanceKm;
    });

    const distinctVehicles = Array.from(new Set(correlated.map((e) => e.vehicle_id)));
    if (distinctVehicles.length < thresholds.collectiveMinVehicles) {
      return { episode: null, action: 'none' };
    }

    // Check if an active episode already exists for this road segment & spatial vicinity
    let existing: RiskEpisode | undefined;
    for (const ep of this.episodes.values()) {
      if (
        (ep.status === 'OPEN' || ep.status === 'INVESTIGATING') &&
        ep.road_segment_id === segmentId &&
        haversineKm(ep.centroid_lat, ep.centroid_lon, evt.latitude, evt.longitude) <= thresholds.collectiveMaxDistanceKm
      ) {
        existing = ep;
        break;
      }
    }

    const eventIds = Array.from(new Set(correlated.map((e) => e.event_id)));
    const eventTypes = Array.from(new Set(correlated.map((e) => e.event_type)));
    const avgLat = correlated.reduce((s, e) => s + e.latitude, 0) / correlated.length;
    const avgLon = correlated.reduce((s, e) => s + e.longitude, 0) / correlated.length;

    const highCount = correlated.filter((e) => e.severity === 'HIGH').length;
    let severity: RiskSeverity = 'WATCH';
    if (distinctVehicles.length >= 3 || highCount >= 2) {
      severity = 'HIGH';
    } else if (distinctVehicles.length >= 2) {
      severity = 'ELEVATED';
    }

    const evidenceSummary = `${distinctVehicles.length} independent vehicles (${distinctVehicles.join(', ')}) reported ${correlated.length} correlated risk events on ${segmentId} within ${Math.round(thresholds.collectiveWindowMs / 60000)} min.`;
    const aiExplanation = `${distinctVehicles.length} distinct vehicles recorded ${eventTypes.join(', ')} events on ${segmentId} within the active observation window. Based on multi-vehicle spatial and temporal correlation, this segment is marked ${severity} for preventive monitoring. Note: correlated telemetry does not confirm a road defect or collision.`;

    if (existing) {
      const mergedVehicles = Array.from(new Set([...existing.supporting_vehicles, ...distinctVehicles]));
      const mergedEvents = Array.from(new Set([...existing.contributing_event_ids, ...eventIds]));
      const mergedTypes = Array.from(new Set([...existing.event_types, ...eventTypes]));
      const updated: RiskEpisode = {
        ...existing,
        centroid_lat: Number(avgLat.toFixed(6)),
        centroid_lon: Number(avgLon.toFixed(6)),
        last_updated_utc: evt.timestamp_utc,
        supporting_vehicle_count: mergedVehicles.length,
        supporting_vehicles: mergedVehicles,
        supporting_event_count: mergedEvents.length,
        contributing_event_ids: mergedEvents,
        event_types: mergedTypes,
        severity: severity === 'HIGH' || existing.severity === 'HIGH' ? 'HIGH' : severity,
        evidence_summary: `${mergedVehicles.length} independent vehicles (${mergedVehicles.join(', ')}) reported ${mergedEvents.length} correlated events on ${segmentId}.`,
        ai_explanation: aiExplanation,
      };
      this.episodes.set(updated.episode_id, updated);
      return { episode: updated, action: 'updated' };
    }

    const created: RiskEpisode = {
      episode_id: `EP_${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      road_segment_id: segmentId,
      spatial_cell: toSpatialCell(avgLat, avgLon),
      centroid_lat: Number(avgLat.toFixed(6)),
      centroid_lon: Number(avgLon.toFixed(6)),
      start_time_utc: correlated[0].timestamp_utc,
      last_updated_utc: evt.timestamp_utc,
      resolved_time_utc: null,
      supporting_vehicle_count: distinctVehicles.length,
      supporting_vehicles: distinctVehicles,
      supporting_event_count: eventIds.length,
      contributing_event_ids: eventIds,
      event_types: eventTypes,
      severity,
      status: 'OPEN',
      trend_state: 'EMERGING',
      trend_score: Math.min(95, 40 + distinctVehicles.length * 18 + highCount * 10),
      evidence_summary: evidenceSummary,
      ai_explanation: aiExplanation,
      notes: [],
      is_simulated: evt.is_simulated,
    };
    this.episodes.set(created.episode_id, created);
    return { episode: created, action: 'created' };
  }

  public expireStaleEpisodes(nowMs: number, thresholds: RiskThresholds): RiskEpisode[] {
    const expired: RiskEpisode[] = [];
    for (const ep of this.episodes.values()) {
      if (ep.status === 'OPEN' && nowMs - Date.parse(ep.last_updated_utc) >= thresholds.episodeExpirationMs) {
        const updated: RiskEpisode = {
          ...ep,
          status: 'RESOLVED',
          trend_state: 'RESOLVED',
          trend_score: 0,
          resolved_time_utc: new Date(nowMs).toISOString(),
          evidence_summary: `${ep.evidence_summary} No new correlated risk events observed within expiration window; episode resolved.`,
        };
        this.episodes.set(ep.episode_id, updated);
        expired.push(updated);
      }
    }
    return expired;
  }

  public updateEpisodeStatus(
    episodeId: string,
    updates: { status?: RiskEpisode['status']; note?: string }
  ): RiskEpisode | null {
    const ep = this.episodes.get(episodeId);
    if (!ep) return null;
    const now = new Date().toISOString();
    const notes = updates.note ? [...ep.notes, `[${now}] ${updates.note}`] : ep.notes;
    const status = updates.status ?? ep.status;
    const updated: RiskEpisode = {
      ...ep,
      status,
      trend_state: status === 'RESOLVED' ? 'RESOLVED' : ep.trend_state,
      resolved_time_utc: status === 'RESOLVED' ? now : status === 'OPEN' ? null : ep.resolved_time_utc,
      notes,
    };
    this.episodes.set(episodeId, updated);
    return updated;
  }

  public reset(): void {
    this.buffer = [];
    this.episodes.clear();
  }
}
