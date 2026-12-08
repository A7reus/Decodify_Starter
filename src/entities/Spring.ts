import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';
import type { TileFrameLook } from '@/systems/LevelManager';

/** A bounce pad. Touching it while not already rising launches the player. */
export class Spring extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.StaticBody;

  private coolingDown = false;

  constructor(scene: GameScene, x: number, y: number, look?: TileFrameLook | null) {
    super(scene, x, y, look?.key ?? TEX.spring, look?.frame);
    if (look?.tint !== undefined) this.setTint(look.tint);
    // Squash from the base, not the middle.
    this.setOrigin(0.5, 1);
    this.y = y + 16;
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.setDepth(DEPTH.hazards);

    this.body.setSize(28, 20);
    this.body.setOffset(2, 8);
    scene.groups.springs.add(this);
  }

  /** True the first time it is touched during a bounce. */
  canTrigger(): boolean {
    return !this.coolingDown;
  }

  trigger(): void {
    this.coolingDown = true;
    this.scene.tweens.add({
      targets: this,
      scaleY: 0.55,
      duration: 70,
      yoyo: true,
      onComplete: () => {
        this.coolingDown = false;
      },
    });
  }
}
