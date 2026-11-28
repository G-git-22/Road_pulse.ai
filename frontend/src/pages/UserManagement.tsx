import React, { useEffect, useState } from 'react';
import { UserPlus, Users } from 'lucide-react';
import { apiFetch } from '../api/client';
import type { UserRole } from '../../../shared/contracts';

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: number;
  last_login_utc: string | null;
}

interface AuditRow {
  id: string;
  actor_email: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  created_at_utc: string;
}

export const UserManagement: React.FC = () => {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('SAFETY_ANALYST');
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const [u, a] = await Promise.all([
      apiFetch<UserRow[]>('/users'),
      apiFetch<AuditRow[]>('/audit-logs'),
    ]);
    setUsers(u);
    setLogs(a);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify({ email, name, password, role }),
      });
      setEmail('');
      setName('');
      setPassword('');
      setMsg('User created successfully.');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to create user');
    }
  };

  const toggleActive = async (u: UserRow) => {
    await apiFetch(`/users/${u.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !u.active }),
    });
    await load();
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-white">User Management & Audit Trail</h1>
        <p className="text-xs text-slate-400">
          Role-based access administration and immutable operational audit logs
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-[#0f1623] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white uppercase">
            <Users className="w-4 h-4 text-cyan-400" />
            Registered Operators
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#090d14] text-slate-400 font-mono text-[11px]">
                <tr>
                  <th className="px-3 py-2">Name / Email</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3 py-2">
                      <div className="text-white font-medium">{u.name}</div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-cyan-300">{u.role}</td>
                    <td className="px-3 py-2 font-mono">
                      {u.active ? (
                        <span className="text-emerald-300">ACTIVE</span>
                      ) : (
                        <span className="text-red-300">DISABLED</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        onClick={() => toggleActive(u)}
                        className="px-2 py-1 rounded bg-[#090d14] border border-slate-700 text-[11px] text-slate-300"
                      >
                        {u.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0f1623] border border-slate-800 rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-white uppercase mb-3">
            <UserPlus className="w-4 h-4 text-cyan-400" />
            Create New Operator
          </div>
          {msg && <div className="mb-3 text-xs text-cyan-300">{msg}</div>}
          <form onSubmit={createUser} className="space-y-3 text-xs">
            <input
              type="text"
              placeholder="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full bg-[#090d14] border border-slate-800 rounded-lg px-3 py-2 text-white"
            />
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full bg-[#090d14] border border-slate-800 rounded-lg px-3 py-2 text-white"
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full bg-[#090d14] border border-slate-800 rounded-lg px-3 py-2 text-white"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full bg-[#090d14] border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
            >
              <option value="SUPER_ADMIN">SUPER_ADMIN</option>
              <option value="FLEET_MANAGER">FLEET_MANAGER</option>
              <option value="SAFETY_ANALYST">SAFETY_ANALYST</option>
              <option value="VIEWER">VIEWER</option>
            </select>
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
            >
              Create User
            </button>
          </form>
        </div>
      </div>

      <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-4">
        <h2 className="text-xs font-semibold text-white uppercase mb-2.5">Recent Audit Logs</h2>
        <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs font-mono">
          {logs.slice(0, 20).map((l) => (
            <div key={l.id} className="bg-[#090d14] px-3 py-1.5 rounded border border-slate-800/70 flex justify-between gap-2">
              <span className="text-cyan-300">
                {l.action} · {l.target_type} ({l.target_id})
              </span>
              <span className="text-slate-500">
                {l.actor_email ?? 'system'} · {l.created_at_utc}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
