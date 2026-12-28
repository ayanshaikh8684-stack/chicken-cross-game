export interface ProceduralTextures {
  asphaltPattern: CanvasPattern | null;
  asphaltDarkPattern: CanvasPattern | null;
  grassPattern: CanvasPattern | null;
  grassBrightPattern: CanvasPattern | null;
}

/** Deterministic fast pseudo-random for stable textures */
function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeAsphaltTile(baseHex: string, seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 160, 160);

  const rand = seededRand(seed);

  // Subtle mineral aggregate flecks (light & dark granite chips)
  for (let i = 0; i < 2200; i++) {
    const x = rand() * 160;
    const y = rand() * 160;
    const r = rand() < 0.8 ? 1 : 1.7;
    const v = rand();
    if (v > 0.62) {
      ctx.fillStyle = `rgba(215, 222, 232, ${(rand() * 0.085 + 0.025).toFixed(3)})`;
    } else if (v < 0.34) {
      ctx.fillStyle = `rgba(10, 12, 16, ${(rand() * 0.16 + 0.05).toFixed(3)})`;
    } else {
      ctx.fillStyle = `rgba(110, 118, 130, ${(rand() * 0.06 + 0.015).toFixed(3)})`;
    }
    ctx.fillRect(x, y, r, r);
  }

  // Fine weathered surface micro-cracks
  ctx.strokeStyle = 'rgba(14, 16, 20, 0.24)';
  ctx.lineWidth = 0.8;
  for (let k = 0; k < 3; k++) {
    let cx = rand() * 160;
    let cy = rand() * 160;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 18;
      cy += (rand() - 0.5) * 10;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  return c;
}

function makeGrassTile(baseHex: string, bladeDark: string, bladeLight: string, seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  const rand = seededRand(seed);

  // Soft mottled turf patches
  for (let i = 0; i < 42; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const rad = 8 + rand() * 16;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp grass blades
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  for (let i = 0; i < 320; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const h = 4 + rand() * 6;
    const lean = (rand() - 0.5) * 4;
    ctx.strokeStyle = rand() > 0.45 ? bladeLight : bladeDark;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lean, y - h);
    ctx.stroke();
  }

  // Occasional tiny white clover/daisy speck
  for (let i = 0; i < 6; i++) {
    const x = 6 + rand() * 116;
    const y = 6 + rand() * 116;
    ctx.fillStyle = 'rgba(255, 252, 236, 0.72)';
    ctx.beginPath();
    ctx.arc(x, y, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(x, y, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  return c;
}

export function createProceduralTextures(ctx: CanvasRenderingContext2D): ProceduralTextures {
  const asphalt = makeAsphaltTile('#373d47', 1013);
  const asphaltDark = makeAsphaltTile('#313740', 2029);
  const grass = makeGrassTile('#3e7c3e', 'rgba(34, 72, 34, 0.55)', 'rgba(134, 198, 92, 0.42)', 4091);
  const grassBright = makeGrassTile('#478c43', 'rgba(38, 84, 34, 0.52)', 'rgba(166, 224, 110, 0.45)', 7127);

  return {
    asphaltPattern: ctx.createPattern(asphalt, 'repeat'),
    asphaltDarkPattern: ctx.createPattern(asphaltDark, 'repeat'),
    grassPattern: ctx.createPattern(grass, 'repeat'),
    grassBrightPattern: ctx.createPattern(grassBright, 'repeat'),
  };
}
