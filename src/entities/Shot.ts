import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { ensureLoop } from '@/core/anim';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

/** An enemy projectile: flies straight, hurts the player, pops on walls. */
export class Shot extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;
  readonly damage: number;

  constructor(scene: GameScene, x: number, y: number, vx: number, vy: number, options: { damage?: number; texture?: string; lifeMs?: number } = {}) {
    super(scene, x, y, options.texture ?? PH.fireball);
    this.damage = options.damage ?? 1;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    scene.groups.enemyShots.add(this);
    this.setDepth(DEPTH.effects - 1);
    this.body.setAllowGravity(false);
    this.body.setCircle(5, 3, 3);
    this.body.setVelocity(vx, vy);
    this.setFlipX(vx < 0);
    if ((options.texture ?? PH.fireball) === PH.fireball) this.play(ensureLoop(scene, PH.fireball, 10));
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
