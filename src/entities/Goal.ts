import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

/**
 * The exit door. Its origin is at the bottom so it always stands on the floor
 * of the tile it was placed in. Boss levels keep it sealed until the boss falls.
 */
export class Goal extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.StaticBody;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, PH.door);
    this.setOrigin(0.5, 1);
    this.y = y + GAME.TILE_SIZE / 2;
    this.setDepth(DEPTH.items);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);

    this.body.setSize(24, 80);
    this.body.setOffset(8, 16);
  }

  sealed = false;

  /** Seal the door (boss arenas): dark and not enterable. */
  seal(): void {
    this.sealed = true;
    this.setTint(0x55505a);
  }

  unseal(): void {
    if (!this.sealed) return;
    this.sealed = false;
    this.clearTint();
    this.scene.tweens.add({ targets: this, scaleX: 1.08, scaleY: 1.04, duration: 220, yoyo: true, repeat: 2 });
  }
}
