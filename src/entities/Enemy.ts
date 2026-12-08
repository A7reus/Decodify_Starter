import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { FX } from '@/content/art';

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
  /** What the player calls it ("a bat"), for the run log and the roasts. */
  label = 'a monster';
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
  /** Flyers: when defeated, drop to the ground before fading away. */
  protected fallOnDeath = false;
  private fallState?: { landed: boolean; giveUpAt: number };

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
    else if (this.fallState) this.updateFall(time);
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
    this.flashHit();
    this.body.setVelocityX(this.x < fromX ? -120 : 120);
    return false;
  }

  /** Hit feedback: white flash, then red, with a quick squash. */
  protected flashHit(): void {
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(60, () => {
      if (!this.active) return;
      this.setTint(0xff5a5a);
      this.scene.time.delayedCall(90, () => this.active && this.alive && this.clearTint());
    });
    const sx = this.scaleX;
    const sy = this.scaleY;
    this.scene.tweens.add({ targets: this, scaleX: sx * 1.18, scaleY: sy * 0.86, duration: 60, yoyo: true, onComplete: () => this.active && this.setScale(sx, sy) });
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
    if (this.fallOnDeath) {
      this.dropDead();
      return;
    }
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

  /** Flyer death: stop flapping, tumble down under gravity, land, then fade. */
  private dropDead(): void {
    this.alive = false;
    this.anims.stop();
    if (this.deadFrame !== undefined) this.setFrame(this.deadFrame);
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => this.active && this.clearTint());
    // Still collide with the level (to land), but nothing else reacts to a dead body.
    this.body.setAllowGravity(true);
    this.body.setVelocity(this.body.velocity.x * 0.3, -140);
    this.body.setDrag(60, 0);
    this.setAngle(this.flipX ? -20 : 20);
    this.fallState = { landed: false, giveUpAt: this.scene.time.now + 3000 };
  }

  private updateFall(time: number): void {
    const state = this.fallState;
    if (!state || state.landed) return;
    if (this.body.blocked.down || time > state.giveUpAt) {
      state.landed = true;
      this.setAngle(0);
      this.body.setVelocity(0, 0);
      this.body.setAllowGravity(false);
      this.body.enable = false;
      // Thud: a puff of dust where it landed (GameScene draws FX).
      (this.scene as { flashFx?: (x: number, y: number, frame: number, scale?: number) => void }).flashFx?.(this.x, this.body.bottom - 8, FX.dustBig, 1.2);
      this.scene.tweens.add({ targets: this, alpha: 0, delay: 600, duration: 400, onComplete: () => this.destroy() });
    }
  }
}
