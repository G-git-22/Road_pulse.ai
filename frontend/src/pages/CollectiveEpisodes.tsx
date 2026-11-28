import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileDown, MessageSquarePlus, Search } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../api/client';
import type { EpisodeStatus } from '../../../shared/contracts';

export const CollectiveEpisodes: React.FC = () => {
  const { user, episodes, events, advisories, setSelectedEpisodeId, selectedEpisodeId } = useAppStore();
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [noteInput, setNoteInput] = useState('');
  const [busy, setBusy] = useState(false);

  const canModify =
    user?.role === 'SUPER_ADMIN' || user?.role === 'FLEET_MANAGER' || user?.role === 'SAFETY_ANALYST';

  const filtered = episodes.filter((ep) =>
    statusFilter === 'ALL' ? true : ep.status === statusFilter
  );

  const activeEp =
    episodes.find((ep) => ep.episode_id === selectedEpisodeId) ?? filtered[0] ?? null;

  const updateStatus = async (episodeId: string, status: EpisodeStatus) => {
    setBusy(true);
    try {
      await apiFetch(`/risk/episodes/${episodeId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
    } finally {
      setBusy(false);
    }
  };

  const addNote = async (episodeId: string) => {
    if (!noteInput.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/risk/episodes/${episodeId}`, {
        method: 'PATCH',
        body: JSON.stringify({ note: noteInput.trim() }),
      });
      setNoteInput('');
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    const csv = await apiFetch<string>('/analytics/export/csv');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'roadpulse-collective-episodes.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Collective Road-Risk Episodes</h1>
          <p className="text-xs text-slate-400">
            Multi-vehicle spatial-temporal correlation workspace with evidence audit trail
          </p>
        </div>

        <div className="flex items-center gap-2">
          {['ALL', 'OPEN', 'INVESTIGATING', 'RESOLVED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono border ${
                statusFilter === st
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                  : 'bg-[#0f1623] border-slate-800 text-slate-400'
              }`}
            >
              {st}
            </button>
          ))}
          <button
            onClick={exportCsv}
            className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#0f1623] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500">
              No collective episodes match this filter.
            </div>
          ) : (
            filtered.map((ep) => (
              <button
                key={ep.episode_id}
                onClick={() => setSelectedEpisodeId(ep.episode_id)}
                className={`w-full text-left p-3.5 rounded-xl border transition ${
                  activeEp?.episode_id === ep.episode_id
                    ? 'bg-cyan-500/10 border-cyan-500/40'
                    : 'bg-[#0f1623] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-amber-300 font-semibold">
                    {ep.episode_id} · {ep.road_segment_id}
                  </span>
                  <span className="text-slate-400">{ep.status}</span>
                </div>
                <p className="text-xs text-slate-300 mt-1.5">{ep.evidence_summary}</p>
                <div className="flex items-center justify-between mt-2 text-[10px] font-mono text-slate-500">
                  <span>{ep.supporting_vehicle_count} distinct vehicles</span>
                  <span>{ep.severity}</span>
                </div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-7">
          {activeEp ? (
            <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span className="font-mono text-xs text-amber-300">{activeEp.episode_id}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      {activeEp.status}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-white mt-1">
                    Road Segment {activeEp.road_segment_id} · {activeEp.severity} Risk
                  </h2>
                </div>

                {canModify && (
                  <div className="flex items-center gap-2">
                    <button
                      disabled={busy}
                      onClick={() => updateStatus(activeEp.episode_id, 'INVESTIGATING')}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs"
                    >
                      <Search className="w-3 h-3" />
                      Investigate
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => updateStatus(activeEp.episode_id, 'RESOLVED')}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      Resolve
                    </button>
                  </div>
                )}
              </div>

              <div className="bg-[#090d14] p-3.5 rounded-lg border border-slate-800">
                <div className="text-xs font-semibold text-cyan-300 mb-1">
                  Grounded Evidence Explanation
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{activeEp.ai_explanation}</p>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-400 uppercase mb-2">
                  Supporting Events ({activeEp.contributing_event_ids.length})
                </div>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {events
                    .filter((e) => activeEp.contributing_event_ids.includes(e.event_id))
                    .map((ev) => (
                      <div
                        key={ev.event_id}
                        className="bg-[#090d14] p-2.5 rounded border border-slate-800 text-xs flex justify-between gap-2"
                      >
                        <div>
                          <span className="font-mono text-cyan-300">{ev.vehicle_id}</span> ·{' '}
                          <span className="text-slate-300">{ev.explanation}</span>
                        </div>
                        <span className="font-mono text-[11px] text-amber-300 shrink-0">
                          {ev.severity}
                        </span>
                      </div>
                    ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-400 uppercase mb-1.5">
                  Safety Advisories Triggered (
                  {advisories.filter((a) => a.episode_id === activeEp.episode_id).length})
                </div>
                <div className="text-xs text-slate-400">
                  {advisories
                    .filter((a) => a.episode_id === activeEp.episode_id)
                    .map((a) => `${a.advisory_id} -> ${a.target_vehicle_id}`)
                    .join(', ') || 'None issued yet'}
                </div>
              </div>

              {canModify && (
                <div className="pt-2 border-t border-slate-800">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Add investigator note..."
                      className="flex-1 bg-[#090d14] border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200"
                    />
                    <button
                      disabled={busy}
                      onClick={() => addNote(activeEp.episode_id)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      Add Note
                    </button>
                  </div>
                  {activeEp.notes.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {activeEp.notes.map((n, i) => (
                        <div key={i} className="text-[11px] font-mono text-slate-400">
                          {n}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
              Select a collective episode to inspect evidence and manage its lifecycle.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
