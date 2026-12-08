import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TUNING } from '@/config/physics';
import { input } from '@/systems/InputManager';
import { sfx } from '@/systems/Sfx';
import { approach } from '@/utils/math';
import type { PlayerSpec } from '@/content/player';

export const PLAYER_ANIM = {
  idle: 'player-idle',
  run: 'player-run',
  jump: 'player-jump',
  fall: 'player-fall',
  hurt: 'player-hurt',
  flip: 'player-flip',
  shoot: 'player-shoot',
  throw: 'player-throw',
  swing: 'player-swing',
  down: 'player-down',
} as const;

/**
 * The reference character controller.
 *
 * The feel comes from four things working together:
 *   1. acceleration toward a target speed (not instant velocity)
 *   2. a variable-height jump (release early to cut the jump)
 *   3. coyote time (jump shortly after leaving a ledge)
 *   4. a jump buffer (press slightly before landing)
 *
 * All numbers live in src/config/physics.ts and are live-editable with `~`.
 *
 * Want your own hero? Subclass this in src/content/player.ts and override
 * `update()` — see docs/EXTENDING.md.
 */
export class Player extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  readonly spec: PlayerSpec;
  dead = false;

  private coyote = 0;
  private buffer = 0;
  private jumpCutDone = true;
  private invulnUntil = 0;
  private facing = 1;
  /** A one-shot action pose (shoot, throw) shown instead of movement poses. */
  private action?: { anim: string; until: number };
  /** Base opacity; the invisibility potion lowers it. */
  ghostAlpha = 1;
  /** True while hanging from the grapple: the Grapple system drives movement. */
  swinging = false;
  /** Artifact modifiers (Swift Sandals, Iron Aegis). */
  speedMult = 1;
  /** Whether the double jump is learned. GameScene wires this up. */
  canAirJump: () => boolean = () => false;
  private airJumps = 0;
  invulnMult = 1;

  constructor(scene: Phaser.Scene, x: number, y: number, spec: PlayerSpec) {
    super(scene, x, y, spec.texture, spec.anims.idle[0] ?? 0);
    this.spec = spec;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setDepth(DEPTH.player);
    this.body.setSize(spec.body.width, spec.body.height);
    this.body.setOffset(spec.body.offsetX, spec.body.offsetY);
    // Left/right edges are walls; the bottom stays open so pits still kill
    // (see LevelManager.build for which world edges collide).
    this.body.setCollideWorldBounds(true);
    this.play(PLAYER_ANIM.idle);
  }

  /** Facing direction: 1 = right, -1 = left. */
  get direction(): number {
    return this.facing;
  }

  isInvulnerable(time: number): boolean {
    return time < this.invulnUntil;
  }

  override update(time: number, delta: number): void {
    if (this.dead) return;

    const dt = Math.min(delta, 40) / 1000;
    const onGround = this.body.blocked.down;
    if (onGround) this.airJumps = 1;

    // Terminal velocity is enforced here so the tuning panel can change it.
    // The Arcade cap is symmetric, so it must not clip upward launches
    // (springs): cap high, then clamp only the falling direction.
    const upCap = Math.max(TUNING.maxFall, TUNING.springVelocity, TUNING.jumpVelocity);
    this.body.setMaxVelocity(TUNING.maxRun * 2.2, upCap);
    if (this.body.velocity.y > TUNING.maxFall) this.body.setVelocityY(TUNING.maxFall);

    if (this.swinging) {
      this.play(this.action && time < this.action.until ? this.action.anim : PLAYER_ANIM.swing, true);
      this.setAlpha((this.isInvulnerable(time) ? 0.45 + 0.25 * Math.sin(time / 55) : 1) * this.ghostAlpha);
      return;
    }

    // --- coyote time + jump buffer -------------------------------------
    this.coyote = onGround ? TUNING.coyoteMs : Math.max(0, this.coyote - delta);
    if (input.consumeJump()) this.buffer = TUNING.jumpBufferMs;
    else this.buffer = Math.max(0, this.buffer - delta);

    // --- horizontal movement -------------------------------------------
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const target = dir * TUNING.maxRun * this.speedMult;
    const accel = onGround ? (dir !== 0 ? TUNING.runAccel : TUNING.runDecel) : TUNING.airAccel;
    this.body.setVelocityX(approach(this.body.velocity.x, target, accel * dt));

    if (dir !== 0) {
      this.facing = dir;
      this.setFlipX(dir < 0);
    }

    // --- jump ------------------------------------------------------------
    // A grounded jump wins. If there is no coyote time left, the subclass gets
    // a chance to spend the press on an air jump instead.
    if (this.buffer > 0) {
      if (this.coyote > 0) {
        this.body.setVelocityY(-TUNING.jumpVelocity);
        sfx.play('jump');
        this.buffer = 0;
        this.coyote = 0;
        this.jumpCutDone = false;
      } else if (this.tryAirJump()) {
        this.buffer = 0;
        this.jumpCutDone = false;
      }
    }

    // Release early => shorter hop. Only cut once per jump.
    if (!input.jumpHeld && !this.jumpCutDone && this.body.velocity.y < 0) {
      this.body.setVelocityY(this.body.velocity.y * TUNING.jumpCut);
      this.jumpCutDone = true;
    }

    // --- animation -------------------------------------------------------
    const vx = Math.abs(this.body.velocity.x);
    if (this.action && time < this.action.until) {
      this.play(this.action.anim, true);
    } else if (!onGround) {
      this.play(this.body.velocity.y < 0 ? PLAYER_ANIM.jump : PLAYER_ANIM.fall, true);
    } else if (vx > 18) {
      this.play(PLAYER_ANIM.run, true);
    } else {
      this.play(PLAYER_ANIM.idle, true);
    }

    // --- invulnerability blink -------------------------------------------
    const blink = this.isInvulnerable(time) ? 0.45 + 0.25 * Math.sin(time / 55) : 1;
    this.setAlpha(blink * this.ghostAlpha);
  }

  /** Show an action pose for `ms` (it overrides run/jump poses meanwhile). */
  playAction(anim: string, ms: number): void {
    this.action = { anim, until: this.scene.time.now + ms };
    this.play(anim, true);
  }

  /** Brief invulnerability, e.g. after a hazard teleport or respawn. */
  grantInvulnerability(ms: number): void {
    this.invulnUntil = Math.max(this.invulnUntil, this.scene.time.now + ms);
  }

  /** Teleport without killing momentum checks (hazard respawn). */
  placeAt(x: number, y: number): void {
    this.body.reset(x, y);
    this.coyote = 0;
    this.buffer = 0;
  }

  /** Undo `kill()`: back on your feet at (x, y). */
  revive(x: number, y: number): void {
    this.scene.tweens.killTweensOf(this);
    this.dead = false;
    this.swinging = false;
    this.body.setAllowGravity(true);
    this.action = undefined;
    this.body.checkCollision.none = false;
    this.clearTint();
    this.setAlpha(1);
    this.placeAt(x, y);
    this.grantInvulnerability(1200);
    this.play(PLAYER_ANIM.idle, true);
  }

  /** A stomp bounce. Refills the jump so chaining feels good. */
  bounce(strength = TUNING.stompBounce): void {
    this.body.setVelocityY(-strength);
    this.jumpCutDone = true;
  }

  /**
   * Extension hook for extra air jumps.
   *
   * The default does nothing. Override it in a `Player` subclass, apply your
   * own upward velocity, and return `true` when you have handled the press.
   * See docs/CHALLENGES.md, challenge 8.
   */
  /** Give back the air jump (after leaping off a grapple ring). */
  refreshAirJumps(): void {
    this.airJumps = 1;
  }

  protected tryAirJump(): boolean {
    if (this.airJumps <= 0 || !this.canAirJump()) return false;
    this.airJumps -= 1;
    this.body.setVelocityY(-TUNING.jumpVelocity * 0.92);
    sfx.play('jump');
    this.playAction(PLAYER_ANIM.flip, 320);
    this.emit('airjump');
    return true;
  }

  springBounce(): void {
    this.body.setVelocityY(-TUNING.springVelocity);
    // A spring is a full launch: never let releasing jump cut it short.
    this.jumpCutDone = true;
  }

  /**
   * Take a hit. Returns false when still invulnerable (nothing happened).
   */
  hurt(fromX: number, time: number): boolean {
    if (this.dead || this.isInvulnerable(time)) return false;

    this.invulnUntil = time + TUNING.invulnMs * this.invulnMult;
    const away = this.x < fromX ? -1 : 1;
    this.body.setVelocity(away * TUNING.knockbackX, -TUNING.knockbackY);
    this.play(PLAYER_ANIM.hurt, true);

    // Flash white, then red, so the hit reads even in a busy fight.
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(60, () => {
      this.setTint(0xff6a6a);
      this.scene.time.delayedCall(140, () => this.clearTint());
    });
    return true;
  }

  /** Death animation. The scene decides when to restart. */
  kill(): void {
    if (this.dead) return;
    this.dead = true;
    this.body.checkCollision.none = true;
    this.body.setVelocity(0, -260);
    this.body.setAllowGravity(true);
    this.play(PLAYER_ANIM.down, true);
    this.setTint(0xff6b6b);
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      y: this.y - 48,
      duration: 550,
      delay: 120,
    });
  }
}
