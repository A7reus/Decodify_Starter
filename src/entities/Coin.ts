import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { ART, ITEM } from '@/content/art';
import { pickLook } from '@/content/look';
import { ensureLoop } from '@/core/anim';
import { PH } from '@/core/placeholders';
import type { GameScene } from '@/scenes/GameScene';

/**
 * A collectible coin. Bobs gently, pops when collected.
 *
 * Coins live in `scene.groups.coins`, which the game scene overlaps against
 * the player. Add new collectibles the same way.
 */
export class Coin extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  collected = false;

  constructor(scene: GameScene, x: number, y: number) {
    const look = pickLook(scene, ART.items, ITEM.coin, PH.coin);
    super(scene, x, y, look.key, look.frame);
    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setDepth(DEPTH.items);
    this.body.setAllowGravity(false);
    this.body.setImmovable(true);
    if (look.art) {
      // The drawn coin spins: face, quarter turn, edge, quarter turn.
      this.setScale(0.6);
      this.body.setSize(26, 26);
      this.play({ key: ensureLoop(scene, ART.items, 8, [ITEM.coin, ITEM.coinTurn, ITEM.coinEdge, ITEM.coinTurn]), startFrame: Math.floor(Math.random() * 4) });
    } else {
      this.body.setSize(14, 14);
      this.body.setOffset(1, 1);
    }

    scene.groups.coins.add(this);

    // A tiny per-coin offset keeps a row of coins from bobbing in lockstep.
    scene.tweens.add({
      targets: this,
      y: y - 4,
      duration: 700,
      delay: Math.random() * 400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  collect(): boolean {
    if (this.collected) return false;
    this.collected = true;
    this.body.enable = false;
    this.scene.tweens.killTweensOf(this);
    this.scene.tweens.add({
      targets: this,
      y: this.y - 18,
      alpha: 0,
      scale: 1.7,
      duration: 220,
      onComplete: () => this.destroy(),
    });
    return true;
  }
}
