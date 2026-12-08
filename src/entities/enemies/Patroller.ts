import { ensureLoop } from '@/core/anim';
import { PH } from '@/core/placeholders';
import { Enemy } from '@/entities/Enemy';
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
}

/**
 * A ground enemy that walks, turns at walls and ledges, and optionally charges
 * or carries a shield. Concrete enemies are just configs (see bottom of file).
 */
export class Patroller extends Enemy {
  private dir = -1;
  private readonly config: PatrolConfig;

  constructor(scene: GameScene, x: number, y: number, config: PatrolConfig) {
    super(scene, x, y, config.texture, 0);
    this.config = config;
    this.hp = config.hp;
    this.speed = config.speed;
    this.points = config.points;
    this.body.setSize(config.body.width, config.body.height);
    this.body.setOffset(config.body.offsetX, config.body.offsetY);
    this.play(ensureLoop(scene, config.texture, 5));
    scene.groups.enemies.add(this);
  }

  protected tick(): void {
    if (this.body.blocked.left) this.dir = 1;
    if (this.body.blocked.right) this.dir = -1;

    const scene = this.scene as GameScene;
    let speed = this.speed;
    const chase = this.config.chase;
    if (chase && scene.player && !scene.isPlayerHidden()) {
      const dx = scene.player.x - this.x;
      const level = Math.abs(scene.player.y - this.y) < 40;
      if (level && Math.abs(dx) < chase.range) {
        this.dir = Math.sign(dx) || this.dir;
        speed = chase.speed;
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
  }

  protected override blocksHitFrom(fromX: number): boolean {
    if (!this.config.shieldFront) return false;
    const facing = this.flipX ? -1 : 1;
    return Math.sign(fromX - this.x) === facing;
  }

  protected override onBlocked(): void {
    this.setTintFill(0xe8b04a);
    this.scene.time.delayedCall(60, () => {
      if (this.active) this.clearTint();
    });
  }
}

const BODY_40 = { width: 24, height: 26, offsetX: 8, offsetY: 13 };

export const IMP_JAILER: PatrolConfig = { texture: PH.imp, hp: 2, speed: 55, points: 100, body: BODY_40 };

export const DECKHAND: PatrolConfig = {
  texture: PH.deckhand,
  hp: 3,
  speed: 60,
  points: 150,
  body: BODY_40,
  chase: { range: 200, speed: 175 },
};

export const HELLGUARD: PatrolConfig = {
  texture: PH.hellguard,
  hp: 4,
  speed: 45,
  points: 250,
  body: { width: 28, height: 28, offsetX: 6, offsetY: 11 },
  shieldFront: true,
};
