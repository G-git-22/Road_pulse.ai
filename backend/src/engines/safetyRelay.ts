import crypto from 'node:crypto';
import { haversineKm } from './collectiveRisk.ts';
import type { RiskThresholds } from '../config.ts';
import type {
  AdvisoryResponse,
  RiskEpisode,
  SafetyAdvisory,
  VehicleState,
} from '../../../shared/contracts.ts';

const UPSTREAM_SEGMENT_MAP: Record<string, string[]> = {
  SEG_102: ['SEG_101'],
  SEG_103: ['SEG_102', 'SEG_101'],
  SEG_104: ['SEG_103'],
  SEG_101: [],
  SEG_201: [],
};

export class SafetyRelayEngine {
  private issuedKeySet = new Set<string>(); // `${episode_id}:${vehicle_id}`
  private advisories: SafetyAdvisory[] = [];
  private responses = new Map<string, AdvisoryResponse>();

  public getAdvisories(): SafetyAdvisory[] {
    return [...this.advisories].sort(
      (a, b) => Date.parse(b.issued_at_utc) - Date.parse(a.issued_at_utc)
    );
  }

  public getResponses(): AdvisoryResponse[] {
    return Array.from(this.responses.values()).sort(
      (a, b) => Date.parse(b.observation_updated_utc) - Date.parse(a.observation_updated_utc)
    );
  }

  public evaluateApproachingVehicles(
    episodes: RiskEpisode[],
    vehicles: VehicleState[],
    thresholds: RiskThresholds
  ): { createdAdvisories: SafetyAdvisory[]; updatedResponses: AdvisoryResponse[] } {
    const createdAdvisories: SafetyAdvisory[] = [];
    const updatedResponses: AdvisoryResponse[] = [];
    const now = new Date().toISOString();

    const activeEpisodes = episodes.filter(
      (ep) => ep.status === 'OPEN' || ep.status === 'INVESTIGATING'
    );

    for (const ep of activeEpisodes) {
      const upstreamSegs = UPSTREAM_SEGMENT_MAP[ep.road_segment_id] ?? [];

      for (const v of vehicles) {
        if (v.stale) continue;
        // Do not warn vehicles that already triggered the episode on the same spot
        if (ep.supporting_vehicles.includes(v.vehicle_id)) continue;

        const key = `${ep.episode_id}:${v.vehicle_id}`;
        if (this.issuedKeySet.has(key)) continue;

        const distKm = haversineKm(v.latitude, v.longitude, ep.centroid_lat, ep.centroid_lon);
        const isUpstream = v.road_segment_id != null && upstreamSegs.includes(v.road_segment_id);
        const isApproaching =
          (isUpstream && distKm <= thresholds.advisoryLookaheadKm) ||
          (v.road_segment_id === ep.road_segment_id && v.progress_on_segment < 0.35 && distKm <= 0.8);

        if (!isApproaching) continue;

        const adv: SafetyAdvisory = {
          advisory_id: `ADV_${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          episode_id: ep.episode_id,
          target_vehicle_id: v.vehicle_id,
          road_segment_id: ep.road_segment_id,
          distance_m: Math.round(distKm * 1000),
          severity: ep.severity,
          title: 'ROAD SAFETY ADVISORY',
          message: `Potential ${ep.severity.toLowerCase()}-risk pattern detected ahead on ${ep.road_segment_id}. ${ep.supporting_vehicle_count} vehicles reported sudden braking/instability in this road segment.`,
          recommended_action: 'Reduce speed and increase following distance.',
          issued_at_utc: now,
          delivery_status: 'DELIVERED',
          acknowledged: false,
          acknowledged_at_utc: null,
          is_simulated: ep.is_simulated,
        };

        this.issuedKeySet.add(key);
        this.advisories.push(adv);
        createdAdvisories.push(adv);

        const resp: AdvisoryResponse = {
          response_id: `RSP_${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          advisory_id: adv.advisory_id,
          episode_id: ep.episode_id,
          vehicle_id: v.vehicle_id,
          speed_before_kmh: Number(v.speed_kmh.toFixed(1)),
          speed_after_kmh: null,
          speed_delta_kmh: null,
          harsh_braking_after: false,
          entered_risk_zone: false,
          observation_started_utc: now,
          observation_updated_utc: now,
          outcome_summary: 'Advisory delivered; monitoring subsequent vehicle speed and behaviour.',
          is_simulated: ep.is_simulated,
        };
        this.responses.set(adv.advisory_id, resp);
        updatedResponses.push(resp);
      }
    }

    // Update response monitoring for previously issued advisories
    for (const adv of this.advisories) {
      const resp = this.responses.get(adv.advisory_id);
      if (!resp) continue;
      const v = vehicles.find((item) => item.vehicle_id === adv.target_vehicle_id);
      if (!v) continue;

      const delta = Number((v.speed_kmh - resp.speed_before_kmh).toFixed(1));
      const enteredZone = v.road_segment_id === adv.road_segment_id;
      const harshAfter = (v.longitudinal_acceleration_mps2 ?? 0) <= -3.5;
      const reactionSec = Number(
        ((Date.parse(now) - Date.parse(adv.issued_at_utc)) / 1000).toFixed(1)
      );

      let summary = 'Monitoring post-advisory vehicle behaviour.';
      if (delta <= -3) {
        summary = `Vehicle speed decreased by ${Math.abs(delta).toFixed(1)} km/h after the advisory (observed ${reactionSec}s post-relay).`;
      } else if (delta >= 3) {
        summary = `Vehicle speed increased by ${delta.toFixed(1)} km/h after the advisory.`;
      } else {
        summary = `Vehicle maintained steady speed (${v.speed_kmh.toFixed(1)} km/h) following advisory.`;
      }

      const updated: AdvisoryResponse = {
        ...resp,
        speed_after_kmh: Number(v.speed_kmh.toFixed(1)),
        speed_delta_kmh: delta,
        harsh_braking_after: resp.harsh_braking_after || harshAfter,
        entered_risk_zone: resp.entered_risk_zone || enteredZone,
        observation_updated_utc: now,
        outcome_summary: summary,
      };
      this.responses.set(adv.advisory_id, updated);
      updatedResponses.push(updated);
    }

    return { createdAdvisories, updatedResponses };
  }

  public acknowledgeAdvisory(advisoryId: string): SafetyAdvisory | null {
    const adv = this.advisories.find((a) => a.advisory_id === advisoryId);
    if (!adv) return null;
    adv.acknowledged = true;
    adv.acknowledged_at_utc = new Date().toISOString();
    return adv;
  }

  public reset(): void {
    this.issuedKeySet.clear();
    this.advisories = [];
    this.responses.clear();
  }
}
