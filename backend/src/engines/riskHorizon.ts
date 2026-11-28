import { ROAD_SEGMENTS } from '../config.ts';
import type { DriverEvent, RiskEpisode, RiskTrendState } from '../../../shared/contracts.ts';

export interface HorizonSegmentStatus {
  road_segment_id: string;
  segment_name: string;
  corridor: string;
  trend_state: RiskTrendState;
  trend_score: number;
  label: string;
  recent_event_count: number;
  distinct_vehicle_count: number;
  active_episode_id: string | null;
  explanation: string;
  updated_at_utc: string;
}

export interface HotspotSummary {
  road_segment_id: string;
  segment_name: string;
  total_events: number;
  distinct_vehicles: number;
  episode_count: number;
  dominant_event_type: string;
  note: string;
}

export class RiskHorizonEngine {
  private prevScores = new Map<string, number>();

  public evaluate(events: DriverEvent[], episodes: RiskEpisode[], nowIso: string): HorizonSegmentStatus[] {
    const nowMs = Date.parse(nowIso);
    const recentWindowMs = 5 * 60 * 1000;

    return ROAD_SEGMENTS.map((seg) => {
      const segEvents = events.filter(
        (e) => e.road_segment_id === seg.id && nowMs - Date.parse(e.timestamp_utc) <= recentWindowMs
      );
      const distinctVehicles = new Set(segEvents.map((e) => e.vehicle_id)).size;
      const highSeverityCount = segEvents.filter((e) => e.severity === 'HIGH').length;
      const activeEp = episodes.find(
        (ep) => ep.road_segment_id === seg.id && (ep.status === 'OPEN' || ep.status === 'INVESTIGATING')
      );

      // Transparent deterministic trend score (0..100, NOT a collision probability)
      const rawScore = Math.min(
        100,
        segEvents.length * 14 + distinctVehicles * 18 + highSeverityCount * 12 + (activeEp ? 15 : 0)
      );
      const prev = this.prevScores.get(seg.id) ?? 0;
      this.prevScores.set(seg.id, rawScore);

      let trendState: RiskTrendState = 'STABLE';
      let explanation = 'Telemetry activity on this segment is within normal baseline parameters.';

      if (rawScore === 0 && prev > 15) {
        trendState = 'RESOLVED';
        explanation = 'Recent risk signals on this segment have subsided; status returned to normal monitoring.';
      } else if (rawScore > 0 && prev === 0) {
        trendState = 'EMERGING';
        explanation = `Emerging risk pattern detected: ${distinctVehicles} vehicle(s) generated ${segEvents.length} risk event(s) in the current observation window.`;
      } else if (rawScore - prev >= 10) {
        trendState = 'INCREASING';
        explanation = `Risk trend increased because ${distinctVehicles} independent vehicle(s) reported ${segEvents.length} recent event(s) on ${seg.id}.`;
      } else if (prev - rawScore >= 10 && rawScore > 0) {
        trendState = 'DECREASING';
        explanation = 'Event frequency on this segment is declining relative to the prior interval.';
      } else if (rawScore > 0) {
        trendState = 'STABLE';
        explanation = `Elevated activity remains steady with ${segEvents.length} event(s) across ${distinctVehicles} vehicle(s).`;
      }

      if (activeEp) {
        activeEp.trend_state = trendState;
        activeEp.trend_score = rawScore;
      }

      return {
        road_segment_id: seg.id,
        segment_name: seg.name,
        corridor: seg.corridor,
        trend_state: trendState,
        trend_score: rawScore,
        label: 'Prototype Risk Trend Index (not an accident probability)',
        recent_event_count: segEvents.length,
        distinct_vehicle_count: distinctVehicles,
        active_episode_id: activeEp?.episode_id ?? null,
        explanation,
        updated_at_utc: nowIso,
      };
    });
  }

  public discoverHotspots(events: DriverEvent[], episodes: RiskEpisode[]): HotspotSummary[] {
    return ROAD_SEGMENTS.map((seg) => {
      const segEvents = events.filter((e) => e.road_segment_id === seg.id);
      const segEpisodes = episodes.filter((ep) => ep.road_segment_id === seg.id);
      const distinctVehicles = new Set(segEvents.map((e) => e.vehicle_id)).size;
      const counts = new Map<string, number>();
      for (const e of segEvents) {
        counts.set(e.event_type, (counts.get(e.event_type) ?? 0) + 1);
      }
      let dominant = 'NONE';
      let maxC = 0;
      for (const [k, v] of counts.entries()) {
        if (v > maxC) {
          maxC = v;
          dominant = k;
        }
      }
      return {
        road_segment_id: seg.id,
        segment_name: seg.name,
        total_events: segEvents.length,
        distinct_vehicles: distinctVehicles,
        episode_count: segEpisodes.length,
        dominant_event_type: dominant,
        note: 'Statistical concentration of telemetry events; does not confirm physical road defect.',
      };
    }).sort((a, b) => b.total_events - a.total_events);
  }
}
