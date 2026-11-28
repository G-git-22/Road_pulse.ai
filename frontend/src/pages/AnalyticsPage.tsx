import React, { useEffect, useState } from 'react';
import { BarChart3, Bot, Send } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '../api/client';
import { useAppStore } from '../store/useAppStore';

interface FleetAnalytics {
  total_vehicles: number;
  active_vehicles: number;
  high_risk_vehicles: number;
  active_episodes: number;
  total_episodes: number;
  total_events: number;
  advisories_issued: number;
  advisory_speed_reduction_count: number;
  avg_telemetry_quality: number;
  severity_distribution: Record<string, number>;
  event_type_distribution: Record<string, number>;
}

const SAMPLE_PROMPTS = [
  'Show all high-risk episodes today.',
  'Which vehicles had repeated harsh braking?',
  'Show the latest safety advisories.',
  'Which drivers have the highest safety index?',
];

export const AnalyticsPage: React.FC = () => {
  const events = useAppStore((s) => s.events);
  const [data, setData] = useState<FleetAnalytics | null>(null);
  const [question, setQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState<{ answer: string; mode: string } | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    apiFetch<FleetAnalytics>('/analytics/fleet')
      .then(setData)
      .catch(() => {});
  }, [events.length]);

  const askAI = async (qText?: string) => {
    const q = (qText ?? question).trim();
    if (!q) return;
    setQuestion(q);
    setAsking(true);
    try {
      const res = await apiFetch<{ answer: string; mode: string }>('/ai/query', {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      });
      setAiAnswer(res);
    } finally {
      setAsking(false);
    }
  };

  const severityChart = data
    ? Object.entries(data.severity_distribution).map(([name, count]) => ({ name, count }))
    : [];

  const eventTypeChart = data
    ? Object.entries(data.event_type_distribution).map(([name, count]) => ({
        name: name.replace(/_/g, ' '),
        count,
      }))
    : [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-white">Safety Analytics & AI Query Assistant</h1>
        <p className="text-xs text-slate-400">
          Metrics computed strictly from stored telemetry, events, episodes, and advisory records
        </p>
      </div>

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-400">Avg Telemetry Quality</div>
            <div className="text-2xl font-mono font-bold text-emerald-300 mt-1">
              {data.avg_telemetry_quality}%
            </div>
          </div>
          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-400">Total Collective Episodes</div>
            <div className="text-2xl font-mono font-bold text-amber-300 mt-1">
              {data.total_episodes}
            </div>
          </div>
          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-400">Advisories Issued</div>
            <div className="text-2xl font-mono font-bold text-cyan-300 mt-1">
              {data.advisories_issued}
            </div>
          </div>
          <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-400">Post-Advisory Speed Reductions</div>
            <div className="text-2xl font-mono font-bold text-white mt-1">
              {data.advisory_speed_reduction_count}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4 text-cyan-400" />
            <h2 className="text-xs font-semibold text-white uppercase">Event Severity Distribution</h2>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={severityChart}>
                <XAxis dataKey="name" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f1623', borderColor: '#1e293b', fontSize: '12px' }}
                />
                <Bar dataKey="count" fill="#22d3ee" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4 text-amber-400" />
            <h2 className="text-xs font-semibold text-white uppercase">Detected Behaviour Categories</h2>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={eventTypeChart}>
                <XAxis dataKey="name" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f1623', borderColor: '#1e293b', fontSize: '12px' }}
                />
                <Bar dataKey="count" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Natural Language Safety Query */}
      <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-cyan-400" />
          <h2 className="text-xs font-semibold text-white uppercase">
            Natural Language Safety Query (Grounded Backend Retrieval)
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {SAMPLE_PROMPTS.map((p) => (
            <button
              key={p}
              onClick={() => askAI(p)}
              className="px-2.5 py-1 rounded-md bg-[#090d14] hover:border-cyan-500/40 border border-slate-800 text-[11px] text-slate-300"
            >
              {p}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && askAI()}
            placeholder="Ask about episodes, harsh braking vehicles, advisories, or driver scores..."
            className="flex-1 bg-[#090d14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200"
          />
          <button
            onClick={() => askAI()}
            disabled={asking}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{asking ? 'Querying...' : 'Ask'}</span>
          </button>
        </div>

        {aiAnswer && (
          <div className="bg-[#090d14] border border-cyan-500/25 rounded-lg p-3.5 text-xs text-slate-200 whitespace-pre-line">
            <div className="text-[10px] font-mono text-cyan-400 mb-1 uppercase">
              Response Mode: {aiAnswer.mode}
            </div>
            {aiAnswer.answer}
          </div>
        )}
      </div>
    </div>
  );
};
