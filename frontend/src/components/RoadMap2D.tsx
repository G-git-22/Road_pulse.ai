import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { useAppStore } from '../store/useAppStore';

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
const GOOGLE_MAPS_MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string | undefined;
const CARTO_API_KEY = import.meta.env.VITE_CARTO_API_KEY as string | undefined;

const DARK_MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#0b1019' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#64748b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#070a10' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1e293b' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#334155' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#070b12' }] },
];

declare global {
  interface Window {
    google?: {
      maps: {
        Map: new (el: HTMLElement, opts: Record<string, unknown>) => unknown;
        Polyline: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void; addListener: (ev: string, cb: () => void) => void };
        Circle: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void; addListener: (ev: string, cb: () => void) => void };
        Marker: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void; addListener: (ev: string, cb: () => void) => void };
        SymbolPath: { CIRCLE: number };
      };
    };
  }
}

export const RoadMap2D: React.FC<{ heightClass?: string }> = ({ heightClass = 'h-[360px]' }) => {
  const {
    roadSegments,
    vehicles,
    episodes,
    advisories,
    setSelectedVehicleId,
    setSelectedEpisodeId,
    selectedEpisodeId,
  } = useAppStore();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const gMapRef = useRef<unknown>(null);
  const gOverlaysRef = useRef<Array<{ setMap: (m: unknown) => void }>>([]);
  const [engine, setEngine] = useState<'google' | 'leaflet'>('leaflet');

  // Attempt official Google Maps JS API when VITE_GOOGLE_MAPS_API_KEY is configured
  useEffect(() => {
    if (!GOOGLE_MAPS_API_KEY || !containerRef.current) return;
    let cancelled = false;

    const initGoogle = () => {
      if (cancelled || !containerRef.current || !window.google?.maps) return;
      gMapRef.current = new window.google.maps.Map(containerRef.current, {
        center: { lat: 12.927, lng: 77.633 },
        zoom: 13,
        mapId: GOOGLE_MAPS_MAP_ID || undefined,
        styles: GOOGLE_MAPS_MAP_ID ? undefined : DARK_MAP_STYLES,
        disableDefaultUI: false,
      });
      setEngine('google');
    };

    if (window.google?.maps) {
      initGoogle();
      return () => {
        cancelled = true;
      };
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_API_KEY)}`;
    script.async = true;
    script.onload = initGoogle;
    script.onerror = () => setEngine('leaflet');
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, []);

  // Leaflet Dark Fallback initialization
  useEffect(() => {
    if (engine === 'google' || !containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [12.927, 77.633],
      zoom: 13,
      zoomControl: true,
      attributionControl: false,
    });

    const cartoUrl = CARTO_API_KEY
      ? `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?api_key=${encodeURIComponent(CARTO_API_KEY)}`
      : 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';

    L.tileLayer(cartoUrl, {
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [engine]);

  // Render overlays for Google Maps or Leaflet
  useEffect(() => {
    if (engine === 'google' && gMapRef.current && window.google?.maps) {
      for (const o of gOverlaysRef.current) o.setMap(null);
      gOverlaysRef.current = [];
      const gm = window.google.maps;

      for (const seg of roadSegments) {
        const ep = episodes.find(
          (e) => e.road_segment_id === seg.id && (e.status === 'OPEN' || e.status === 'INVESTIGATING')
        );
        const color = ep?.severity === 'HIGH' ? '#ef4444' : ep ? '#f59e0b' : '#22d3ee';
        const line = new gm.Polyline({
          path: [
            { lat: seg.startLat, lng: seg.startLon },
            { lat: seg.endLat, lng: seg.endLon },
          ],
          strokeColor: color,
          strokeWeight: ep ? 6 : 3,
          strokeOpacity: ep ? 0.9 : 0.6,
        });
        line.setMap(gMapRef.current);
        if (ep) line.addListener('click', () => setSelectedEpisodeId(ep.episode_id));
        gOverlaysRef.current.push(line);
      }

      for (const ep of episodes) {
        if (ep.status === 'RESOLVED' || ep.status === 'EXPIRED') continue;
        const color = ep.severity === 'HIGH' ? '#ef4444' : '#f59e0b';
        const circle = new gm.Circle({
          center: { lat: ep.centroid_lat, lng: ep.centroid_lon },
          radius: 260,
          strokeColor: color,
          fillColor: color,
          fillOpacity: 0.2,
          strokeWeight: 2,
        });
        circle.setMap(gMapRef.current);
        circle.addListener('click', () => setSelectedEpisodeId(ep.episode_id));
        gOverlaysRef.current.push(circle);
      }

      for (const v of vehicles) {
        const color = v.risk_state === 'HIGH' ? '#ef4444' : v.risk_state === 'ELEVATED' ? '#f59e0b' : '#22d3ee';
        const marker = new gm.Marker({
          position: { lat: v.latitude, lng: v.longitude },
          title: `${v.vehicle_id} · ${v.speed_kmh.toFixed(0)} km/h`,
          icon: {
            path: gm.SymbolPath.CIRCLE,
            scale: 7,
            fillColor: color,
            fillOpacity: 1,
            strokeColor: '#070a10',
            strokeWeight: 2,
          },
        });
        marker.setMap(gMapRef.current);
        marker.addListener('click', () => setSelectedVehicleId(v.vehicle_id));
        gOverlaysRef.current.push(marker);
      }
      return;
    }

    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    for (const seg of roadSegments) {
      const ep = episodes.find(
        (e) => e.road_segment_id === seg.id && (e.status === 'OPEN' || e.status === 'INVESTIGATING')
      );
      const color =
        ep?.severity === 'HIGH'
          ? '#ef4444'
          : ep?.severity === 'ELEVATED'
          ? '#f59e0b'
          : ep?.severity === 'WATCH'
          ? '#eab308'
          : '#22d3ee';

      const line = L.polyline(
        [
          [seg.startLat, seg.startLon],
          [seg.endLat, seg.endLon],
        ],
        {
          color,
          weight: ep ? 7 : 4,
          opacity: ep ? 0.9 : 0.55,
        }
      ).addTo(group);

      line.bindTooltip(`${seg.id}: ${seg.name} (${seg.corridor})`, { sticky: true });
      if (ep) {
        line.on('click', () => setSelectedEpisodeId(ep.episode_id));
      }
    }

    for (const ep of episodes) {
      if (ep.status === 'RESOLVED' || ep.status === 'EXPIRED') continue;
      const color = ep.severity === 'HIGH' ? '#ef4444' : '#f59e0b';
      const circle = L.circle([ep.centroid_lat, ep.centroid_lon], {
        radius: 260,
        color,
        fillColor: color,
        fillOpacity: 0.22,
        weight: 2,
      }).addTo(group);

      circle.bindTooltip(
        `${ep.episode_id} (${ep.severity}) — ${ep.supporting_vehicle_count} vehicles`,
        { direction: 'top' }
      );
      circle.on('click', () => setSelectedEpisodeId(ep.episode_id));

      if (selectedEpisodeId === ep.episode_id) {
        map.panTo([ep.centroid_lat, ep.centroid_lon], { animate: true });
      }
    }

    for (const v of vehicles) {
      const color =
        v.risk_state === 'HIGH'
          ? '#ef4444'
          : v.risk_state === 'ELEVATED'
          ? '#f59e0b'
          : '#22d3ee';

      const hasAdvisory = advisories.some(
        (a) => a.target_vehicle_id === v.vehicle_id && !a.acknowledged
      );

      const marker = L.circleMarker([v.latitude, v.longitude], {
        radius: hasAdvisory ? 9 : 7,
        color: hasAdvisory ? '#f59e0b' : '#0f172a',
        weight: 2,
        fillColor: color,
        fillOpacity: v.stale ? 0.4 : 0.95,
      }).addTo(group);

      marker.bindTooltip(
        `${v.vehicle_id} · ${v.speed_kmh.toFixed(0)} km/h · ${v.road_segment_id ?? ''}${
          v.is_simulated ? ' [SIM]' : ''
        }`,
        { direction: 'top' }
      );
      marker.on('click', () => setSelectedVehicleId(v.vehicle_id));
    }
  }, [engine, roadSegments, vehicles, episodes, advisories, selectedEpisodeId, setSelectedVehicleId, setSelectedEpisodeId]);

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-800/90 bg-[#070a10]`}>
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="absolute bottom-2 left-2 z-10 bg-[#070a10]/90 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[10px] font-mono text-slate-300 flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-cyan-400" /> Normal
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-amber-400" /> Elevated / Advisory
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-red-500" /> High Risk Episode
        </span>
        <span className="text-slate-500 border-l border-slate-800 pl-2">
          {engine === 'google' ? 'Google Maps JS API' : 'Leaflet Dark Map'}
        </span>
      </div>
    </div>
  );
};
