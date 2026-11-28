import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DataSourceMode, RoadSegmentDef } from '../../shared/contracts.ts';

// Load .env from backend/ or project root if present (Node 24 built-in)
for (const envCandidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../.env'),
]) {
  if (fs.existsSync(envCandidate)) {
    try {
      process.loadEnvFile(envCandidate);
      break;
    } catch {
      // ignore malformed .env
    }
  }
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  jwtSecret: process.env.JWT_SECRET ?? crypto.randomBytes(32).toString('hex'),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  dbClient: (process.env.DB_CLIENT ?? 'sqlite') as 'sqlite' | 'postgres',
  sqlitePath: path.resolve(process.cwd(), process.env.SQLITE_PATH ?? './data/roadpulse.db'),
  databaseUrl: process.env.DATABASE_URL ?? '',
  initialDataSourceMode: (process.env.DATA_SOURCE_MODE ?? 'simulation') as DataSourceMode,
  condense: {
    bootstrapServers: process.env.CONDENSE_BOOTSTRAP_SERVERS ?? '',
    topic: process.env.CONDENSE_TOPIC ?? 'roadpulse.telemetry.raw',
    consumerGroup: process.env.CONDENSE_CONSUMER_GROUP ?? 'roadpulse-intelligence-engine',
    apiKey: process.env.CONDENSE_API_KEY ?? '',
    apiSecret: process.env.CONDENSE_API_SECRET ?? '',
    webhookSecret: process.env.CONDENSE_WEBHOOK_SECRET ?? '',
    pollIntervalMs: Number(process.env.CONDENSE_POLL_INTERVAL_MS ?? 2000),
  },
  openAiApiKey: process.env.OPENAI_API_KEY ?? '',
  openAiModel: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
};

export interface RiskThresholds {
  harshBrakingMps2: number;
  harshAccelMps2: number;
  lateralInstabilityMps2: number;
  steeringVariationDeg: number;
  yawRateDps: number;
  eventCooldownMs: number;
  collectiveWindowMs: number;
  collectiveMinVehicles: number;
  collectiveMaxDistanceKm: number;
  episodeExpirationMs: number;
  advisoryLookaheadKm: number;
}

export const defaultThresholds: RiskThresholds = {
  harshBrakingMps2: -3.2,
  harshAccelMps2: 2.8,
  lateralInstabilityMps2: 3.2,
  steeringVariationDeg: 35.0,
  yawRateDps: 22.0,
  eventCooldownMs: 6000,
  collectiveWindowMs: 180000, // 3 minutes rolling window
  collectiveMinVehicles: 2,
  collectiveMaxDistanceKm: 1.5,
  episodeExpirationMs: 300000, // 5 minutes
  advisoryLookaheadKm: 2.2,
};

export const VEHICLE_CATEGORY_CALIBRATION: Record<string, { brakeScale: number; lateralScale: number }> = {
  'Heavy Freight Truck': { brakeScale: 0.92, lateralScale: 0.9 },
  'Express Tractor-Trailer': { brakeScale: 0.95, lateralScale: 0.88 },
  'Medium Cargo Van': { brakeScale: 1.05, lateralScale: 1.05 },
};

/**
 * Synthetic & representative road corridor segments anchored around Bengaluru ORR (12.928, 77.633)
 * matching the representative TRUCK_031..TRUCK_035 coordinates.
 */
export const ROAD_SEGMENTS: RoadSegmentDef[] = [
  {
    id: 'SEG_101',
    name: 'Silk Board Junction Approach',
    corridor: 'ORR South Corridor',
    startLat: 12.9175,
    startLon: 77.6210,
    endLat: 12.9225,
    endLon: 77.6275,
    lengthKm: 0.9,
    lanes: 3,
    speedLimitKmh: 60,
    x3dStart: [-48, -12],
    x3dEnd: [-24, -6],
  },
  {
    id: 'SEG_102',
    name: 'HSR Sector 2 Flyover',
    corridor: 'ORR South Corridor',
    startLat: 12.9225,
    startLon: 77.6275,
    endLat: 12.9280,
    endLon: 77.6330,
    lengthKm: 0.85,
    lanes: 3,
    speedLimitKmh: 70,
    x3dStart: [-24, -6],
    x3dEnd: [0, 0],
  },
  {
    id: 'SEG_103',
    name: 'Agara Lake Curve',
    corridor: 'ORR South Corridor',
    startLat: 12.9280,
    startLon: 77.6330,
    endLat: 12.9345,
    endLon: 77.6410,
    lengthKm: 1.1,
    lanes: 3,
    speedLimitKmh: 60,
    x3dStart: [0, 0],
    x3dEnd: [26, 8],
  },
  {
    id: 'SEG_104',
    name: 'Bellandur Viaduct',
    corridor: 'ORR East Corridor',
    startLat: 12.9345,
    startLon: 77.6410,
    endLat: 12.9415,
    endLon: 77.6510,
    lengthKm: 1.35,
    lanes: 3,
    speedLimitKmh: null, // Intentionally null to test speed-limit-missing rule (TRUCK_034)
    x3dStart: [26, 8],
    x3dEnd: [54, 18],
  },
  {
    id: 'SEG_201',
    name: 'Electronic City Elevated Link',
    corridor: 'NH-44 Express',
    startLat: 12.8850,
    startLon: 77.6050,
    endLat: 12.8980,
    endLon: 77.6120,
    lengthKm: 1.65,
    lanes: 2,
    speedLimitKmh: 80,
    x3dStart: [-48, 28],
    x3dEnd: [10, 28],
  },
];
