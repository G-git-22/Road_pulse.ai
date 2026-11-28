import React, { useEffect, useState } from 'react';
import { FlaskConical, Pause, Play, RotateCcw, Square } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAppStore } from '../store/useAppStore';

interface ScenarioDef {
  scenario_id: string;
  name: string;
  description: string;
}

export const ScenarioLab: React.FC = () => {
  const { simRunning, simPaused, simScenario, streamMode } = useAppStore();
  const [scenarios, setScenarios] = useState<ScenarioDef[]>([]);
  const [selectedScenario, setSelectedScenario] = useState(simScenario || 'collective_road_risk');
  const [vehicleCount, setVehicleCount] = useState(5);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.5);
  const [seed, setSeed] = useState(2026);

  useEffect(() => {
    apiFetch<ScenarioDef[]>('/simulation/scenarios')
      .then(setScenarios)
      .catch(() => {});
  }, []);

  const start = async (scenarioId = selectedScenario) => {
    setSelectedScenario(scenarioId);
    await apiFetch('/simulation/start', {
      method: 'POST',
      body: JSON.stringify({ scenario: scenarioId, vehicleCount, playbackSpeed, seed }),
    });
  };

  const pause = () => apiFetch('/simulation/pause', { method: 'POST' });
  const resume = () => apiFetch('/simulation/resume', { method: 'POST' });
  const stop = () => apiFetch('/simulation/stop', { method: 'POST' });
  const reset = () => apiFetch('/simulation/reset', { method: 'POST' });

  const switchMode = async (mode: 'simulation' | 'condense') => {
    await apiFetch('/system/mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Scenario Simulation Lab</h1>
          <p className="text-xs text-slate-400">
            Deterministic physics-consistent telemetry generator & Condense live-mode switcher
          </p>
        </div>

        <div className="flex items-center gap-1 bg-[#0f1623] p-1 rounded-lg border border-slate-800 text-xs">
          <button
            onClick={() => switchMode('simulation')}
            className={`px-3 py-1.5 rounded-md font-mono ${
              streamMode === 'simulation' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400'
            }`}
          >
            MODE A: SIMULATION
          </button>
          <button
            onClick={() => switchMode('condense')}
            className={`px-3 py-1.5 rounded-md font-mono ${
              streamMode === 'condense' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400'
            }`}
          >
            MODE B: CONDENSE LIVE
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Vehicles (5–20)</label>
          <input
            type="number"
            min={5}
            max={20}
            value={vehicleCount}
            onChange={(e) => setVehicleCount(Number(e.target.value))}
            className="w-24 bg-[#090d14] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Playback Speed</label>
          <select
            value={playbackSpeed}
            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
            className="bg-[#090d14] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1.0x</option>
            <option value={1.5}>1.5x</option>
            <option value={2}>2.0x</option>
            <option value={4}>4.0x</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Scenario Seed</label>
          <input
            type="number"
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value))}
            className="w-28 bg-[#090d14] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
          />
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <button
            onClick={() => start()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
          >
            <Play className="w-3.5 h-3.5" /> Start
          </button>
          {simRunning && !simPaused ? (
            <button
              onClick={pause}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs"
            >
              <Pause className="w-3.5 h-3.5" /> Pause
            </button>
          ) : (
            <button
              onClick={resume}
              disabled={!simRunning}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs disabled:opacity-40"
            >
              <Play className="w-3.5 h-3.5" /> Resume
            </button>
          )}
          <button
            onClick={stop}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-xs"
          >
            <Square className="w-3.5 h-3.5" /> Stop
          </button>
          <button
            onClick={reset}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090d14] border border-slate-700 text-slate-300 text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* 8 Predefined Scenarios */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {scenarios.map((s) => (
          <div
            key={s.scenario_id}
            className={`p-4 rounded-xl border transition ${
              selectedScenario === s.scenario_id
                ? 'bg-cyan-500/10 border-cyan-500/40'
                : 'bg-[#0f1623] border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-cyan-400" />
                <span className="text-sm font-semibold text-white">{s.name}</span>
              </div>
              <button
                onClick={() => start(s.scenario_id)}
                className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-300 text-xs font-mono"
              >
                Run
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{s.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
