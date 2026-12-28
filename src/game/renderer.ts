import {
  FINISH_GRASS_HEIGHT,
  KERB_HEIGHT,
  LANE_HEIGHT,
  START_GRASS_HEIGHT,
  WORLD_WIDTH,
  formatMult,
} from './config';
import { ProceduralTextures } from './textures';
import {
  ConfettiPiece,
  DifficultyConfig,
  FeatherParticle,
  FloatingText,
  GamePhase,
  LaneConfig,
  SkidMark,
  Vehicle,
} from './types';

export interface ChickenRenderState {
  x: number;
  y: number;
  z: number; // height off ground during hop (0..32)
  scaleX: number;
  scaleY: number;
  tilt: number; // radians
  wingFlap: number; // -1..1
  lookX: number; // -1..1 idle head look
  scared: boolean;
  hit: boolean;
  celebrating: boolean;
  footCycle: number;
  isHopping: boolean;
  time: number;
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  viewportW: number;
  viewportH: number;
  difficulty: DifficultyConfig;
  lanes: LaneConfig[];
  vehicles: Vehicle[];
  chicken: ChickenRenderState;
  cameraY: number; // top world Y visible
  currentLane: number;
  phase: GamePhase;
  textures: ProceduralTextures;
  skids: SkidMark[];
  feathers: FeatherParticle[];
  floatingTexts: FloatingText[];
  confetti: ConfettiPiece[];
  shakeX: number;
  shakeY: number;
  reducedMotion: boolean;
  time: number;
}

/**
 * Total world height layout (world Y increases downward):
 * 0 .. FINISH_GRASS_HEIGHT                                   -> far finish grass
 * FINISH_GRASS_HEIGHT .. FINISH_GRASS_HEIGHT + KERB_HEIGHT   -> top kerb
 * roadTop .. roadBottom (lanes * LANE_HEIGHT)                -> traffic lanes (lane N at top, lane 1 at bottom)
 * roadBottom .. roadBottom + KERB_HEIGHT                     -> bottom kerb
 * roadBottom + KERB_HEIGHT .. worldHeight                    -> start grass (lane 0)
 */
export function getWorldMetrics(totalLanes: number) {
  const topKerbY = FINISH_GRASS_HEIGHT;
  const roadTopY = topKerbY + KERB_HEIGHT;
  const roadBottomY = roadTopY + totalLanes * LANE_HEIGHT;
  const bottomKerbY = roadBottomY;
  const startGrassY = bottomKerbY + KERB_HEIGHT;
  const worldHeight = startGrassY + START_GRASS_HEIGHT;
  return {
    topKerbY,
    roadTopY,
    roadBottomY,
    bottomKerbY,
    startGrassY,
    worldHeight,
  };
}

export function getLaneCenterY(laneIndex: number, totalLanes: number): number {
  const m = getWorldMetrics(totalLanes);
  if (laneIndex <= 0) {
    return m.startGrassY + START_GRASS_HEIGHT * 0.48;
  }
  if (laneIndex > totalLanes) {
    return FINISH_GRASS_HEIGHT * 0.56;
  }
  // lane 1 is closest to bottom (start), lane N is closest to top (finish)
  return m.roadBottomY - (laneIndex - 0.5) * LANE_HEIGHT;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function renderGameFrame(p: RenderFrameParams): void {
  const {
    ctx,
    viewportW,
    viewportH,
    difficulty,
    lanes,
    vehicles,
    chicken,
    cameraY,
    currentLane,
    phase,
    textures,
    skids,
    feathers,
    floatingTexts,
    confetti,
    shakeX,
    shakeY,
    reducedMotion,
    time,
  } = p;

  const scale = viewportW / WORLD_WIDTH;
  const totalLanes = difficulty.lanes;
  const m = getWorldMetrics(totalLanes);

  ctx.save();

  // Fill background grass beyond top/bottom bounds
  ctx.fillStyle = '#366f36';
  ctx.fillRect(0, 0, viewportW, viewportH);

  // Transform to world space
  ctx.translate(shakeX * scale, shakeY * scale);
  ctx.scale(scale, scale);
  ctx.translate(0, -cameraY);

  // 1. Far Finish Grass Zone (plus overflow above world top)
  const overTop = -260;
  ctx.fillStyle = textures.grassBrightPattern || '#478c43';
  ctx.fillRect(0, overTop, WORLD_WIDTH, FINISH_GRASS_HEIGHT - overTop);

  // Sunlight glow wash on finish meadow
  const finishGlow = ctx.createLinearGradient(0, 0, 0, FINISH_GRASS_HEIGHT);
  finishGlow.addColorStop(0, 'rgba(255, 248, 205, 0.22)');
  finishGlow.addColorStop(1, 'rgba(255, 232, 130, 0.08)');
  ctx.fillStyle = finishGlow;
  ctx.fillRect(0, 0, WORLD_WIDTH, FINISH_GRASS_HEIGHT);

  // Checkered golden finish banner line at edge of grass
  drawFinishBanner(ctx, FINISH_GRASS_HEIGHT - 26, difficulty.finishBonusMult);

  // Decorative wooden fence posts & bushes along far top
  drawRoadsideScenery(ctx, 18, true);

  // 2. Start Grass Zone (plus overflow below world bottom)
  ctx.fillStyle = textures.grassPattern || '#3e7c3e';
  ctx.fillRect(0, m.startGrassY, WORLD_WIDTH, START_GRASS_HEIGHT + 280);

  // Warm mowed stripe pattern on start lawn
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  for (let sy = m.startGrassY; sy < m.worldHeight + 120; sy += 34) {
    ctx.fillRect(0, sy, WORLD_WIDTH, 17);
  }

  // Subtle paved stone stepping pad where chicken starts
  const startPadX = chicken.x;
  const startPadY = getLaneCenterY(0, totalLanes);
  drawStartPad(ctx, startPadX, startPadY);
  drawRoadsideScenery(ctx, m.startGrassY + START_GRASS_HEIGHT - 16, false);

  // 3. Road Surface (Asphalt per lane)
  for (let i = 0; i < totalLanes; i++) {
    const laneNum = i + 1;
    const laneTop = m.roadBottomY - laneNum * LANE_HEIGHT;
    const laneCfg = lanes[i];

    // Alternate slight asphalt tone for visual clarity between lanes
    ctx.fillStyle =
      laneNum % 2 === 0
        ? textures.asphaltPattern || '#373d47'
        : textures.asphaltDarkPattern || '#313740';
    ctx.fillRect(0, laneTop, WORLD_WIDTH, LANE_HEIGHT);

    // Subtle sunlit sheen band at top edge of lane
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    ctx.fillRect(0, laneTop, WORLD_WIDTH, 8);

    // Twin dark tire-wear tracks inside each lane
    ctx.fillStyle = 'rgba(14, 17, 22, 0.22)';
    ctx.fillRect(0, laneTop + 17, WORLD_WIDTH, 11);
    ctx.fillRect(0, laneTop + LANE_HEIGHT - 28, WORLD_WIDTH, 11);

    // Subtle directional chevrons stenciled on asphalt
    if (laneCfg) {
      drawLaneArrows(ctx, laneTop + LANE_HEIGHT * 0.5, laneCfg.direction);
    }

    // Highlight current safe lane subtly
    if (currentLane === laneNum && phase === 'playing') {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.09)';
      ctx.fillRect(0, laneTop, WORLD_WIDTH, LANE_HEIGHT);
    } else if (laneNum < currentLane) {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.065)';
      ctx.fillRect(0, laneTop, WORLD_WIDTH, LANE_HEIGHT);
    }

    // Subtle target chevron indicator on the very next lane
    if (
      (phase === 'playing' || phase === 'idle') &&
      laneNum === currentLane + 1
    ) {
      drawNextLaneHint(
        ctx,
        chicken.x,
        laneTop + LANE_HEIGHT * 0.5,
        reducedMotion ? 0 : time
      );
    }

    // Lane edge horizontal dividing line (skip above top lane)
    if (laneNum < totalLanes) {
      if (laneCfg?.dividerAfter) {
        // Double solid yellow highway center divider
        ctx.fillStyle = '#eab308';
        ctx.fillRect(0, laneTop - 3.5, WORLD_WIDTH, 2.5);
        ctx.fillRect(0, laneTop + 1, WORLD_WIDTH, 2.5);
        // Very faint dark border shadow for painted realism
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(0, laneTop + 3.5, WORLD_WIDTH, 1);
      } else {
        // Crisp dashed white lane divider
        ctx.fillStyle = 'rgba(241, 245, 249, 0.56)';
        for (let dx = 10; dx < WORLD_WIDTH; dx += 44) {
          ctx.fillRect(dx, laneTop - 1.5, 22, 3);
        }
      }
    }

    // Left shoulder painted multiplier marker directly on asphalt
    const mult = difficulty.multipliers[laneNum] ?? 1.0;
    const isCleared = laneNum < currentLane || phase === 'won';
    const isCurrent = laneNum === currentLane;
    drawLaneMultiplierBadge(
      ctx,
      14,
      laneTop + LANE_HEIGHT * 0.5,
      mult,
      isCleared,
      isCurrent
    );
  }

  // Painted pedestrian zebra markers on starting edge of lane 1
  drawEdgeShoulderLines(ctx, m.roadTopY, m.roadBottomY);

  // 4. Kerbstones (Top & Bottom)
  drawKerb(ctx, m.topKerbY, true);
  drawKerb(ctx, m.bottomKerbY, false);

  // 5. Tire skid marks left from crash / hard braking
  for (const s of skids) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, s.alpha);
    ctx.fillStyle = '#0c0e12';
    ctx.fillRect(s.x, s.y - 3, s.width, 5);
    ctx.fillRect(s.x, s.y + 16, s.width, 5);
    ctx.restore();
  }

  // 6. Headlight Beams (drawn beneath cars for crisp layering)
  for (const v of vehicles) {
    const laneCy = getLaneCenterY(v.lane, totalLanes);
    drawHeadlightCone(ctx, v, laneCy);
  }

  // 7. Sort & draw vehicles + chicken by Y center for crisp vertical depth overlap
  const drawList: Array<{ y: number; draw: () => void }> = [];

  for (const v of vehicles) {
    const laneCy = getLaneCenterY(v.lane, totalLanes);
    drawList.push({
      y: laneCy,
      draw: () => drawVehicle(ctx, v, laneCy, time),
    });
  }

  drawList.push({
    y: chicken.y + (chicken.isHopping ? 1 : 0.1),
    draw: () => drawChicken(ctx, chicken),
  });

  drawList.sort((a, b) => a.y - b.y);
  for (const item of drawList) {
    item.draw();
  }

  // 8. Feathers & puff particles in world space
  for (const f of feathers) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, f.alpha);
    ctx.translate(f.x, f.y - f.z);
    ctx.rotate(f.rot);
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, f.size, f.size * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    // tiny quill highlight
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(-f.size * 0.8, 0);
    ctx.lineTo(f.size * 0.8, 0);
    ctx.stroke();
    ctx.restore();
  }

  // 9. Floating world popups (+coins, multiplier, PHEW!)
  for (const ft of floatingTexts) {
    const t = 1 - ft.life / ft.maxLife;
    const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(ft.x, ft.y);
    ctx.scale(ft.scale, ft.scale);
    ctx.font = '800 18px ui-rounded, "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(15, 23, 20, 0.88)';
    ctx.lineJoin = 'round';
    ctx.strokeText(ft.text, 0, 0);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, 0, 0);
    ctx.restore();
  }

  // Subtle ambient vignette along left/right edges inside road frame
  ctx.restore();

  // Screen-space subtle side depth shadow & daylight rim
  const sideGrad = ctx.createLinearGradient(0, 0, viewportW, 0);
  sideGrad.addColorStop(0, 'rgba(0,0,0,0.22)');
  sideGrad.addColorStop(0.06, 'rgba(0,0,0,0)');
  sideGrad.addColorStop(0.94, 'rgba(0,0,0,0)');
  sideGrad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, viewportW, viewportH);

  // 10. Screen-space confetti overlay for Cash Out / Far-Side Victory
  if (confetti.length > 0) {
    ctx.save();
    for (const c of confetti) {
      const alpha = c.life < c.maxLife * 0.25 ? c.life / (c.maxLife * 0.25) : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.scale(1, Math.cos(c.tilt));
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
    ctx.restore();
  }
}

function drawKerb(ctx: CanvasRenderingContext2D, y: number, isTop: boolean) {
  const segW = 28;
  // Base shadow cast onto asphalt
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  if (isTop) {
    ctx.fillRect(0, y + KERB_HEIGHT, WORLD_WIDTH, 6);
  } else {
    ctx.fillRect(0, y - 5, WORLD_WIDTH, 5);
  }

  for (let x = 0; x < WORLD_WIDTH; x += segW) {
    const idx = Math.floor(x / segW);
    const isRed = idx % 2 === 0;
    // Kerb face
    ctx.fillStyle = isRed ? '#b9382c' : '#e7e4db';
    ctx.fillRect(x, y, segW, KERB_HEIGHT);

    // Subtle concrete bevel highlight & bottom lip
    ctx.fillStyle = isRed ? 'rgba(255, 220, 210, 0.22)' : 'rgba(255, 255, 255, 0.48)';
    ctx.fillRect(x, y, segW, 3);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(x, y + KERB_HEIGHT - 3, segW, 3);

    // Stone joint seam
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(x, y, 1, KERB_HEIGHT);
  }
}

function drawEdgeShoulderLines(ctx: CanvasRenderingContext2D, topY: number, bottomY: number) {
  // Subtle crisp white road edge lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.55)';
  ctx.fillRect(0, topY + 2, WORLD_WIDTH, 2);
  ctx.fillRect(0, bottomY - 4, WORLD_WIDTH, 2);
}

function drawLaneArrows(ctx: CanvasRenderingContext2D, cy: number, dir: 1 | -1) {
  ctx.save();
  ctx.fillStyle = 'rgba(226, 232, 240, 0.08)';
  const positions = [120, 240, 355];
  for (const ax of positions) {
    ctx.save();
    ctx.translate(ax, cy);
    ctx.scale(dir, 1);
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-2, -11);
    ctx.lineTo(-2, -4);
    ctx.lineTo(-14, -4);
    ctx.lineTo(-14, 4);
    ctx.lineTo(-2, 4);
    ctx.lineTo(-2, 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawLaneMultiplierBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  cy: number,
  mult: number,
  cleared: boolean,
  current: boolean
) {
  ctx.save();
  const w = 52;
  const h = 24;
  roundRectPath(ctx, x, cy - h / 2, w, h, 5);
  if (cleared) {
    ctx.fillStyle = 'rgba(22, 101, 52, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  } else if (current) {
    ctx.fillStyle = 'rgba(217, 119, 6, 0.9)';
    ctx.fill();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(15, 20, 26, 0.52)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.24)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.font = '700 11.5px ui-monospace, Menlo, Monaco, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = cleared ? '#dcfce7' : current ? '#fffbeb' : 'rgba(241, 245, 249, 0.85)';
  ctx.fillText(cleared ? `✓ ${formatMult(mult)}` : formatMult(mult), x + w / 2, cy + 0.5);
  ctx.restore();
}

function drawNextLaneHint(ctx: CanvasRenderingContext2D, x: number, y: number, time: number) {
  const pulse = Math.sin(time * 5.2) * 0.5 + 0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = `rgba(253, 224, 71, ${(0.35 + pulse * 0.35).toFixed(2)})`;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.ellipse(0, 2, 20 + pulse * 2, 13 + pulse * 1.2, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Small upward chevron inside
  ctx.strokeStyle = `rgba(254, 240, 138, ${(0.55 + pulse * 0.35).toFixed(2)})`;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const cyOff = -pulse * 2.5;
  ctx.beginPath();
  ctx.moveTo(-6, 3 + cyOff);
  ctx.lineTo(0, -3 + cyOff);
  ctx.lineTo(6, 3 + cyOff);
  ctx.stroke();
  ctx.restore();
}

function drawStartPad(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  // Soft warm cobblestone oval under the chicken start
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 4, 28, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#c8c3b3';
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 27, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#dad5c7';
  ctx.beginPath();
  ctx.ellipse(x, y + 1, 22, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFinishBanner(ctx: CanvasRenderingContext2D, y: number, bonusMult: number) {
  const sq = 14;
  // Soft ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fillRect(0, y + sq * 2, WORLD_WIDTH, 4);

  // Two-row crisp checkered finish strip
  for (let row = 0; row < 2; row++) {
    for (let x = 0; x < WORLD_WIDTH; x += sq) {
      const dark = (Math.floor(x / sq) + row) % 2 === 0;
      ctx.fillStyle = dark ? '#1f2937' : '#fef9c3';
      ctx.fillRect(x, y + row * sq, sq, sq);
    }
  }

  // Gold ribbon trim
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, y - 3, WORLD_WIDTH, 3);
  ctx.fillRect(0, y + sq * 2, WORLD_WIDTH, 3);

  // Clean finish sign plaque centered
  const bw = 186;
  const bh = 28;
  const bx = WORLD_WIDTH / 2 - bw / 2;
  const by = y - 40;
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  roundRectPath(ctx, bx + 2, by + 3, bw, bh, 8);
  ctx.fill();

  roundRectPath(ctx, bx, by, bw, bh, 8);
  const g = ctx.createLinearGradient(0, by, 0, by + bh);
  g.addColorStop(0, '#facc15');
  g.addColorStop(1, '#d97706');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.font = '800 12.5px ui-rounded, "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1c1917';
  ctx.fillText(`FINISH  ·  +${bonusMult}x BONUS`, WORLD_WIDTH / 2, by + bh / 2 + 0.5);
}

function drawRoadsideScenery(ctx: CanvasRenderingContext2D, y: number, isTop: boolean) {
  // Subtle bushy shrubs framing left/right corners so road feels alive
  const shrubs = isTop
    ? [
        { x: 26, r: 20 },
        { x: 54, r: 14 },
        { x: 372, r: 16 },
        { x: 398, r: 22 },
      ]
    : [
        { x: 24, r: 19 },
        { x: 52, r: 13 },
        { x: 368, r: 15 },
        { x: 398, r: 21 },
      ];

  for (const s of shrubs) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.arc(s.x + 3, y + 4, s.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#245829';
    ctx.beginPath();
    ctx.arc(s.x, y, s.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#367c35';
    ctx.beginPath();
    ctx.arc(s.x - 3, y - 3, s.r * 0.72, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(190, 242, 100, 0.25)';
    ctx.beginPath();
    ctx.arc(s.x - 6, y - 6, s.r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawHeadlightCone(ctx: CanvasRenderingContext2D, v: Vehicle, laneCy: number) {
  const dir = v.speed >= 0 ? 1 : -1;
  const frontX = dir === 1 ? v.x + v.width : v.x;
  const beamLen = 58 + Math.min(36, Math.abs(v.speed) * 0.16);

  ctx.save();
  ctx.translate(frontX, laneCy);
  ctx.scale(dir, 1);

  const grad = ctx.createLinearGradient(0, 0, beamLen, 0);
  grad.addColorStop(0, 'rgba(255, 244, 180, 0.32)');
  grad.addColorStop(0.45, 'rgba(255, 244, 180, 0.10)');
  grad.addColorStop(1, 'rgba(255, 244, 180, 0)');

  ctx.fillStyle = grad;
  // Upper headlight beam
  ctx.beginPath();
  ctx.moveTo(-2, -v.height * 0.32);
  ctx.lineTo(beamLen, -v.height * 0.68);
  ctx.lineTo(beamLen, -v.height * 0.04);
  ctx.lineTo(-2, -v.height * 0.14);
  ctx.closePath();
  ctx.fill();

  // Lower headlight beam
  ctx.beginPath();
  ctx.moveTo(-2, v.height * 0.14);
  ctx.lineTo(beamLen, v.height * 0.04);
  ctx.lineTo(beamLen, v.height * 0.68);
  ctx.lineTo(-2, v.height * 0.32);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawVehicle(ctx: CanvasRenderingContext2D, v: Vehicle, laneCy: number, time: number) {
  const dir = v.speed >= 0 ? 1 : -1;
  const w = v.width;
  const h = v.height;
  const bob = Math.sin(time * 14 + v.bobPhase) * 0.65;

  ctx.save();
  ctx.translate(v.x + w / 2, laneCy + bob);
  if (dir === -1) ctx.scale(-1, 1);

  const hw = w / 2;
  const hh = h / 2;

  // Ground contact shadow (soft offset down-right)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  roundRectPath(ctx, -hw + 3, -hh + 5, w + 1, h + 1, 9);
  ctx.fill();

  // Slightly protruding dark rubber wheels on sides
  ctx.fillStyle = '#111827';
  const wheelW = 13;
  const wheelH = 4.5;
  const frontWheelX = hw - 21;
  const rearWheelX = -hw + 9;
  ctx.fillRect(frontWheelX, -hh - 2.2, wheelW, wheelH);
  ctx.fillRect(rearWheelX, -hh - 2.2, wheelW, wheelH);
  ctx.fillRect(frontWheelX, hh - 2.3, wheelW, wheelH);
  ctx.fillRect(rearWheelX, hh - 2.3, wheelW, wheelH);

  // Side mirrors
  ctx.fillStyle = v.trimColor;
  roundRectPath(ctx, hw * 0.16, -hh - 3.6, 5.5, 4, 1.5);
  ctx.fill();
  roundRectPath(ctx, hw * 0.16, hh - 0.4, 5.5, 4, 1.5);
  ctx.fill();

  // Main metallic car body
  const bodyGrad = ctx.createLinearGradient(0, -hh, 0, hh);
  bodyGrad.addColorStop(0, lightenHex(v.color, 18));
  bodyGrad.addColorStop(0.5, v.color);
  bodyGrad.addColorStop(1, v.trimColor);
  ctx.fillStyle = bodyGrad;
  const cornerR = v.kind === 'van' ? 7 : v.kind === 'pickup' ? 6 : v.kind === 'coupe' ? 11 : 9;
  roundRectPath(ctx, -hw, -hh, w, h, cornerR);
  ctx.fill();

  // Subtle body outline for crisp contrast on asphalt
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Vehicle-specific cabin, windshields & detailing
  if (v.kind === 'van') {
    // Long white cargo roof panel + front cab windshield
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRectPath(ctx, -hw + 4, -hh + 4, w - 26, h - 8, 4);
    ctx.fill();

    // Roof ribs
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let rx = -hw + 14; rx < hw - 26; rx += 13) {
      ctx.fillRect(rx, -hh + 6, 2, h - 12);
    }

    // Small roof AC unit
    ctx.fillStyle = '#e2e8f0';
    roundRectPath(ctx, -hw + 18, -7, 13, 14, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.stroke();

    // Curved front windshield
    drawWindshield(ctx, hw - 21, -hh + 5, 11, h - 10, 3);
  } else if (v.kind === 'pickup') {
    // Dark recessed cargo bed at rear
    ctx.fillStyle = '#1e242b';
    roundRectPath(ctx, -hw + 4, -hh + 4, w * 0.4, h - 8, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let ry = -hh + 8; ry < hh - 6; ry += 6) {
      ctx.fillRect(-hw + 6, ry, w * 0.36, 1.4);
    }

    // Cab roof
    ctx.fillStyle = lightenHex(v.color, 22);
    roundRectPath(ctx, -hw * 0.14, -hh + 5, w * 0.32, h - 10, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.24)';
    ctx.stroke();

    // Windshield & rear cab glass
    drawWindshield(ctx, hw * 0.32, -hh + 5, 11, h - 10, 3);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-hw * 0.16, -hh + 6, 3.5, h - 12);
  } else {
    // Sedans, Coupes, Hatchbacks, Taxis
    const cabBack = v.kind === 'hatch' ? -hw + 6 : v.kind === 'coupe' ? -hw + 12 : -hw + 15;
    const cabW = v.kind === 'hatch' ? w * 0.62 : v.kind === 'coupe' ? w * 0.5 : w * 0.52;

    // Sport racing stripe on coupe
    if (v.kind === 'coupe') {
      ctx.fillStyle = v.accentColor;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(-hw + 2, -3.5, w - 4, 2.5);
      ctx.fillRect(-hw + 2, 1, w - 4, 2.5);
      ctx.globalAlpha = 1;
    }

    // Cabin roof greenhouse base (dark glass surround)
    ctx.fillStyle = '#17202b';
    roundRectPath(ctx, cabBack, -hh + 4.5, cabW, h - 9, 5);
    ctx.fill();

    // Inner painted roof panel
    const roofInsetBack = v.kind === 'hatch' ? cabBack + 6 : cabBack + 8;
    const roofW = cabW - (v.kind === 'hatch' ? 18 : 20);
    ctx.fillStyle = lightenHex(v.color, 26);
    roundRectPath(ctx, roofInsetBack, -hh + 6.5, roofW, h - 13, 3.5);
    ctx.fill();

    // Glossy specular streak across roof
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    roundRectPath(ctx, roofInsetBack + 2, -hh + 8, roofW - 4, 4, 2);
    ctx.fill();

    // Front windshield reflection sheen
    ctx.fillStyle = 'rgba(186, 230, 253, 0.36)';
    ctx.beginPath();
    ctx.moveTo(roofInsetBack + roofW + 2, -hh + 7);
    ctx.lineTo(cabBack + cabW - 2, -hh + 9);
    ctx.lineTo(cabBack + cabW - 2, -2);
    ctx.lineTo(roofInsetBack + roofW + 2, -4);
    ctx.closePath();
    ctx.fill();

    // Rear spoiler on coupe
    if (v.kind === 'coupe') {
      ctx.fillStyle = v.trimColor;
      roundRectPath(ctx, -hw + 1, -hh + 3, 5, h - 6, 1.5);
      ctx.fill();
    }

    // Taxi checker band & glowing roof sign
    if (v.kind === 'taxi') {
      ctx.fillStyle = '#18181b';
      for (let cx = -hw + 8; cx < hw - 8; cx += 8) {
        ctx.fillRect(cx, -hh + 1.5, 4, 2.2);
        ctx.fillRect(cx + 4, hh - 3.7, 4, 2.2);
      }
      // Roof beacon
      ctx.fillStyle = '#fef08a';
      roundRectPath(ctx, roofInsetBack + roofW * 0.34, -5.5, 10, 11, 2);
      ctx.fill();
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Hood crease subtle shading
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(hw - 16, -hh + 8, 10, h - 16);

  // Front crisp chrome grille edge & bumper
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(hw - 2, -hh + 7, 2.2, h - 14);

  // Bright Headlight Lenses
  ctx.fillStyle = '#fef9c3';
  roundRectPath(ctx, hw - 3.5, -hh + 4, 4, 7, 2);
  ctx.fill();
  roundRectPath(ctx, hw - 3.5, hh - 11, 4, 7, 2);
  ctx.fill();

  // Rear Red Taillights (+ brighter glow when near chicken)
  const brakeIntensity = 0.72 + v.brakeGlow * 0.28;
  ctx.fillStyle = `rgba(239, 68, 68, ${brakeIntensity})`;
  roundRectPath(ctx, -hw - 0.5, -hh + 4, 3.6, 7.5, 1.5);
  ctx.fill();
  roundRectPath(ctx, -hw - 0.5, hh - 11.5, 3.6, 7.5, 1.5);
  ctx.fill();

  if (v.brakeGlow > 0.15) {
    ctx.fillStyle = `rgba(255, 60, 60, ${(v.brakeGlow * 0.55).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(-hw - 2, -hh + 7.5, 7, 0, Math.PI * 2);
    ctx.arc(-hw - 2, hh - 7.5, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawWindshield(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.fillStyle = '#17202b';
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
  ctx.fillRect(x + 2, y + 3, w * 0.4, h * 0.42);
}

function drawChicken(ctx: CanvasRenderingContext2D, c: ChickenRenderState) {
  // Ground contact shadow (shrinks & softens with hop altitude)
  const shadowScale = Math.max(0.56, 1 - c.z / 70);
  const shadowAlpha = Math.max(0.16, 0.38 - c.z / 95);
  ctx.save();
  ctx.translate(c.x + c.z * 0.18, c.y + 8);
  ctx.scale(shadowScale, shadowScale * 0.62);
  ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Main chicken body transform
  ctx.save();
  ctx.translate(c.x, c.y - c.z);

  if (c.hit) {
    ctx.rotate(0.65);
    ctx.scale(1.18, 0.72);
  } else {
    ctx.rotate(c.tilt);
    ctx.scale(c.scaleX, c.scaleY);
  }

  // Subtle idle breathing bob
  const breathe = !c.isHopping && !c.hit ? Math.sin(c.time * 4.5) * 0.9 : 0;

  // Articulated orange feet
  const footL = c.isHopping ? -3 : Math.sin(c.footCycle) * 2.5;
  const footR = c.isHopping ? -3 : -Math.sin(c.footCycle) * 2.5;
  drawChickenFoot(ctx, -6, 12 + footL);
  drawChickenFoot(ctx, 6, 12 + footR);

  // Fluffy layered tail feathers (bottom/back)
  ctx.save();
  const tailWag = Math.sin(c.time * 6) * 0.08;
  ctx.translate(0, 9 + breathe);
  ctx.rotate(tailWag);
  ctx.fillStyle = '#e7e2d5';
  ctx.strokeStyle = '#78716c';
  ctx.lineWidth = 1;
  for (const ang of [-0.5, 0, 0.5]) {
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.ellipse(0, 4, 4.8, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Side feathered wings (flap during hop & victory!)
  const flapAmt = c.celebrating
    ? Math.sin(c.time * 18) * 6 + 3
    : c.isHopping
    ? Math.sin(c.wingFlap * Math.PI) * 7
    : Math.sin(c.time * 3.5) * 0.8;

  // Left Wing
  ctx.save();
  ctx.translate(-13, 0 + breathe);
  ctx.rotate(0.32 + flapAmt * 0.085);
  ctx.fillStyle = '#ebe5d8';
  ctx.strokeStyle = '#6c655d';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(-2, 1, 6.2, 10.5, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d6cebe';
  ctx.beginPath();
  ctx.ellipse(-2.5, 4, 4, 5.5, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Right Wing
  ctx.save();
  ctx.translate(13, 0 + breathe);
  ctx.rotate(-0.32 - flapAmt * 0.085);
  ctx.fillStyle = '#ebe5d8';
  ctx.strokeStyle = '#6c655d';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(2, 1, 6.2, 10.5, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d6cebe';
  ctx.beginPath();
  ctx.ellipse(2.5, 4, 4, 5.5, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Plump feathered torso
  ctx.save();
  ctx.translate(0, breathe);
  const bodyGrad = ctx.createRadialGradient(-4, -5, 3, 0, 2, 18);
  bodyGrad.addColorStop(0, '#fffdf7');
  bodyGrad.addColorStop(0.62, '#f5efe1');
  bodyGrad.addColorStop(1, '#d6ccb8');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#574f45';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(0, 1, 14.5, 13.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Subtle curved feather chest scalloping
  ctx.strokeStyle = 'rgba(130, 118, 102, 0.34)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(-4.5, 4, 3.6, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(4.5, 4, 3.6, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 8, 3.8, 0.2, Math.PI - 0.2);
  ctx.stroke();

  // Rounded head with subtle look-around turn
  ctx.save();
  ctx.translate(c.lookX * 1.4, -10.5);

  const headGrad = ctx.createRadialGradient(-3, -4, 2, 0, 0, 12);
  headGrad.addColorStop(0, '#ffffff');
  headGrad.addColorStop(0.7, '#faf5ea');
  headGrad.addColorStop(1, '#e3dac8');
  ctx.fillStyle = headGrad;
  ctx.strokeStyle = '#574f45';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.ellipse(0, 0, 11.2, 10.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Bright Crimson Wattle tucked subtly at beak base
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath();
  ctx.ellipse(-2.1, -6.2, 2.4, 2.8, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(2.1, -6.2, 2.4, 2.8, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.ellipse(-2.1, -6.2, 1.7, 2.1, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(2.1, -6.2, 1.7, 2.1, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Golden curved Beak pointing UP toward the finish line
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-4.6, -7.2);
  ctx.lineTo(0, -15.8 - (c.scared ? 1.8 : 0));
  ctx.lineTo(4.6, -7.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Beak ridge highlight
  ctx.fillStyle = 'rgba(254, 243, 199, 0.65)';
  ctx.beginPath();
  ctx.moveTo(-1.5, -8);
  ctx.lineTo(0, -14);
  ctx.lineTo(0.8, -8);
  ctx.closePath();
  ctx.fill();

  // Expressive Eyes
  const eyeScale = c.scared ? 1.25 : 1;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 5.2 + c.lookX * 0.9, -4.0);
    if (c.hit) {
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2.3, -2.3);
      ctx.lineTo(2.3, 2.3);
      ctx.moveTo(2.3, -2.3);
      ctx.lineTo(-2.3, 2.3);
      ctx.stroke();
    } else {
      ctx.scale(eyeScale, eyeScale);
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-0.8, -0.9, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Scalloped crimson Comb ridge down center of crown (outline pass, then seamless fill)
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath();
  ctx.arc(0, -2.2, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 1.4, 4.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 5.0, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(0, -2.2, 2.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 1.4, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 5.0, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // Subtle sunlit highlight glint on comb
  ctx.fillStyle = 'rgba(254, 202, 202, 0.58)';
  ctx.beginPath();
  ctx.ellipse(-0.9, -2.7, 1.2, 0.8, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-1.0, 1.0, 1.2, 0.9, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Tiny rosy cheek blush
  ctx.fillStyle = 'rgba(244, 63, 94, 0.2)';
  ctx.beginPath();
  ctx.ellipse(-7.5, -0.8, 2.1, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(7.5, -0.8, 2.1, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore(); // end head
  ctx.restore(); // end body

  // Spinning golden stars if hit
  if (c.hit) {
    for (let i = 0; i < 3; i++) {
      const ang = c.time * 4 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(ang) * 16;
      const sy = -22 + Math.sin(ang) * 6;
      drawStar(ctx, sx, sy, 4.5, '#fde047', '#92400e');
    }
  }

  ctx.restore();
}

function drawChickenFoot(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.lineTo(0, 2);
  ctx.moveTo(0, 0);
  ctx.lineTo(-4, 3);
  ctx.moveTo(0, 0);
  ctx.lineTo(4, 3);
  ctx.stroke();
  ctx.restore();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string,
  stroke: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function lightenHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const r = Math.min(255, ((num >> 16) & 255) + amount);
  const g = Math.min(255, ((num >> 8) & 255) + amount);
  const b = Math.min(255, (num & 255) + amount);
  return `rgb(${r}, ${g}, ${b})`;
}
