import { GAME } from '@/config/game';
import { ensureLoop } from '@/core/anim';
import { bus } from '@/core/EventBus';
import { Enemy } from '@/entities/Enemy';
import { sfx } from '@/systems/Sfx';
import type { GameScene } from '@/scenes/GameScene';
import { music, type TrackName } from '@/systems/Music';

export interface BossOptions {
  name: string;
  texture: string;
  hp: number;
  /** Frame size of the sheet (square). */
  frame: number;
  /** Collision box inside the frame, feet at the bottom. */
  body: { width: number; height: number };
  /** Which way the art faces: 1 right, -1 left. */
  nativeFacing: 1 | -1;
  /** Tile column where the arena starts: crossing it starts the fight. */
  arenaLeft: number;
  /** Battle music (default: the generals' boss theme). */
  music?: TrackName;
}

/**
 * Base for boss fights. A boss is an Enemy (bolts and stomps already work),
 * plus: a name and health bar, an arena that seals behind the Nerd when the
 * fight starts, a scripted attack loop, and a defeat hook.
 *
 * Subclasses implement `think()` to pick the next move, and use `frameHold`
 * to show a pose for a while.
 */
export abstract class Boss extends Enemy {
  readonly bossName: string;
  readonly maxHp: number;
  protected readonly options: BossOptions;
  /** Which way the current art faces (phase changes may swap sheets). */
  protected nativeFacing: 1 | -1;
  protected fighting = false;
  protected busyUntil = 0;
  private pose?: { frame: number; until: number };
  protected idleAnim: string;
  private defeated = false;

  constructor(scene: GameScene, x: number, y: number, options: BossOptions) {
    // Stand on the floor of the tile we were placed on.
    super(scene, x, y + GAME.TILE_SIZE / 2 - options.frame / 2, options.texture, 0);
    this.options = options;
    this.nativeFacing = options.nativeFacing;
    this.bossName = options.name;
    this.label = options.name;
    this.maxHp = options.hp;
    this.hp = options.hp;
    this.points = 2000;
    this.body.setSize(options.body.width, options.body.height);
    this.body.setOffset((options.frame - options.body.width) / 2, options.frame - options.body.height - 2);
    this.idleAnim = ensureLoop(scene, options.texture, 2, [0, 1]);
    this.play(this.idleAnim);
    scene.groups.enemies.add(this);
    scene.bosses.push(this);
  }

  /** True once the Nerd has stepped into the arena. */
  get engaged(): boolean {
    return this.fighting;
  }

  protected abstract think(time: number): void;

  /** Called once when the boss falls (unlock abilities, open doors…). */
  protected abstract onDefeated(): void;

  protected tick(time: number): void {
    const scene = this.scene as GameScene;
    const player = scene.player;
    if (!player) return;

    if (!this.fighting) {
      if (player.x > this.options.arenaLeft * GAME.TILE_SIZE) this.engage();
      return;
    }

    this.faceToward(player.x);
    if (this.pose && time < this.pose.until) {
      this.anims.stop();
      this.setFrame(this.pose.frame);
    } else if (!this.anims.isPlaying) {
      this.play(this.idleAnim);
    }

    if (time >= this.busyUntil) this.think(time);
  }

  protected engage(): void {
    this.fighting = true;
    const scene = this.scene as GameScene;
    scene.sealArena(this.options.arenaLeft);
    bus.emit('boss:changed', { name: this.bossName, hp: this.hp, maxHp: this.maxHp });
    scene.cameras.main.shake(200, 0.004);
    sfx.play('roar');
    music.play(this.options.music ?? 'boss');
  }

  /** Show a frame for `ms`, overriding the idle loop. */
  protected hold(frame: number, ms: number): void {
    this.pose = { frame, until: this.scene.time.now + ms };
    this.anims.stop();
    this.setFrame(frame);
  }

  protected faceToward(x: number): void {
    const wantRight = x > this.x;
    // flipX mirrors the art: art facing right needs flip to look left, and vice versa.
    this.setFlipX(this.nativeFacing === 1 ? !wantRight : wantRight);
  }

  /** 1 when the boss currently looks right, -1 when left. */
  protected get facing(): number {
    const lookingRight = this.nativeFacing === 1 ? !this.flipX : this.flipX;
    return lookingRight ? 1 : -1;
  }

  override hit(damage: number, fromX: number): boolean {
    if (!this.fighting || this.defeated) return false;
    const wasAlive = this.alive;
    // Bosses don't get knocked around by bolts.
    const vx = this.body.velocity.x;
    const killed = super.hit(damage, fromX);
    if (this.alive) this.body.setVelocityX(vx);
    bus.emit('boss:changed', { name: this.bossName, hp: Math.max(0, this.hp), maxHp: this.maxHp });
    if (wasAlive && killed) this.defeat();
    return killed;
  }

  /** Bosses fall over instead of being squashed. */
  override kill(): void {
    if (!this.alive) return;
    this.alive = false;
    this.body.setVelocity(0, 0);
    this.body.checkCollision.left = this.body.checkCollision.right = this.body.checkCollision.up = false;
    this.anims.stop();
    this.setFrame(8);
    this.clearTint();
  }

  private defeat(): void {
    if (this.defeated) return;
    this.defeated = true;
    const scene = this.scene as GameScene;
    scene.cameras.main.shake(400, 0.01);
    scene.cameras.main.flash(300, 255, 255, 255);
    scene.burst(this.x, this.y, 0xffe48a, 30);
    this.scene.tweens.add({ targets: this, alpha: 0.85, duration: 600 });
    this.onDefeated();
    // Back to the stage's theme once the dust settles.
    scene.time.delayedCall(2500, () => scene.playStageMusic());
  }
}

/** Random pick helper for attack patterns. */
export function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}
