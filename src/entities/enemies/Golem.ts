import { ART, ENEMY_FRAMES, FX } from '@/content/art';
import { PH } from '@/core/placeholders';
import { Patroller, type PatrolConfig } from '@/entities/enemies/Patroller';
import { sfx } from '@/systems/Sfx';
import type { GameScene } from '@/scenes/GameScene';

export const GOLEM: PatrolConfig = {
  label: 'a rock golem',
  texture: PH.hellguard,
  hp: 7,
  speed: 32,
  points: 300,
  body: { width: 28, height: 28, offsetX: 6, offsetY: 11 },
  art: { key: ART.golem, body: { width: 34, height: 46, offsetX: 15, offsetY: 17 } },
};

const SLAM_RANGE = 80;
const SHOCK_RANGE = 130;
const WIND_UP_MS = 650;
const COOLDOWN_MS = 2200;

/**
 * A slow, tough rock golem. Get close and it raises both fists, then pounds
 * the ground: anyone standing on the floor nearby gets hurt by the shockwave.
 * Be in the air when the fists come down.
 */
export class Golem extends Patroller {
  private slamUntil = 0;
  private nextSlamAt = 0;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, GOLEM);
    if (!this.drawn) this.setTint(0x9a8f86).setScale(1.25);
  }

  protected override tick(): void {
    const scene = this.scene as GameScene;
    const time = scene.time.now;
    if (time < this.slamUntil) {
      this.setVelocityX(0);
      return;
    }
    const player = scene.player;
    const dx = player ? player.x - this.x : Infinity;
    const level = player ? Math.abs(player.y - this.y) < 70 : false;
    if (time >= this.nextSlamAt && level && Math.abs(dx) < SLAM_RANGE && !scene.isPlayerHidden()) {
      this.windUp(scene, time, Math.sign(dx));
      return;
    }
    super.tick();
  }

  private windUp(scene: GameScene, time: number, dir: number): void {
    this.slamUntil = time + WIND_UP_MS + 250;
    this.nextSlamAt = time + COOLDOWN_MS;
    this.setVelocityX(0);
    if (dir) this.setFlipX(dir < 0);
    this.anims.stop();
    if (this.drawn) this.setFrame(ENEMY_FRAMES.attack);
    // Rumble while the fists go up.
    scene.tweens.add({ targets: this, x: this.x + 1.5, duration: 40, yoyo: true, repeat: Math.floor(WIND_UP_MS / 80) });
    scene.time.delayedCall(WIND_UP_MS, () => {
      if (!this.active || !this.alive) return;
      this.slam(scene);
    });
  }

  private slam(scene: GameScene): void {
    sfx.play('boom');
    scene.cameras.main.shake(140, 0.006);
    const feet = this.body.bottom - 6;
    for (const off of [-48, 0, 48]) scene.flashFx(this.x + off, feet, FX.dustBig, 1.3);
    if (this.drawn) this.setFrame(ENEMY_FRAMES.walk[0]);
    const player = scene.player;
    const grounded = player.body.blocked.down;
    if (grounded && Math.abs(player.x - this.x) < SHOCK_RANGE && Math.abs(player.body.bottom - this.body.bottom) < 24 && !scene.isPlayerHidden()) {
      scene.hurtPlayer(this.x, 1, "a rock golem's ground slam");
    }
  }
}
