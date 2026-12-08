import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { ensureLoop } from '@/core/anim';
import { ART, FX } from '@/content/art';
import { pickLook } from '@/content/look';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

/** An enemy projectile: flies straight, hurts the player, pops on walls. */
export class Shot extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;
  readonly damage: number;
  /** What the player calls it ("a fireball"), for the run log. */
  readonly source: string;

  constructor(
    scene: GameScene,
    x: number,
    y: number,
    vx: number,
    vy: number,
    options: { damage?: number; texture?: string; frame?: number; lifeMs?: number; source?: string } = {},
  ) {
    // Default: the drawn fireball (FX sheet), or the animated placeholder.
    const look = options.texture ? undefined : pickLook(scene, ART.fx, FX.fireball, PH.fireball);
    super(scene, x, y, options.texture ?? look?.key ?? PH.fireball, options.frame ?? look?.frame ?? 0);
    this.damage = options.damage ?? 1;
    this.source = options.source ?? 'a fireball';
    scene.add.existing(this);
    scene.physics.add.existing(this);
    scene.groups.enemyShots.add(this);
    this.setDepth(DEPTH.effects - 1);
    this.body.setAllowGravity(false);
    // Hitbox: a small circle in the middle of whatever frame we got.
    const radius = this.width > 20 ? 6 : 5;
    this.body.setCircle(radius, this.width / 2 - radius, this.height / 2 - radius);
    this.body.setVelocity(vx, vy);
    this.setFlipX(vx < 0);
    if (this.texture.key === PH.fireball) this.play(ensureLoop(scene, PH.fireball, 10));
    scene.time.delayedCall(options.lifeMs ?? 3500, () => this.pop());
  }

  pop(): void {
    if (!this.active) return;
    this.body.enable = false;
    this.scene.tweens.add({
      targets: this,
      scale: 1.8,
      alpha: 0,
      duration: 120,
      onComplete: () => this.destroy(),
    });
  }
}
