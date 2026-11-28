import React from 'react';
import { FileDown, Printer } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAppStore } from '../store/useAppStore';

export const ReportsPage: React.FC = () => {
  const { episodes, advisories, events, streamMode } = useAppStore();

  const downloadCsv = async () => {
    const csv = await apiFetch<string>('/analytics/export/csv');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'roadpulse-safety-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Safety Intelligence Reports</h1>
          <p className="text-xs text-slate-400">
            Exportable operational summaries and printable incident evidence reports
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={downloadCsv}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
          >
            <FileDown className="w-3.5 h-3.5" /> Export Episodes CSV
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f1623] border border-slate-700 text-slate-200 text-xs"
          >
            <Printer className="w-3.5 h-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="border-b border-slate-800 pb-3 flex justify-between items-center">
          <div>
            <h2 className="text-sm font-semibold text-white">ROADPULSE AI — Operational Summary</h2>
            <p className="text-[11px] text-slate-400">
              Data Source: {streamMode.toUpperCase()} · Generated {new Date().toISOString()}
            </p>
          </div>
          <span className="text-[10px] font-mono px-2 py-1 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
            PROTOTYPE REPORT
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800">
            <div className="text-slate-500">Driver Events</div>
            <div className="font-mono text-lg text-white mt-0.5">{events.length}</div>
          </div>
          <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800">
            <div className="text-slate-500">Collective Episodes</div>
            <div className="font-mono text-lg text-amber-300 mt-0.5">{episodes.length}</div>
          </div>
          <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800">
            <div className="text-slate-500">Advisories Issued</div>
            <div className="font-mono text-lg text-cyan-300 mt-0.5">{advisories.length}</div>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-300 uppercase">Episode Evidence Log</h3>
          {episodes.length === 0 ? (
            <p className="text-xs text-slate-500">No episodes recorded in the current session.</p>
          ) : (
            episodes.map((ep) => (
              <div key={ep.episode_id} className="bg-[#090d14] p-3 rounded-lg border border-slate-800 text-xs">
                <div className="font-mono text-amber-300">
                  {ep.episode_id} · {ep.road_segment_id} · {ep.severity} ({ep.status})
                </div>
                <p className="text-slate-300 mt-1">{ep.ai_explanation}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
