import { ART, ENEMY_FRAMES, ENEMY_FRAME_SIZE } from '@/content/art';
import { GAME } from '@/config/game';
import { ensureLoop } from '@/core/anim';
import { PH } from '@/core/placeholders';
import { Enemy } from '@/entities/Enemy';
import { sfx } from '@/systems/Sfx';
import type { GameScene } from '@/scenes/GameScene';

export interface PatrolConfig {
  texture: string;
  hp: number;
  speed: number;
  points: number;
  body: { width: number; height: number; offsetX: number; offsetY: number };
  /** Charge at the player when they are this close and level with us. */
  chase?: { range: number; speed: number };
  /** Bolts from the side it faces bounce off. */
  shieldFront?: boolean;
  /** What the player calls it, e.g. "an imp jailer". */
  label: string;
  /** Covered in thorns: stomping it hurts you instead. */
  spiky?: boolean;
  /** Drawn sheet (enemy layout) and its body; used when the art is loaded. */
  art?: { key: string; body: PatrolConfig['body'] };
}

type Body = PatrolConfig['body'];

/** Shift so a sprite with this body stands on the floor of its spawn tile. */
export function footShift(body: Body, frameHeight: number): number {
  return GAME.TILE_SIZE / 2 - (body.offsetY + body.height - frameHeight / 2);
}

/**
 * A ground enemy that walks, turns at walls and ledges, and optionally charges
 * or carries a shield. Concrete enemies are just configs (see bottom of file).
 */
export class Patroller extends Enemy {
  private dir = -1;
  private readonly config: PatrolConfig;
  protected readonly walkAnim: string;
  protected readonly drawn: boolean;

  constructor(scene: GameScene, x: number, y: number, config: PatrolConfig) {
    const art = config.art && scene.textures.exists(config.art.key) ? config.art : undefined;
    const body = art?.body ?? config.body;
    super(scene, x, art ? y + footShift(body, ENEMY_FRAME_SIZE) : y, art?.key ?? config.texture, 0);
    this.config = config;
    this.drawn = !!art;
    this.hp = config.hp;
    this.label = config.label;
    this.speed = config.speed;
    this.points = config.points;
    this.body.setSize(body.width, body.height);
    this.body.setOffset(body.offsetX, body.offsetY);
    if (art) this.deadFrame = ENEMY_FRAMES.defeated;
    if (config.spiky) this.stompable = false;
    this.walkAnim = art ? ensureLoop(scene, art.key, 5, [...ENEMY_FRAMES.walk]) : ensureLoop(scene, config.texture, 5);
    this.play(this.walkAnim);
    scene.groups.enemies.add(this);
  }

  protected tick(): void {
    if (this.body.blocked.left) this.dir = 1;
    if (this.body.blocked.right) this.dir = -1;

    const scene = this.scene as GameScene;
    let speed = this.speed;
    let charging = false;
    const chase = this.config.chase;
    if (chase && scene.player && !scene.isPlayerHidden()) {
      const dx = scene.player.x - this.x;
      const level = Math.abs(scene.player.y - this.y) < 40;
      if (level && Math.abs(dx) < chase.range) {
        this.dir = Math.sign(dx) || this.dir;
        speed = chase.speed;
        charging = true;
      }
    }

    // Look one body-width ahead, at foot level. No floor there? Turn around.
    const aheadX = this.x + this.dir * (this.body.halfWidth + 4);
    const footY = this.body.bottom + 4;
    if (scene.level && !scene.level.isSolidAt(aheadX, footY)) {
      this.dir *= -1;
      speed = this.speed;
    }

    this.setVelocityX(this.dir * speed);
    this.setFlipX(this.dir < 0);
    if (this.drawn && charging && speed !== this.speed) {
      this.anims.stop();
      this.setFrame(ENEMY_FRAMES.attack);
    } else if (!this.anims.isPlaying) {
      this.play(this.walkAnim);
    }
  }

  protected override blocksHitFrom(fromX: number): boolean {
    if (!this.config.shieldFront) return false;
    const facing = this.flipX ? -1 : 1;
    return Math.sign(fromX - this.x) === facing;
  }

  protected override onBlocked(): void {
    sfx.play('block');
    this.setTintFill(0xe8b04a);
    this.scene.time.delayedCall(60, () => {
      if (this.active) this.clearTint();
    });
  }
}

const BODY_40 = { width: 24, height: 26, offsetX: 8, offsetY: 13 };

export const IMP_JAILER: PatrolConfig = {
  label: 'an imp jailer',
  texture: PH.imp,
  hp: 2,
  speed: 55,
  points: 100,
  body: BODY_40,
  art: { key: ART.imp, body: { width: 22, height: 30, offsetX: 21, offsetY: 33 } },
};

export const DECKHAND: PatrolConfig = {
  label: 'a demon deckhand',
  texture: PH.deckhand,
  hp: 3,
  speed: 60,
  points: 150,
  body: BODY_40,
  chase: { range: 200, speed: 175 },
  art: { key: ART.deckhand, body: { width: 24, height: 38, offsetX: 20, offsetY: 25 } },
};

export const THORNLING: PatrolConfig = {
  label: 'a thornling',
  texture: PH.imp,
  hp: 3,
  speed: 50,
  points: 150,
  body: BODY_40,
  spiky: true,
  // "Charging" at a crawl: it stops to bristle its thorns when you get close.
  chase: { range: 90, speed: 20 },
  art: { key: ART.thornling, body: { width: 22, height: 32, offsetX: 21, offsetY: 31 } },
};

export const HELLGUARD: PatrolConfig = {
  label: 'a hellguard',
  texture: PH.hellguard,
  hp: 4,
  speed: 45,
  points: 250,
  body: { width: 28, height: 28, offsetX: 6, offsetY: 11 },
  shieldFront: true,
  art: { key: ART.hellguard, body: { width: 26, height: 40, offsetX: 19, offsetY: 23 } },
};
