import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { useAppStore, type PageId } from '../store/useAppStore';
import type { UserRole } from '../../../shared/contracts';

interface NavItem {
  id: PageId;
  label: string;
  section: 'OPERATIONS' | 'INTELLIGENCE' | 'GOVERNANCE';
  icon: React.FC<{ className?: string }>;
  roles?: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'command_centre', label: 'Command Centre', section: 'OPERATIONS', icon: LayoutDashboard },
  { id: 'driver_cockpit', label: 'Driver Cockpit (POV)', section: 'OPERATIONS', icon: Gauge },
  { id: 'live_vehicles', label: 'Live Vehicles', section: 'OPERATIONS', icon: Truck },
  { id: 'road_risk_map', label: 'Road Risk Map', section: 'OPERATIONS', icon: MapIcon },
  { id: 'driver_intelligence', label: 'Driver Intelligence', section: 'INTELLIGENCE', icon: Gauge },
  { id: 'collective_episodes', label: 'Collective Risk Episodes', section: 'INTELLIGENCE', icon: AlertTriangle },
  { id: 'risk_horizon', label: 'Risk Horizon', section: 'INTELLIGENCE', icon: Compass },
  { id: 'safety_relay', label: 'Safety Relay', section: 'INTELLIGENCE', icon: Radio },
  { id: 'response_monitoring', label: 'Response Monitoring', section: 'INTELLIGENCE', icon: Activity },
  { id: 'analytics', label: 'Analytics & AI Query', section: 'GOVERNANCE', icon: BarChart3 },
  { id: 'scenario_lab', label: 'Scenario Lab', section: 'GOVERNANCE', icon: FlaskConical, roles: ['SUPER_ADMIN', 'FLEET_MANAGER'] },
  { id: 'reports', label: 'Reports', section: 'GOVERNANCE', icon: FileText },
  { id: 'user_management', label: 'User Management', section: 'GOVERNANCE', icon: Users, roles: ['SUPER_ADMIN'] },
  { id: 'settings', label: 'Settings', section: 'GOVERNANCE', icon: Settings },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    activePage,
    setActivePage,
    sidebarCollapsed,
    toggleSidebar,
    streamMode,
    streamStatus,
    wsConnected,
    lastTelemetryPulseAt,
    globalSearch,
    setGlobalSearch,
    notifications,
    markNotificationRead,
    logout,
  } = useAppStore();

  const [notifOpen, setNotifOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const isPulsing = Date.now() - lastTelemetryPulseAt < 1800;

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role))
  );

  const statusBadgeColor =
    streamStatus === 'SIMULATION CONNECTED'
      ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
      : streamStatus === 'CONDENSE CONNECTED'
      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
      : 'bg-red-500/10 text-red-300 border-red-500/30';

  return (
    <div className="min-h-screen bg-[#090d14] text-slate-100 flex flex-col overflow-x-hidden">
      {/* TOP BAR */}
      <header className="h-14 shrink-0 bg-[#0d131f] border-b border-slate-800/80 px-4 flex items-center justify-between gap-4 z-30">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Radio className="w-4 h-4" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm tracking-tight text-white">ROADPULSE AI</span>
              <span className="hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                {streamMode === 'simulation' ? 'SIMULATION MODE' : 'CONDENSE LIVE MODE'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden md:block">
              Real-Time Road Risk Intelligence Network
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-1 max-w-md">
          <div className="relative w-full">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search vehicle, segment, episode..."
              className="w-full bg-[#090d14] border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50"
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Stream Status Indicator */}
          <div
            className={`hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-full border text-[11px] font-mono ${statusBadgeColor}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                wsConnected
                  ? isPulsing
                    ? 'bg-cyan-400 animate-ping'
                    : 'bg-emerald-400'
                  : 'bg-red-400'
              }`}
            />
            <span>{streamStatus}</span>
          </div>

          {/* Notifications */}
          <div className="relative">
            <button
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2 rounded-lg bg-[#090d14] border border-slate-800 hover:border-slate-700 text-slate-300"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-cyan-500 text-slate-950 text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 bg-[#0f1623] border border-slate-800 rounded-xl shadow-2xl p-3 z-50">
                <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-800">
                  <span className="text-xs font-semibold text-white">Safety Notification Centre</span>
                  <span className="text-[10px] text-slate-400">{unreadCount} unread</span>
                </div>
                <div className="max-h-72 overflow-y-auto space-y-2">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">No notifications yet.</p>
                  ) : (
                    notifications.slice(0, 12).map((n) => (
                      <div
                        key={n.id}
                        onClick={() => markNotificationRead(n.id)}
                        className={`p-2 rounded-lg border text-xs cursor-pointer transition ${
                          n.read
                            ? 'bg-[#090d14]/50 border-slate-800/60 text-slate-400'
                            : 'bg-cyan-500/5 border-cyan-500/25 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="font-medium truncate">{n.title}</span>
                          <span className="text-[10px] font-mono text-amber-300">{n.severity}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 line-clamp-2">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Profile */}
          <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
            <div className="hidden sm:block text-right leading-tight">
              <div className="text-xs font-medium text-slate-200">{user?.name}</div>
              <div className="text-[10px] font-mono text-cyan-400 flex items-center justify-end gap-1">
                <ShieldCheck className="w-3 h-3" />
                {user?.role}
              </div>
            </div>
            <button
              onClick={logout}
              className="p-2 rounded-lg bg-[#090d14] border border-slate-800 hover:border-red-500/40 text-slate-400 hover:text-red-300 transition"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* BODY */}
      <div className="flex flex-1 min-h-0">
        {/* LEFT SIDEBAR */}
        <aside
          className={`${
            sidebarCollapsed ? 'w-16' : 'w-56'
          } shrink-0 bg-[#0b1019] border-r border-slate-800/80 flex flex-col transition-all duration-200`}
        >
          <div className="flex-1 py-3 px-2 space-y-3 overflow-y-auto">
            {(['OPERATIONS', 'INTELLIGENCE', 'GOVERNANCE'] as const).map((sec) => {
              const items = visibleNav.filter((i) => i.section === sec);
              if (items.length === 0) return null;
              return (
                <div key={sec} className="space-y-1">
                  {!sidebarCollapsed && (
                    <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-mono tracking-wider text-slate-500">
                      {sec}
                    </div>
                  )}
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setActivePage(item.id)}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition ${
                          active
                            ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-sm'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                        }`}
                        title={item.label}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>

          <button
            onClick={toggleSidebar}
            className="p-2.5 border-t border-slate-800/80 text-slate-400 hover:text-slate-200 flex items-center justify-center"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </aside>

        {/* MAIN CONTENT */}
        <main className="flex-1 min-w-0 overflow-y-auto p-4 lg:p-5">{children}</main>
      </div>
    </div>
  );
};
