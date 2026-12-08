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
  hellguard: 'art-enemy-hellguard',
  emberImp: 'art-enemy-emberimp',
  golem: 'art-enemy-golem',
  wisp: 'art-enemy-wisp',
  items: 'art-items',
  fx: 'art-fx',
  ui: 'art-ui',
  artifacts: 'art-artifacts',
  objects: 'art-objects',
  doors: 'art-doors',
  logo: 'art-logo',
  titleBg: 'art-title-bg',
  worldMap: 'art-world-map',
  shopBg: 'art-shop-bg',
  gameOver: 'art-game-over',
  story: ['art-story-1', 'art-story-2', 'art-story-3'],
  endingPacifist: 'art-ending-pacifist',
  endingMilitarist: 'art-ending-militarist',
} as const;

/** Frame numbers inside the icon sheets (order from asset-prompts.md). */
export const ITEM = {
  potionHealth: 0,
  potionShield: 1,
  potionGhost: 2,
  coin: 3,
  coinTurn: 4,
  coinEdge: 5,
  coinStack: 6,
  key: 7,
  relicHook: 8,
  relicFeather: 9,
  heart: 10,
  bolts: 11,
  crystal: 12,
  sack: 13,
  scroll: 14,
  scrunchie: 15,
} as const;
export const FX = {
  bolt: 0,
  hook: 1,
  chain: 2,
  fireball: 3,
  spore: 4,
  ice: 5,
  wind: 6,
  orb: 7,
  sparkSmall: 8,
  sparkBig: 9,
  dustSmall: 10,
  dustBig: 11,
  poof: 12,
  heal: 13,
  shield: 14,
  burst: 15,
} as const;
export const UI = {
  heart: 0,
  heartHalf: 1,
  heartEmpty: 2,
  slot: 4,
  slotActive: 5,
  barLeft: 8,
  barMid: 9,
  barRight: 10,
  barFill: 11,
  panel: 12,
  continue: 15,
} as const;
export const OBJECT = {
  lanternOff: 0,
  lanternOn: 1,
  ring: 2,
  ringDim: 3,
  crate: 4,
  crateCracked: 5,
  chest: 6,
  chestOpen: 7,
  shopSign: 8,
  cage: 9,
  leverLeft: 10,
  leverRight: 11,
  sign: 12,
  cellDoor: 13,
  banner: 14,
  plate: 15,
} as const;
/** Exit door per theme, in `doors.png`. */
export const DOOR_FRAME: Record<string, number> = { dungeon: 0, forest: 1, port: 2, mountain: 3, capitol: 4 };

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

/** `hero.png` → `art-hero`, `story-1.jpg` → `art-story-1`. */
export function keyForFile(file: string): string {
  return `art-${file.replace(/\.(png|jpg)$/, '')}`;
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
