import type { Theme, ThemeName } from '@/types';

/**
 * Visual themes. A level picks one with `"theme": "cave"`.
 *
 * Colours are plain numbers so you can pass them straight to Phaser.
 * Add a theme here and it is instantly usable in any level JSON.
 */
export const THEMES: Record<ThemeName, Theme> = {
  // TODO(workshop): add your own theme here (challenge 7).
  meadow: {
    sky: 0x7dc4e8,
    hillFar: 0x9fd39a,
    hillNear: 0x6fb56a,
    cloud: 0xf6fbff,
    accent: 0x3f8f4a,
  },
  cave: {
    sky: 0x191a2b,
    hillFar: 0x2b2d46,
    hillNear: 0x3a3d5c,
    cloud: 0x4b4e73,
    accent: 0x8f7bd8,
  },
  dusk: {
    sky: 0x3b2b57,
    hillFar: 0x5b3f74,
    hillNear: 0x7c4f7e,
    cloud: 0xf0b8a8,
    accent: 0xe38f5c,
  },

  /* ---- The Demon Kingdom: one theme per stage of the story ---- */
  dungeon: {
    sky: 0x0c0f18,
    hillFar: 0x161b28,
    hillNear: 0x1f2636,
    cloud: 0x2a3346,
    accent: 0xff9a3c,
    tiles: 'dungeon',
    backdrop: 'wall',
  },
  forest: {
    sky: 0x1d3a3a,
    hillFar: 0x23483f,
    hillNear: 0x2d5a45,
    cloud: 0x9ad1b8,
    accent: 0x8fe36a,
    tiles: 'forest',
    backdrop: 'hills',
    outdoor: true,
  },
  port: {
    sky: 0xe98a6b,
    hillFar: 0x9c5a6e,
    hillNear: 0x5a3f5e,
    cloud: 0xffd2b0,
    accent: 0xffc35c,
    tiles: 'port',
    tilesFallback: { name: 'dungeon', tint: 0xd8b48c },
    backdrop: 'hills',
    outdoor: true,
  },
  mountain: {
    sky: 0x3a3768,
    hillFar: 0x5a5d8c,
    hillNear: 0x8a90b8,
    cloud: 0xe6ecff,
    accent: 0xb9d8ff,
    tiles: 'mountain',
    tilesFallback: { name: 'dungeon', tint: 0xc8d4ff },
    backdrop: 'hills',
    outdoor: true,
  },
  capitol: {
    sky: 0x1a070b,
    hillFar: 0x2b0d14,
    hillNear: 0x3b1219,
    cloud: 0x5a1a20,
    accent: 0xffb347,
    tiles: 'capitol',
    tilesFallback: { name: 'dungeon', tint: 0x8a5a66 },
    backdrop: 'wall',
  },
};

export function resolveTheme(name?: string): Theme {
  if (name && name in THEMES) return THEMES[name as ThemeName];
  return THEMES.meadow;
}
