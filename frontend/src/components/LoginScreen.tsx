import React, { useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { ShieldAlert, Radio, Lock, Mail, ArrowRight, AlertCircle, Activity, Compass } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

const DEMO_ACCOUNTS = [
  { label: 'Super Admin', role: 'Full Control', email: 'admin@roadpulse.ai', pass: 'RoadPulse@2026' },
  { label: 'Fleet Manager', role: 'Operations', email: 'fleet@roadpulse.ai', pass: 'Fleet@2026' },
  { label: 'Safety Analyst', role: 'Investigation', email: 'analyst@roadpulse.ai', pass: 'Analyst@2026' },
  { label: 'Viewer', role: 'Read-Only', email: 'viewer@roadpulse.ai', pass: 'Viewer@2026' },
];

const AmbientCorridorScene: React.FC = () => {
  const groupRef = useRef<THREE.Group>(null);
  const pulseRef = useRef<THREE.Mesh>(null);

  const nodes = useMemo<[number, number, number][]>(
    () => [
      [-14, 0.3, -6],
      [-5, 0.3, -2],
      [4, 0.3, 3],
      [14, 0.3, 8],
    ],
    []
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.rotation.y = Math.sin(t * 0.15) * 0.25;
    }
    if (pulseRef.current) {
      const s = 1 + Math.sin(t * 2.5) * 0.18;
      pulseRef.current.scale.set(s, s, 1);
    }
  });

  return (
    <group ref={groupRef}>
      <gridHelper args={[60, 24, '#1e293b', '#0f172a']} position={[0, 0, 0]} />
      <Line points={nodes} color="#22d3ee" lineWidth={3} />
      <Line
        points={[
          [-14, 0.2, 8],
          [0, 0.2, 6],
          [14, 0.2, -5],
        ]}
        color="#334155"
        lineWidth={1.5}
      />
      {nodes.map((p, idx) => (
        <mesh key={idx} position={p}>
          <boxGeometry args={[0.9, 0.5, 1.8]} />
          <meshStandardMaterial
            color={idx === 2 ? '#f59e0b' : '#22d3ee'}
            emissive={idx === 2 ? '#f59e0b' : '#22d3ee'}
            emissiveIntensity={0.65}
          />
        </mesh>
      ))}
      <mesh ref={pulseRef} rotation={[-Math.PI / 2, 0, 0]} position={[4, 0.08, 3]}>
        <ringGeometry args={[1.8, 2.3, 32]} />
        <meshBasicMaterial color="#f59e0b" transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

export const LoginScreen: React.FC = () => {
  const login = useAppStore((s) => s.login);
  const [email, setEmail] = useState('admin@roadpulse.ai');
  const [password, setPassword] = useState('RoadPulse@2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [webglOk, setWebglOk] = useState(true);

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
    <div className="min-h-screen bg-[#070a10] text-slate-100 grid grid-cols-1 lg:grid-cols-12">
      {/* LEFT: 3D Mobility Visualization & Brand Positioning */}
      <div className="hidden lg:flex lg:col-span-7 relative flex-col justify-between p-10 overflow-hidden border-r border-slate-800/70 bg-[#070a10]">
        <div className="absolute inset-0 opacity-85">
          {webglOk ? (
            <Canvas
              camera={{ position: [0, 14, 24], fov: 42 }}
              onCreated={({ gl }) => {
                gl.domElement.addEventListener('webglcontextlost', () => setWebglOk(false));
              }}
            >
              <color attach="background" args={['#070a10']} />
              <ambientLight intensity={0.6} />
              <directionalLight position={[10, 20, 10]} intensity={1} />
              <AmbientCorridorScene />
              <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={0.5} />
            </Canvas>
          ) : null}
        </div>

        <div className="relative z-10 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-bold tracking-tight text-white">ROADPULSE AI</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/25">
                CONFIGURE 2026
              </span>
            </div>
            <p className="text-xs text-slate-400">Real-Time Road Risk Intelligence Network</p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-5 bg-[#070a10]/70 backdrop-blur-sm p-6 rounded-2xl border border-slate-800/80">
          <h2 className="font-display text-3xl font-bold leading-tight text-white">
            Every Vehicle Is a Signal.
            <span className="block text-cyan-400">Every Risk Deserves a Warning.</span>
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Transform connected-vehicle telemetry into multi-signal driver behaviour intelligence,
            corroborated collective road-risk episodes, emerging Risk Horizon trends, and preventive
            Safety Relay advisories.
          </p>
          <div className="grid grid-cols-3 gap-3 pt-1 text-xs">
            <div className="bg-[#0d131d]/90 border border-slate-800 rounded-xl p-3">
              <Activity className="w-4 h-4 text-cyan-400 mb-1" />
              <div className="font-medium text-white">Collective Correlation</div>
              <div className="text-[11px] text-slate-400">Multi-vehicle corroboration</div>
            </div>
            <div className="bg-[#0d131d]/90 border border-slate-800 rounded-xl p-3">
              <Compass className="w-4 h-4 text-amber-400 mb-1" />
              <div className="font-medium text-white">Risk Horizon</div>
              <div className="text-[11px] text-slate-400">Emerging corridor trends</div>
            </div>
            <div className="bg-[#0d131d]/90 border border-slate-800 rounded-xl p-3">
              <Radio className="w-4 h-4 text-emerald-400 mb-1" />
              <div className="font-medium text-white">Safety Relay</div>
              <div className="text-[11px] text-slate-400">Preventive vehicle alerts</div>
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: Minimal Dark Command Login Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 bg-[#090e17]">
        <div className="w-full max-w-md rp-card rounded-2xl p-7">
          <div className="flex items-center gap-3 mb-6 lg:hidden">
            <div className="h-9 w-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Radio className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-display text-base font-bold text-white">ROADPULSE AI</h1>
              <p className="text-[11px] text-slate-400">Real-Time Road Risk Intelligence</p>
            </div>
          </div>

          <div className="mb-6">
            <h1 className="font-display text-xl font-semibold text-white">Operator Sign In</h1>
            <p className="text-xs text-slate-400 mt-1">
              Authenticate to access role-permitted fleet, map, and intelligence views
            </p>
          </div>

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
                  className="w-full bg-[#070a10] border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500/60"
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
                  className="w-full bg-[#070a10] border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500/60"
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
            <div className="text-[11px] font-medium text-slate-400 mb-2.5 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              <span>Role-Based Demo Accounts</span>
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
                  className="text-left px-3 py-2 rounded-lg bg-[#070a10] hover:bg-slate-800/70 border border-slate-800 hover:border-cyan-500/30 text-[11px] text-slate-300 transition"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-cyan-300">{acc.label}</span>
                    <span className="text-[9px] font-mono text-slate-500">{acc.role}</span>
                  </div>
                  <div className="text-[10px] text-slate-500 truncate mt-0.5">{acc.email}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
