import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { ART, FX } from '@/content/art';
import { bus } from '@/core/EventBus';
import type { GrapplePoint } from '@/entities/GrapplePoint';
import { PLAYER_ANIM, type Player } from '@/entities/Player';
import { input } from '@/systems/InputManager';
import { sfx } from '@/systems/Sfx';

/** How far the hook reaches, px. */
export const GRAPPLE_RANGE = 260;
const MIN_ROPE = 70;
const MAX_ROPE = 200;
/** Pendulum gravity, px/s². A bit stronger than real gravity feels snappier. */
const SWING_GRAVITY = 1300;
/** Holding the direction you are swinging in pumps the swing, rad/s². */
const PUMP = 5;
const DAMPING = 0.12;
const RELEASE_JUMP = 260;

/**
 * The grapple hook, learned from Admiral Bilgefang. Press K (or C) near a
 * ring to hook it; the Nerd swings like a pendulum. Hold a direction to
 * pump, press jump (or K again) to let go and keep the momentum.
 *
 * The swing is simulated as an angle around the ring, then turned into a
 * body velocity, so walls and floors still block the Nerd mid-swing.
 */
export class Grapple {
  private anchor?: GrapplePoint;
  private length = 0;
  private angle = 0;
  private omega = 0;
  private readonly rope: Phaser.GameObjects.Graphics;
  /** Drawn chain and hook (FX sheet); the graphics line is the fallback. */
  private readonly chain?: Phaser.GameObjects.TileSprite;
  private readonly hook?: Phaser.GameObjects.Image;
  private warned = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly player: Player,
    private readonly points: GrapplePoint[],
    private readonly learned: () => boolean,
  ) {
    this.rope = scene.add.graphics().setDepth(DEPTH.player - 1);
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

  get active(): boolean {
    return this.anchor !== undefined;
  }

  /** The ring K would hook right now, if any. */
  private target(): GrapplePoint | undefined {
    let best: GrapplePoint | undefined;
    let bestDist = GRAPPLE_RANGE;
    for (const point of this.points) {
      if (point.y > this.player.y - 8) continue;
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, point.x, point.y);
      if (dist < bestDist) {
        best = point;
        bestDist = dist;
      }
    }
    return best;
  }

  update(delta: number): void {
    const player = this.player;
    const target = this.active || player.dead ? undefined : this.target();
    const canHook = this.learned();
    for (const point of this.points) point.setHighlight(canHook && point === target, canHook);

    const pressed = input.consumeGrapple();
    if (!this.active) {
      if (!pressed || player.dead) return;
      if (!canHook) {
        if (!this.warned) bus.emit('toast', { text: 'You have not learned the grapple yet.' });
        this.warned = true;
        return;
      }
      if (target) this.attach(target);
      return;
    }

    if (player.dead || pressed) {
      this.release(false);
      return;
    }
    if (input.consumeJump()) {
      this.release(true);
      return;
    }
    this.swing(delta);
  }

  private attach(point: GrapplePoint): void {
    const player = this.player;
    this.anchor = point;
    const dx = player.x - point.x;
    const dy = player.y - point.y;
    this.length = Phaser.Math.Clamp(Math.hypot(dx, dy), MIN_ROPE, MAX_ROPE);
    this.angle = Math.atan2(dx, dy);
    // Keep the current momentum: project velocity onto the swing tangent.
    const tx = Math.cos(this.angle);
    const ty = -Math.sin(this.angle);
    this.omega = (player.body.velocity.x * tx + player.body.velocity.y * ty) / this.length;
    player.swinging = true;
    player.body.setAllowGravity(false);
    player.playAction(PLAYER_ANIM.throw, 160);
    sfx.play('hook');
  }

  private swing(delta: number): void {
    const player = this.player;
    const anchor = this.anchor;
    if (!anchor) return;
    const dt = Math.min(delta, 40) / 1000;

    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let alpha = (-SWING_GRAVITY / this.length) * Math.sin(this.angle);
    // Push along the motion (like a kid on a swing), or start from rest.
    if (dir !== 0 && (Math.sign(this.omega) === dir || Math.abs(this.omega) < 0.3)) alpha += dir * PUMP;
    alpha -= this.omega * DAMPING;
    this.omega += alpha * dt;
    // Bumping a wall kills the swing instead of tunnelling through it.
    if ((player.body.blocked.left && this.omega < 0) || (player.body.blocked.right && this.omega > 0)) this.omega *= -0.2;
    if (player.body.blocked.down && Math.cos(this.angle) > 0.9) this.omega *= 0.8;
    this.angle = Phaser.Math.Clamp(this.angle + this.omega * dt, -2.4, 2.4);

    const tx = anchor.x + Math.sin(this.angle) * this.length;
    const ty = anchor.y + Math.cos(this.angle) * this.length;
    // Drive the body to the rope position so collisions still apply.
    player.body.setVelocity((tx - player.x) / dt, (ty - player.y) / dt);
    if (Math.abs(this.omega) > 0.2) player.setFlipX(this.omega < 0);

    this.drawRope(player.x, player.y - 10, anchor.x, anchor.y);
  }

  private drawRope(x0: number, y0: number, x1: number, y1: number): void {
    if (this.chain && this.hook) {
      const angle = Math.atan2(y1 - y0, x1 - x0);
      const length = Math.hypot(x1 - x0, y1 - y0);
      this.chain.setPosition(x0, y0).setRotation(angle).setVisible(true);
      this.chain.width = Math.max(1, length - 10);
      // The hook art points right: aim it along the chain, biting into the ring.
      this.hook.setPosition(x1, y1).setRotation(angle).setVisible(true);
      return;
    }
    this.rope.clear();
    this.rope.lineStyle(2, 0x3a2a1e, 1).lineBetween(x0, y0, x1, y1);
    this.rope.lineStyle(1, 0xc8a070, 1).lineBetween(x0, y0 - 1, x1, y1 - 1);
  }

  /** Let go, flinging the Nerd along the swing. A jump release adds lift. */
  release(jump: boolean): void {
    if (!this.anchor) return;
    sfx.play('unhook');
    const player = this.player;
    const speed = this.omega * this.length;
    const vx = Math.cos(this.angle) * speed;
    const vy = -Math.sin(this.angle) * speed;
    this.anchor = undefined;
    this.rope.clear();
    this.chain?.setVisible(false);
    this.hook?.setVisible(false);
    player.swinging = false;
    player.body.setAllowGravity(true);
    player.body.setVelocity(Phaser.Math.Clamp(vx * 1.1, -560, 560), Math.min(vy, 0) - (jump ? RELEASE_JUMP : 0));
  }
}
