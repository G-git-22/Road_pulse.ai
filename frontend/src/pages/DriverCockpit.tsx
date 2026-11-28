import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Gauge,
  Navigation,
  Radio,
  ShieldCheck,
  Waves,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../api/client';
import { RoadScene3D } from '../components/RoadScene3D';

export const DriverCockpit: React.FC = () => {
  const {
    vehicles,
    events,
    episodes,
    advisories,
    horizonSegments,
    selectedVehicleId,
    setSelectedVehicleId,
    bootstrapData,
  } = useAppStore();

  const [ackBusy, setAckBusy] = useState(false);

  const activeVehicle =
    vehicles.find((v) => v.vehicle_id === selectedVehicleId) ??
    vehicles.find((v) => v.vehicle_id === 'TRUCK_034') ??
    vehicles[0] ??
    null;

  if (!activeVehicle) {
    return (
      <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
        No connected vehicles available yet.
      </div>
    );
  }

  const activeAdvisory = advisories.find(
    (a) => a.target_vehicle_id === activeVehicle.vehicle_id && !a.acknowledged
  );
  const segEpisode = episodes.find(
    (ep) =>
      ep.road_segment_id === activeVehicle.road_segment_id &&
      (ep.status === 'OPEN' || ep.status === 'INVESTIGATING')
  );
  const recentVehEvents = events
    .filter((e) => e.vehicle_id === activeVehicle.vehicle_id)
    .slice(0, 4);
  const segHorizon = horizonSegments.find(
    (h) => h.road_segment_id === activeVehicle.road_segment_id
  );

  const dm = activeVehicle.driver_monitoring;
  const faceVis = dm?.face_visibility_pct ?? 100;
  const attentionFlag =
    faceVis >= 50 &&
    (Boolean(dm?.phone_detected) ||
      Boolean(dm?.eyes_closed) ||
      Math.abs(dm?.head_pose_yaw_deg ?? 0) >= 24);

  const acknowledgeAdvisory = async (id: string) => {
    setAckBusy(true);
    try {
      await apiFetch(`/advisories/${id}/ack`, { method: 'POST' });
      await bootstrapData();
    } finally {
      setAckBusy(false);
    }
  };

  // Situational Priority Banner (glanceable while driving)
  let situationTone = 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200';
  let situationTitle = 'CORRIDOR CLEAR — SMOOTH CRUISE';
  let situationDetail = `Segment ${activeVehicle.road_segment_id ?? 'N/A'} operating within normal baseline.`;

  if (activeAdvisory) {
    situationTone = 'bg-amber-500/15 border-amber-400/60 text-amber-100';
    situationTitle = `⚠ ${activeAdvisory.title} · ${activeAdvisory.distance_m ?? '—'} m AHEAD`;
    situationDetail = `${activeAdvisory.message} Action: ${activeAdvisory.recommended_action}`;
  } else if (segEpisode) {
    situationTone = 'bg-red-500/15 border-red-500/50 text-red-100';
    situationTitle = `HIGH-ATTENTION ZONE · ${segEpisode.road_segment_id}`;
    situationDetail = `${segEpisode.supporting_vehicle_count} vehicles reported ${segEpisode.event_types.join(', ')}. Reduce speed and maintain safe gap.`;
  } else if (activeVehicle.abs_active || (activeVehicle.longitudinal_acceleration_mps2 ?? 0) <= -3.2) {
    situationTone = 'bg-red-500/15 border-red-500/50 text-red-100';
    situationTitle = 'HARD BRAKING / ABS ENGAGED';
    situationDetail = `Deceleration ${(activeVehicle.longitudinal_acceleration_mps2 ?? 0).toFixed(2)} m/s² detected.`;
  } else if (attentionFlag) {
    situationTone = 'bg-amber-500/15 border-amber-400/50 text-amber-100';
    situationTitle = 'DRIVER ATTENTION INDICATOR';
    situationDetail = `Persistent distraction/head-pose indicator (camera visibility ${faceVis.toFixed(0)}%). Keep eyes on corridor.`;
  } else if (!activeVehicle.seatbelt_fastened && activeVehicle.speed_kmh > 10) {
    situationTone = 'bg-amber-500/15 border-amber-400/50 text-amber-100';
    situationTitle = 'SEATBELT UNFASTENED';
    situationDetail = 'Fasten driver seatbelt immediately.';
  }

  return (
    <div className="space-y-4">
      {/* Cab Selector Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Driver POV Cockpit (HUD)</h1>
          <p className="text-xs text-slate-400">
            Glanceable in-cab situational display — adapts automatically to road risk, advisories, and vehicle dynamics
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400 font-mono">CAB VIEW:</span>
          {vehicles.map((v) => (
            <button
              key={v.vehicle_id}
              onClick={() => setSelectedVehicleId(v.vehicle_id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border transition ${
                activeVehicle.vehicle_id === v.vehicle_id
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold'
                  : 'bg-[#0f1623] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {v.vehicle_id}
            </button>
          ))}
        </div>
      </div>

      {/* Dynamic Situational Alert Banner */}
      <div className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 ${situationTone}`}>
        <div className="flex items-start gap-3">
          {activeAdvisory || segEpisode ? (
            <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="text-sm font-bold tracking-wide">{situationTitle}</div>
            <p className="text-xs opacity-90 mt-0.5">{situationDetail}</p>
          </div>
        </div>

        {activeAdvisory && (
          <button
            disabled={ackBusy}
            onClick={() => acknowledgeAdvisory(activeAdvisory.advisory_id)}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition shrink-0"
          >
            {ackBusy ? 'Acknowledging...' : 'TAP TO ACKNOWLEDGE'}
          </button>
        )}
      </div>

      {/* Main Cockpit Layout: 3D Driver POV + Glanceable Gauges */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <RoadScene3D
            heightClass="h-[420px]"
            initialPov="driver"
            focusVehicleId={activeVehicle.vehicle_id}
          />
        </div>

        <div className="xl:col-span-4 flex flex-col gap-3">
          {/* Primary Speedometer & Segment Card */}
          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-mono text-slate-400 uppercase flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                Current Speed
              </div>
              <div className="text-4xl font-mono font-bold text-white mt-1">
                {activeVehicle.speed_kmh.toFixed(0)}
                <span className="text-sm font-normal text-slate-400 ml-1.5">km/h</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-mono text-slate-400 flex items-center justify-end gap-1">
                <Navigation className="w-3.5 h-3.5 text-cyan-400" />
                {activeVehicle.road_segment_id}
              </div>
              <div className="text-xs text-slate-300 mt-1">
                Heading {activeVehicle.heading_deg.toFixed(0)}°
              </div>
              <div className="text-[10px] font-mono text-amber-300 mt-0.5">
                {activeVehicle.is_simulated ? 'SIMULATED CAB' : 'LIVE CAB'}
              </div>
            </div>
          </div>

          {/* Safety Systems & Driver Monitoring Pills */}
          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="text-[11px] font-semibold text-slate-400 uppercase flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
              Active Vehicle & Driver Signals
            </div>

            <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px]">
              <div
                className={`p-2 rounded-lg border ${
                  activeVehicle.abs_active
                    ? 'bg-red-500/20 border-red-500/50 text-red-200'
                    : 'bg-[#090d14] border-slate-800 text-slate-400'
                }`}
              >
                ABS: {activeVehicle.abs_active ? 'ACTIVE' : 'READY'}
              </div>
              <div
                className={`p-2 rounded-lg border ${
                  activeVehicle.traction_control_active
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                    : 'bg-[#090d14] border-slate-800 text-slate-400'
                }`}
              >
                TC: {activeVehicle.traction_control_active ? 'ACTIVE' : 'OK'}
              </div>
              <div
                className={`p-2 rounded-lg border ${
                  activeVehicle.seatbelt_fastened
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-red-500/20 border-red-500/50 text-red-200'
                }`}
              >
                BELT: {activeVehicle.seatbelt_fastened ? 'ON' : 'OFF'}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800">
                <div className="text-[10px] text-slate-500 uppercase flex items-center gap-1">
                  <Eye className="w-3 h-3 text-cyan-400" />
                  Driver Monitor
                </div>
                <div className={`font-mono font-semibold mt-0.5 ${attentionFlag ? 'text-amber-300' : 'text-emerald-300'}`}>
                  {attentionFlag ? 'ATTENTION IND.' : 'ATTENTIVE'} ({faceVis.toFixed(0)}%)
                </div>
              </div>
              <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800">
                <div className="text-[10px] text-slate-500 uppercase flex items-center gap-1">
                  <Waves className="w-3 h-3 text-cyan-400" />
                  Vertical Impact
                </div>
                <div className="font-mono font-semibold text-slate-200 mt-0.5">
                  {(activeVehicle.vertical_acceleration_mps2 ?? 0).toFixed(2)} m/s²
                </div>
              </div>
            </div>
          </div>

          {/* Situational Updates & Horizon Ahead */}
          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 flex-1 space-y-2.5">
            <div className="text-[11px] font-semibold text-slate-400 uppercase flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-cyan-400" />
              Situational Updates ({recentVehEvents.length})
            </div>

            {segHorizon && (
              <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800 text-xs">
                <div className="flex justify-between font-mono text-[11px]">
                  <span className="text-cyan-300">Horizon: {segHorizon.road_segment_id}</span>
                  <span className="text-amber-300">{segHorizon.trend_state}</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">{segHorizon.explanation}</p>
              </div>
            )}

            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {recentVehEvents.length === 0 ? (
                <p className="text-xs text-slate-500">No recent vehicle alerts.</p>
              ) : (
                recentVehEvents.map((ev) => (
                  <div key={ev.event_id} className="bg-[#090d14] p-2 rounded border border-slate-800 text-[11px]">
                    <span className="font-mono text-amber-300">{ev.event_type}</span>
                    <p className="text-slate-400 mt-0.5">{ev.explanation}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
