import React, { useState } from 'react';
import { Box, Map as MapIcon } from 'lucide-react';
import { RoadMap2D } from '../components/RoadMap2D';
import { RoadScene3D } from '../components/RoadScene3D';
import { RightIntelligencePanel } from '../components/RightIntelligencePanel';

export const RoadRiskMapPage: React.FC = () => {
  const [mode, setMode] = useState<'2d' | '3d'>('2d');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-white">Interactive Road Risk Map</h1>
          <p className="text-xs text-slate-400">
            Geospatial corridor view and interactive 3D WebGL road-risk environment
          </p>
        </div>
        <div className="flex items-center gap-1 bg-[#0f1623] p-1 rounded-lg border border-slate-800">
          <button
            onClick={() => setMode('2d')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
              mode === '2d' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            2D Geospatial Map
          </button>
          <button
            onClick={() => setMode('3d')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
              mode === '3d' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            3D WebGL Corridor
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          {mode === '3d' ? (
            <RoadScene3D heightClass="h-[560px]" />
          ) : (
            <RoadMap2D heightClass="h-[560px]" />
          )}
        </div>
        <div className="xl:col-span-4">
          <RightIntelligencePanel />
        </div>
      </div>
    </div>
  );
};
