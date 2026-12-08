import Phaser from 'phaser';
import { DEPTH } from '@/config/game';

/**
 * Base class for anything that fights the player.
 *
 * Subclasses implement `tick(time, delta)` and get physics, health, a hurt
 * flash, death handling and a squashed "defeated" animation for free.
 * Enemies join `scene.groups.enemies` in their own constructor.
 */
export abstract class Enemy extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  alive = true;
  points = 100;
  /** How fast the enemy patrols, px/s. */
  speed = 60;
  hp = 1;
  /** Damage dealt to the player on contact. */
  contactDamage = 1;
  /** Whether landing on it from above hurts it (spiky enemies say no). */
  stompable = true;
  /** Sheets with a drawn "defeated" pose set this; placeholders get squashed. */
  deadFrame?: number;

  constructor(scene: Phaser.Scene, x: number, y: number, texture: string, frame = 0) {
    super(scene, x, y, texture, frame);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(DEPTH.enemies);
    this.body.setCollideWorldBounds(false);
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (this.alive) this.tick(time, delta);
  }

  protected abstract tick(time: number, delta: number): void;

  /**
   * Take a hit from a bolt or a stomp. Returns true when this hit killed it.
   * `fromX` is where the hit came from, for knockback.
   */
  hit(damage: number, fromX: number): boolean {
    if (!this.alive) return false;
    if (this.blocksHitFrom(fromX)) {
      this.onBlocked();
      return false;
    }
    this.hp -= damage;
    if (this.hp <= 0) {
      this.kill();
      return true;
    }
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(70, () => {
      if (this.active) this.clearTint();
    });
    this.body.setVelocityX(this.x < fromX ? -120 : 120);
    return false;
  }

  /** Shielded enemies override this to ignore hits from the front. */
  protected blocksHitFrom(_fromX: number): boolean {
    return false;
  }

  protected onBlocked(): void {
    // Default: nothing.
  }

  /** Defeated: flatten, fade, then remove. */
  kill(): void {
    if (!this.alive) return;
    this.alive = false;
    this.body.checkCollision.none = true;
    this.body.setVelocity(0, 0);
    this.body.setAllowGravity(false);
    if (this.deadFrame !== undefined) {
      this.anims.stop();
      this.setFrame(this.deadFrame);
      this.clearTint();
      this.scene.tweens.add({ targets: this, alpha: 0, delay: 450, duration: 300, onComplete: () => this.destroy() });
      return;
    }
    this.scene.tweens.add({
      targets: this,
      scaleY: 0.15,
      alpha: 0,
      y: this.y + 10,
      duration: 160,
      onComplete: () => this.destroy(),
    });
  }
}
