/**
 * Picks a frame from a 4x4 tileset (see asset-prompts / tools/process_art.py):
 *
 *   0 top-left    1 top        2 top-right     3 single block
 *   4 left        5 fill       6 right         7 fill (decorated)
 *   8 bottom-left 9 bottom    10 bottom-right 11 background wall
 *  12 one-way    13 hazard    14 bounce pad   15 decoration
 *
 * Pure so it can be unit-tested without Phaser.
 */
export const TILE_FRAME = {
  topLeft: 0,
  top: 1,
  topRight: 2,
  single: 3,
  left: 4,
  fill: 5,
  right: 6,
  fillDecor: 7,
  bottomLeft: 8,
  bottom: 9,
  bottomRight: 10,
  wall: 11,
  oneway: 12,
  hazard: 13,
  bounce: 14,
  deco: 15,
} as const;

export interface Neighbours {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

/** Deterministic per-tile noise in [0, 1) so decorated tiles don't flicker between loads. */
export function tileNoise(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function solidFrame(n: Neighbours, x = 0, y = 0): number {
  if (!n.up && !n.down && !n.left && !n.right) return TILE_FRAME.single;

  if (!n.up) {
    if (!n.left && n.right) return TILE_FRAME.topLeft;
    if (!n.right && n.left) return TILE_FRAME.topRight;
    return TILE_FRAME.top;
  }

  if (!n.down) {
    if (!n.left && n.right) return TILE_FRAME.bottomLeft;
    if (!n.right && n.left) return TILE_FRAME.bottomRight;
    return TILE_FRAME.bottom;
  }

  if (!n.left && n.right) return TILE_FRAME.left;
  if (!n.right && n.left) return TILE_FRAME.right;
  return tileNoise(x, y) < 0.08 ? TILE_FRAME.fillDecor : TILE_FRAME.fill;
}
