import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { ART, OBJECT } from '@/content/art';
import { pickLook } from '@/content/look';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

/** A lantern. Touch it to make it your respawn point. */
export class Checkpoint extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.StaticBody;
  lit = false;
  private readonly art: boolean;

  constructor(scene: GameScene, x: number, y: number) {
    const look = pickLook(scene, ART.objects, OBJECT.lanternOff, PH.lantern, 0);
    super(scene, x, y + GAME.TILE_SIZE / 2, look.key, look.frame);
    this.art = look.art;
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
    this.setFrame(this.art ? OBJECT.lanternOn : 1);
    const glow = this.scene.add
      .circle(this.x + (this.art ? 8 : 0), this.y - (this.art ? 42 : 34), 26, 0x7ff5e0, 0.18)
      .setDepth(DEPTH.items - 2);
    this.scene.tweens.add({ targets: glow, scale: 1.25, alpha: 0.08, duration: 900, yoyo: true, repeat: -1 });
    return true;
  }
}
