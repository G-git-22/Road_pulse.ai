import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useAppStore } from '../store/useAppStore';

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

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [12.927, 77.633],
      zoom: 13,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    // Ensure Leaflet calculates container size accurately after layout paint
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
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
  }, [roadSegments, vehicles, episodes, advisories, selectedEpisodeId, setSelectedVehicleId, setSelectedEpisodeId]);

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-800 bg-[#090d14]`}>
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="absolute bottom-2 left-2 z-10 bg-[#090d14]/90 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[10px] font-mono text-slate-300 flex items-center gap-3">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-cyan-400" /> Normal
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-amber-400" /> Elevated / Advisory
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-red-500" /> High Risk Episode
        </span>
      </div>
    </div>
  );
};
