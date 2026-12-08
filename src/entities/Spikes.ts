import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';
import type { TileFrameLook } from '@/systems/LevelManager';

/** Floor spikes. Overlapping them kills the player. */
export class Spikes extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.StaticBody;

  constructor(scene: GameScene, x: number, y: number, look?: TileFrameLook | null) {
    super(scene, x, y, look?.key ?? TEX.spike, look?.frame);
    if (look?.tint !== undefined) this.setTint(look.tint);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.setDepth(DEPTH.hazards);

    // Only the sharp lower half hurts; standing next to spikes is safe.
    this.body.setSize(28, 15);
    this.body.setOffset(2, 15);
    scene.groups.hazards.add(this);
  }
}
