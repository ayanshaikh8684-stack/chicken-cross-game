export type DifficultyId = 'easy' | 'medium' | 'hard' | 'extreme';

export type GamePhase =
  | 'idle'
  | 'playing'
  | 'paused'
  | 'cashed_out'
  | 'won'
  | 'hit';

export type VehicleKind =
  | 'sedan'
  | 'taxi'
  | 'coupe'
  | 'van'
  | 'hatch'
  | 'pickup';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  lanes: number;
  /** Multipliers indexed by lane (index 0 = start grass = 1.0x, index 1..lanes = traffic lanes). */
  multipliers: number[];
  /** Extra bonus multiplier added on top of the final lane when reaching the far side. */
  finishBonusMult: number;
  /** Base min/max horizontal speed in world px/sec */
  minSpeed: number;
  maxSpeed: number;
  /** Speed ramp factor from lane 1 to top lane */
  speedRamp: number;
  /** Min/max gap between consecutive cars in a lane (world px) */
  minGap: number;
  maxGap: number;
  /** Chance a lane gets a faster express vehicle */
  expressChance: number;
  /** Accent hex color for difficulty indicator */
  accent: string;
}

export interface Vehicle {
  id: number;
  lane: number; // 1..lanes
  x: number; // left edge in world px
  width: number;
  height: number;
  speed: number; // positive = moving right, negative = moving left
  kind: VehicleKind;
  color: string;
  trimColor: string;
  accentColor: string;
  bobPhase: number;
  hornCooldown: number;
  brakeGlow: number;
  wheelAngle: number;
}

export interface LaneConfig {
  index: number; // 1..lanes
  direction: 1 | -1;
  baseSpeed: number;
  minGap: number;
  maxGap: number;
  spawnTimer: number;
  dividerAfter: boolean; // double yellow center line above this lane
  hasCrosswalk?: boolean;
}

export interface FeatherParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  vrot: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  w: number;
  h: number;
  color: string;
  life: number;
  maxLife: number;
  tilt: number;
  vtilt: number;
}

export interface SkidMark {
  x: number;
  y: number;
  width: number;
  alpha: number;
  life: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface SavedState {
  balance: number;
  bestMultiplier: number;
  wins: number;
  losses: number;
  difficulty: DifficultyId;
  stake: number;
  muted: boolean;
  dailyBonusLastClaimDate: string | null; // YYYY-MM-DD local calendar day
  totalEarned: number;
}

export interface RoundResult {
  phase: 'cashed_out' | 'won' | 'hit';
  stake: number;
  laneReached: number;
  totalLanes: number;
  multiplier: number;
  baseCoins: number;
  bonusCoins: number;
  totalCoins: number;
  isNewBest: boolean;
  hitByVehicle?: VehicleKind;
}

export interface EngineSnapshot {
  phase: GamePhase;
  currentLane: number; // 0 = start grass, 1..lanes = road, lanes+1 = finish
  totalLanes: number;
  activeStake: number;
  multiplier: number;
  roundCoins: number;
  isHopping: boolean;
  nearDanger: boolean;
  lastResult: RoundResult | null;
}
