import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { ART, OBJECT } from '@/content/art';
import { pickLook } from '@/content/look';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

/** Pookie's cage in the throne room. It lifts away when Chad falls. */
export class Cage extends Phaser.GameObjects.Image {
  constructor(scene: GameScene, x: number, y: number) {
    const look = pickLook(scene, ART.objects, OBJECT.cage, PH.cage);
    super(scene, x, y + GAME.TILE_SIZE / 2, look.key, look.frame);
    this.setOrigin(0.5, 1);
    if (look.art) this.setScale(1.45);
    this.setDepth(DEPTH.npcs + 1);
    scene.add.existing(this);
    scene.events.once('finale', () => this.open());
  }

  private open(): void {
    this.scene.tweens.add({ targets: this, y: this.y - 260, alpha: 0, duration: 1400, ease: 'Sine.easeIn' });
  }
}
