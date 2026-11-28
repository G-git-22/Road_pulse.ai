import React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, Truck, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export const RightIntelligencePanel: React.FC = () => {
  const {
    vehicles,
    episodes,
    events,
    advisories,
    selectedVehicleId,
    selectedEpisodeId,
    setSelectedVehicleId,
    setSelectedEpisodeId,
  } = useAppStore();

  const selectedVehicle = vehicles.find((v) => v.vehicle_id === selectedVehicleId);
  const selectedEpisode = episodes.find((e) => e.episode_id === selectedEpisodeId);

  if (selectedEpisode) {
    const linkedEvents = events.filter((e) => selectedEpisode.contributing_event_ids.includes(e.event_id));
    const linkedAdvisories = advisories.filter((a) => a.episode_id === selectedEpisode.episode_id);

    return (
      <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 flex flex-col gap-3 h-full">
        <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-mono text-amber-300">{selectedEpisode.episode_id}</span>
            </div>
            <h3 className="text-sm font-semibold text-white mt-1">
              Segment {selectedEpisode.road_segment_id}
            </h3>
          </div>
          <button
            onClick={() => setSelectedEpisodeId(null)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800/80">
            <div className="text-slate-500 text-[10px] uppercase">Severity / Status</div>
            <div className="font-mono font-semibold text-amber-300 mt-0.5">
              {selectedEpisode.severity} · {selectedEpisode.status}
            </div>
          </div>
          <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800/80">
            <div className="text-slate-500 text-[10px] uppercase">Supporting Vehicles</div>
            <div className="font-mono font-semibold text-cyan-300 mt-0.5">
              {selectedEpisode.supporting_vehicle_count} distinct ({selectedEpisode.supporting_event_count} events)
            </div>
          </div>
        </div>

        <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800/80">
          <div className="text-[11px] font-semibold text-cyan-300 mb-1">Evidence & AI Explanation</div>
          <p className="text-xs text-slate-300 leading-relaxed">{selectedEpisode.ai_explanation}</p>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-400 uppercase mb-1.5">
            Contributing Events ({linkedEvents.length})
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {linkedEvents.map((ev) => (
              <div key={ev.event_id} className="bg-[#090d14] p-2 rounded border border-slate-800/70 text-xs">
                <div className="flex justify-between font-mono text-[11px]">
                  <span className="text-cyan-300">{ev.vehicle_id}</span>
                  <span className="text-amber-300">{ev.event_type}</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">{ev.explanation}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-auto bg-cyan-500/5 border border-cyan-500/20 rounded-lg p-3">
          <div className="text-[11px] font-semibold text-cyan-300 mb-1">Safety Relay Status</div>
          <p className="text-xs text-slate-300">
            {linkedAdvisories.length > 0
              ? `${linkedAdvisories.length} preventive advisory(s) delivered to approaching vehicles.`
              : 'Monitoring upstream segments for approaching vehicles.'}
          </p>
        </div>
      </div>
    );
  }

  if (selectedVehicle) {
    const vEvents = events.filter((e) => e.vehicle_id === selectedVehicle.vehicle_id).slice(0, 5);
    return (
      <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 flex flex-col gap-3 h-full">
        <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-cyan-400" />
              <span className="text-xs font-mono text-cyan-300">{selectedVehicle.vehicle_id}</span>
              {selectedVehicle.is_simulated && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                  SIMULATED
                </span>
              )}
            </div>
            <h3 className="text-sm font-semibold text-white mt-1">
              {selectedVehicle.driver_name ?? 'Unassigned Driver'} · {selectedVehicle.category}
            </h3>
          </div>
          <button
            onClick={() => setSelectedVehicleId(null)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800/80">
            <div className="text-slate-500 text-[10px] uppercase">Speed</div>
            <div className="font-mono font-semibold text-white text-sm">
              {selectedVehicle.speed_kmh.toFixed(1)} km/h
            </div>
          </div>
          <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800/80">
            <div className="text-slate-500 text-[10px] uppercase">Long. Accel</div>
            <div className="font-mono font-semibold text-cyan-300 text-sm">
              {(selectedVehicle.longitudinal_acceleration_mps2 ?? 0).toFixed(2)} m/s²
            </div>
          </div>
          <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800/80">
            <div className="text-slate-500 text-[10px] uppercase">Brake / ABS</div>
            <div className="font-mono text-slate-200">
              {(selectedVehicle.brake_position_percent ?? 0).toFixed(0)}%{' '}
              {selectedVehicle.abs_active ? '· ABS ON' : ''}
            </div>
          </div>
          <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800/80">
            <div className="text-slate-500 text-[10px] uppercase">Telemetry Quality</div>
            <div className="font-mono text-emerald-300">{selectedVehicle.data_quality_score}%</div>
          </div>
        </div>

        {selectedVehicle.quality_flags.length > 0 && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 text-xs text-amber-200">
            <div className="font-semibold mb-1">Quality Flags</div>
            <div className="font-mono text-[11px]">{selectedVehicle.quality_flags.join(', ')}</div>
          </div>
        )}

        <div>
          <div className="text-[11px] font-semibold text-slate-400 uppercase mb-1.5">
            Recent Vehicle Events ({vEvents.length})
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {vEvents.length === 0 ? (
              <div className="text-xs text-slate-500 flex items-center gap-1.5 py-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                No abnormal events recorded for this vehicle.
              </div>
            ) : (
              vEvents.map((ev) => (
                <div key={ev.event_id} className="bg-[#090d14] p-2 rounded border border-slate-800/70 text-xs">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-amber-300">{ev.event_type}</span>
                    <span className="text-slate-400">{ev.severity}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{ev.explanation}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 flex flex-col gap-3 h-full">
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
        <ShieldAlert className="w-4 h-4 text-cyan-400" />
        <h3 className="text-sm font-semibold text-white">Intelligence Inspector</h3>
      </div>
      <div className="text-xs text-slate-400 leading-relaxed flex items-start gap-2 bg-[#090d14] p-3 rounded-lg border border-slate-800/80">
        <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
        <span>
          Select any vehicle on the map/3D view or click an active collective risk episode to inspect
          multi-signal telemetry evidence, quality flags, and Safety Relay advisories.
        </span>
      </div>
      <div className="mt-auto text-[11px] text-slate-500 border-t border-slate-800 pt-3">
        All prototype-generated telemetry and safety indices are clearly tagged as SIMULATED unless
        connected to a live Condense stream.
      </div>
    </div>
  );
};
