import { ART } from '@/content/art';
import { Player } from '@/entities/Player';
import type { GameScene } from '@/scenes/GameScene';

/**
 * ┌──────────────────────────────────────────────────────────────────┐
 * │  YOUR CHARACTER LIVES HERE                                       │
 * └──────────────────────────────────────────────────────────────────┘
 *
 * The Nerd's sheet (tools/process_art.py → assets/game/hero.png) is 16
 * frames of 64×64, character feet on the bottom row:
 *
 *   0 1 idle | 2-5 run | 6 jump | 7 fall | 8 flip (double jump)
 *   9 aim | 10 shoot | 11 grapple throw | 12 swing | 13 hurt | 14 down | 15 land
 *
 * To change abilities, subclass Player and return it from `createPlayer`.
 * docs/EXTENDING.md walks through both.
 */
export interface PlayerSpec {
  texture: string;
  body: { width: number; height: number; offsetX: number; offsetY: number };
  anims: {
    idle: number[];
    run: number[];
    jump: number[];
    fall: number[];
    hurt: number[];
    flip: number[];
    shoot: number[];
    throw: number[];
    swing: number[];
    down: number[];
  };
  runFrameRate: number;
}

export const PLAYER_SPEC: PlayerSpec = {
  texture: ART.hero,
  // Narrower than the art so ledges feel forgiving; feet at frame row 62.
  body: { width: 18, height: 40, offsetX: 23, offsetY: 22 },
  anims: {
    idle: [0, 1],
    run: [2, 3, 4, 5],
    jump: [6],
    fall: [7],
    hurt: [13],
    flip: [8],
    shoot: [10, 9],
    throw: [11],
    swing: [12],
    down: [14],
  },
  runFrameRate: 12,
};

/** Swap this for your own subclass to change how the hero moves. */
export function createPlayer(scene: GameScene, x: number, y: number): Player {
  // TODO(workshop): return your own Player subclass here (challenge 8).
  return new Player(scene, x, y, PLAYER_SPEC);
}
