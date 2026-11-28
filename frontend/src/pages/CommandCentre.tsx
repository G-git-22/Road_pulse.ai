import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  Map as MapIcon,
  Play,
  Radio,
  RotateCcw,
  Truck,
} from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../api/client';
import { RoadMap2D } from '../components/RoadMap2D';
import { RoadScene3D } from '../components/RoadScene3D';
import { RightIntelligencePanel } from '../components/RightIntelligencePanel';
import { CondenseProofPanel } from '../components/CondenseProofPanel';

export const CommandCentre: React.FC = () => {
  const {
    user,
    vehicles,
    events,
    episodes,
    advisories,
    horizonSegments,
    simRunning,
    setActivePage,
    setSelectedVehicleId,
    setSelectedEpisodeId,
  } = useAppStore();

  const [viewMode, setViewMode] = useState<'3d' | '2d'>('2d');
  const [launchingDemo, setLaunchingDemo] = useState(false);

  const activeVehicles = vehicles.filter((v) => !v.stale).length;
  const activeEpisodes = episodes.filter((e) => e.status === 'OPEN' || e.status === 'INVESTIGATING');
  const highRiskVehicles = vehicles.filter(
    (v) => v.risk_state === 'HIGH' || v.risk_state === 'ELEVATED'
  ).length;

  const canControlSim = user?.role === 'SUPER_ADMIN' || user?.role === 'FLEET_MANAGER';

  const launchDemoScenario = async () => {
    setLaunchingDemo(true);
    try {
      await apiFetch('/simulation/start', {
        method: 'POST',
        body: JSON.stringify({
          scenario: 'safety_relay',
          seed: 2026,
          playbackSpeed: 1.5,
          vehicleCount: 5,
        }),
      });
    } finally {
      setLaunchingDemo(false);
    }
  };

  const resetDemo = async () => {
    await apiFetch('/simulation/reset', { method: 'POST' });
  };

  const trendChartData = horizonSegments.map((h) => ({
    segment: h.road_segment_id,
    trend: h.trend_score,
    events: h.recent_event_count,
  }));

  return (
    <div className="space-y-4">
      {/* Header & One-Click Demo Launcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Operational Command Centre</h1>
          <p className="text-xs text-slate-400">
            Collective road-risk correlation, emerging horizon trends, and live Safety Relay monitoring
          </p>
        </div>

        {canControlSim && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActivePage('driver_cockpit')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f1623] hover:bg-slate-800 border border-cyan-500/40 text-cyan-300 text-xs transition"
            >
              <span>Driver POV Cockpit</span>
            </button>
            <button
              onClick={launchDemoScenario}
              disabled={launchingDemo}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{simRunning ? 'Restart E2E Demo' : 'Launch E2E Demo Scenario'}</span>
            </button>
            <button
              onClick={resetDemo}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f1623] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>

      {/* Pipeline Architecture Strip */}
      <div className="bg-[#0d131f] border border-slate-800/90 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex items-center gap-1.5 text-cyan-300">
          <span className={`h-2 w-2 rounded-full ${simRunning ? 'bg-cyan-400 animate-pulse' : 'bg-slate-600'}`} />
          <span>1. INGESTION ({vehicles.length})</span>
        </div>
        <span className="text-slate-600">→</span>
        <div className="text-slate-300">2. DRIVER ENGINE ({events.length} events)</div>
        <span className="text-slate-600">→</span>
        <div className={activeEpisodes.length > 0 ? 'text-amber-300 font-semibold' : 'text-slate-300'}>
          3. COLLECTIVE RISK ({activeEpisodes.length} active)
        </div>
        <span className="text-slate-600">→</span>
        <div className="text-slate-300">4. RISK HORIZON</div>
        <span className="text-slate-600">→</span>
        <div className={advisories.length > 0 ? 'text-cyan-300 font-semibold' : 'text-slate-300'}>
          5. SAFETY RELAY ({advisories.length} advisories)
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rp-card rounded-xl p-3.5 border-t-2 border-t-cyan-400/70">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Connected Vehicles</span>
            <Truck className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-semibold font-mono text-white mt-1">
            {activeVehicles}
            <span className="text-xs text-slate-500 font-normal"> / {vehicles.length}</span>
          </div>
        </div>

        <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Abnormal Vehicles</span>
            <Activity className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-semibold font-mono text-amber-300 mt-1">
            {highRiskVehicles}
          </div>
        </div>

        <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Risk Episodes</span>
            <AlertTriangle className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-2xl font-semibold font-mono text-red-400 mt-1">
            {activeEpisodes.length}
          </div>
        </div>

        <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Safety Advisories</span>
            <Radio className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-semibold font-mono text-cyan-300 mt-1">
            {advisories.length}
          </div>
        </div>

        <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-3.5 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Driver Events</span>
            <Activity className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-semibold font-mono text-white mt-1">{events.length}</div>
        </div>
      </div>

      {/* Condense Pipeline Proof & Live Stream Monitor */}
      <CondenseProofPanel />

      {/* Main Grid: Map/3D + Right Intelligence Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 space-y-4">
          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-3">
            <div className="flex items-center justify-between mb-2.5">
              <div className="text-xs font-semibold text-slate-200">
                Live Road Intelligence View
              </div>
              <div className="flex items-center gap-1 bg-[#090d14] p-0.5 rounded-lg border border-slate-800">
                <button
                  onClick={() => setViewMode('2d')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition ${
                    viewMode === '2d' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  2D Map
                </button>
                <button
                  onClick={() => setViewMode('3d')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition ${
                    viewMode === '3d' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
                  }`}
                >
                  <Box className="w-3.5 h-3.5" />
                  3D Corridor
                </button>
              </div>
            </div>

            {viewMode === '3d' ? (
              <RoadScene3D heightClass="h-[340px]" />
            ) : (
              <RoadMap2D heightClass="h-[340px]" />
            )}
          </div>

          {/* Bottom Split: Collective Risk Alerts + Risk Horizon Trend */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4">
              <h3 className="text-xs font-semibold text-white uppercase tracking-wider mb-3">
                Active Collective Risk Episodes
              </h3>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {activeEpisodes.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No active collective episodes. Launch a demo scenario to observe multi-vehicle correlation.
                  </p>
                ) : (
                  activeEpisodes.map((ep) => (
                    <button
                      key={ep.episode_id}
                      onClick={() => setSelectedEpisodeId(ep.episode_id)}
                      className="w-full text-left p-2.5 rounded-lg bg-[#090d14] hover:border-cyan-500/40 border border-slate-800 transition"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-amber-300">
                          {ep.road_segment_id} · {ep.severity}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {ep.supporting_vehicle_count} vehicles
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                        {ep.evidence_summary}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
                  Risk Horizon Segment Index
                </h3>
                <span className="text-[10px] text-slate-500">Prototype trend index</span>
              </div>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendChartData}>
                    <XAxis dataKey="segment" stroke="#64748b" fontSize={10} />
                    <YAxis stroke="#64748b" fontSize={10} domain={[0, 100]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f1623',
                        borderColor: '#1e293b',
                        fontSize: '11px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="trend"
                      stroke="#22d3ee"
                      fill="#22d3ee"
                      fillOpacity={0.18}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>

        {/* Right Intelligence Panel + Live Vehicle Quick List */}
        <div className="xl:col-span-4 flex flex-col gap-4">
          <div className="flex-1 min-h-[340px]">
            <RightIntelligencePanel />
          </div>

          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4">
            <h3 className="text-xs font-semibold text-white uppercase tracking-wider mb-2.5">
              Live Fleet Telemetry
            </h3>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {vehicles.map((v) => (
                <button
                  key={v.vehicle_id}
                  onClick={() => setSelectedVehicleId(v.vehicle_id)}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg bg-[#090d14] hover:border-cyan-500/40 border border-slate-800 text-xs transition"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        v.risk_state === 'HIGH'
                          ? 'bg-red-500'
                          : v.risk_state === 'ELEVATED'
                          ? 'bg-amber-400'
                          : 'bg-cyan-400'
                      }`}
                    />
                    <span className="font-mono font-medium text-slate-200">{v.vehicle_id}</span>
                    <span className="text-[10px] text-slate-500">{v.road_segment_id}</span>
                  </div>
                  <div className="font-mono text-slate-300">{v.speed_kmh.toFixed(1)} km/h</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
