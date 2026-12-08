import { footShift } from '@/entities/enemies/Patroller';
import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { ART } from '@/content/art';
import { ensureLoop } from '@/core/anim';
import type { GameScene } from '@/scenes/GameScene';

/** Row in the citizens sheet: 0 fishmonger, 1 kid imp, 2 noble. */
export type CitizenVariant = 0 | 1 | 2;

const FLEE_RANGE = 120;

/**
 * A harmless demon townsperson. Wanders, flees when the Nerd comes close,
 * never fights back. Killing one counts against the Nerd's karma, which
 * decides how Pookie sees him at the end.
 */
export class Citizen extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;
  alive = true;
  private dir = Math.random() < 0.5 ? -1 : 1;
  private nextTurnAt = 0;
  private readonly walkAnim: string;
  private readonly scaredFrame: number;

  constructor(scene: GameScene, x: number, y: number, variant: CitizenVariant) {
    super(scene, x, y, ART.citizens, variant * 3);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    scene.groups.citizens.add(this);
    this.setDepth(DEPTH.npcs - 1);
    const short = variant === 1;
    const body = { width: 18, height: short ? 26 : 36, offsetX: 23, offsetY: short ? 37 : 27 };
    this.body.setSize(body.width, body.height);
    this.body.setOffset(body.offsetX, body.offsetY);
    // Spawn standing on the tile floor, not sunk into it.
    this.y += footShift(body, this.height);
    this.walkAnim = ensureLoop(scene, ART.citizens, 4, [variant * 3, variant * 3 + 1]);
    this.scaredFrame = variant * 3 + 2;
    this.play(this.walkAnim);
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (!this.alive) return;
    const scene = this.scene as GameScene;
    const player = scene.player;
    const dx = player ? player.x - this.x : Infinity;

    if (this.body.blocked.left) this.dir = 1;
    if (this.body.blocked.right) this.dir = -1;

    let speed = 28;
    if (Math.abs(dx) < FLEE_RANGE && player && Math.abs(player.y - this.y) < 80) {
      this.dir = dx > 0 ? -1 : 1;
      speed = 95;
      this.anims.stop();
      this.setFrame(this.scaredFrame);
    } else {
      if (!this.anims.isPlaying) this.play(this.walkAnim);
      if (time > this.nextTurnAt) {
        this.nextTurnAt = time + 1800 + Math.random() * 2400;
        if (Math.random() < 0.4) this.dir *= -1;
      }
    }

    const aheadX = this.x + this.dir * 14;
    if (scene.level && !scene.level.isSolidAt(aheadX, this.body.bottom + 4)) {
      this.dir *= -1;
      speed = Math.min(speed, 28);
    }
    this.body.setVelocityX(this.dir * speed);
    this.setFlipX(this.dir < 0);
  }

  /** Struck down. Returns false if it was already gone. */
  hit(): boolean {
    if (!this.alive) return false;
    this.alive = false;
    this.anims.stop();
    this.setFrame(this.scaredFrame);
    this.body.setVelocity(0, -140);
    this.body.checkCollision.none = true;
    this.setTint(0x9a8aa0);
    this.scene.tweens.add({
      targets: this,
      angle: this.flipX ? -90 : 90,
      alpha: 0,
      duration: 700,
      onComplete: () => this.destroy(),
    });
    return true;
  }
}
