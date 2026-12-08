import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { PH } from '@/core/placeholders';
import type { PotionKind } from '@/systems/GameState';
import type { GameScene } from '@/scenes/GameScene';

export const POTION_TEXTURE: Record<PotionKind, string> = {
  health: PH.potionHealth,
  shield: PH.potionShield,
  ghost: PH.potionGhost,
};

/** A potion lying in the level. Collected into the inventory (keys 1-3). */
export class Pickup extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.Body;
  readonly kind: PotionKind;
  collected = false;

  constructor(scene: GameScene, x: number, y: number, kind: PotionKind) {
    super(scene, x, y, POTION_TEXTURE[kind]);
    this.kind = kind;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    scene.groups.pickups.add(this);
    this.setDepth(DEPTH.items);
    this.body.setAllowGravity(false);
    this.body.setImmovable(true);
    scene.tweens.add({ targets: this, y: y - 5, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  collect(): boolean {
    if (this.collected) return false;
    this.collected = true;
    this.body.enable = false;
    this.scene.tweens.killTweensOf(this);
    this.scene.tweens.add({ targets: this, y: this.y - 20, alpha: 0, scale: 1.6, duration: 240, onComplete: () => this.destroy() });
    return true;
  }
}
