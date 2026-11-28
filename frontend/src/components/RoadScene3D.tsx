import React, { useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import { useAppStore } from '../store/useAppStore';
import { RoadMap2D } from './RoadMap2D';
import type { RiskEpisode, RoadSegmentDef, VehicleState } from '../../../shared/contracts';

const RiskRingMesh: React.FC<{
  position: [number, number, number];
  severity: string;
  onClick: () => void;
}> = ({ position, severity, onClick }) => {
  const ringRef = useRef<THREE.Mesh>(null);
  const outerRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ringRef.current) {
      const s = 1 + Math.sin(t * 3.5) * 0.16;
      ringRef.current.scale.set(s, s, 1);
    }
    if (outerRef.current) {
      const s2 = 1 + ((t * 0.8) % 1) * 0.9;
      outerRef.current.scale.set(s2, s2, 1);
      const mat = outerRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.65 * (1 - ((t * 0.8) % 1));
    }
  });
  const color = severity === 'HIGH' ? '#ef4444' : '#f59e0b';
  return (
    <group position={position} onClick={onClick}>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.09, 0]}>
        <ringGeometry args={[2.0, 2.9, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={outerRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
        <ringGeometry args={[2.9, 3.3, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 2.5, 0]}>
        <cylinderGeometry args={[0.14, 0.14, 5.0, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.75} transparent opacity={0.75} />
      </mesh>
    </group>
  );
};

const RoadSegmentMesh: React.FC<{ seg: RoadSegmentDef; hasEpisode: boolean; severity?: string }> = ({
  seg,
  hasEpisode,
  severity,
}) => {
  const { midX, midZ, length, angle } = useMemo(() => {
    const dx = seg.x3dEnd[0] - seg.x3dStart[0];
    const dz = seg.x3dEnd[1] - seg.x3dStart[1];
    return {
      midX: (seg.x3dStart[0] + seg.x3dEnd[0]) / 2,
      midZ: (seg.x3dStart[1] + seg.x3dEnd[1]) / 2,
      length: Math.hypot(dx, dz),
      angle: Math.atan2(dx, dz),
    };
  }, [seg]);

  const edgeColor =
    hasEpisode && severity === 'HIGH' ? '#ef4444' : hasEpisode ? '#f59e0b' : '#22d3ee';

  return (
    <group position={[midX, 0.03, midZ]} rotation={[0, angle, 0]}>
      {/* Asphalt road deck */}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[4.4, length]} />
        <meshStandardMaterial color="#111827" roughness={0.85} metalness={0.1} />
      </mesh>
      {/* Left & right corridor edge lines */}
      <Line
        points={[
          [-2.1, 0.04, -length / 2],
          [-2.1, 0.04, length / 2],
        ]}
        color={edgeColor}
        lineWidth={hasEpisode ? 3 : 1.5}
      />
      <Line
        points={[
          [2.1, 0.04, -length / 2],
          [2.1, 0.04, length / 2],
        ]}
        color={edgeColor}
        lineWidth={hasEpisode ? 3 : 1.5}
      />
      {/* Dashed center lane line */}
      <Line
        points={[
          [0, 0.04, -length / 2],
          [0, 0.04, length / 2],
        ]}
        color="#475569"
        lineWidth={1}
        dashed
        dashSize={1.5}
        gapSize={1.2}
      />
    </group>
  );
};

const VehicleMesh: React.FC<{
  vehicle: VehicleState;
  seg: RoadSegmentDef | undefined;
  selected: boolean;
  hasAdvisory: boolean;
  onClick: () => void;
}> = ({ vehicle, seg, selected, hasAdvisory, onClick }) => {
  const groupRef = useRef<THREE.Group>(null);
  const advisoryRingRef = useRef<THREE.Mesh>(null);

  const target = useMemo(() => {
    if (!seg) return new THREE.Vector3(0, 0.7, 0);
    const t = Math.max(0, Math.min(1, vehicle.progress_on_segment));
    const x = seg.x3dStart[0] + (seg.x3dEnd[0] - seg.x3dStart[0]) * t;
    const z = seg.x3dStart[1] + (seg.x3dEnd[1] - seg.x3dStart[1]) * t;
    return new THREE.Vector3(x, 0.7, z);
  }, [seg, vehicle.progress_on_segment]);

  const yaw = useMemo(() => {
    if (!seg) return 0;
    return Math.atan2(seg.x3dEnd[0] - seg.x3dStart[0], seg.x3dEnd[1] - seg.x3dStart[1]);
  }, [seg]);

  useFrame(({ clock }) => {
    if (groupRef.current) {
      groupRef.current.position.lerp(target, 0.14);
    }
    if (advisoryRingRef.current) {
      const s = 1 + Math.sin(clock.getElapsedTime() * 5) * 0.15;
      advisoryRingRef.current.scale.set(s, s, 1);
    }
  });

  const isBraking = (vehicle.brake_position_percent ?? 0) > 15 || vehicle.abs_active;
  const color =
    vehicle.risk_state === 'HIGH'
      ? '#ef4444'
      : vehicle.risk_state === 'ELEVATED' || hasAdvisory
      ? '#f59e0b'
      : '#22d3ee';

  return (
    <group ref={groupRef} position={[target.x, target.y, target.z]} rotation={[0, yaw, 0]} onClick={onClick}>
      {/* Cargo body */}
      <mesh castShadow>
        <boxGeometry args={[1.35, 1.05, 2.8]} />
        <meshStandardMaterial
          color={selected ? '#f8fafc' : '#1e293b'}
          emissive={color}
          emissiveIntensity={selected ? 0.45 : 0.22}
          metalness={0.45}
          roughness={0.35}
        />
      </mesh>
      {/* Cab */}
      <mesh position={[0, -0.05, 1.6]}>
        <boxGeometry args={[1.25, 0.85, 0.75]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
      </mesh>
      {/* Headlights */}
      <mesh position={[-0.4, -0.2, 2.0]}>
        <boxGeometry args={[0.2, 0.14, 0.08]} />
        <meshBasicMaterial color="#e0f2fe" />
      </mesh>
      <mesh position={[0.4, -0.2, 2.0]}>
        <boxGeometry args={[0.2, 0.14, 0.08]} />
        <meshBasicMaterial color="#e0f2fe" />
      </mesh>
      {/* Rear Brake Lights (glow bright red when braking/ABS) */}
      <mesh position={[-0.42, -0.15, -1.42]}>
        <boxGeometry args={[0.25, 0.16, 0.08]} />
        <meshStandardMaterial
          color={isBraking ? '#ff1e1e' : '#450a0a'}
          emissive={isBraking ? '#ef4444' : '#000000'}
          emissiveIntensity={isBraking ? 2.0 : 0}
        />
      </mesh>
      <mesh position={[0.42, -0.15, -1.42]}>
        <boxGeometry args={[0.25, 0.16, 0.08]} />
        <meshStandardMaterial
          color={isBraking ? '#ff1e1e' : '#450a0a'}
          emissive={isBraking ? '#ef4444' : '#000000'}
          emissiveIntensity={isBraking ? 2.0 : 0}
        />
      </mesh>
      {/* Advisory pulse ring around vehicle */}
      {hasAdvisory && (
        <mesh ref={advisoryRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, 0]}>
          <ringGeometry args={[1.9, 2.3, 24]} />
          <meshBasicMaterial color="#f59e0b" transparent opacity={0.85} side={THREE.DoubleSide} />
        </mesh>
      )}
      <Html position={[0, 1.65, 0]} center distanceFactor={45}>
        <div
          className={`px-1.5 py-0.5 rounded border text-[9px] font-mono whitespace-nowrap pointer-events-none ${
            hasAdvisory
              ? 'bg-amber-950/90 border-amber-400 text-amber-200'
              : 'bg-[#090d14]/90 border-slate-700 text-slate-200'
          }`}
        >
          {vehicle.vehicle_id} · {vehicle.speed_kmh.toFixed(0)} km/h{isBraking ? ' · BRAKE' : ''}
        </div>
      </Html>
    </group>
  );
};

const DriverChaseCamera: React.FC<{
  vehicle: VehicleState | undefined;
  seg: RoadSegmentDef | undefined;
}> = ({ vehicle, seg }) => {
  const { camera } = useThree();
  const desiredPos = useRef(new THREE.Vector3(0, 12, 24));
  const desiredLook = useRef(new THREE.Vector3(0, 1, 0));

  useFrame(() => {
    if (!vehicle || !seg) return;
    const t = Math.max(0, Math.min(1, vehicle.progress_on_segment));
    const vx = seg.x3dStart[0] + (seg.x3dEnd[0] - seg.x3dStart[0]) * t;
    const vz = seg.x3dStart[1] + (seg.x3dEnd[1] - seg.x3dStart[1]) * t;
    const dx = seg.x3dEnd[0] - seg.x3dStart[0];
    const dz = seg.x3dEnd[1] - seg.x3dStart[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = dx / len;
    const nz = dz / len;

    // Position chase cam 7 units behind and 3.4 units above cab, looking 16 units ahead
    desiredPos.current.set(vx - nx * 7.5, 3.6, vz - nz * 7.5);
    desiredLook.current.set(vx + nx * 16, 1.1, vz + nz * 16);
    camera.position.lerp(desiredPos.current, 0.12);
    camera.lookAt(desiredLook.current);
  });

  return null;
};

export const RoadScene3D: React.FC<{
  heightClass?: string;
  initialPov?: 'orbital' | 'driver';
  focusVehicleId?: string | null;
}> = ({ heightClass = 'h-[360px]', initialPov = 'orbital', focusVehicleId }) => {
  const {
    roadSegments,
    vehicles,
    episodes,
    advisories,
    selectedVehicleId,
    selectedEpisodeId,
    setSelectedVehicleId,
    setSelectedEpisodeId,
  } = useAppStore();

  const [fallback2D, setFallback2D] = useState(false);
  const [povMode, setPovMode] = useState<'orbital' | 'driver'>(initialPov);

  const activeFocusId = focusVehicleId ?? selectedVehicleId ?? vehicles[0]?.vehicle_id ?? null;
  const focusedVehicle = vehicles.find((v) => v.vehicle_id === activeFocusId);
  const focusedSeg = roadSegments.find((s) => s.id === focusedVehicle?.road_segment_id);

  if (fallback2D) {
    return (
      <div className="relative">
        <button
          onClick={() => setFallback2D(false)}
          className="absolute top-2 right-2 z-20 px-2.5 py-1 rounded bg-[#0f1623] border border-slate-700 text-[11px] text-cyan-300"
        >
          Switch to 3D View
        </button>
        <RoadMap2D heightClass={heightClass} />
      </div>
    );
  }

  const activeEpisodes = episodes.filter(
    (e: RiskEpisode) => e.status === 'OPEN' || e.status === 'INVESTIGATING'
  );

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-800 bg-[#070b11]`}>
      <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5">
        <button
          onClick={() => setPovMode((m) => (m === 'orbital' ? 'driver' : 'orbital'))}
          className="px-2.5 py-1 rounded bg-[#0f1623]/90 hover:bg-slate-800 border border-cyan-500/40 text-[11px] font-mono text-cyan-300"
        >
          {povMode === 'driver' ? 'Orbital Overview' : 'Driver POV Cam'}
        </button>
        <button
          onClick={() => setFallback2D(true)}
          className="px-2.5 py-1 rounded bg-[#0f1623]/90 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-slate-200"
        >
          2D Fallback
        </button>
      </div>

      <div className="absolute top-2 left-2 z-20 px-2.5 py-1 rounded bg-[#0f1623]/90 border border-slate-800 text-[10px] font-mono text-cyan-300">
        {povMode === 'driver'
          ? `DRIVER POV · ${focusedVehicle?.vehicle_id ?? 'N/A'}`
          : 'ROADPULSE 3D CORRIDOR · ANIMATED WEBGL'}
      </div>

      <Canvas
        camera={{ position: [0, 42, 56], fov: 44 }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', () => setFallback2D(true));
        }}
      >
        <color attach="background" args={['#070b11']} />
        <fog attach="fog" args={['#070b11', 65, 160]} />
        <ambientLight intensity={0.7} />
        <directionalLight position={[20, 40, 20]} intensity={1.15} />
        <gridHelper args={[150, 30, '#1e293b', '#0f172a']} position={[0, 0, 0]} />

        {roadSegments.map((seg) => {
          const ep = activeEpisodes.find((e) => e.road_segment_id === seg.id);
          return (
            <RoadSegmentMesh
              key={seg.id}
              seg={seg}
              hasEpisode={Boolean(ep)}
              severity={ep?.severity}
            />
          );
        })}

        {activeEpisodes.map((ep) => {
          const seg = roadSegments.find((s) => s.id === ep.road_segment_id);
          if (!seg) return null;
          const midX = (seg.x3dStart[0] + seg.x3dEnd[0]) / 2;
          const midZ = (seg.x3dStart[1] + seg.x3dEnd[1]) / 2;
          return (
            <RiskRingMesh
              key={ep.episode_id}
              position={[midX, 0, midZ]}
              severity={ep.severity}
              onClick={() => setSelectedEpisodeId(ep.episode_id)}
            />
          );
        })}

        {vehicles.map((v) => {
          const seg = roadSegments.find((s) => s.id === v.road_segment_id);
          const hasAdv = advisories.some(
            (a) => a.target_vehicle_id === v.vehicle_id && !a.acknowledged
          );
          return (
            <VehicleMesh
              key={v.vehicle_id}
              vehicle={v}
              seg={seg}
              hasAdvisory={hasAdv}
              selected={
                activeFocusId === v.vehicle_id ||
                Boolean(
                  selectedEpisodeId &&
                    episodes
                      .find((e) => e.episode_id === selectedEpisodeId)
                      ?.supporting_vehicles.includes(v.vehicle_id)
                )
              }
              onClick={() => setSelectedVehicleId(v.vehicle_id)}
            />
          );
        })}

        {povMode === 'driver' ? (
          <DriverChaseCamera vehicle={focusedVehicle} seg={focusedSeg} />
        ) : (
          <OrbitControls enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2.2} />
        )}
      </Canvas>
    </div>
  );
};
