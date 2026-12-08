import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { resolveTheme } from '@/config/theme';
import { tilesetKey } from '@/content/art';
import { createEntity } from '@/core/Registry';
import { TEX } from '@/core/textures';
import { levelHeight, levelWidth, kindForChar } from '@/data/legend';
import { Spring } from '@/entities/Spring';
import { Spikes } from '@/entities/Spikes';
import { TILE_FRAME, solidFrame } from '@/utils/autotile';
import { tileCenter } from '@/utils/math';
import type { GameScene } from '@/scenes/GameScene';
import type { Goal } from '@/entities/Goal';
import type { LevelDef, TileKind } from '@/types';

/**
 * Turns a level definition into a playable world.
 *
 * Responsibilities:
 *  - draw tiles
 *  - build *merged* static bodies for solid and one-way runs
 *  - place objects through the entity registry
 *  - answer `isSolidAt()` for enemies and other systems
 *
 * It knows nothing about the player, HUD, or scoring.
 */
export class LevelManager {
  readonly tileSize: number;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly widthPx: number;
  readonly heightPx: number;

  readonly solids: Phaser.Physics.Arcade.StaticGroup;
  readonly oneways: Phaser.Physics.Arcade.StaticGroup;

  goal?: Goal;

  /** The tileset in use, or null when the theme has no art (starter look). */
  readonly tileset: TileLook | null;

  private solidGrid = new Set<string>();
  private spawned: Phaser.GameObjects.GameObject[] = [];

  constructor(
    private scene: GameScene,
    private def: LevelDef,
  ) {
    this.tileSize = def.tileSize ?? GAME.TILE_SIZE;
    this.widthTiles = levelWidth(def);
    this.heightTiles = levelHeight(def);
    this.widthPx = this.widthTiles * this.tileSize;
    this.heightPx = this.heightTiles * this.tileSize;

    this.solids = scene.physics.add.staticGroup();
    this.oneways = scene.physics.add.staticGroup();
    this.tileset = resolveTileset(scene, def);
  }

  build(): void {
    this.buildTiles();
    this.buildBodies();
    this.spawnObjects();

    this.scene.physics.world.setBounds(0, 0, this.widthPx, this.heightPx);
    // Side walls only: the top stays open for tall jumps, the bottom for pits.
    this.scene.physics.world.setBoundsCollision(true, true, false, false);
  }

  /** Tile coordinates -> centre of that tile, in pixels. */
  tileToWorld(tx: number, ty: number): { x: number; y: number } {
    return { x: tileCenter(tx, this.tileSize), y: tileCenter(ty, this.tileSize) };
  }

  /** Is the tile under this world position solid? Used for ledge detection. */
  isSolidAt(px: number, py: number): boolean {
    const col = Math.floor(px / this.tileSize);
    const row = Math.floor(py / this.tileSize);
    return this.solidGrid.has(`${col},${row}`);
  }

  private kindAt(x: number, y: number): TileKind | null {
    const row = this.def.map[y];
    if (!row) return null;
    const char = row[x] ?? '.';
    return kindForChar(this.def, char);
  }

  private buildTiles(): void {
    for (let y = 0; y < this.heightTiles; y++) {
      for (let x = 0; x < this.widthTiles; x++) {
        const kind = this.kindAt(x, y);
        if (!kind) continue;

        const px = tileCenter(x, this.tileSize);
        const py = tileCenter(y, this.tileSize);

        const look = this.tileset;
        switch (kind) {
          case 'solid': {
            this.solidGrid.add(`${x},${y}`);
            if (look) {
              const solid = (dx: number, dy: number) => this.kindAt(x + dx, y + dy) === 'solid';
              const frame = solidFrame(
                { up: solid(0, -1), down: solid(0, 1), left: solid(-1, 0), right: solid(1, 0) },
                x,
                y,
              );
              this.tile(px, py, frame, DEPTH.tiles);
            } else {
              const exposedTop = this.kindAt(x, y - 1) !== 'solid';
              this.scene.add
                .image(px, py, exposedTop ? TEX.tileGrass : TEX.tileDirt)
                .setDepth(DEPTH.tiles);
            }
            break;
          }
          case 'oneway':
            if (look) this.tile(px, py, TILE_FRAME.oneway, DEPTH.oneway);
            else this.scene.add.image(px, py, TEX.tileOneway).setDepth(DEPTH.oneway);
            break;
          case 'spike':
            this.spawned.push(new Spikes(this.scene, px, py, look && { ...look, frame: TILE_FRAME.hazard }));
            break;
          case 'spring':
            this.spawned.push(new Spring(this.scene, px, py, look && { ...look, frame: TILE_FRAME.bounce }));
            break;
          case 'wall':
            if (look) this.tile(px, py, TILE_FRAME.wall, DEPTH.hills + 5);
            break;
          case 'deco':
            if (look) this.tile(px, py, TILE_FRAME.deco, DEPTH.hills + 6);
            break;
        }
      }
    }
  }

  private tile(px: number, py: number, frame: number, depth: number): void {
    const look = this.tileset;
    if (!look) return;
    const image = this.scene.add.image(px, py, look.key, frame).setDepth(depth);
    if (look.tint !== undefined) image.setTint(look.tint);
  }

  /**
   * One body per contiguous run of tiles, not one per tile. Fewer bodies means
   * fewer collision checks and no "catching" on seams between tiles.
   */
  private buildBodies(): void {
    for (let y = 0; y < this.heightTiles; y++) {
      this.buildRunsInRow(y, 'solid', false);
      this.buildRunsInRow(y, 'oneway', true);
    }
  }

  private buildRunsInRow(y: number, kind: TileKind, oneWay: boolean): void {
    let runStart = -1;

    const close = (endExclusive: number) => {
      if (runStart < 0) return;
      const count = endExclusive - runStart;
      const width = count * this.tileSize;
      const cx = runStart * this.tileSize + width / 2;
      const cy = y * this.tileSize + this.tileSize / 2;

      const rect = this.scene.add.rectangle(cx, cy, width, this.tileSize, 0x000000, 0);
      this.scene.physics.add.existing(rect, true);
      const body = rect.body as Phaser.Physics.Arcade.StaticBody;
      if (oneWay) {
        // Only the top face collides: jump up through it, stand on top.
        body.checkCollision.down = false;
        body.checkCollision.left = false;
        body.checkCollision.right = false;
        this.oneways.add(rect);
      } else {
        this.solids.add(rect);
      }
      runStart = -1;
    };

    for (let x = 0; x <= this.widthTiles; x++) {
      const matches = x < this.widthTiles && this.kindAt(x, y) === kind;
      if (matches && runStart < 0) runStart = x;
      if (!matches) close(x);
    }
  }

  private spawnObjects(): void {
    for (const spec of this.def.objects ?? []) {
      const world = {
        ...spec,
        x: tileCenter(spec.x, this.tileSize),
        y: tileCenter(spec.y, this.tileSize),
      };

      const object = createEntity(this.scene, world);
      if (!object) continue;
      this.spawned.push(object);

      if (spec.type === 'goal') this.goal = object as Goal;
    }
  }
}

/** A tileset texture plus an optional tint (used when borrowing another theme's tiles). */
export interface TileLook {
  key: string;
  tint?: number;
}

/** Same, pointing at one frame of the tileset. */
export interface TileFrameLook extends TileLook {
  frame: number;
}

function resolveTileset(scene: Phaser.Scene, def: LevelDef): TileLook | null {
  const theme = resolveTheme(def.theme);
  if (theme.tiles && scene.textures.exists(tilesetKey(theme.tiles))) {
    return { key: tilesetKey(theme.tiles) };
  }
  const fallback = theme.tilesFallback;
  if (fallback && scene.textures.exists(tilesetKey(fallback.name))) {
    return { key: tilesetKey(fallback.name), tint: fallback.tint };
  }
  return null;
}
