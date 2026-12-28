import { GameAudio } from './audio';
import {
  DIFFICULTIES,
  VEHICLE_BLUEPRINTS,
  VEHICLE_PALETTES,
  WORLD_WIDTH,
  formatMult,
} from './config';
import {
  ChickenRenderState,
  getLaneCenterY,
  getWorldMetrics,
  renderGameFrame,
} from './renderer';
import { ProceduralTextures, createProceduralTextures } from './textures';
import {
  ConfettiPiece,
  DifficultyConfig,
  DifficultyId,
  EngineSnapshot,
  FeatherParticle,
  FloatingText,
  GamePhase,
  LaneConfig,
  RoundResult,
  SkidMark,
  Vehicle,
  VehicleKind,
} from './types';

export interface EngineCallbacks {
  onSnapshot: (snap: EngineSnapshot) => void;
  onStakeCommit: (stake: number) => number | null; // returns actual committed stake or null if rejected
  onRoundBank: (amount: number, mult: number, isFullCross: boolean) => boolean; // returns true if new best mult
  onRoundLoss: () => void;
}

const CHICKEN_X = 224;
const HOP_DURATION = 0.175;
const CONFETTI_COLORS = [
  '#facc15',
  '#22c55e',
  '#ef4444',
  '#38bdf8',
  '#f97316',
  '#ffffff',
  '#fb7185',
];

export class ChickenCrossEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private textures: ProceduralTextures;
  private audio: GameAudio;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private time = 0;
  private viewportW = 420;
  private viewportH = 600;
  private dpr = 1;
  private reducedMotion = false;
  private motionMq: MediaQueryList | null = null;

  private difficulty: DifficultyConfig;
  private phase: GamePhase = 'idle';
  private previousPhase: GamePhase = 'idle';
  private lanes: LaneConfig[] = [];
  private vehicles: Vehicle[] = [];
  private nextVehicleId = 1;

  private currentLane = 0; // 0 = start grass, 1..lanes = road, lanes+1 = finish
  private activeStake = 0;
  private selectedStake = 25;
  private lastResult: RoundResult | null = null;

  // Hop physics
  private isHopping = false;
  private hopElapsed = 0;
  private hopFromY = 0;
  private hopToY = 0;
  private targetLane = 0;

  // Chicken animation state
  private chicken: ChickenRenderState;
  private cameraY = 0;
  private nearDanger = false;

  // Visual juice
  private skids: SkidMark[] = [];
  private feathers: FeatherParticle[] = [];
  private floatingTexts: FloatingText[] = [];
  private confetti: ConfettiPiece[] = [];
  private shakeTimer = 0;
  private shakeMag = 0;

  private lastSnapshotEmit = 0;

  constructor(
    canvas: HTMLCanvasElement,
    audio: GameAudio,
    initialDifficulty: DifficultyId,
    initialStake: number,
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
    this.textures = createProceduralTextures(this.ctx);
    this.audio = audio;
    this.callbacks = callbacks;
    this.difficulty = DIFFICULTIES[initialDifficulty];
    this.selectedStake = initialStake;

    if (typeof window !== 'undefined' && window.matchMedia) {
      this.motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.motionMq.matches;
      this.motionMq.addEventListener?.('change', this.handleMotionChange);
    }

    this.chicken = this.makeInitialChicken();
    this.setupRoad(true);
    this.resize();
    this.snapCameraImmediate();
    this.emitSnapshot(true);
    this.startLoop();
  }

  private handleMotionChange = (e: MediaQueryListEvent) => {
    this.reducedMotion = e.matches;
  };

  private makeInitialChicken(): ChickenRenderState {
    return {
      x: CHICKEN_X,
      y: getLaneCenterY(0, this.difficulty.lanes),
      z: 0,
      scaleX: 1,
      scaleY: 1,
      tilt: 0,
      wingFlap: 0,
      lookX: 0,
      scared: false,
      hit: false,
      celebrating: false,
      footCycle: 0,
      isHopping: false,
      time: 0,
    };
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewportW = rect.width;
    this.viewportH = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.snapCameraImmediate();
  }

  public setDifficulty(id: DifficultyId): void {
    if (this.phase === 'playing' || this.phase === 'paused') return;
    this.difficulty = DIFFICULTIES[id];
    this.resetRound('idle');
  }

  public setSelectedStake(stake: number): void {
    this.selectedStake = stake;
    if (this.phase === 'idle') {
      this.emitSnapshot(true);
    }
  }

  private setupRoad(prepopulate: boolean): void {
    const d = this.difficulty;
    const midpoint = Math.floor(d.lanes / 2);
    this.lanes = [];
    this.vehicles = [];

    for (let i = 1; i <= d.lanes; i++) {
      // Bottom half travels one direction, top half alternates nicely for readable flow
      const direction: 1 | -1 =
        i <= midpoint
          ? i % 2 === 1
            ? 1
            : -1
          : i % 2 === 0
          ? 1
          : -1;

      const t = (i - 1) / Math.max(1, d.lanes - 1);
      const speedMul = 1 + (d.speedRamp - 1) * t;
      const laneBase =
        (d.minSpeed + Math.random() * (d.maxSpeed - d.minSpeed)) *
        (0.76 + 0.36 * speedMul);

      const laneCfg: LaneConfig = {
        index: i,
        direction,
        baseSpeed: laneBase,
        minGap: d.minGap,
        maxGap: d.maxGap,
        spawnTimer: 0,
        dividerAfter: i === midpoint,
        hasCrosswalk: i === 1,
      };
      this.lanes.push(laneCfg);

      if (prepopulate) {
        this.seedLaneVehicles(laneCfg);
      }
    }
  }

  private pickBlueprint(): (typeof VEHICLE_BLUEPRINTS)[number] {
    const totalW = VEHICLE_BLUEPRINTS.reduce((acc, b) => acc + b.weight, 0);
    let r = Math.random() * totalW;
    for (const bp of VEHICLE_BLUEPRINTS) {
      r -= bp.weight;
      if (r <= 0) return bp;
    }
    return VEHICLE_BLUEPRINTS[0];
  }

  private createVehicle(lane: LaneConfig, x: number): Vehicle {
    const bp = this.pickBlueprint();
    const palettes = VEHICLE_PALETTES[bp.kind];
    const pal = palettes[Math.floor(Math.random() * palettes.length)];
    const isExpress = Math.random() < this.difficulty.expressChance * 0.65;
    const speedMag = lane.baseSpeed * bp.speedScale * (isExpress ? 1.18 : 1);

    return {
      id: this.nextVehicleId++,
      lane: lane.index,
      x,
      width: bp.width,
      height: bp.height,
      speed: lane.direction * speedMag,
      kind: bp.kind,
      color: pal.body,
      trimColor: pal.trim,
      accentColor: pal.accent,
      bobPhase: Math.random() * Math.PI * 2,
      hornCooldown: 0,
      brakeGlow: 0,
      wheelAngle: 0,
    };
  }

  private seedLaneVehicles(lane: LaneConfig): void {
    // Space cars realistically across the full visible lane width + offscreen wings
    let cursor = lane.direction === 1 ? -140 + Math.random() * 80 : WORLD_WIDTH + 140 - Math.random() * 80;
    const limit = lane.direction === 1 ? WORLD_WIDTH + 100 : -100;

    let count = 0;
    while (count < 5) {
      const gap = lane.minGap + Math.random() * (lane.maxGap - lane.minGap);
      const bp = this.pickBlueprint();
      const x = lane.direction === 1 ? cursor : cursor - bp.width;
      const v = this.createVehicle(lane, x);
      v.width = bp.width;
      v.height = bp.height;
      // Normalize speed to lane flow so cars never overlap wildly
      v.speed = lane.direction * lane.baseSpeed;
      this.vehicles.push(v);

      if (lane.direction === 1) {
        cursor = x + v.width + gap;
        if (cursor > limit) break;
      } else {
        cursor = x - gap;
        if (cursor < limit) break;
      }
      count++;
    }
  }

  private maybeSpawnVehicles(dt: number): void {
    for (const lane of this.lanes) {
      lane.spawnTimer -= dt;
      if (lane.spawnTimer > 0) continue;

      const laneCars = this.vehicles.filter((v) => v.lane === lane.index);
      const desiredGap = lane.minGap + Math.random() * (lane.maxGap - lane.minGap);

      if (lane.direction === 1) {
        let leftMost = Infinity;
        for (const v of laneCars) {
          if (v.x < leftMost) leftMost = v.x;
        }
        if (laneCars.length === 0 || leftMost >= desiredGap - 40) {
          const v = this.createVehicle(lane, -110);
          v.speed = lane.baseSpeed;
          this.vehicles.push(v);
          lane.spawnTimer = 0.35 + Math.random() * 0.45;
        }
      } else {
        let rightMost = -Infinity;
        for (const v of laneCars) {
          if (v.x + v.width > rightMost) rightMost = v.x + v.width;
        }
        if (laneCars.length === 0 || rightMost <= WORLD_WIDTH - desiredGap + 40) {
          const v = this.createVehicle(lane, WORLD_WIDTH + 20);
          v.speed = -lane.baseSpeed;
          this.vehicles.push(v);
          lane.spawnTimer = 0.35 + Math.random() * 0.45;
        }
      }
    }
  }

  public resetRound(nextPhase: GamePhase = 'idle'): void {
    this.phase = nextPhase;
    this.currentLane = 0;
    this.targetLane = 0;
    this.activeStake = 0;
    this.isHopping = false;
    this.hopElapsed = 0;
    this.nearDanger = false;
    this.lastResult = null;
    this.skids = [];
    this.feathers = [];
    this.floatingTexts = [];
    this.confetti = [];
    this.shakeTimer = 0;
    this.chicken = this.makeInitialChicken();
    this.setupRoad(true);
    this.snapCameraImmediate();
    this.emitSnapshot(true);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.previousPhase = this.phase;
      this.phase = 'paused';
      this.emitSnapshot(true);
    } else if (this.phase === 'paused') {
      this.phase = this.previousPhase;
      this.lastTimestamp = performance.now();
      this.emitSnapshot(true);
    }
  }

  public step(): void {
    this.audio.unlock();
    if (this.phase === 'paused' || this.phase === 'hit' || this.phase === 'cashed_out' || this.phase === 'won') {
      return;
    }
    if (this.isHopping) return;

    // On first step from idle, commit the stake from balance
    if (this.phase === 'idle') {
      const committed = this.callbacks.onStakeCommit(this.selectedStake);
      if (committed === null || committed <= 0) return;
      this.activeStake = committed;
      this.phase = 'playing';
      this.chicken.celebrating = false;
      this.chicken.hit = false;
    }

    const nextLane = this.currentLane + 1;
    if (nextLane > this.difficulty.lanes + 1) return;

    this.isHopping = true;
    this.hopElapsed = 0;
    this.hopFromY = this.chicken.y;
    this.hopToY = getLaneCenterY(nextLane, this.difficulty.lanes);
    this.targetLane = nextLane;
    this.chicken.isHopping = true;
    this.audio.playHop();

    // Small dust/feather launch puff
    this.spawnFeatherBurst(this.chicken.x, this.chicken.y + 8, 3, '#f3efe3', 0.45);
    this.emitSnapshot(true);
  }

  public cashOut(): void {
    this.audio.unlock();
    if (this.phase !== 'playing' || this.currentLane < 1 || this.isHopping) return;

    const mult = this.difficulty.multipliers[this.currentLane] ?? 1;
    const totalCoins = Math.round(this.activeStake * mult);
    const isNewBest = this.callbacks.onRoundBank(totalCoins, mult, false);

    this.phase = 'cashed_out';
    this.chicken.celebrating = true;
    this.lastResult = {
      phase: 'cashed_out',
      stake: this.activeStake,
      laneReached: this.currentLane,
      totalLanes: this.difficulty.lanes,
      multiplier: mult,
      baseCoins: totalCoins,
      bonusCoins: 0,
      totalCoins,
      isNewBest,
    };

    this.audio.playCashOut();
    this.spawnFloatingText(this.chicken.x, this.chicken.y - 26, `+${totalCoins}`, '#fde047', 1.25);
    this.spawnConfetti(this.reducedMotion ? 22 : 70);
    this.emitSnapshot(true);
  }

  private completeFullCross(): void {
    const topMult = this.difficulty.multipliers[this.difficulty.lanes] ?? 1;
    const bonusMult = this.difficulty.finishBonusMult;
    const baseCoins = Math.round(this.activeStake * topMult);
    const bonusCoins = Math.round(this.activeStake * bonusMult);
    const totalCoins = baseCoins + bonusCoins;
    const effectiveMult = Number((topMult + bonusMult).toFixed(2));

    const isNewBest = this.callbacks.onRoundBank(totalCoins, effectiveMult, true);

    this.phase = 'won';
    this.chicken.celebrating = true;
    this.lastResult = {
      phase: 'won',
      stake: this.activeStake,
      laneReached: this.difficulty.lanes,
      totalLanes: this.difficulty.lanes,
      multiplier: effectiveMult,
      baseCoins,
      bonusCoins,
      totalCoins,
      isNewBest,
    };

    this.audio.playWin();
    this.spawnFloatingText(this.chicken.x, this.chicken.y - 32, `CROSS BONUS +${totalCoins}!`, '#fde047', 1.3);
    this.spawnConfetti(this.reducedMotion ? 32 : 120);
    this.emitSnapshot(true);
  }

  private triggerHit(vehicle: Vehicle): void {
    this.phase = 'hit';
    this.isHopping = false;
    this.chicken.isHopping = false;
    this.chicken.hit = true;
    this.chicken.z = 0;

    // Skid marks behind the offending vehicle
    const laneCy = getLaneCenterY(vehicle.lane, this.difficulty.lanes);
    this.skids.push({
      x: vehicle.speed >= 0 ? vehicle.x - 16 : vehicle.x + vehicle.width - 36,
      y: laneCy - 6,
      width: 56,
      alpha: 0.72,
      life: 12,
    });

    // Dramatic feather scatter burst
    this.spawnFeatherBurst(this.chicken.x, this.chicken.y, 14, '#faf6ec', 1.15);
    this.spawnFeatherBurst(this.chicken.x, this.chicken.y, 4, '#dc2626', 0.85);
    this.spawnFloatingText(this.chicken.x, this.chicken.y - 24, 'CRASH!', '#f87171', 1.3);

    if (!this.reducedMotion) {
      this.shakeTimer = 0.34;
      this.shakeMag = 7.5;
    }

    this.audio.playCrash();
    this.callbacks.onRoundLoss();

    this.lastResult = {
      phase: 'hit',
      stake: this.activeStake,
      laneReached: this.currentLane,
      totalLanes: this.difficulty.lanes,
      multiplier: this.currentLane > 0 ? this.difficulty.multipliers[this.currentLane] ?? 1 : 0,
      baseCoins: 0,
      bonusCoins: 0,
      totalCoins: 0,
      isNewBest: false,
      hitByVehicle: vehicle.kind,
    };

    this.emitSnapshot(true);
  }

  private spawnFeatherBurst(x: number, y: number, count: number, color: string, power: number): void {
    const cap = this.reducedMotion ? Math.ceil(count * 0.4) : count;
    for (let i = 0; i < cap; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (24 + Math.random() * 88) * power;
      this.feathers.push({
        x,
        y,
        z: 4 + Math.random() * 8,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.65,
        vz: 45 + Math.random() * 75 * power,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
        size: 4 + Math.random() * 4.5,
        color,
        alpha: 1,
        life: 0.55 + Math.random() * 0.45,
        maxLife: 1.0,
      });
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      scale,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  private spawnConfetti(count: number): void {
    for (let i = 0; i < count; i++) {
      const fromLeft = i % 2 === 0;
      const startX = fromLeft ? this.viewportW * 0.15 : this.viewportW * 0.85;
      const spreadX = (Math.random() - (fromLeft ? 0.25 : 0.75)) * this.viewportW * 0.75;
      this.confetti.push({
        x: startX + (Math.random() - 0.5) * 40,
        y: this.viewportH * 0.35 + (Math.random() - 0.5) * 60,
        vx: spreadX * 0.85,
        vy: -(180 + Math.random() * 280),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 11,
        w: 6 + Math.random() * 5,
        h: 4 + Math.random() * 4,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        life: 2.2 + Math.random() * 1.4,
        maxLife: 3.6,
        tilt: Math.random() * Math.PI,
        vtilt: 4 + Math.random() * 6,
      });
    }
  }

  private snapCameraImmediate(): void {
    const scale = this.viewportW / WORLD_WIDTH;
    const viewWorldH = this.viewportH / scale;
    const m = getWorldMetrics(this.difficulty.lanes);
    const desired = this.chicken.y - viewWorldH * 0.68;
    const maxCamY = Math.max(0, m.worldHeight - viewWorldH);
    this.cameraY = Math.max(-24, Math.min(maxCamY + 12, desired));
  }

  private updateCamera(dt: number): void {
    const scale = this.viewportW / WORLD_WIDTH;
    const viewWorldH = this.viewportH / scale;
    const m = getWorldMetrics(this.difficulty.lanes);
    const desired = this.chicken.y - viewWorldH * 0.66;
    const maxCamY = Math.max(0, m.worldHeight - viewWorldH);
    const clamped = Math.max(-18, Math.min(maxCamY + 10, desired));
    const lerp = this.reducedMotion ? 1 : 1 - Math.exp(-8.5 * dt);
    this.cameraY += (clamped - this.cameraY) * lerp;
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    // Always tick confetti smoothly even on end screens
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.confetti.splice(i, 1);
        continue;
      }
      c.vy += 520 * dt;
      c.vx *= Math.pow(0.45, dt);
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vrot * dt;
      c.tilt += c.vtilt * dt;
    }

    if (this.phase === 'paused') return;

    this.time += dt;
    this.chicken.time = this.time;

    // Update shake
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    // Update cars (even on idle/win/cashout so road stays vibrantly alive!)
    this.maybeSpawnVehicles(dt);
    let closestThreat = Infinity;

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      v.x += v.speed * dt;
      v.wheelAngle += Math.abs(v.speed) * dt * 0.08;
      if (v.hornCooldown > 0) v.hornCooldown -= dt;
      v.brakeGlow = Math.max(0, v.brakeGlow - dt * 2.5);

      // Clean up far offscreen vehicles
      if (v.x > WORLD_WIDTH + 200 || v.x + v.width < -200) {
        this.vehicles.splice(i, 1);
        continue;
      }

      // Check threat proximity to chicken for reactive brake glow & scared expression
      if (this.phase === 'playing' && v.lane === (this.isHopping ? this.targetLane : this.currentLane)) {
        const chickenLeft = this.chicken.x - 10;
        const chickenRight = this.chicken.x + 10;
        const carLeft = v.x;
        const carRight = v.x + v.width;
        const dist =
          v.speed > 0 ? chickenLeft - carRight : carLeft - chickenRight;

        if (dist > -14 && dist < 85) {
          closestThreat = Math.min(closestThreat, Math.max(0, dist));
          v.brakeGlow = Math.min(1, v.brakeGlow + dt * 5);

          // Horn beep on close pass
          if (dist > 0 && dist < 44 && v.hornCooldown <= 0 && !this.isHopping) {
            v.hornCooldown = 2.6;
            this.audio.playHorn();
            this.spawnFloatingText(this.chicken.x + 18, this.chicken.y - 22, 'HONK!', '#fef08a', 0.85);
          }
        }
      }
    }

    this.nearDanger = closestThreat < 56;
    this.chicken.scared = this.nearDanger || this.chicken.hit;

    // Subtle idle head turn toward nearest lane traffic
    if (!this.isHopping && !this.chicken.hit) {
      this.chicken.lookX = Math.sin(this.time * 1.9) * 0.9;
    } else {
      this.chicken.lookX = 0;
    }

    // Update hop animation
    if (this.isHopping) {
      this.hopElapsed += dt;
      const t = Math.min(1, this.hopElapsed / HOP_DURATION);
      // Smooth ease-out-in vertical progress
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.chicken.y = this.hopFromY + (this.hopToY - this.hopFromY) * ease;
      // Parabolic hop arc
      this.chicken.z = 4 * t * (1 - t) * (this.reducedMotion ? 8 : 26);
      this.chicken.wingFlap = t;
      this.chicken.footCycle += dt * 26;

      // Squash & stretch
      if (!this.reducedMotion) {
        if (t < 0.25) {
          this.chicken.scaleX = 0.9;
          this.chicken.scaleY = 1.16;
        } else if (t > 0.82) {
          this.chicken.scaleX = 1.14;
          this.chicken.scaleY = 0.88;
        } else {
          this.chicken.scaleX = 0.94;
          this.chicken.scaleY = 1.08;
        }
      }

      if (t >= 1) {
        this.isHopping = false;
        this.chicken.isHopping = false;
        this.chicken.z = 0;
        this.chicken.scaleX = 1;
        this.chicken.scaleY = 1;
        this.chicken.y = this.hopToY;
        this.currentLane = this.targetLane;

        // Check immediate collision on touchdown
        const hitCar = this.checkCollision(this.currentLane);
        if (hitCar) {
          this.triggerHit(hitCar);
        } else if (this.currentLane > this.difficulty.lanes) {
          this.completeFullCross();
        } else {
          // Safe landing!
          this.audio.playCoin(this.currentLane);
          const mult = this.difficulty.multipliers[this.currentLane] ?? 1;
          const pot = Math.round(this.activeStake * mult);
          this.spawnFloatingText(
            this.chicken.x,
            this.chicken.y - 26,
            `${formatMult(mult)}  ·  ${pot}`,
            '#86efac',
            0.96
          );
          this.spawnFeatherBurst(this.chicken.x, this.chicken.y + 8, 4, '#f5efe1', 0.4);
          this.emitSnapshot(true);
        }
      }
    } else {
      // Continuous collision check while standing on a traffic lane
      if (this.phase === 'playing' && this.currentLane >= 1 && this.currentLane <= this.difficulty.lanes) {
        const hitCar = this.checkCollision(this.currentLane);
        if (hitCar) {
          this.triggerHit(hitCar);
        }
      }
      // Settle scale smoothly
      this.chicken.scaleX += (1 - this.chicken.scaleX) * Math.min(1, dt * 16);
      this.chicken.scaleY += (1 - this.chicken.scaleY) * Math.min(1, dt * 16);
    }

    // Update feather particles
    for (let i = this.feathers.length - 1; i >= 0; i--) {
      const f = this.feathers[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.feathers.splice(i, 1);
        continue;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vz -= 190 * dt;
      f.z = Math.max(0, f.z + f.vz * dt);
      f.vx *= Math.pow(0.28, dt);
      f.vy *= Math.pow(0.28, dt);
      f.rot += f.vrot * dt;
      f.alpha = Math.min(1, f.life / (f.maxLife * 0.45));
    }

    // Update skids fade
    for (let i = this.skids.length - 1; i >= 0; i--) {
      this.skids[i].life -= dt;
      if (this.skids[i].life < 2) {
        this.skids[i].alpha = Math.max(0, this.skids[i].life / 2) * 0.72;
      }
      if (this.skids[i].life <= 0) this.skids.splice(i, 1);
    }

    // Update floating text
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.45, dt);
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    this.updateCamera(dt);

    // Emit periodic snapshot if near danger changed
    if (this.time - this.lastSnapshotEmit > 0.14) {
      this.emitSnapshot(false);
    }
  }

  /** Forgiving torso hitbox so near-misses feel thrilling and fair */
  private checkCollision(lane: number): Vehicle | null {
    if (lane < 1 || lane > this.difficulty.lanes) return null;
    const chickenLeft = this.chicken.x - 9.5;
    const chickenRight = this.chicken.x + 9.5;

    for (const v of this.vehicles) {
      if (v.lane !== lane) continue;
      // Slight 3px bumper grace so grazing mirrors doesn't feel unfair
      const carLeft = v.x + 3;
      const carRight = v.x + v.width - 3;
      if (chickenRight > carLeft && chickenLeft < carRight) {
        return v;
      }
    }
    return null;
  }

  private render(): void {
    const shakeX =
      this.shakeTimer > 0
        ? (Math.random() - 0.5) * 2 * this.shakeMag * (this.shakeTimer / 0.34)
        : 0;
    const shakeY =
      this.shakeTimer > 0
        ? (Math.random() - 0.5) * 2 * this.shakeMag * (this.shakeTimer / 0.34)
        : 0;

    renderGameFrame({
      ctx: this.ctx,
      viewportW: this.viewportW,
      viewportH: this.viewportH,
      difficulty: this.difficulty,
      lanes: this.lanes,
      vehicles: this.vehicles,
      chicken: this.chicken,
      cameraY: this.cameraY,
      currentLane: this.currentLane,
      phase: this.phase,
      textures: this.textures,
      skids: this.skids,
      feathers: this.feathers,
      floatingTexts: this.floatingTexts,
      confetti: this.confetti,
      shakeX,
      shakeY,
      reducedMotion: this.reducedMotion,
      time: this.time,
    });
  }

  private emitSnapshot(force: boolean): void {
    if (!force && this.time - this.lastSnapshotEmit < 0.1) return;
    this.lastSnapshotEmit = this.time;

    const mult =
      this.currentLane > this.difficulty.lanes
        ? Number(((this.difficulty.multipliers[this.difficulty.lanes] ?? 1) + this.difficulty.finishBonusMult).toFixed(2))
        : this.difficulty.multipliers[this.currentLane] ?? 1.0;

    const stakeRef = this.activeStake > 0 ? this.activeStake : this.selectedStake;
    const roundCoins =
      this.phase === 'playing' && this.currentLane >= 1
        ? Math.round(this.activeStake * mult)
        : this.phase === 'playing'
        ? this.activeStake
        : this.lastResult?.totalCoins ?? 0;

    this.callbacks.onSnapshot({
      phase: this.phase,
      currentLane: Math.min(this.currentLane, this.difficulty.lanes),
      totalLanes: this.difficulty.lanes,
      activeStake: stakeRef,
      multiplier: mult,
      roundCoins,
      isHopping: this.isHopping,
      nearDanger: this.nearDanger,
      lastResult: this.lastResult,
    });
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.motionMq?.removeEventListener?.('change', this.handleMotionChange);
  }
}
