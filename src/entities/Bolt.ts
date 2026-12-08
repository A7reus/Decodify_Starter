import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { ART, FX } from '@/content/art';
import { pickLook } from '@/content/look';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

export const BOLT_SPEED = 560;
const BOLT_LIFE_MS = 750;

/** The Nerd's crossbow bolt. Flies flat, sticks into walls, hits one target. */
export class Bolt extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.Body;
  spent = false;
  readonly dir: number;

  constructor(scene: GameScene, x: number, y: number, dir: number) {
    const look = pickLook(scene, ART.fx, FX.bolt, PH.bolt);
    super(scene, x, y, look.key, look.frame);
    this.dir = dir;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    scene.groups.bolts.add(this);
    this.setDepth(DEPTH.effects - 2);
    // The drawn bolt points right; the placeholder points left.
    this.setFlipX(look.art ? dir < 0 : dir > 0);
    this.body.setAllowGravity(false);
    this.body.setSize(14, 4);
    this.body.setVelocityX(dir * BOLT_SPEED);
    scene.time.delayedCall(BOLT_LIFE_MS, () => this.fade());
  }

  /** Hit something solid: stop, stay a moment, fade. */
  stick(): void {
    if (this.spent) return;
    this.spent = true;
    this.body.setVelocity(0, 0);
    this.body.enable = false;
    this.scene.time.delayedCall(400, () => this.fade());
  }

  /** Hit a creature: vanish now. */
  consume(): void {
    this.spent = true;
    this.destroy();
  }

  private fade(): void {
    if (!this.active) return;
    this.spent = true;
    this.body.enable = false;
    this.scene.tweens.add({ targets: this, alpha: 0, duration: 150, onComplete: () => this.destroy() });
  }
}
