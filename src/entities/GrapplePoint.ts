import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { ensureLoop } from '@/core/anim';
import { ART, OBJECT } from '@/content/art';
import { pickLook } from '@/content/look';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

/** A glowing ring in the air: hook it with the grapple (K) and swing. */
export class GrapplePoint extends Phaser.GameObjects.Sprite {
  private highlighted = false;
  private available?: boolean;
  private readonly art: boolean;

  constructor(scene: GameScene, x: number, y: number) {
    const look = pickLook(scene, ART.objects, OBJECT.ring, PH.ring);
    super(scene, x, y, look.key, look.frame);
    this.art = look.art;
    scene.add.existing(this);
    this.setDepth(DEPTH.items);
    if (look.art) {
      // The ring hangs low in its 48x64 frame: put the ring itself on the spawn point.
      this.setOrigin(0.5, 0.72);
      scene.tweens.add({ targets: this, alpha: 0.8, duration: 700, yoyo: true, repeat: -1 });
    } else {
      this.play(ensureLoop(scene, PH.ring, 3));
    }
    scene.grapplePoints.push(this);
  }

  /**
   * `available`: the grapple is learned (the drawn ring glows, else it is dim).
   * `on`: this is the ring K would hook right now.
   */
  setHighlight(on: boolean, available = true): void {
    if (this.art && available !== this.available) {
      this.available = available;
      this.setFrame(available ? OBJECT.ring : OBJECT.ringDim);
    }
    if (on === this.highlighted) return;
    this.highlighted = on;
    this.setScale(on ? 1.3 : 1);
    if (on) this.setTint(0xfff3b0);
    else this.clearTint();
  }
}
