import React, { useEffect, useState } from 'react';
import { Save, Settings } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAppStore } from '../store/useAppStore';

interface Thresholds {
  harshBrakingMps2: number;
  harshAccelMps2: number;
  lateralInstabilityMps2: number;
  collectiveMinVehicles: number;
  collectiveMaxDistanceKm: number;
  advisoryLookaheadKm: number;
}

export const SettingsPage: React.FC = () => {
  const { user, streamStatus, streamMode } = useAppStore();
  const [thresholds, setThresholds] = useState<Thresholds | null>(null);
  const [condenseInfo, setCondenseInfo] = useState<Record<string, unknown> | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiFetch<{ thresholds: Thresholds; stream: { condense: Record<string, unknown> } }>('/settings')
      .then((res) => {
        setThresholds(res.thresholds);
        setCondenseInfo(res.stream.condense);
      })
      .catch(() => {});
  }, []);

  const save = async () => {
    if (!thresholds) return;
    await apiFetch('/settings/thresholds', {
      method: 'PATCH',
      body: JSON.stringify(thresholds),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-white">System Settings & Thresholds</h1>
        <p className="text-xs text-slate-400">
          Configurable event detection thresholds, collective correlation parameters, and Condense adapter status
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white uppercase">
            <Settings className="w-4 h-4 text-cyan-400" />
            Detection & Correlation Thresholds
          </div>

          {thresholds && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Harsh Braking (m/s²)</label>
                <input
                  type="number"
                  step="0.1"
                  value={thresholds.harshBrakingMps2}
                  onChange={(e) =>
                    setThresholds({ ...thresholds, harshBrakingMps2: Number(e.target.value) })
                  }
                  className="w-full bg-[#090d14] border border-slate-800 rounded-lg px-3 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Harsh Accel (m/s²)</label>
                <input
                  type="number"
                  step="0.1"
                  value={thresholds.harshAccelMps2}
                  onChange={(e) =>
                    setThresholds({ ...thresholds, harshAccelMps2: Number(e.target.value) })
                  }
                  className="w-full bg-[#090d14] border border-slate-800 rounded-lg px-3 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Min Distinct Vehicles</label>
                <input
                  type="number"
                  min={2}
                  value={thresholds.collectiveMinVehicles}
                  onChange={(e) =>
                    setThresholds({ ...thresholds, collectiveMinVehicles: Number(e.target.value) })
                  }
                  className="w-full bg-[#090d14] border border-slate-800 rounded-lg px-3 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Advisory Lookahead (km)</label>
                <input
                  type="number"
                  step="0.2"
                  value={thresholds.advisoryLookaheadKm}
                  onChange={(e) =>
                    setThresholds({ ...thresholds, advisoryLookaheadKm: Number(e.target.value) })
                  }
                  className="w-full bg-[#090d14] border border-slate-800 rounded-lg px-3 py-1.5 font-mono text-white"
                />
              </div>
            </div>
          )}

          {user?.role === 'SUPER_ADMIN' && (
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={save}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
              >
                <Save className="w-3.5 h-3.5" /> Save Thresholds
              </button>
              {saved && <span className="text-xs text-emerald-300">Saved!</span>}
            </div>
          )}
        </div>

        <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-white uppercase">
              Condense Live Adapter Status (Mode B)
            </div>
            {user?.role === 'SUPER_ADMIN' && (
              <button
                onClick={async () => {
                  const next = streamMode === 'simulation' ? 'condense' : 'simulation';
                  await apiFetch('/system/mode', {
                    method: 'POST',
                    body: JSON.stringify({ mode: next }),
                  });
                }}
                className="px-2.5 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-[11px] font-mono"
              >
                Switch to {streamMode === 'simulation' ? 'Condense Live' : 'Simulation'}
              </button>
            )}
          </div>
          <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800 text-xs font-mono space-y-1.5">
            <div>
              Active Mode: <span className="text-cyan-300">{streamMode.toUpperCase()}</span>
            </div>
            <div>
              Stream Status: <span className="text-amber-300">{streamStatus}</span>
            </div>
            {condenseInfo && (
              <>
                <div>Topic: {String(condenseInfo.topic)}</div>
                <div>Consumer Group: {String(condenseInfo.consumerGroup)}</div>
                <div>Bootstrap: {String(condenseInfo.bootstrapServers)}</div>
                <div>Messages Consumed: {String(condenseInfo.messagesConsumed ?? 0)}</div>
                {Boolean(condenseInfo.lastError) && (
                  <div className="text-red-300">Note: {String(condenseInfo.lastError)}</div>
                )}
              </>
            )}
          </div>
          <div className="text-[11px] text-slate-400 leading-relaxed">
            To connect a real Condense stream, set <code className="text-cyan-300">CONDENSE_BOOTSTRAP_SERVERS</code>,{' '}
            <code className="text-cyan-300">CONDENSE_TOPIC</code>, and{' '}
            <code className="text-cyan-300">CONDENSE_API_KEY</code> in <code className="text-cyan-300">.env</code>,
            or push live JSON telemetry packets to <code className="text-cyan-300">POST /api/condense/ingest</code>.
          </div>
        </div>
      </div>
    </div>
  );
};
