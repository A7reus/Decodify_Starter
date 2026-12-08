import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

/** A lantern. Touch it to make it your respawn point. */
export class Checkpoint extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.StaticBody;
  lit = false;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y + GAME.TILE_SIZE / 2, PH.lantern, 0);
    this.setOrigin(0.5, 1);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    scene.groups.checkpoints.add(this);
    this.setDepth(DEPTH.items - 1);
  }

  /** Light it. Returns true only the first time. */
  activate(): boolean {
    if (this.lit) return false;
    this.lit = true;
    this.setFrame(1);
    const glow = this.scene.add
      .circle(this.x, this.y - 34, 26, 0x7ff5e0, 0.18)
      .setDepth(DEPTH.items - 2);
    this.scene.tweens.add({ targets: glow, scale: 1.25, alpha: 0.08, duration: 900, yoyo: true, repeat: -1 });
    return true;
  }
}
