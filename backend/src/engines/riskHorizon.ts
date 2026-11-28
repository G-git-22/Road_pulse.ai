import { ROAD_SEGMENTS } from '../config.ts';
import type { DriverEvent, RiskEpisode, RiskTrendState } from '../../../shared/contracts.ts';

const DOWNSTREAM_MAP: Record<string, string[]> = {
  SEG_101: ['SEG_102'],
  SEG_102: ['SEG_103'],
  SEG_103: ['SEG_104'],
  SEG_104: [],
  SEG_201: [],
};

export interface HorizonSegmentStatus {
  road_segment_id: string;
  segment_name: string;
  corridor: string;
  trend_state: RiskTrendState;
  trend_score: number;
  projected_score_10m: number;
  persistence_minutes: number;
  propagation_risk: 'LOW' | 'MODERATE' | 'HIGH';
  spread_segments: string[];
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
  private scoreHistory = new Map<string, number[]>();

  public evaluate(events: DriverEvent[], episodes: RiskEpisode[], nowIso: string): HorizonSegmentStatus[] {
    const nowMs = Date.parse(nowIso);
    const recentWindowMs = 5 * 60 * 1000;

    // First pass: raw scores per segment
    const rawMap = new Map<string, number>();
    for (const seg of ROAD_SEGMENTS) {
      const segEvents = events.filter(
        (e) => e.road_segment_id === seg.id && nowMs - Date.parse(e.timestamp_utc) <= recentWindowMs
      );
      const distinctVehicles = new Set(segEvents.map((e) => e.vehicle_id)).size;
      const highSeverityCount = segEvents.filter((e) => e.severity === 'HIGH').length;
      const activeEp = episodes.find(
        (ep) => ep.road_segment_id === seg.id && (ep.status === 'OPEN' || ep.status === 'INVESTIGATING')
      );
      const rawScore = Math.min(
        100,
        segEvents.length * 14 + distinctVehicles * 18 + highSeverityCount * 12 + (activeEp ? 15 : 0)
      );
      rawMap.set(seg.id, rawScore);
    }

    return ROAD_SEGMENTS.map((seg) => {
      const segEvents = events.filter(
        (e) => e.road_segment_id === seg.id && nowMs - Date.parse(e.timestamp_utc) <= recentWindowMs
      );
      const distinctVehicles = new Set(segEvents.map((e) => e.vehicle_id)).size;
      const activeEp = episodes.find(
        (ep) => ep.road_segment_id === seg.id && (ep.status === 'OPEN' || ep.status === 'INVESTIGATING')
      );

      const rawScore = rawMap.get(seg.id) ?? 0;
      const prev = this.prevScores.get(seg.id) ?? 0;
      this.prevScores.set(seg.id, rawScore);

      const hist = this.scoreHistory.get(seg.id) ?? [];
      hist.push(rawScore);
      if (hist.length > 10) hist.shift();
      this.scoreHistory.set(seg.id, hist);

      // Transparent linear delta projection for next 10m
      const slope = hist.length >= 2 ? (hist[hist.length - 1] - hist[0]) / hist.length : 0;
      const projected = Math.max(0, Math.min(100, Math.round(rawScore + slope * 3)));

      // Persistence duration in minutes
      const persistenceMinutes = activeEp
        ? Math.max(0.1, Number(((nowMs - Date.parse(activeEp.start_time_utc)) / 60000).toFixed(1)))
        : 0;

      // Cross-segment risk spread & propagation intelligence
      const downstream = DOWNSTREAM_MAP[seg.id] ?? [];
      const spreadSegments = downstream.filter((d) => (rawMap.get(d) ?? 0) > 0 || rawScore >= 40);
      const propagationRisk: 'LOW' | 'MODERATE' | 'HIGH' =
        rawScore >= 60 && spreadSegments.length > 0
          ? 'HIGH'
          : rawScore >= 30 || spreadSegments.length > 0
          ? 'MODERATE'
          : 'LOW';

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
        projected_score_10m: projected,
        persistence_minutes: persistenceMinutes,
        propagation_risk: propagationRisk,
        spread_segments: spreadSegments,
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
