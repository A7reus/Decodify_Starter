import Phaser from 'phaser';
import { ART } from '@/content/art';
import { PH } from '@/core/placeholders';
import { Shot } from '@/entities/Shot';
import type { GameScene } from '@/scenes/GameScene';
import { Boss, pick } from './Boss';

const F = { idle: 0, laugh: 1, walk: 2, windup: 3, hurl: 4, yank: 5, flop: 6, dazed: 7 } as const;

/**
 * Anchor on a chain: flies out along the floor, then is reeled back in.
 * Jump over it. It never leaves the arena and is reeled in when it hits a wall.
 */
class Anchor extends Shot {
  private returning = false;
  private readonly owner: Boss;
  private readonly startX: number;
  private readonly rope: Phaser.GameObjects.Graphics;

  constructor(scene: GameScene, owner: Boss, x: number, y: number, dir: number) {
    super(scene, x, y, dir * 430, 0, { texture: PH.anchor, lifeMs: 5000, source: "Bilgefang's anchor" });
    this.owner = owner;
    this.startX = x;
    this.body.setCircle(13, 7, 7);
    this.setFlipX(dir < 0);
    this.rope = scene.add.graphics().setDepth(this.depth - 1);
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (!this.active) return;
    if (!this.returning && Math.abs(this.x - this.startX) > 340) this.pop();
    if (this.returning) {
      const dx = this.owner.x - this.x;
      if (Math.abs(dx) < 40 || !this.owner.active) {
        this.rope.destroy();
        this.destroy();
        return;
      }
      this.body.setVelocityX(Math.sign(dx) * 520);
    }
    this.rope.clear();
    this.rope.lineStyle(3, 0x1a1020).lineBetween(this.owner.x, this.y, this.x, this.y);
    this.rope.lineStyle(1, 0x8a90a0).lineBetween(this.owner.x, this.y, this.x, this.y);
  }

  /** Hitting a wall or the player reels it back instead of destroying it. */
  override pop(): void {
    this.returning = true;
  }
}

/** Admiral Bilgefang, the shark-demon general of Port City. */
export class Bilgefang extends Boss {
  private slamming = false;
  private slamStart = 0;
  private walkUntil = 0;

  constructor(scene: GameScene, x: number, y: number, arenaLeft: number) {
    super(scene, x, y, {
      name: 'Admiral Bilgefang',
      texture: ART.bilgefang,
      hp: 22,
      frame: 160,
      body: { width: 64, height: 100 },
      nativeFacing: -1,
      arenaLeft,
    });
  }

  protected think(time: number): void {
    const scene = this.scene as GameScene;
    if (this.slamming) {
      if (this.body.blocked.down && time > this.slamStart + 250) this.land(scene, time);
      return;
    }
    if (time < this.walkUntil) {
      this.body.setVelocityX(this.facing * 70);
      return;
    }
    this.body.setVelocityX(0);

    const enraged = this.hp <= this.maxHp / 2;
    const move = pick(enraged ? (['anchor', 'slam', 'anchor', 'walk'] as const) : (['anchor', 'walk', 'slam'] as const));
    if (move === 'walk') {
      this.play(this.idleAnim);
      this.hold(F.walk, 900);
      this.walkUntil = time + 900;
      this.busyUntil = time + 900;
    } else if (move === 'anchor') {
      this.telegraph(F.windup, 650);
      scene.time.delayedCall(650, () => {
        if (!this.alive) return;
        this.hold(F.hurl, 900);
        new Anchor(scene, this, this.x + this.facing * 50, this.body.bottom - 22, this.facing);
      });
      this.busyUntil = time + (enraged ? 1500 : 2000);
    } else {
      this.telegraph(F.laugh, 450);
      scene.time.delayedCall(450, () => {
        if (!this.alive) return;
        const player = scene.player;
        const dx = Phaser.Math.Clamp((player.x - this.x) * 1.1, -360, 360);
        this.body.setVelocity(dx, -640);
        this.hold(F.flop, 2000);
        this.slamming = true;
        this.slamStart = scene.time.now;
      });
      this.busyUntil = time + 450;
    }
  }

  private land(scene: GameScene, time: number): void {
    this.slamming = false;
    this.body.setVelocityX(0);
    scene.cameras.main.shake(220, 0.008);
    const y = this.body.bottom - 10;
    for (const dir of [-1, 1]) {
      const wave = new Shot(scene, this.x + dir * 40, y, dir * 250, 0, { texture: PH.spark, lifeMs: 1800, source: "Bilgefang's belly-flop shockwave" });
      wave.setScale(3, 2).setTint(0x7ff5e0);
    }
    // Dazed after a belly-flop: the opening to punish him.
    this.hold(F.dazed, 1300);
    this.busyUntil = time + 1300;
  }

  private telegraph(frame: number, ms: number): void {
    this.hold(frame, ms);
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(90, () => this.active && this.alive && this.clearTint());
  }

  protected onDefeated(): void {
    (this.scene as GameScene).onBossDefeated('grapple');
  }
}
