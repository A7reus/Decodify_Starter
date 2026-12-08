import Phaser from 'phaser';
import { GAME } from '@/config/game';
import { ART, FX } from '@/content/art';
import { PH } from '@/core/placeholders';
import { Shot } from '@/entities/Shot';
import { sfx } from '@/systems/Sfx';
import type { GameScene } from '@/scenes/GameScene';
import { Boss, pick } from './Boss';

const F = { hoverUp: 0, hoverDown: 1, cackle: 2, windup: 3, gust: 4, dive: 5, perch: 6, hurt: 7, down: 8 } as const;
const HOVER_HEIGHT = 190;
const PERCH_MS = 1500;

/**
 * Skarra, the harpy general of Mount Zaltana. She fights from the air:
 *  - gust:  winds up, then flings a fan of wind blades at the Nerd
 *  - dive:  cackles, then dives at where he stands and lands, winded
 *           (perched: the moment to punish her, even with a stomp)
 *  - hail:  (below half health) shakes ice loose from the peaks above
 * The gust art faces right; the dive art faces left.
 */
export class Skarra extends Boss {
  private readonly floorY: number;
  private readonly arenaLeftPx: number;
  private readonly arenaRightPx: number;
  private diving = false;
  private perchedUntil = 0;
  /** Hovering in place (winding up a move) instead of drifting after the Nerd. */
  private stillUntil = 0;

  constructor(scene: GameScene, x: number, y: number, arenaLeft: number, arenaRight: number) {
    const drawn = scene.textures.exists(ART.skarra);
    super(scene, x, y, {
      name: 'General Skarra',
      texture: drawn ? ART.skarra : PH.bat,
      hp: 26,
      frame: drawn ? 160 : 32,
      body: drawn ? { width: 56, height: 80 } : { width: 24, height: 20 },
      nativeFacing: 1,
      arenaLeft,
    });
    if (!drawn) this.setScale(3).setTint(0xb48cff);
    this.floorY = this.y;
    this.arenaLeftPx = arenaLeft * GAME.TILE_SIZE;
    this.arenaRightPx = (arenaRight || arenaLeft + 28) * GAME.TILE_SIZE;
    this.body.setAllowGravity(false);
    // Waits on a crag up high until the Nerd walks in.
    this.y = this.floorY - HOVER_HEIGHT;
  }

  protected think(time: number): void {
    const scene = this.scene as GameScene;
    if (this.diving || time < this.perchedUntil) return;
    const enraged = this.hp <= this.maxHp / 2;
    const move = pick(enraged ? (['gust', 'dive', 'hail', 'dive'] as const) : (['gust', 'dive', 'gust'] as const));
    if (move === 'gust') this.gust(scene, time, enraged);
    else if (move === 'dive') this.dive(scene, time);
    else this.hail(scene, time);
  }

  protected override tick(time: number): void {
    super.tick(time);
    if (!this.alive || !this.engaged) return;
    if (this.diving) {
      // Touch down on the floor or a crag (or give up after a while).
      if (this.y >= this.floorY || this.body.blocked.down || time > this.busyUntil) this.land(this.scene as GameScene, time);
      return;
    }
    if (time < this.perchedUntil) return;
    // Every frame: hover above the Nerd, a little behind him.
    const player = (this.scene as GameScene).player;
    const still = time < this.stillUntil;
    const targetX = Phaser.Math.Clamp(player.x - this.facing * 90, this.arenaLeftPx + 70, this.arenaRightPx - 70);
    const hoverY = this.floorY - HOVER_HEIGHT + Math.sin(time / 300) * 10;
    this.body.setVelocity(still ? 0 : (targetX - this.x) * 1.1, Phaser.Math.Clamp((hoverY - this.y) * 2.5, -320, 320));
  }

  private gust(scene: GameScene, time: number, enraged: boolean): void {
    this.telegraph(F.windup, 600);
    scene.time.delayedCall(600, () => {
      if (!this.alive) return;
      this.hold(F.gust, 500);
      sfx.play('shoot');
      const p = scene.player;
      const base = Math.atan2(p.y - this.y, p.x - this.x);
      const spread = enraged ? [-0.36, -0.18, 0, 0.18, 0.36] : [-0.22, 0, 0.22];
      const drawn = scene.textures.exists(ART.fx);
      for (const off of spread) {
        const a = base + off;
        const blade = new Shot(scene, this.x + this.facing * 30, this.y + 10, Math.cos(a) * 250, Math.sin(a) * 250, {
          lifeMs: 3000,
          source: "Skarra's wind blades",
          ...(drawn ? { texture: ART.fx, frame: FX.wind } : {}),
        });
        blade.setScale(1.3).setRotation(a - (blade.flipX ? Math.PI : 0));
        if (!drawn) blade.setTint(0xbfe8ff);
      }
    });
    this.busyUntil = time + (enraged ? 1500 : 1900);
  }

  private dive(scene: GameScene, time: number): void {
    this.stillUntil = time + 550;
    this.telegraph(F.cackle, 550);
    sfx.play('roar');
    scene.time.delayedCall(550, () => {
      if (!this.alive) return;
      const p = scene.player;
      const tx = Phaser.Math.Clamp(p.x, this.arenaLeftPx + 40, this.arenaRightPx - 40);
      const angle = Math.atan2(this.floorY - this.y, tx - this.x);
      this.body.setVelocity(Math.cos(angle) * 540, Math.sin(angle) * 540);
      // The dive art leans left; face the way she is actually diving.
      this.nativeFacing = -1;
      this.hold(F.dive, 1200);
      this.diving = true;
      this.busyUntil = scene.time.now + 1200;
    });
    this.busyUntil = time + 600;
  }

  private land(scene: GameScene, time: number): void {
    this.diving = false;
    this.body.setVelocity(0, 0);
    this.y = Math.min(this.y, this.floorY);
    scene.cameras.main.shake(160, 0.006);
    for (const off of [-40, 40]) scene.flashFx(this.x + off, this.body.bottom - 6, FX.dustBig, 1.4);
    // Winded: she stays on the ground for a moment.
    this.hold(F.perch, PERCH_MS);
    this.perchedUntil = time + PERCH_MS;
    this.busyUntil = time + PERCH_MS;
    this.scene.time.delayedCall(PERCH_MS, () => {
      this.nativeFacing = 1;
    });
  }

  private hail(scene: GameScene, time: number): void {
    this.stillUntil = time + 700;
    this.telegraph(F.cackle, 700);
    scene.time.delayedCall(700, () => {
      if (!this.alive) return;
      scene.cameras.main.shake(300, 0.004);
      const drawn = scene.textures.exists(ART.fx);
      for (let i = 0; i < 7; i++) {
        const x = Phaser.Math.Between(this.arenaLeftPx + 40, this.arenaRightPx - 40);
        scene.time.delayedCall(i * 170, () => {
          const shard = new Shot(scene, x, this.floorY - 440, 0, 240, {
            lifeMs: 3000,
            source: "Skarra's hailstorm",
            ...(drawn ? { texture: ART.fx, frame: FX.ice } : {}),
          });
          shard.setRotation(Math.PI / 2);
        });
      }
    });
    this.busyUntil = time + 2500;
  }

  override hit(damage: number, fromX: number): boolean {
    const killed = super.hit(damage, fromX);
    // On the ground she flinches; in the air she just flashes.
    if (!killed && this.alive && this.engaged && this.scene.time.now < this.perchedUntil) {
      this.hold(F.hurt, 200);
      this.scene.time.delayedCall(200, () => {
        if (this.alive && this.scene.time.now < this.perchedUntil) this.hold(F.perch, this.perchedUntil - this.scene.time.now);
      });
    }
    return killed;
  }

  private telegraph(frame: number, ms: number): void {
    this.hold(frame, ms);
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(90, () => this.active && this.alive && this.clearTint());
  }

  protected onDefeated(): void {
    // Spiral down to the ground.
    this.body.setAllowGravity(true);
    this.body.setVelocity(0, 0);
    this.nativeFacing = 1;
    (this.scene as GameScene).onBossDefeated('doublejump');
  }
}
