import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { ensureLoop } from '@/core/anim';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

/** A glowing ring in the air: hook it with the grapple (K) and swing. */
export class GrapplePoint extends Phaser.GameObjects.Sprite {
  private highlighted = false;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, PH.ring);
    scene.add.existing(this);
    this.setDepth(DEPTH.items);
    this.play(ensureLoop(scene, PH.ring, 3));
    scene.grapplePoints.push(this);
  }

  /** Brighten the ring that K would hook right now. */
  setHighlight(on: boolean): void {
    if (on === this.highlighted) return;
    this.highlighted = on;
    this.setScale(on ? 1.35 : 1);
    if (on) this.setTint(0xfff3b0);
    else this.clearTint();
  }
}
