import React from 'react';
import { Activity } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export const ResponseMonitoring: React.FC = () => {
  const responses = useAppStore((s) => s.responses);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-white">Safety Response Monitoring</h1>
        <p className="text-xs text-slate-400">
          Neutral before-and-after observation of vehicle speed and behaviour following Safety Relay advisories
        </p>
      </div>

      <div className="bg-[#0f1623] border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#090d14] text-slate-400 font-mono text-[11px] border-b border-slate-800">
              <tr>
                <th className="px-3.5 py-2.5">Vehicle</th>
                <th className="px-3.5 py-2.5">Advisory</th>
                <th className="px-3.5 py-2.5">Speed Before</th>
                <th className="px-3.5 py-2.5">Speed After</th>
                <th className="px-3.5 py-2.5">Delta</th>
                <th className="px-3.5 py-2.5">Entered Zone</th>
                <th className="px-3.5 py-2.5">Observed Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {responses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No post-advisory response records yet.
                  </td>
                </tr>
              ) : (
                responses.map((r) => (
                  <tr key={r.response_id}>
                    <td className="px-3.5 py-2.5 font-mono text-cyan-300 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5" />
                      {r.vehicle_id}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-300">{r.advisory_id}</td>
                    <td className="px-3.5 py-2.5 font-mono text-white">
                      {r.speed_before_kmh.toFixed(1)} km/h
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-white">
                      {r.speed_after_kmh != null ? `${r.speed_after_kmh.toFixed(1)} km/h` : '—'}
                    </td>
                    <td
                      className={`px-3.5 py-2.5 font-mono font-semibold ${
                        (r.speed_delta_kmh ?? 0) <= -3
                          ? 'text-emerald-300'
                          : (r.speed_delta_kmh ?? 0) >= 3
                          ? 'text-amber-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {r.speed_delta_kmh != null
                        ? `${r.speed_delta_kmh > 0 ? '+' : ''}${r.speed_delta_kmh.toFixed(1)} km/h`
                        : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-300">
                      {r.entered_risk_zone ? 'YES' : 'NO'}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-300">{r.outcome_summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
