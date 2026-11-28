import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Compass,
  Info,
  Radio,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { RiskEpisode } from '../../../shared/contracts';

export const RiskPassport: React.FC<{ episode: RiskEpisode }> = ({ episode }) => {
  const { events, advisories, responses, horizonSegments } = useAppStore();

  const linkedEvents = events.filter((e) => episode.contributing_event_ids.includes(e.event_id));
  const linkedAdvisories = advisories.filter((a) => a.episode_id === episode.episode_id);
  const linkedResponses = responses.filter((r) => r.episode_id === episode.episode_id);
  const segHorizon = horizonSegments.find((h) => h.road_segment_id === episode.road_segment_id);
  const degradedCount = linkedEvents.filter((e) => e.data_quality_status !== 'VALID').length;

  return (
    <div className="space-y-3 text-xs">
      {/* 1. Risk Summary */}
      <div className="bg-[#090d14] border border-slate-800 rounded-lg p-3 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            1. Risk Summary
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
            {episode.is_simulated ? 'SIMULATED' : 'CONDENSE LIVE'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 font-mono text-[11px] pt-1">
          <div>
            Segment: <span className="text-white">{episode.road_segment_id}</span>
          </div>
          <div>
            Severity: <span className="text-amber-300">{episode.severity}</span>
          </div>
          <div>
            Status: <span className="text-cyan-300">{episode.status}</span>
          </div>
          <div>
            Trend: <span className="text-slate-200">{episode.trend_state}</span>
          </div>
        </div>
      </div>

      {/* 2. Evidence */}
      <div className="bg-[#090d14] border border-slate-800 rounded-lg p-3 space-y-1.5">
        <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5" />
          2. Evidence ({linkedEvents.length} events)
        </div>
        <p className="text-slate-300 leading-relaxed">{episode.ai_explanation}</p>
        <div className="space-y-1 max-h-32 overflow-y-auto pt-1">
          {linkedEvents.map((ev) => (
            <div key={ev.event_id} className="bg-[#0f1623] p-2 rounded border border-slate-800/80">
              <div className="flex justify-between font-mono text-[10px]">
                <span className="text-cyan-300">{ev.vehicle_id} · {ev.event_type}</span>
                <span className="text-amber-300">{ev.severity}</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">{ev.explanation}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Corroboration */}
      <div className="bg-[#090d14] border border-slate-800 rounded-lg p-3 space-y-1">
        <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5" />
          3. Multi-Vehicle Corroboration
        </div>
        <div className="text-slate-300">
          <span className="font-mono text-white">{episode.supporting_vehicle_count}</span> distinct vehicles (
          <span className="font-mono text-cyan-300">{episode.supporting_vehicles.join(', ')}</span>) within spatial cell{' '}
          <span className="font-mono">{episode.spatial_cell}</span>.
        </div>
      </div>

      {/* 4. Evolution */}
      <div className="bg-[#090d14] border border-slate-800 rounded-lg p-3 space-y-1">
        <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
          <Compass className="w-3.5 h-3.5" />
          4. Evolution (Risk Horizon)
        </div>
        <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-slate-300">
          <div>Index: {episode.trend_score}/100</div>
          <div>
            10m Proj: {(segHorizon as unknown as { projected_score_10m?: number })?.projected_score_10m ?? episode.trend_score}
          </div>
          <div>
            Spread: {(segHorizon as unknown as { propagation_risk?: string })?.propagation_risk ?? 'LOW'}
          </div>
        </div>
      </div>

      {/* 5. Advisory */}
      <div className="bg-[#090d14] border border-slate-800 rounded-lg p-3 space-y-1">
        <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
          <Radio className="w-3.5 h-3.5" />
          5. Safety Relay Advisories ({linkedAdvisories.length})
        </div>
        {linkedAdvisories.length === 0 ? (
          <p className="text-slate-500">No approaching vehicles required an advisory yet.</p>
        ) : (
          linkedAdvisories.map((a) => (
            <div key={a.advisory_id} className="flex justify-between font-mono text-[11px] text-slate-300">
              <span>→ {a.target_vehicle_id} ({a.distance_m ?? '—'} m)</span>
              <span className={a.acknowledged ? 'text-emerald-300' : 'text-amber-300'}>
                {a.delivery_status} · {a.acknowledged ? 'ACK' : 'UNACK'}
              </span>
            </div>
          ))
        )}
      </div>

      {/* 6. Observed Response */}
      <div className="bg-[#090d14] border border-slate-800 rounded-lg p-3 space-y-1">
        <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" />
          6. Observed Post-Advisory Response ({linkedResponses.length})
        </div>
        {linkedResponses.length === 0 ? (
          <p className="text-slate-500">No post-advisory response recorded yet.</p>
        ) : (
          linkedResponses.map((r) => (
            <div key={r.response_id} className="text-slate-300">
              <span className="font-mono text-cyan-300">{r.vehicle_id}</span>: {r.outcome_summary}
            </div>
          ))
        )}
      </div>

      {/* 7. Data Quality & Limitations */}
      <div className="bg-amber-500/5 border border-amber-500/20 rounded-lg p-3 space-y-1">
        <div className="font-semibold text-amber-300 flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5" />
          7. Data Quality & Limitations
        </div>
        <div className="text-[11px] text-slate-300 flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Flagged/degraded contributing events: {degradedCount}/{linkedEvents.length}. Correlated telemetry does not confirm a physical road defect, collision, or causal accident prevention.
          </span>
        </div>
      </div>
    </div>
  );
};
