import { describe, expect, it } from 'vitest';
import { TILE_FRAME, solidFrame, tileNoise } from '@/utils/autotile';

const n = (up: boolean, down: boolean, left: boolean, right: boolean) => ({ up, down, left, right });

describe('solidFrame', () => {
  it('uses the single block for an isolated tile', () => {
    expect(solidFrame(n(false, false, false, false))).toBe(TILE_FRAME.single);
  });

  it('picks top corners and edges for exposed tops', () => {
    expect(solidFrame(n(false, true, false, true))).toBe(TILE_FRAME.topLeft);
    expect(solidFrame(n(false, true, true, false))).toBe(TILE_FRAME.topRight);
    expect(solidFrame(n(false, true, true, true))).toBe(TILE_FRAME.top);
    // a one-tile-wide pillar top is still a top, not a corner
    expect(solidFrame(n(false, true, false, false))).toBe(TILE_FRAME.top);
  });

  it('picks bottom pieces for exposed undersides', () => {
    expect(solidFrame(n(true, false, false, true))).toBe(TILE_FRAME.bottomLeft);
    expect(solidFrame(n(true, false, true, false))).toBe(TILE_FRAME.bottomRight);
    expect(solidFrame(n(true, false, true, true))).toBe(TILE_FRAME.bottom);
  });

  it('picks side edges and fill inside a mass', () => {
    expect(solidFrame(n(true, true, false, true))).toBe(TILE_FRAME.left);
    expect(solidFrame(n(true, true, true, false))).toBe(TILE_FRAME.right);
    expect([TILE_FRAME.fill, TILE_FRAME.fillDecor]).toContain(solidFrame(n(true, true, true, true), 3, 4));
  });

  it('decorates deterministically and sparingly', () => {
    expect(tileNoise(5, 9)).toBe(tileNoise(5, 9));
    let decorated = 0;
    for (let x = 0; x < 100; x++) {
      for (let y = 0; y < 10; y++) {
        if (solidFrame(n(true, true, true, true), x, y) === TILE_FRAME.fillDecor) decorated++;
      }
    }
    expect(decorated).toBeGreaterThan(20);
    expect(decorated).toBeLessThan(200);
  });
});
