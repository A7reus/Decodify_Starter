import Phaser from 'phaser';

/**
 * Processed art (tools/process_art.py → public/assets/game/).
 *
 * The pipeline writes `manifest.json` listing every sheet it produced. We load
 * the manifest first and only queue the sheets it lists, so art that has not
 * been generated yet never causes a 404: the game falls back to placeholders.
 */

const BASE = 'assets/game/';
const MANIFEST_KEY = 'art-manifest';

/** Texture keys. File `hero.png` → key `art-hero`. */
export const ART = {
  hero: 'art-hero',
  pookie: 'art-pookie',
  gus: 'art-npc-gus',
  mog: 'art-npc-mog',
  citizens: 'art-citizens',
  bilgefang: 'art-boss-bilgefang',
  chad: 'art-boss-chad',
  chad2: 'art-boss-chad2',
  skarra: 'art-boss-skarra',
  portraits: 'art-portraits',
  imp: 'art-enemy-imp',
  bat: 'art-enemy-bat',
  deckhand: 'art-enemy-deckhand',
  gull: 'art-enemy-gull',
  thornling: 'art-enemy-thornling',
  spore: 'art-enemy-spore',
} as const;

/**
 * Enemy sheets share one layout: 64x64 frames of walk A, walk B, attack,
 * defeated, feet on the bottom row.
 */
export const ENEMY_FRAMES = { walk: [0, 1], attack: 2, defeated: 3 } as const;
export const ENEMY_FRAME_SIZE = 64;

/** Tileset texture key for a theme, e.g. `tiles-dungeon`. */
export function tilesetKey(name: string): string {
  return `art-tiles-${name}`;
}

/** Far-background texture key for a theme, e.g. `bg-port`. */
export function backgroundKey(name: string): string {
  return `art-bg-${name}`;
}

interface ManifestEntry {
  frame: [number, number];
  frames: number;
}

type Manifest = Record<string, ManifestEntry>;

export function isManifest(value: unknown): value is Manifest {
  if (!value || typeof value !== 'object') return false;
  return Object.values(value as Record<string, unknown>).every((entry) => {
    const e = entry as Partial<ManifestEntry> | null;
    return (
      !!e &&
      Array.isArray(e.frame) &&
      e.frame.length === 2 &&
      e.frame.every((n) => typeof n === 'number' && n > 0) &&
      typeof e.frames === 'number'
    );
  });
}

/** `hero.png` → `art-hero`. */
export function keyForFile(file: string): string {
  return `art-${file.replace(/\.png$/, '')}`;
}

/** Queue the manifest, then every sheet it lists. Call from `preload()`. */
export function loadGameArt(scene: Phaser.Scene): void {
  scene.load.json(MANIFEST_KEY, `${BASE}manifest.json`);
  scene.load.once(`filecomplete-json-${MANIFEST_KEY}`, (_key: string, _type: string, data: unknown) => {
    if (!isManifest(data)) return;
    for (const [file, entry] of Object.entries(data)) {
      const [frameWidth, frameHeight] = entry.frame;
      const key = keyForFile(file);
      if (entry.frames > 1) {
        scene.load.spritesheet(key, `${BASE}${file}`, { frameWidth, frameHeight });
      } else {
        scene.load.image(key, `${BASE}${file}`);
      }
    }
  });
}

/** True when a processed sheet was loaded for this key. */
export function hasArt(scene: Phaser.Scene, key: string): boolean {
  return scene.textures.exists(key);
}
