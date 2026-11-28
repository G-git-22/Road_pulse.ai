import React, { useEffect, useState } from 'react';
import { Compass, Flame } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAppStore } from '../store/useAppStore';

interface Hotspot {
  road_segment_id: string;
  segment_name: string;
  total_events: number;
  distinct_vehicles: number;
  episode_count: number;
  dominant_event_type: string;
  note: string;
}

export const RiskHorizonPage: React.FC = () => {
  const horizonSegments = useAppStore((s) => s.horizonSegments);
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);

  useEffect(() => {
    apiFetch<{ hotspots: Hotspot[] }>('/risk/horizon')
      .then((res) => setHotspots(res.hotspots))
      .catch(() => {});
  }, [horizonSegments]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-white">Risk Horizon & Hotspot Discovery</h1>
        <p className="text-xs text-slate-400">
          Emerging road-risk trend index and recurring segment hotspot telemetry (not an accident probability)
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {horizonSegments.map((seg) => (
          <div
            key={seg.road_segment_id}
            className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-cyan-400" />
                <span className="font-mono text-xs font-semibold text-white">
                  {seg.road_segment_id}
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                  seg.trend_state === 'INCREASING' || seg.trend_state === 'EMERGING'
                    ? 'bg-amber-500/15 text-amber-300'
                    : seg.trend_state === 'RESOLVED'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {seg.trend_state}
              </span>
            </div>

            <div>
              <div className="text-sm font-medium text-slate-200">{seg.segment_name}</div>
              <div className="text-[11px] text-slate-500">{seg.corridor}</div>
            </div>

            <div className="flex items-baseline justify-between pt-1">
              <span className="text-[11px] text-slate-400">Trend Index</span>
              <span className="text-xl font-mono font-bold text-cyan-300">
                {seg.trend_score} <span className="text-xs font-normal text-slate-500">/ 100</span>
              </span>
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>10m Proj: {(seg as unknown as { projected_score_10m?: number }).projected_score_10m ?? seg.trend_score}</span>
              <span>Propagation: {(seg as unknown as { propagation_risk?: string }).propagation_risk ?? 'LOW'}</span>
            </div>

            <div className="w-full h-1.5 bg-[#090d14] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  seg.trend_score >= 60
                    ? 'bg-red-500'
                    : seg.trend_score >= 30
                    ? 'bg-amber-400'
                    : 'bg-cyan-400'
                }`}
                style={{ width: `${seg.trend_score}%` }}
              />
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">{seg.explanation}</p>
          </div>
        ))}
      </div>

      <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4">
        <div className="flex items-center gap-2 mb-3">
          <Flame className="w-4 h-4 text-amber-400" />
          <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
            Road-Risk Hotspot Discovery
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#090d14] text-slate-400 font-mono text-[11px] border-b border-slate-800">
              <tr>
                <th className="px-3 py-2">Segment</th>
                <th className="px-3 py-2">Events</th>
                <th className="px-3 py-2">Distinct Vehicles</th>
                <th className="px-3 py-2">Episodes</th>
                <th className="px-3 py-2">Dominant Pattern</th>
                <th className="px-3 py-2">Interpretation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {hotspots.map((h) => (
                <tr key={h.road_segment_id}>
                  <td className="px-3 py-2 font-mono text-white">
                    {h.road_segment_id} · {h.segment_name}
                  </td>
                  <td className="px-3 py-2 font-mono text-cyan-300">{h.total_events}</td>
                  <td className="px-3 py-2 font-mono text-slate-300">{h.distinct_vehicles}</td>
                  <td className="px-3 py-2 font-mono text-amber-300">{h.episode_count}</td>
                  <td className="px-3 py-2 font-mono text-slate-300">{h.dominant_event_type}</td>
                  <td className="px-3 py-2 text-slate-400">{h.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
