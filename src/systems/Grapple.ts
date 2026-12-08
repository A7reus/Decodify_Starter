import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TUNING } from '@/config/physics';
import { ART, FX } from '@/content/art';
import { bus } from '@/core/EventBus';
import type { Enemy } from '@/entities/Enemy';
import type { GrapplePoint } from '@/entities/GrapplePoint';
import { PLAYER_ANIM, type Player } from '@/entities/Player';
import { input } from '@/systems/InputManager';
import { sfx } from '@/systems/Sfx';

/** How far the hook reaches, px. */
export const GRAPPLE_RANGE = 280;
/** Hook flight speed, px/s. */
const THROW_SPEED = 1500;
/** How fast the hook comes back after a miss or an enemy hit, px/s. */
const RETRACT_SPEED = 1800;
/** How fast the Nerd is reeled in to a ring, px/s. */
const PULL_SPEED = 760;
/** Hanging: the Nerd's centre sits this far below the ring (hands on the ring). */
const HANG_DROP = 30;
/** Damage the hook deals to an enemy. */
export const HOOK_DAMAGE = 2;
/** Jumping off a ring: sideways push when a direction is held. */
const HANG_JUMP_X = 240;
/** Give up reeling in if something blocks the way for this long, ms. */
const STUCK_MS = 260;
/** A pull that has not arrived by now (it is never this slow) gives up. */
const PULL_TIMEOUT_MS = 1500;
/** After leaving a ring, it cannot be hooked again for this long, ms (so K finds the next one). */
const REHOOK_MS = 450;

/** What the grapple needs from the game scene. */
export interface GrappleWorld {
  enemies(): Enemy[];
  /** The hook bit an enemy: deal damage and show it. */
  hitEnemy(enemy: Enemy, damage: number): void;
  /** Solid level geometry at a point (the hook cannot pass through walls). */
  solidAt(x: number, y: number): boolean;
}

type Target = { kind: 'ring'; point: GrapplePoint } | { kind: 'enemy'; enemy: Enemy };

type State =
  | { mode: 'idle' }
  /** The hook is flying towards a target (or into the air, on a miss). */
  | { mode: 'throw'; target?: Target; x: number; y: number; dirX: number; dirY: number; travelled: number }
  /** Reeling the chain back to the Nerd. */
  | { mode: 'retract'; x: number; y: number }
  /** Hooked a ring: the Nerd zips towards it. */
  | { mode: 'pull'; point: GrapplePoint; stuckFor: number; elapsed: number }
  /** Hanging from a ring, waiting for a jump. */
  | { mode: 'hang'; point: GrapplePoint };

/**
 * The grapple hook, learned from Admiral Bilgefang.
 *
 * Press K (or C) to throw it, on the ground or in the air, at the best
 * target in reach:
 *  - a ring: the Nerd is reeled in and hangs from it. Space jumps off
 *    (a direction adds a push), K or Down lets go;
 *  - an enemy: the hook bites for HOOK_DAMAGE and comes back.
 * Nothing in reach: the hook flies out in front and comes back empty.
 *
 * Reeling in uses a constant velocity towards the ring, so physics keeps
 * walls solid and the motion is smooth at any frame rate; hanging pins the
 * body in place.
 */
export class Grapple {
  private state: State = { mode: 'idle' };
  private readonly rope: Phaser.GameObjects.Graphics;
  /** Drawn chain and hook (FX sheet); the graphics line is the fallback. */
  private readonly chain?: Phaser.GameObjects.TileSprite;
  private readonly hook?: Phaser.GameObjects.Image;
  /** Marks the enemy K would hit right now. */
  private readonly reticle: Phaser.GameObjects.Graphics;
  private warned = false;
  private lastRing?: { point: GrapplePoint; until: number };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly player: Player,
    private readonly points: GrapplePoint[],
    private readonly learned: () => boolean,
    private readonly world: GrappleWorld,
  ) {
    this.rope = scene.add.graphics().setDepth(DEPTH.player - 1);
    this.reticle = scene.add.graphics().setDepth(DEPTH.effects);
    if (scene.textures.exists(ART.fx)) {
      this.chain = scene.add
        .tileSprite(0, 0, 32, 32, ART.fx, FX.chain)
        .setOrigin(0, 0.5)
        .setScale(1, 0.55)
        .setDepth(DEPTH.player - 1)
        .setVisible(false);
      this.hook = scene.add.image(0, 0, ART.fx, FX.hook).setDepth(DEPTH.player - 1).setScale(0.8).setVisible(false);
    }
  }

  /** True while the hook holds the Nerd (reeling in or hanging). */
  get active(): boolean {
    return this.state.mode === 'pull' || this.state.mode === 'hang';
  }

  get mode(): State['mode'] {
    return this.state.mode;
  }

  /* --------------------------------------------------------------- aiming */

  /** Where the chain leaves the Nerd: his hand, roughly. */
  private hand(): { x: number; y: number } {
    return { x: this.player.x + this.player.direction * 8, y: this.player.y - 8 };
  }

  private clearPath(x0: number, y0: number, x1: number, y1: number): boolean {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 12);
    // Skip the last few samples: rings hang right under ceilings, enemies stand on floors.
    for (let i = 1; i < steps - 1; i++) {
      const t = i / steps;
      if (this.world.solidAt(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
    }
    return true;
  }

  /**
   * The nearest target in reach, in front of the Nerd or above him, with a clear line.
   * Enemies win near-ties (a fight beats a ride).
   */
  private target(): Target | undefined {
    const from = this.hand();
    const facing = this.player.direction;
    let best: Target | undefined;
    let bestScore = Infinity;
    const consider = (target: Target, x: number, y: number, bias: number) => {
      const dist = Phaser.Math.Distance.Between(from.x, from.y, x, y);
      if (dist > GRAPPLE_RANGE) return;
      // The hook only flies the way the hero faces (or straight up): turn around to aim back.
      if ((x - from.x) * facing < -24) return;
      const score = dist * bias;
      if (score >= bestScore || !this.clearPath(from.x, from.y, x, y)) return;
      best = target;
      bestScore = score;
    };
    const now = this.scene.time.now;
    for (const point of this.points) {
      if (this.lastRing?.point === point && now < this.lastRing.until) continue;
      consider({ kind: 'ring', point }, point.x, point.y, 1);
    }
    for (const enemy of this.world.enemies()) {
      if (!enemy.alive || !enemy.active) continue;
      consider({ kind: 'enemy', enemy }, enemy.body.center.x, enemy.body.center.y, 0.85);
    }
    return best;
  }

  private targetPos(target: Target): { x: number; y: number } {
    return target.kind === 'ring' ? { x: target.point.x, y: target.point.y } : { x: target.enemy.body.center.x, y: target.enemy.body.center.y };
  }

  /* --------------------------------------------------------------- update */

  update(delta: number): void {
    const player = this.player;
    const dt = Math.min(delta, 50) / 1000;
    const canHook = this.learned();

    const aim = this.state.mode === 'idle' && canHook && !player.dead ? this.target() : undefined;
    this.showAim(aim, canHook);

    const pressed = input.consumeGrapple();
    if (player.dead && this.state.mode !== 'idle') {
      this.cancel();
      return;
    }

    switch (this.state.mode) {
      case 'idle':
        if (!pressed || player.dead) return;
        if (!canHook) {
          if (!this.warned) bus.emit('toast', { text: 'You have not learned the grapple yet.' });
          this.warned = true;
          return;
        }
        this.throwHook(aim);
        return;
      case 'throw':
        this.flyHook(dt);
        return;
      case 'retract':
        this.reelBack(dt);
        return;
      case 'pull':
        if (pressed || input.consumeJump()) {
          this.letGo(false);
          return;
        }
        this.reelIn(dt, delta / 1000);
        return;
      case 'hang':
        this.hang(pressed);
        return;
    }
  }

  private showAim(aim: Target | undefined, canHook: boolean): void {
    const ring = aim?.kind === 'ring' ? aim.point : undefined;
    for (const point of this.points) point.setHighlight(canHook && point === ring, canHook);
    this.reticle.clear();
    if (aim?.kind !== 'enemy') return;
    // A pulsing red bracket around the enemy the hook would bite.
    const { x, y } = this.targetPos(aim);
    const r = 16 + Math.sin(this.scene.time.now / 120) * 2;
    this.reticle.lineStyle(2, 0xff5a5a, 0.9);
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      this.reticle.lineBetween(x + sx * r, y + sy * r, x + sx * (r - 7), y + sy * r);
      this.reticle.lineBetween(x + sx * r, y + sy * r, x + sx * r, y + sy * (r - 7));
    }
  }

  private throwHook(target: Target | undefined): void {
    const from = this.hand();
    let dirX: number;
    let dirY: number;
    if (target) {
      const to = this.targetPos(target);
      const len = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y));
      dirX = (to.x - from.x) / len;
      dirY = (to.y - from.y) / len;
    } else {
      // Nothing in reach: throw forwards and a little up, so the player sees the range.
      const angle = -0.35;
      dirX = Math.cos(angle) * this.player.direction;
      dirY = Math.sin(angle);
    }
    this.player.setFlipX(dirX < 0);
    this.player.playAction(PLAYER_ANIM.throw, 200);
    sfx.play('shoot');
    this.state = { mode: 'throw', target, x: from.x, y: from.y, dirX, dirY, travelled: 0 };
  }

  private flyHook(dt: number): void {
    const state = this.state;
    if (state.mode !== 'throw') return;
    const step = THROW_SPEED * dt;
    const target = state.target;

    if (target) {
      // Home in on the target (enemies move).
      if (target.kind === 'enemy' && !target.enemy.alive) {
        this.state = { mode: 'retract', x: state.x, y: state.y };
        return;
      }
      const to = this.targetPos(target);
      const dx = to.x - state.x;
      const dy = to.y - state.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= step) {
        this.land(target, to.x, to.y);
        return;
      }
      state.x += (dx / dist) * step;
      state.y += (dy / dist) * step;
    } else {
      state.x += state.dirX * step;
      state.y += state.dirY * step;
      state.travelled += step;
      if (state.travelled >= GRAPPLE_RANGE || this.world.solidAt(state.x, state.y)) {
        this.state = { mode: 'retract', x: state.x, y: state.y };
        sfx.play('block');
      }
    }
    this.drawRope(state.x, state.y);
  }

  private land(target: Target, x: number, y: number): void {
    if (target.kind === 'enemy') {
      this.world.hitEnemy(target.enemy, HOOK_DAMAGE);
      this.state = { mode: 'retract', x, y };
      this.drawRope(x, y);
      return;
    }
    sfx.play('hook');
    const player = this.player;
    player.swinging = true;
    player.body.setAllowGravity(false);
    this.state = { mode: 'pull', point: target.point, stuckFor: 0, elapsed: 0 };
    this.drawRope(x, y);
  }

  private reelBack(dt: number): void {
    const state = this.state;
    if (state.mode !== 'retract') return;
    const from = this.hand();
    const dx = from.x - state.x;
    const dy = from.y - state.y;
    const dist = Math.hypot(dx, dy);
    const step = RETRACT_SPEED * dt;
    if (dist <= step) {
      this.hideRope();
      this.state = { mode: 'idle' };
      return;
    }
    state.x += (dx / dist) * step;
    state.y += (dy / dist) * step;
    this.drawRope(state.x, state.y);
  }

  /** dt is the capped step for timers; frame is the real frame time, which the physics will simulate. */
  private reelIn(dt: number, frame: number): void {
    const state = this.state;
    if (state.mode !== 'pull') return;
    const player = this.player;
    const body = player.body;
    const hangX = state.point.x;
    const hangY = state.point.y + HANG_DROP;
    const dx = hangX - player.x;
    const dy = hangY - player.y;
    const dist = Math.hypot(dx, dy);

    // Close enough to grab on this frame: snap to the hanging spot.
    if (dist <= 8) {
      this.grab(state.point);
      return;
    }
    // Hooked from below a ledge: slide straight up the wall until clear of the lip.
    const againstWall = (body.blocked.left && dx < 0) || (body.blocked.right && dx > 0);
    const climbing = againstWall && dy < 0 && !body.blocked.up;
    // Something solid in the way for a moment: let go instead of grinding against it.
    const blocked = (againstWall && !climbing) || (body.blocked.up && dy < 0) || (body.blocked.down && dy > 0);
    state.stuckFor = blocked ? state.stuckFor + dt * 1000 : 0;
    state.elapsed += dt * 1000;
    if (state.stuckFor > STUCK_MS || state.elapsed > PULL_TIMEOUT_MS) {
      this.letGo(false);
      return;
    }
    // Ease in over the last stretch so the arrival is not a hard stop.
    // Never more than the distance left in one frame, so a slow frame cannot overshoot.
    const speed = Math.min(PULL_SPEED * Math.min(1, 0.35 + dist / 140), dist / Math.max(frame, 1 / 120));
    body.setMaxVelocity(PULL_SPEED * 1.2, PULL_SPEED * 1.2);
    if (climbing) body.setVelocity(Math.sign(dx) * 60, -speed);
    else body.setVelocity((dx / dist) * speed, (dy / dist) * speed);
    player.setFlipX(dx < 0);
    this.drawRope(state.point.x, state.point.y);
  }

  private grab(point: GrapplePoint): void {
    const player = this.player;
    player.body.reset(point.x, point.y + HANG_DROP);
    player.body.setAllowGravity(false);
    this.state = { mode: 'hang', point };
    // A little sway on arrival.
    this.scene.tweens.add({ targets: player, angle: { from: player.flipX ? 10 : -10, to: 0 }, duration: 380, ease: 'Back.easeOut' });
    this.drawRope(point.x, point.y);
  }

  private hang(pressed: boolean): void {
    const state = this.state;
    if (state.mode !== 'hang') return;
    const player = this.player;
    player.body.setVelocity(0, 0);
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir !== 0) player.setFlipX(dir < 0);

    if (input.consumeJump()) {
      this.letGo(true);
      return;
    }
    if (pressed || input.down) {
      this.letGo(false);
      return;
    }
    this.drawRope(state.point.x, state.point.y);
  }

  /** Let go of the ring. A jump launches the Nerd up (and sideways, if a direction is held). */
  private letGo(jump: boolean): void {
    const player = this.player;
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.scene.tweens.killTweensOf(player);
    player.setAngle(0);
    player.swinging = false;
    player.body.setAllowGravity(true);
    if (jump) {
      player.body.setVelocity(dir * HANG_JUMP_X, -TUNING.jumpVelocity);
      player.refreshAirJumps();
      sfx.play('jump');
    } else {
      // Keep some of the reel-in momentum when letting go mid-pull.
      player.body.setVelocity(player.body.velocity.x * 0.5, Math.min(player.body.velocity.y * 0.5, 0));
    }
    sfx.play('unhook');
    const anchor = this.state.mode === 'pull' || this.state.mode === 'hang' ? this.state.point : undefined;
    if (anchor) this.lastRing = { point: anchor, until: this.scene.time.now + REHOOK_MS };
    this.state = anchor ? { mode: 'retract', x: anchor.x, y: anchor.y } : { mode: 'idle' };
    if (anchor) this.drawRope(anchor.x, anchor.y);
    else this.hideRope();
  }

  /** Drop everything at once (hurt, hazard, death, level end). */
  release(): void {
    this.cancel();
  }

  private cancel(): void {
    const player = this.player;
    if (this.active) {
      this.scene.tweens.killTweensOf(player);
      player.setAngle(0);
      player.swinging = false;
      player.body.setAllowGravity(true);
    }
    this.state = { mode: 'idle' };
    this.hideRope();
  }

  /* ----------------------------------------------------------------- draw */

  private drawRope(x1: number, y1: number): void {
    const { x: x0, y: y0 } = this.hand();
    if (this.chain && this.hook) {
      const angle = Math.atan2(y1 - y0, x1 - x0);
      const length = Math.hypot(x1 - x0, y1 - y0);
      this.chain.setPosition(x0, y0).setRotation(angle).setVisible(length > 4);
      this.chain.width = Math.max(1, length - 10);
      // The hook art points right: aim it along the chain.
      this.hook.setPosition(x1, y1).setRotation(angle).setVisible(true);
      return;
    }
    this.rope.clear();
    this.rope.lineStyle(2, 0x3a2a1e, 1).lineBetween(x0, y0, x1, y1);
    this.rope.lineStyle(1, 0xc8a070, 1).lineBetween(x0, y0 - 1, x1, y1 - 1);
    this.rope.fillStyle(0x8a90a0, 1).fillCircle(x1, y1, 4);
  }

  private hideRope(): void {
    this.rope.clear();
    this.chain?.setVisible(false);
    this.hook?.setVisible(false);
  }
}
