import React, { useEffect, useState } from 'react';
import { Award, Gauge, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAppStore } from '../store/useAppStore';

interface DriverScoreItem {
  driver_id: string;
  name: string;
  fleet_id: string;
  safety_index: number;
  category: string;
  total_events: number;
  harsh_braking_count: number;
  harsh_accel_count: number;
  lateral_events_count: number;
  positive_indicators: string[];
  baseline_deviation_note: string;
  improvement_suggestions: string[];
  label: string;
}

export const DriverIntelligence: React.FC = () => {
  const events = useAppStore((s) => s.events);
  const [drivers, setDrivers] = useState<DriverScoreItem[]>([]);
  const [selected, setSelected] = useState<DriverScoreItem | null>(null);

  useEffect(() => {
    apiFetch<DriverScoreItem[]>('/drivers')
      .then((list) => {
        setDrivers(list);
        if (!selected && list.length > 0) setSelected(list[0]);
      })
      .catch(() => {});
  }, [events.length]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-white">Driver Behaviour & Safety Index</h1>
        <p className="text-xs text-slate-400">
          Explainable prototype safety index, personal baseline deviation analysis, and multi-signal event log
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 space-y-2.5">
          {drivers.map((d) => (
            <button
              key={d.driver_id}
              onClick={() => setSelected(d)}
              className={`w-full text-left p-3.5 rounded-xl border transition ${
                selected?.driver_id === d.driver_id
                  ? 'bg-cyan-500/10 border-cyan-500/40'
                  : 'bg-[#0f1623] border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-white">{d.name}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {d.driver_id} · {d.fleet_id}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xl font-mono font-bold text-cyan-300">{d.safety_index}</div>
                  <div className="text-[10px] font-mono text-slate-400">{d.category}</div>
                </div>
              </div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7 space-y-4">
          {selected && (
            <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h2 className="text-base font-semibold text-white">{selected.name}</h2>
                  <p className="text-[11px] text-slate-400">{selected.label}</p>
                </div>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#090d14] border border-slate-800">
                  <Gauge className="w-4 h-4 text-cyan-400" />
                  <span className="font-mono font-bold text-white">{selected.safety_index} / 100</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800">
                  <div className="text-slate-500 text-[10px] uppercase">Harsh Braking</div>
                  <div className="font-mono text-lg text-amber-300 mt-0.5">
                    {selected.harsh_braking_count}
                  </div>
                </div>
                <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800">
                  <div className="text-slate-500 text-[10px] uppercase">Harsh Accel</div>
                  <div className="font-mono text-lg text-cyan-300 mt-0.5">
                    {selected.harsh_accel_count}
                  </div>
                </div>
                <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800">
                  <div className="text-slate-500 text-[10px] uppercase">Lateral Events</div>
                  <div className="font-mono text-lg text-red-300 mt-0.5">
                    {selected.lateral_events_count}
                  </div>
                </div>
              </div>

              <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800 text-xs">
                <div className="font-semibold text-cyan-300 mb-1 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Personal Baseline Intelligence
                </div>
                <p className="text-slate-300">{selected.baseline_deviation_note}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800">
                  <div className="font-semibold text-emerald-300 mb-1.5 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5" />
                    Positive Driving Indicators
                  </div>
                  <ul className="space-y-1 text-slate-300 list-disc pl-4">
                    {selected.positive_indicators.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>

                <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800">
                  <div className="font-semibold text-amber-300 mb-1.5">Coaching Suggestions</div>
                  <ul className="space-y-1 text-slate-300 list-disc pl-4">
                    {selected.improvement_suggestions.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4">
            <h3 className="text-xs font-semibold text-white uppercase tracking-wider mb-3">
              Recent Multi-Signal Driver Events ({events.length})
            </h3>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {events.slice(0, 15).map((ev) => (
                <div key={ev.event_id} className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800 text-xs">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-cyan-300">
                      {ev.vehicle_id} · {ev.event_type}
                    </span>
                    <span className="text-amber-300">
                      {ev.severity} · {ev.sample_count} sample(s)
                    </span>
                  </div>
                  <p className="text-slate-300 mt-1">{ev.explanation}</p>
                  <div className="text-[10px] text-slate-500 mt-1">
                    Method: {ev.detection_method} · Quality: {ev.data_quality_status}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
