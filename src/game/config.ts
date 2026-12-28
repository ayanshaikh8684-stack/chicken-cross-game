import { DifficultyConfig, DifficultyId, VehicleKind } from './types';

export const WORLD_WIDTH = 420;
export const LANE_HEIGHT = 76;
export const START_GRASS_HEIGHT = 96;
export const FINISH_GRASS_HEIGHT = 118;
export const KERB_HEIGHT = 14;
export const ROAD_SHOULDER_WIDTH = 34;

export const STARTING_BALANCE = 250;
export const FREE_REFILL_AMOUNT = 200;
export const DAILY_BONUS_AMOUNT = 100;
export const STAKE_OPTIONS = [10, 25, 50, 100] as const;

export const DIFFICULTY_ORDER: DifficultyId[] = ['easy', 'medium', 'hard', 'extreme'];

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    lanes: 8,
    multipliers: [1.0, 1.18, 1.4, 1.66, 1.98, 2.38, 2.85, 3.45, 4.2],
    finishBonusMult: 1.0,
    minSpeed: 58,
    maxSpeed: 108,
    speedRamp: 1.38,
    minGap: 145,
    maxGap: 255,
    expressChance: 0.12,
    accent: '#22c55e',
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    lanes: 10,
    multipliers: [1.0, 1.25, 1.6, 2.1, 2.75, 3.6, 4.75, 6.25, 8.2, 10.8, 14.2],
    finishBonusMult: 2.0,
    minSpeed: 80,
    maxSpeed: 148,
    speedRamp: 1.52,
    minGap: 120,
    maxGap: 215,
    expressChance: 0.22,
    accent: '#f59e0b',
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    lanes: 10,
    multipliers: [1.0, 1.4, 1.95, 2.75, 3.9, 5.5, 7.8, 11.0, 15.6, 22.0, 31.0],
    finishBonusMult: 4.0,
    minSpeed: 108,
    maxSpeed: 192,
    speedRamp: 1.62,
    minGap: 98,
    maxGap: 180,
    expressChance: 0.34,
    accent: '#f97316',
  },
  extreme: {
    id: 'extreme',
    label: 'Extreme',
    lanes: 10,
    multipliers: [1.0, 1.65, 2.65, 4.3, 7.0, 11.5, 19.0, 31.0, 51.0, 84.0, 138.0],
    finishBonusMult: 10.0,
    minSpeed: 140,
    maxSpeed: 245,
    speedRamp: 1.72,
    minGap: 84,
    maxGap: 150,
    expressChance: 0.45,
    accent: '#ef4444',
  },
};

export interface VehicleBlueprint {
  kind: VehicleKind;
  width: number;
  height: number;
  speedScale: number;
  weight: number;
}

export const VEHICLE_BLUEPRINTS: VehicleBlueprint[] = [
  { kind: 'sedan', width: 78, height: 39, speedScale: 1.0, weight: 28 },
  { kind: 'hatch', width: 64, height: 37, speedScale: 1.06, weight: 22 },
  { kind: 'taxi', width: 78, height: 39, speedScale: 1.04, weight: 15 },
  { kind: 'coupe', width: 76, height: 36, speedScale: 1.24, weight: 13 },
  { kind: 'van', width: 92, height: 44, speedScale: 0.86, weight: 12 },
  { kind: 'pickup', width: 88, height: 42, speedScale: 0.92, weight: 10 },
];

export const VEHICLE_PALETTES: Record<VehicleKind, Array<{ body: string; trim: string; accent: string }>> = {
  sedan: [
    { body: '#c0392b', trim: '#822219', accent: '#f5b7b1' },
    { body: '#24639c', trim: '#174066', accent: '#aed6f1' },
    { body: '#e5e7eb', trim: '#9ca3af', accent: '#f9fafb' },
    { body: '#374151', trim: '#1f2937', accent: '#9ca3af' },
    { body: '#2d6a4f', trim: '#1b4332', accent: '#95d5b2' },
    { body: '#7c3f2c', trim: '#4e2519', accent: '#e0b7a4' },
  ],
  hatch: [
    { body: '#0284c7', trim: '#0369a1', accent: '#bae6fd' },
    { body: '#d97706', trim: '#92400e', accent: '#fde68a' },
    { body: '#64748b', trim: '#334155', accent: '#cbd5e1' },
    { body: '#be123c', trim: '#881337', accent: '#fecdd3' },
  ],
  taxi: [
    { body: '#f5b700', trim: '#b78500', accent: '#1f2937' },
  ],
  coupe: [
    { body: '#dc2626', trim: '#7f1d1d', accent: '#f8fafc' },
    { body: '#f97316', trim: '#9a3412', accent: '#18181b' },
    { body: '#1e40af', trim: '#172554', accent: '#facc15' },
  ],
  van: [
    { body: '#f1f5f9', trim: '#cbd5e1', accent: '#334155' },
    { body: '#dbeafe', trim: '#93c5fd', accent: '#1d4ed8' },
    { body: '#e2e8f0', trim: '#94a3b8', accent: '#d97706' },
  ],
  pickup: [
    { body: '#475569', trim: '#1e293b', accent: '#cbd5e1' },
    { body: '#991b1b', trim: '#450a0a', accent: '#fca5a5' },
    { body: '#166534', trim: '#052e16', accent: '#86efac' },
  ],
};

export function formatMult(m: number): string {
  if (m >= 100) return `${Math.round(m)}x`;
  if (m >= 10) return `${Number(m.toFixed(1))}x`;
  if (Math.abs(m * 10 - Math.round(m * 10)) < 0.001) return `${m.toFixed(1)}x`;
  return `${m.toFixed(2)}x`;
}

export function formatCoins(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}
