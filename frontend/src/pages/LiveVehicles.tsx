import React, { useState } from 'react';
import { Filter, Truck } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { RightIntelligencePanel } from '../components/RightIntelligencePanel';

export const LiveVehicles: React.FC = () => {
  const { vehicles, globalSearch, setSelectedVehicleId, selectedVehicleId } = useAppStore();
  const [riskFilter, setRiskFilter] = useState<string>('ALL');

  const filtered = vehicles.filter((v) => {
    if (riskFilter !== 'ALL' && v.risk_state !== riskFilter) return false;
    if (globalSearch.trim()) {
      const q = globalSearch.toLowerCase();
      return (
        v.vehicle_id.toLowerCase().includes(q) ||
        (v.driver_name ?? '').toLowerCase().includes(q) ||
        (v.road_segment_id ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Live Vehicle Intelligence</h1>
          <p className="text-xs text-slate-400">
            Real-time connected vehicle telemetry, kinematics, and data-quality status
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          {['ALL', 'NORMAL', 'WATCH', 'ELEVATED', 'HIGH'].map((lvl) => (
            <button
              key={lvl}
              onClick={() => setRiskFilter(lvl)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono border transition ${
                riskFilter === lvl
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                  : 'bg-[#0f1623] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 bg-[#0f1623] border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#090d14] text-slate-400 border-b border-slate-800 font-mono text-[11px]">
                <tr>
                  <th className="px-3.5 py-2.5">Vehicle</th>
                  <th className="px-3.5 py-2.5">Driver / Trip</th>
                  <th className="px-3.5 py-2.5">Segment</th>
                  <th className="px-3.5 py-2.5">Speed</th>
                  <th className="px-3.5 py-2.5">Long. Accel</th>
                  <th className="px-3.5 py-2.5">Brake / ABS</th>
                  <th className="px-3.5 py-2.5">Risk State</th>
                  <th className="px-3.5 py-2.5">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((v) => (
                  <tr
                    key={v.vehicle_id}
                    onClick={() => setSelectedVehicleId(v.vehicle_id)}
                    className={`cursor-pointer hover:bg-slate-800/40 transition ${
                      selectedVehicleId === v.vehicle_id ? 'bg-cyan-500/10' : ''
                    }`}
                  >
                    <td className="px-3.5 py-2.5 font-mono font-medium text-white">
                      <div className="flex items-center gap-2">
                        <Truck className="w-3.5 h-3.5 text-cyan-400" />
                        <span>{v.vehicle_id}</span>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-300">
                      <div>{v.driver_name ?? v.driver_id}</div>
                      <div className="text-[10px] font-mono text-slate-500">{v.trip_id}</div>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-300">{v.road_segment_id}</td>
                    <td className="px-3.5 py-2.5 font-mono text-white">
                      {v.speed_kmh.toFixed(1)} km/h
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-cyan-300">
                      {(v.longitudinal_acceleration_mps2 ?? 0).toFixed(2)} m/s²
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-300">
                      {(v.brake_position_percent ?? 0).toFixed(0)}%{' '}
                      {v.abs_active && (
                        <span className="ml-1 px-1 py-0.5 rounded bg-red-500/20 text-red-300 text-[10px]">
                          ABS
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                          v.risk_state === 'HIGH'
                            ? 'bg-red-500/15 text-red-300'
                            : v.risk_state === 'ELEVATED'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {v.risk_state}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[10px] text-amber-300">
                      {v.is_simulated ? 'SIMULATED' : 'CONDENSE'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-4">
          <RightIntelligencePanel />
        </div>
      </div>
    </div>
  );
};
