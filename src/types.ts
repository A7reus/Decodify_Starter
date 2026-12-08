/**
 * Shared, framework-free types.
 *
 * Everything here is data only. Nothing in this file imports Phaser, which is
 * why the level validator and the unit tests can use it in plain Node.
 */

/** The kinds of tile the level loader understands. */
export type TileKind = 'solid' | 'oneway' | 'spike' | 'spring' | 'wall' | 'deco';

/** A point in **tile** units (fractional values are allowed). */
export interface TilePoint {
  x: number;
  y: number;
}

/**
 * One thing to place in a level. `type` is looked up in the entity registry,
 * so participants add new object types without touching the loader.
 */
export interface SpawnSpec {
  type: string;
  x: number;
  y: number;
  [key: string]: unknown;
}

/**
 * A level is plain JSON: a rectangular ASCII map plus a list of objects.
 * See docs/LEVEL_FORMAT.md for a guided tour.
 */
export interface LevelDef {
  id: string;
  world: number;
  name: string;
  /** Visual theme. Defaults to `meadow`. */
  theme?: ThemeName;
  /** Optional override; defaults to GAME.TILE_SIZE (32). */
  tileSize?: number;
  /** Where the player appears, in tile units. */
  playerStart: TilePoint;
  /** Maps single characters in `map` to a tile kind. Unlisted chars are empty. */
  legend: Record<string, TileKind>;
  /** Equal-length rows of characters. */
  map: string[];
  /** Enemies, coins, NPCs, the goal, platforms… */
  objects?: SpawnSpec[];
  /** Short line shown when the level starts. */
  hint?: string;
  /** Abilities this level grants even if their boss was skipped (grapple, doublejump). */
  abilities?: string[];
}

export type ThemeName =
  | 'meadow'
  | 'cave'
  | 'dusk'
  | 'dungeon'
  | 'forest'
  | 'port'
  | 'mountain'
  | 'capitol';

/** Theme colours + which tile textures to draw. */
export interface Theme {
  sky: number;
  hillFar: number;
  hillNear: number;
  cloud: number;
  accent: number;
  /** Tileset name (`tiles-<name>.png` from the art pipeline). */
  tiles?: string;
  /** Tileset to borrow, tinted, while this theme's own art is missing. */
  tilesFallback?: { name: string; tint: number };
  /** Placeholder backdrop while no far-background art exists. */
  backdrop?: 'hills' | 'wall';
  /** Show clouds and the sun disc (outdoor levels). */
  outdoor?: boolean;
}

/** Payloads for the global event bus. Add your own events here. */
export interface GameEvents {
  'coins:changed': { coins: number };
  'hp:changed': { hp: number; maxHp: number };
  'score:changed': { score: number };
  'potions:changed': { health: number; shield: number; ghost: number };
  'karma:changed': { citizensKilled: number };
  /** A timed potion effect started (durationMs) or ended (0). */
  'effect:changed': { effect: 'shield' | 'ghost'; durationMs: number };
  'level:started': {
    levelId: string;
    name: string;
    hint?: string;
    coins: number;
    score: number;
  };
  'level:complete': { levelId: string; coins: number; score: number };
  /** A boss fight began (name, max hp) or its hp changed. */
  'boss:changed': { name: string; hp: number; maxHp: number };
  toast: { text: string };
  /** A boss speaks before the fight: portrait dialogue in the HUD, one line at a time. */
  'boss:taunt': { speaker: string; portrait: number; lines: string[]; msPerLine: number };
  'tuning:changed': { key: string; value: number };
}

/** Result handed to the ResultScene. */
export interface RunResult {
  levelId: string;
  /** Coins collected in this level. */
  coins: number;
  /** Score earned in this level. */
  score: number;
  /** Score across the whole run so far. */
  runScore: number;
  deaths: number;
  /** Citizens killed in this level (karma). */
  citizensKilled: number;
  /** Seconds taken. */
  timeSec: number;
  /** Secret collectibles found / hidden in this level. */
  secrets?: number;
  secretsTotal?: number;
}
