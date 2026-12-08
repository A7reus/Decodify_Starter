import Phaser from 'phaser';
import { ART, ENEMY_FRAMES, ENEMY_FRAME_SIZE, FX } from '@/content/art';
import { PH } from '@/core/placeholders';
import { Enemy } from '@/entities/Enemy';
import { Shot } from '@/entities/Shot';
import { footShift } from '@/entities/enemies/Patroller';
import type { GameScene } from '@/scenes/GameScene';

const BODY = { width: 30, height: 36, offsetX: 17, offsetY: 27 };
const RANGE = 420;
const RELOAD_MS = 2600;
const INFLATE_MS = 500;

/**
 * A rooted mushroom that puffs up (telegraph) and lobs an arcing spore at the
 * player. It never moves, so it is a timing puzzle rather than a chase.
 * Sheet frames: idle, inflating, firing, defeated.
 */
export class SporeShooter extends Enemy {
  private nextShotAt = 0;
  private readonly drawn: boolean;

  constructor(scene: GameScene, x: number, y: number) {
    const drawn = scene.textures.exists(ART.spore);
    super(scene, x, drawn ? y + footShift(BODY, ENEMY_FRAME_SIZE) : y, drawn ? ART.spore : PH.imp, 0);
    this.drawn = drawn;
    this.hp = 3;
    this.label = 'a spore shooter';
    this.points = 175;
    this.speed = 0;
    if (drawn) {
      this.body.setSize(BODY.width, BODY.height);
      this.body.setOffset(BODY.offsetX, BODY.offsetY);
      this.deadFrame = ENEMY_FRAMES.defeated;
    } else {
      this.setTint(0x7fd36b);
    }
    this.body.setImmovable(true);
    scene.groups.enemies.add(this);
    this.nextShotAt = scene.time.now + 800 + Math.random() * 1200;
  }

  protected tick(time: number): void {
    const scene = this.scene as GameScene;
    this.setVelocityX(0);
    const player = scene.player;
    if (!player || scene.isPlayerHidden()) return;
    const dx = player.x - this.x;
    if (Math.abs(dx) > RANGE || Math.abs(player.y - this.y) > 260) return;
    this.setFlipX(dx < 0);
    if (time < this.nextShotAt) return;

    this.nextShotAt = time + RELOAD_MS;
    // Telegraph: swell up and glow before the shot.
    if (this.drawn) this.setFrame(1);
    this.setTint(0xd6ff8a);
    scene.tweens.add({ targets: this, scaleX: 1.08, scaleY: 1.12, duration: INFLATE_MS, yoyo: false });
    scene.time.delayedCall(INFLATE_MS, () => {
      if (!this.active || !this.alive) return;
      this.clearTint();
      this.setScale(1);
      if (this.drawn) this.setFrame(2);
      this.fire(scene);
      scene.time.delayedCall(300, () => this.active && this.alive && this.drawn && this.setFrame(0));
    });
  }

  /** Lob a spore so it lands roughly where the player is standing. */
  private fire(scene: GameScene): void {
    const player = scene.player;
    const dir = this.flipX ? -1 : 1;
    const sx = this.x + dir * 14;
    const sy = this.body.top + 6;
    const gravity = 520;
    const flight = 1.1; // seconds in the air
    const dx = Phaser.Math.Clamp(player.x - sx, -RANGE, RANGE);
    const dy = player.y - sy;
    const vx = dx / flight;
    const vy = (dy - 0.5 * gravity * flight * flight) / flight;
    const look = scene.textures.exists(ART.fx) ? { texture: ART.fx, frame: FX.spore } : {};
    const shot = new Shot(scene, sx, sy, vx, vy, { ...look, lifeMs: 2600, source: 'a spore' });
    shot.body.setAllowGravity(true);
    shot.body.setGravityY(gravity - scene.physics.world.gravity.y);
    scene.tweens.add({ targets: shot, angle: dir * 360, duration: 900, repeat: -1 });
  }
}
