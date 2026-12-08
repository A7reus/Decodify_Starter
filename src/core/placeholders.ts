import Phaser from 'phaser';

/**
 * Code-drawn placeholder art in the house style (dark #1a1020 outline, flat
 * shading), used until the matching ChatGPT sheet exists. Each entry is a
 * strip of equal frames so it can be swapped for a processed sheet later
 * without touching gameplay code.
 */
export const PH = {
  coin: 'ph-coin',
  door: 'ph-door',
  bolt: 'ph-bolt',
  potionHealth: 'ph-potion-health',
  potionShield: 'ph-potion-shield',
  potionGhost: 'ph-potion-ghost',
  heart: 'ph-heart',
  lantern: 'ph-lantern',
  ring: 'ph-ring',
  fireball: 'ph-fireball',
  anchor: 'ph-anchor',
  chain: 'ph-chain',
  spark: 'ph-spark',
  imp: 'ph-imp',
  bat: 'ph-bat',
  deckhand: 'ph-deckhand',
  gull: 'ph-gull',
  hellguard: 'ph-hellguard',
  emberImp: 'ph-ember-imp',
  cage: 'ph-cage',
} as const;

const OUTLINE = '#1a1020';
type Ctx = CanvasRenderingContext2D;

/** Create a strip texture of `frames` frames and name them 0..n-1. */
function strip(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  frames: number,
  draw: (ctx: Ctx, frame: number) => void,
): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, w * frames, h);
  if (!texture) return;
  const ctx = texture.getContext();
  ctx.imageSmoothingEnabled = false;
  for (let f = 0; f < frames; f++) {
    ctx.save();
    ctx.translate(f * w, 0);
    draw(ctx, f);
    ctx.restore();
    texture.add(f, 0, f * w, 0, w, h);
  }
  texture.refresh();
}

function px(ctx: Ctx, color: string, x: number, y: number, w = 1, h = 1): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Filled ellipse with a 1px outline, snapped to whole pixels. */
function blob(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, fill: string): void {
  for (let y = -ry - 1; y <= ry + 1; y++) {
    for (let x = -rx - 1; x <= rx + 1; x++) {
      const d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      const outer = (x * x) / ((rx + 1) * (rx + 1)) + (y * y) / ((ry + 1) * (ry + 1));
      if (d <= 1) px(ctx, fill, cx + x, cy + y);
      else if (outer <= 1) px(ctx, OUTLINE, cx + x, cy + y);
    }
  }
}

function eyes(ctx: Ctx, x: number, y: number, color = '#ffe14d'): void {
  px(ctx, OUTLINE, x - 1, y - 1, 9, 4);
  px(ctx, color, x, y, 2, 2);
  px(ctx, color, x + 5, y, 2, 2);
}

function horns(ctx: Ctx, x: number, y: number, color = '#2a1a22'): void {
  px(ctx, color, x, y, 2, 4);
  px(ctx, color, x - 1, y - 2, 2, 3);
  px(ctx, color, x + 9, y, 2, 4);
  px(ctx, color, x + 10, y - 2, 2, 3);
}

function flask(ctx: Ctx, liquid: string, glow: string): void {
  px(ctx, OUTLINE, 6, 1, 6, 5);
  px(ctx, '#8a5a3a', 7, 2, 4, 3);
  blob(ctx, 9, 13, 6, 6, '#cfe8f0');
  blob(ctx, 9, 14, 5, 4, liquid);
  px(ctx, glow, 6, 12, 2, 2);
  px(ctx, '#ffffff', 11, 9, 1, 2);
}

function creature(
  ctx: Ctx,
  frame: number,
  body: string,
  belly: string,
  opts: { horns?: boolean; wings?: string; flying?: boolean; armor?: string; shield?: string; flame?: string },
): void {
  const bob = frame === 1 ? 1 : 0;
  const cy = opts.flying ? 18 + bob * 2 : 24 + bob;
  if (opts.wings) {
    const up = frame === 0;
    blob(ctx, 8, cy - (up ? 6 : 0), 6, up ? 7 : 4, opts.wings);
    blob(ctx, 32, cy - (up ? 6 : 0), 6, up ? 7 : 4, opts.wings);
  }
  blob(ctx, 20, cy, 11, 10, opts.armor ?? body);
  blob(ctx, 20, cy + 3, 6, 5, belly);
  if (opts.flame) {
    blob(ctx, 20, cy - 12, 5, 4 + bob, opts.flame);
    px(ctx, '#fff3a0', 19, cy - 13, 2, 2);
  }
  if (opts.horns) horns(ctx, 14, cy - 11);
  eyes(ctx, 17, cy - 4, opts.armor ? '#ff3b3b' : '#ffe14d');
  if (!opts.flying) {
    px(ctx, OUTLINE, 13 + (frame === 0 ? -1 : 1), cy + 9, 4, 5);
    px(ctx, OUTLINE, 24 - (frame === 0 ? -1 : 1), cy + 9, 4, 5);
  }
  if (opts.shield) {
    px(ctx, OUTLINE, 29, cy - 10, 9, 20);
    px(ctx, opts.shield, 30, cy - 9, 7, 18);
    px(ctx, '#e8b04a', 32, cy - 4, 3, 6);
  }
}

export function createPlaceholderTextures(scene: Phaser.Scene): void {
  strip(scene, PH.coin, 16, 16, 1, (ctx) => {
    blob(ctx, 8, 8, 6, 6, '#e8b04a');
    blob(ctx, 8, 8, 3, 3, '#c98a2a');
    px(ctx, '#fff1b0', 5, 4, 2, 2);
    px(ctx, OUTLINE, 6, 7, 1, 1);
    px(ctx, OUTLINE, 9, 7, 1, 1);
  });

  strip(scene, PH.door, 40, 96, 1, (ctx) => {
    px(ctx, OUTLINE, 2, 8, 36, 88);
    px(ctx, '#4b4f5e', 3, 9, 34, 87);
    px(ctx, '#5c3a22', 7, 16, 26, 80);
    for (let y = 22; y < 96; y += 14) px(ctx, '#3b2414', 7, y, 26, 2);
    px(ctx, '#2a2e3a', 7, 40, 26, 3);
    px(ctx, '#2a2e3a', 7, 72, 26, 3);
    px(ctx, '#ffd27a', 26, 56, 3, 3);
    // light spilling from the gap
    px(ctx, '#fff3c4', 32, 18, 1, 78);
  });

  strip(scene, PH.bolt, 20, 6, 1, (ctx) => {
    px(ctx, OUTLINE, 0, 1, 20, 4);
    px(ctx, '#a0703a', 3, 2, 13, 2);
    px(ctx, '#e6e6f0', 0, 1, 3, 1);
    px(ctx, '#e6e6f0', 0, 4, 3, 1);
    px(ctx, '#c8ccd8', 16, 2, 3, 2);
  });

  strip(scene, PH.potionHealth, 18, 20, 1, (ctx) => flask(ctx, '#e0303f', '#ff8a8a'));
  strip(scene, PH.potionShield, 18, 20, 1, (ctx) => flask(ctx, '#e8b04a', '#fff3a0'));
  strip(scene, PH.potionGhost, 18, 20, 1, (ctx) => flask(ctx, '#9fd8ff', '#ffffff'));

  // 0 full, 1 empty
  strip(scene, PH.heart, 16, 14, 2, (ctx, f) => {
    const fill = f === 0 ? '#e0303f' : '#3a2230';
    const shape = ['..xxx..xxx..', '.xxxxxxxxxx.', 'xxxxxxxxxxxx', 'xxxxxxxxxxxx', '.xxxxxxxxxx.', '..xxxxxxxx..', '...xxxxxx...', '....xxxx....', '.....xx.....'];
    shape.forEach((row, y) => {
      [...row].forEach((c, x) => {
        if (c === 'x') px(ctx, fill, x + 2, y + 2);
      });
    });
    ctx.globalCompositeOperation = 'destination-over';
    shape.forEach((row, y) => {
      [...row].forEach((c, x) => {
        if (c === 'x') px(ctx, OUTLINE, x + 1, y + 1, 3, 3);
      });
    });
    ctx.globalCompositeOperation = 'source-over';
    if (f === 0) px(ctx, '#ffb0b0', 4, 4, 2, 2);
  });

  // 0 unlit, 1 lit
  strip(scene, PH.lantern, 20, 44, 2, (ctx, f) => {
    px(ctx, OUTLINE, 8, 14, 4, 30);
    px(ctx, '#5a5e6a', 9, 14, 2, 30);
    px(ctx, OUTLINE, 3, 2, 14, 15);
    px(ctx, '#3a3e4a', 4, 3, 12, 13);
    px(ctx, f === 1 ? '#7ff5e0' : '#1c1f28', 6, 5, 8, 9);
    if (f === 1) px(ctx, '#e8fffb', 8, 7, 4, 5);
    px(ctx, OUTLINE, 6, 0, 8, 3);
  });

  // Grapple ring: a brass ring with a pulsing glow, easy to spot on dark walls.
  strip(scene, PH.ring, 32, 32, 2, (ctx, f) => {
    const glow = f === 0 ? 'rgba(127,245,224,0.35)' : 'rgba(127,245,224,0.18)';
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(16, 16, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(16, 16, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = f === 0 ? '#ffe08a' : '#e8b04a';
    ctx.beginPath();
    ctx.arc(16, 16, 9, 0, Math.PI * 2);
    ctx.stroke();
    px(ctx, '#ffffff', 10, 9, 2, 2);
  });

  strip(scene, PH.fireball, 16, 16, 2, (ctx, f) => {
    blob(ctx, 8, 8, 6 - f, 6 - f, '#ff7a1a');
    blob(ctx, 8, 8, 3, 3, '#ffd24a');
    px(ctx, '#ffffff', 7, 7, 2, 2);
  });

  strip(scene, PH.anchor, 40, 40, 1, (ctx) => {
    px(ctx, OUTLINE, 17, 3, 6, 30);
    px(ctx, '#5a6070', 18, 4, 4, 28);
    blob(ctx, 20, 5, 5, 4, '#5a6070');
    ctx.clearRect(18, 3, 4, 4);
    px(ctx, OUTLINE, 5, 28, 30, 6);
    px(ctx, '#5a6070', 6, 29, 28, 4);
    px(ctx, OUTLINE, 3, 20, 6, 12);
    px(ctx, OUTLINE, 31, 20, 6, 12);
    px(ctx, '#5a6070', 4, 21, 4, 10);
    px(ctx, '#5a6070', 32, 21, 4, 10);
  });

  strip(scene, PH.chain, 8, 6, 1, (ctx) => {
    px(ctx, OUTLINE, 0, 0, 8, 6);
    px(ctx, '#7a8090', 1, 1, 6, 4);
    px(ctx, OUTLINE, 3, 2, 2, 2);
  });

  strip(scene, PH.spark, 8, 8, 1, (ctx) => {
    px(ctx, '#ffffff', 3, 0, 2, 8);
    px(ctx, '#ffffff', 0, 3, 8, 2);
  });

  const walkers: Array<[string, string, string, Parameters<typeof creature>[4]]> = [
    [PH.imp, '#c8323c', '#f08a6a', { horns: true }],
    [PH.deckhand, '#4a9a5a', '#d8e0d0', { horns: true }],
    [PH.hellguard, '#2a2a36', '#5a5a6a', { horns: true, armor: '#26262f', shield: '#3a3a48' }],
  ];
  for (const [key, body, belly, opts] of walkers) {
    strip(scene, key, 40, 40, 2, (ctx, f) => creature(ctx, f, body, belly, opts));
  }
  const flyers: Array<[string, string, string, Parameters<typeof creature>[4]]> = [
    [PH.bat, '#6a3a8a', '#9a6ac0', { flying: true, wings: '#4a2266' }],
    [PH.gull, '#e8e8f0', '#ffffff', { flying: true, wings: '#b8bcc8', horns: true }],
    [PH.emberImp, '#2a1a2a', '#5a2a3a', { flying: true, wings: '#3a1a22', horns: true, flame: '#ff7a1a' }],
  ];
  for (const [key, body, belly, opts] of flyers) {
    strip(scene, key, 40, 40, 2, (ctx, f) => creature(ctx, f, body, belly, opts));
  }

  strip(scene, PH.cage, 56, 80, 1, (ctx) => {
    px(ctx, OUTLINE, 2, 0, 52, 6);
    px(ctx, '#e8b04a', 3, 1, 50, 4);
    px(ctx, OUTLINE, 2, 74, 52, 6);
    px(ctx, '#e8b04a', 3, 75, 50, 4);
    for (let x = 4; x < 54; x += 8) {
      px(ctx, OUTLINE, x, 6, 4, 68);
      px(ctx, '#c9922a', x + 1, 6, 2, 68);
    }
  });
}
