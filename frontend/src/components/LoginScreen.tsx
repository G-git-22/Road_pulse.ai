import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, Radio, Lock, Mail, ArrowRight, AlertCircle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

const DEMO_ACCOUNTS = [
  { label: 'Super Admin', email: 'admin@roadpulse.ai', pass: 'RoadPulse@2026' },
  { label: 'Fleet Manager', email: 'fleet@roadpulse.ai', pass: 'Fleet@2026' },
  { label: 'Safety Analyst', email: 'analyst@roadpulse.ai', pass: 'Analyst@2026' },
  { label: 'Viewer', email: 'viewer@roadpulse.ai', pass: 'Viewer@2026' },
];

export const LoginScreen: React.FC = () => {
  const login = useAppStore((s) => s.login);
  const [email, setEmail] = useState('admin@roadpulse.ai');
  const [password, setPassword] = useState('RoadPulse@2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#090d14] text-slate-100 flex items-center justify-center overflow-hidden p-4">
      {/* Subtle animated road-line network background */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="roadCyan" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0891b2" stopOpacity="0" />
            <stop offset="50%" stopColor="#22d3ee" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#0891b2" stopOpacity="0" />
          </linearGradient>
        </defs>
        <motion.path
          d="M -100 620 Q 380 510 740 580 T 1540 440"
          fill="none"
          stroke="url(#roadCyan)"
          strokeWidth="2"
          strokeDasharray="14 14"
          animate={{ strokeDashoffset: [0, -140] }}
          transition={{ repeat: Infinity, duration: 5, ease: 'linear' }}
        />
        <motion.path
          d="M -100 690 Q 420 590 780 650 T 1540 510"
          fill="none"
          stroke="#1e293b"
          strokeWidth="1.5"
        />
        <motion.path
          d="M -100 300 Q 460 390 880 310 T 1540 370"
          fill="none"
          stroke="url(#roadCyan)"
          strokeWidth="1.5"
          strokeDasharray="10 18"
          animate={{ strokeDashoffset: [0, 140] }}
          transition={{ repeat: Infinity, duration: 7, ease: 'linear' }}
        />
      </svg>

      <div className="relative z-10 w-full max-w-md bg-[#0f1623]/95 border border-slate-800/90 rounded-xl shadow-2xl p-7">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-10 w-10 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-white">ROADPULSE AI</h1>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                CONFIGURE 2026
              </span>
            </div>
            <p className="text-xs text-slate-400">Real-Time Road Risk Intelligence Network</p>
          </div>
        </div>

        <p className="text-xs text-slate-400 mb-5 leading-relaxed border-l-2 border-cyan-500/40 pl-3">
          Every Vehicle Is a Signal. Every Risk Deserves a Warning.
        </p>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Operator Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full bg-[#090d14] border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500/60"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full bg-[#090d14] border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500/60"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm py-2.5 transition disabled:opacity-50"
          >
            <span>{loading ? 'Authenticating...' : 'Access Command Centre'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-800/80">
          <div className="text-[11px] font-medium text-slate-400 mb-2 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            <span>Quick-Fill Role Credentials (Prototype)</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.label}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword(acc.pass);
                }}
                className="text-left px-2.5 py-1.5 rounded-md bg-[#090d14] hover:bg-slate-800/70 border border-slate-800 text-[11px] text-slate-300 transition"
              >
                <div className="font-medium text-cyan-300">{acc.label}</div>
                <div className="text-[10px] text-slate-500 truncate">{acc.email}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
