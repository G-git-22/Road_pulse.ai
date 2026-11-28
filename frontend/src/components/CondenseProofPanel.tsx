import React, { useEffect, useState } from 'react';
import { Activity, ArrowRight, CheckCircle2, Radio, XCircle } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAppStore } from '../store/useAppStore';

interface CondenseTraceItem {
  event_id: string;
  vehicle_id: string;
  road_segment_id: string | null;
  status: 'ACCEPTED' | 'REJECTED';
  quality_score: number;
  timestamp_utc: string;
}

interface StreamStatusResponse {
  mode: 'simulation' | 'condense';
  status: string;
  condense: {
    status: string;
    configured: boolean;
    topic: string;
    consumerGroup: string;
    lastConnectedUtc: string | null;
    lastProcessedUtc: string | null;
    lastError: string | null;
    messagesConsumed: number;
    messagesProcessed: number;
    messagesRejected: number;
    eventsTransformed: number;
    duplicateMessagesDropped: number;
    latencyMs: number | null;
    recentTrace: CondenseTraceItem[];
  };
}

export const CondenseProofPanel: React.FC = () => {
  const { streamMode, streamStatus, lastTelemetryPulseAt } = useAppStore();
  const [info, setInfo] = useState<StreamStatusResponse | null>(null);

  useEffect(() => {
    apiFetch<StreamStatusResponse>('/system/stream-status')
      .then(setInfo)
      .catch(() => {});
  }, [streamMode, streamStatus, lastTelemetryPulseAt]);

  const c = info?.condense;
  const isCondenseLive = streamMode === 'condense' && streamStatus === 'CONDENSE CONNECTED';

  return (
    <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className={`w-4 h-4 ${isCondenseLive ? 'text-emerald-400' : 'text-cyan-400'}`} />
          <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
            Condense Pipeline Proof & Live Stream Monitor
          </h3>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono border ${
            isCondenseLive
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : streamMode === 'simulation'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-red-500/15 border-red-500/40 text-red-300'
          }`}
        >
          {streamStatus}
        </span>
      </div>

      {/* Visual 5-Step Pipeline Trace */}
      <div className="bg-[#090d14] border border-slate-800/80 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono">
        <span className="text-cyan-300">Telemetry Input</span>
        <ArrowRight className="w-3 h-3 text-slate-600" />
        <span className="text-slate-300">Condense Processing</span>
        <ArrowRight className="w-3 h-3 text-slate-600" />
        <span className="text-amber-300">Risk Event Output</span>
        <ArrowRight className="w-3 h-3 text-slate-600" />
        <span className="text-cyan-300">ROADPULSE Consumer</span>
        <ArrowRight className="w-3 h-3 text-slate-600" />
        <span className="text-emerald-300">Website (WS)</span>
      </div>

      {/* Real Observed Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800">
          <div className="text-[10px] text-slate-500 uppercase">Incoming (Condense)</div>
          <div className="font-mono font-semibold text-white text-base mt-0.5">
            {c?.messagesConsumed ?? 0}
          </div>
        </div>
        <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800">
          <div className="text-[10px] text-slate-500 uppercase">Processed</div>
          <div className="font-mono font-semibold text-emerald-300 text-base mt-0.5">
            {c?.messagesProcessed ?? 0}
          </div>
        </div>
        <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800">
          <div className="text-[10px] text-slate-500 uppercase">Rejected / Dedup</div>
          <div className="font-mono font-semibold text-red-300 text-base mt-0.5">
            {c?.messagesRejected ?? 0}
          </div>
        </div>
        <div className="bg-[#090d14] p-2.5 rounded-lg border border-slate-800">
          <div className="text-[10px] text-slate-500 uppercase">Transformed Events</div>
          <div className="font-mono font-semibold text-cyan-300 text-base mt-0.5">
            {c?.eventsTransformed ?? 0}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
        <div className="bg-[#090d14] px-3 py-2 rounded-lg border border-slate-800 text-slate-300">
          Last Processed: <span className="text-cyan-300">{c?.lastProcessedUtc ?? 'None yet'}</span>
        </div>
        <div className="bg-[#090d14] px-3 py-2 rounded-lg border border-slate-800 text-slate-300">
          Latency:{' '}
          <span className="text-amber-300">
            {c?.latencyMs != null
              ? `${c.latencyMs} ms`
              : 'Unavailable — not exposed by the current pipeline'}
          </span>
        </div>
      </div>

      {c && c.recentTrace.length > 0 && (
        <div className="space-y-1">
          <div className="text-[10px] font-mono text-slate-400 uppercase flex items-center gap-1">
            <Activity className="w-3 h-3 text-cyan-400" />
            Recent Condense Packet Trace
          </div>
          {c.recentTrace.slice(0, 3).map((t) => (
            <div
              key={t.event_id}
              className="bg-[#090d14] px-2.5 py-1.5 rounded border border-slate-800/80 flex items-center justify-between text-[11px] font-mono"
            >
              <span className="flex items-center gap-1.5 text-slate-200">
                {t.status === 'ACCEPTED' ? (
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                ) : (
                  <XCircle className="w-3 h-3 text-red-400" />
                )}
                {t.vehicle_id} · {t.road_segment_id ?? 'GPS'}
              </span>
              <span className="text-slate-400">
                Q:{t.quality_score}% · {t.timestamp_utc.slice(11, 19)}Z
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
