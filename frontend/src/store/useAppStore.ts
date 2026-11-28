import { create } from 'zustand';
import { apiFetch, getStoredToken, setStoredToken } from '../api/client';
import type {
  AdvisoryResponse,
  DataSourceMode,
  DriverEvent,
  RiskEpisode,
  RoadSegmentDef,
  SafetyAdvisory,
  StreamStatus,
  UserRole,
  VehicleState,
  WSMessage,
} from '../../../shared/contracts';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface HorizonSegment {
  road_segment_id: string;
  segment_name: string;
  corridor: string;
  trend_state: string;
  trend_score: number;
  label: string;
  recent_event_count: number;
  distinct_vehicle_count: number;
  active_episode_id: string | null;
  explanation: string;
  updated_at_utc: string;
}

export interface AppNotification {
  id: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  entity_type: string | null;
  entity_id: string | null;
  read: number | boolean;
  created_at_utc: string;
}

export type PageId =
  | 'command_centre'
  | 'driver_cockpit'
  | 'live_vehicles'
  | 'driver_intelligence'
  | 'road_risk_map'
  | 'collective_episodes'
  | 'risk_horizon'
  | 'safety_relay'
  | 'response_monitoring'
  | 'analytics'
  | 'scenario_lab'
  | 'reports'
  | 'user_management'
  | 'settings';

interface AppState {
  user: AuthUser | null;
  authChecked: boolean;
  activePage: PageId;
  sidebarCollapsed: boolean;
  wsConnected: boolean;
  lastTelemetryPulseAt: number;
  streamMode: DataSourceMode;
  streamStatus: StreamStatus;
  simRunning: boolean;
  simPaused: boolean;
  simScenario: string;

  roadSegments: RoadSegmentDef[];
  vehicles: VehicleState[];
  events: DriverEvent[];
  episodes: RiskEpisode[];
  horizonSegments: HorizonSegment[];
  advisories: SafetyAdvisory[];
  responses: AdvisoryResponse[];
  notifications: AppNotification[];

  selectedVehicleId: string | null;
  selectedEpisodeId: string | null;
  globalSearch: string;

  setActivePage: (page: PageId) => void;
  toggleSidebar: () => void;
  setSelectedVehicleId: (id: string | null) => void;
  setSelectedEpisodeId: (id: string | null) => void;
  setGlobalSearch: (q: string) => void;

  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  restoreSession: () => Promise<void>;
  bootstrapData: () => Promise<void>;
  connectWebSocket: () => void;
  disconnectWebSocket: () => void;
  markNotificationRead: (id: string) => Promise<void>;
}

let wsInstance: WebSocket | null = null;
let reconnectTimer: number | null = null;
let lastSeq = 0;

export const useAppStore = create<AppState>((set, get) => ({
  user: null,
  authChecked: false,
  activePage: 'command_centre',
  sidebarCollapsed: false,
  wsConnected: false,
  lastTelemetryPulseAt: 0,
  streamMode: 'simulation',
  streamStatus: 'SIMULATION CONNECTED',
  simRunning: false,
  simPaused: false,
  simScenario: 'normal_driving',

  roadSegments: [],
  vehicles: [],
  events: [],
  episodes: [],
  horizonSegments: [],
  advisories: [],
  responses: [],
  notifications: [],

  selectedVehicleId: null,
  selectedEpisodeId: null,
  globalSearch: '',

  setActivePage: (page) => set({ activePage: page }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSelectedVehicleId: (id) =>
    set({ selectedVehicleId: id, selectedEpisodeId: id ? null : get().selectedEpisodeId }),
  setSelectedEpisodeId: (id) =>
    set({ selectedEpisodeId: id, selectedVehicleId: id ? null : get().selectedVehicleId }),
  setGlobalSearch: (q) => set({ globalSearch: q }),

  login: async (email, password) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    set({ user: res.user, authChecked: true });
    await get().bootstrapData();
    get().connectWebSocket();
  },

  logout: async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    get().disconnectWebSocket();
    set({ user: null, activePage: 'command_centre' });
  },

  restoreSession: async () => {
    const token = getStoredToken();
    if (!token) {
      set({ authChecked: true });
      return;
    }
    try {
      const res = await apiFetch<{ user: AuthUser }>('/auth/me');
      set({ user: res.user, authChecked: true });
      await get().bootstrapData();
      get().connectWebSocket();
    } catch {
      setStoredToken(null);
      set({ user: null, authChecked: true });
    }
  },

  bootstrapData: async () => {
    const [segments, vehicles, events, episodes, horizon, advisories, responses, notifications, stream] =
      await Promise.all([
        apiFetch<RoadSegmentDef[]>('/road-segments'),
        apiFetch<VehicleState[]>('/vehicles'),
        apiFetch<DriverEvent[]>('/events'),
        apiFetch<RiskEpisode[]>('/risk/episodes'),
        apiFetch<{ segments: HorizonSegment[] }>('/risk/horizon'),
        apiFetch<SafetyAdvisory[]>('/advisories'),
        apiFetch<AdvisoryResponse[]>('/advisories/responses'),
        apiFetch<AppNotification[]>('/notifications'),
        apiFetch<{
          mode: DataSourceMode;
          status: StreamStatus;
          simulation: { running: boolean; paused: boolean; scenario: string };
        }>('/system/stream-status'),
      ]);

    set({
      roadSegments: segments,
      vehicles,
      events,
      episodes,
      horizonSegments: horizon.segments,
      advisories,
      responses,
      notifications,
      streamMode: stream.mode,
      streamStatus: stream.status,
      simRunning: stream.simulation.running,
      simPaused: stream.simulation.paused,
      simScenario: stream.simulation.scenario,
    });
  },

  connectWebSocket: () => {
    if (wsInstance && (wsInstance.readyState === WebSocket.OPEN || wsInstance.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsInstance = ws;

    ws.onopen = () => {
      set({ wsConnected: true });
    };

    ws.onclose = () => {
      set({ wsConnected: false });
      wsInstance = null;
      if (get().user) {
        if (reconnectTimer) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(() => get().connectWebSocket(), 2500);
      }
    };

    ws.onerror = () => {
      set({ wsConnected: false });
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as WSMessage<unknown>;
        if (msg.seq <= lastSeq && msg.seq > 1) return; // dedup out-of-order
        lastSeq = msg.seq;

        switch (msg.type) {
          case 'telemetry.received':
            set({ lastTelemetryPulseAt: Date.now() });
            break;
          case 'vehicle.updated': {
            const v = msg.payload as VehicleState;
            set((s) => {
              const idx = s.vehicles.findIndex((item) => item.vehicle_id === v.vehicle_id);
              const next = [...s.vehicles];
              if (idx >= 0) next[idx] = v;
              else next.push(v);
              return { vehicles: next };
            });
            break;
          }
          case 'driver.event.created': {
            const evt = msg.payload as DriverEvent;
            set((s) => ({ events: [evt, ...s.events.filter((e) => e.event_id !== evt.event_id)].slice(0, 200) }));
            break;
          }
          case 'risk.episode.created':
          case 'risk.episode.updated':
          case 'risk.episode.resolved': {
            const ep = msg.payload as RiskEpisode;
            set((s) => {
              const idx = s.episodes.findIndex((item) => item.episode_id === ep.episode_id);
              const next = [...s.episodes];
              if (idx >= 0) next[idx] = ep;
              else next.unshift(ep);
              return { episodes: next };
            });
            break;
          }
          case 'risk.horizon.updated': {
            set({ horizonSegments: msg.payload as HorizonSegment[] });
            break;
          }
          case 'safety.advisory.created':
          case 'safety.advisory.delivered': {
            const adv = msg.payload as SafetyAdvisory;
            set((s) => ({
              advisories: [adv, ...s.advisories.filter((a) => a.advisory_id !== adv.advisory_id)],
            }));
            break;
          }
          case 'advisory.response.updated': {
            const resp = msg.payload as AdvisoryResponse;
            set((s) => ({
              responses: [resp, ...s.responses.filter((r) => r.response_id !== resp.response_id)],
            }));
            break;
          }
          case 'stream.status.changed': {
            const st = msg.payload as {
              mode: DataSourceMode;
              status: StreamStatus;
              simulation: { running: boolean; paused: boolean; scenario: string };
            };
            set({
              streamMode: st.mode,
              streamStatus: st.status,
              simRunning: st.simulation.running,
              simPaused: st.simulation.paused,
              simScenario: st.simulation.scenario,
            });
            break;
          }
          case 'notification.created': {
            const ntf = msg.payload as AppNotification;
            set((s) => ({ notifications: [ntf, ...s.notifications].slice(0, 50) }));
            break;
          }
        }
      } catch {
        // ignore malformed WS frames
      }
    };
  },

  disconnectWebSocket: () => {
    if (reconnectTimer) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (wsInstance) {
      wsInstance.close();
      wsInstance = null;
    }
    set({ wsConnected: false });
  },

  markNotificationRead: async (id) => {
    await apiFetch(`/notifications/${id}/read`, { method: 'POST' });
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  },
}));
