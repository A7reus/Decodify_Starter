import Phaser from 'phaser';
import { GAME } from '@/config/game';
import { ART, FX } from '@/content/art';
import { PH } from '@/core/placeholders';
import { IMP_JAILER, Patroller } from '@/entities/enemies/Patroller';
import { Shot } from '@/entities/Shot';
import { roast, type Roast } from '@/ai/roast';
import { bus } from '@/core/EventBus';
import { sfx } from '@/systems/Sfx';
import type { GameScene } from '@/scenes/GameScene';
import { Boss, pick } from './Boss';

const P1 = { walk: 2, raise: 3, slam: 4, cast: 5, summon: 6 } as const;
const P2 = { roar: 2, dive: 3, slash: 4, rain: 5, orb: 6 } as const;

/** Chad's face in portraits.png. */
const PORTRAIT = 2;
const TAUNT_MS_PER_LINE = 3200;
/** What Chad says to a player whose record gives him nothing to mock. */
const CLEAN_RUN_TAUNT = [
  'So, little brother. You actually made it.',
  'Not a scratch on you. Mother would be so proud.',
  'Shame it all ends here, in my throne room.',
];

/**
 * Chad, the Demon King. Phase 1 on foot (sword slams, fireballs, summoned
 * imps); below half health he takes his winged true form and fights from the
 * air (dives, raining fire, a slow giant orb).
 */
export class Chad extends Boss {
  private phase: 1 | 2 = 1;
  private walkUntil = 0;
  private readonly floorY: number;
  private readonly arenaLeftPx: number;
  private readonly arenaRightPx: number;
  private diving = false;
  /** The pre-fight roast, asked for as soon as the level loads. */
  private readonly taunt: Roast;
  private aiTaunt: string[] | null = null;
  private gloatingUntil = 0;

  constructor(scene: GameScene, x: number, y: number, arenaLeft: number, arenaRight: number) {
    super(scene, x, y, {
      name: 'Chad, the Demon King',
      texture: ART.chad,
      hp: 36,
      frame: 160,
      body: { width: 60, height: 108 },
      nativeFacing: 1,
      arenaLeft,
      music: 'final-boss',
    });
    this.floorY = y + GAME.TILE_SIZE / 2;
    this.arenaLeftPx = arenaLeft * GAME.TILE_SIZE;
    this.arenaRightPx = arenaRight * GAME.TILE_SIZE;
    // Ask early: the throne room is a whole level away, plenty of time for the model.
    this.taunt = roast('chad', "Chad's throne room, the moment before the final battle with his little brother.", 3);
    void this.taunt.ai.then((lines) => {
      this.aiTaunt = lines;
    });
  }

  /** Before the first blow, Chad roasts the run so far. He does not attack while he gloats. */
  protected override engage(): void {
    super.engage();
    const lines = this.aiTaunt ?? (this.taunt.lines.length > 0 ? this.taunt.lines : CLEAN_RUN_TAUNT);
    bus.emit('boss:taunt', { speaker: 'Chad', portrait: PORTRAIT, lines, msPerLine: TAUNT_MS_PER_LINE });
    this.busyUntil = this.scene.time.now + lines.length * TAUNT_MS_PER_LINE;
    this.gloatingUntil = this.busyUntil;
  }

  override hit(damage: number, fromX: number): boolean {
    // No cheap shots while he is gloating.
    if (this.scene.time.now < this.gloatingUntil) {
      sfx.play('block');
      return false;
    }
    // Invulnerable while transforming.
    if (this.phase === 2 && this.scene.time.now < this.busyUntil && this.frame.name === String(P2.roar)) return false;
    const killed = super.hit(damage, fromX);
    if (!killed && this.phase === 1 && this.hp <= this.maxHp / 2) this.transform();
    return killed;
  }

  protected think(time: number): void {
    if (this.phase === 1) this.thinkGround(time);
    else this.thinkAir(time);
  }

  /* -------------------------------------------------------------- phase 1 */

  private thinkGround(time: number): void {
    const scene = this.scene as GameScene;
    if (time < this.walkUntil) {
      this.body.setVelocityX(this.facing * 85);
      return;
    }
    this.body.setVelocityX(0);
    const move = pick(['walk', 'slam', 'cast', 'slam', 'cast', 'summon'] as const);

    if (move === 'walk') {
      this.hold(P1.walk, 1000);
      this.walkUntil = time + 1000;
      this.busyUntil = time + 1000;
    } else if (move === 'slam') {
      this.telegraph(P1.raise, 700);
      scene.time.delayedCall(700, () => {
        if (!this.alive || this.phase !== 1) return;
        this.hold(P1.slam, 700);
        scene.cameras.main.shake(200, 0.007);
        for (const dir of [-1, 1]) {
          new Shot(scene, this.x + dir * 50, this.body.bottom - 12, dir * 280, 0, { lifeMs: 2000, source: "Chad's fire wave" }).setScale(1.6);
        }
      });
      this.busyUntil = time + 1900;
    } else if (move === 'cast') {
      this.telegraph(P1.cast, 600);
      scene.time.delayedCall(600, () => {
        if (!this.alive || this.phase !== 1) return;
        const player = scene.player;
        const angle = Math.atan2(player.y - this.y, player.x - this.x);
        for (const spread of [-0.22, 0, 0.22]) {
          new Shot(scene, this.x + this.facing * 50, this.y - 10, Math.cos(angle + spread) * 230, Math.sin(angle + spread) * 230, { source: "Chad's fireballs" });
        }
      });
      this.busyUntil = time + 1700;
    } else {
      this.telegraph(P1.summon, 900);
      scene.time.delayedCall(900, () => {
        if (!this.alive || this.phase !== 1) return;
        const imps = scene.groups.enemies.getChildren().filter((e) => e !== this && (e as Patroller).alive).length;
        if (imps >= 3) return;
        for (const x of [this.arenaLeftPx + 96, this.arenaRightPx - 96]) {
          const imp = new Patroller(scene, x, this.floorY - 40, IMP_JAILER);
          scene.burst(imp.x, imp.y, 0x9a3cff, 12);
        }
      });
      this.busyUntil = time + 2200;
    }
  }

  /* -------------------------------------------------------------- phase 2 */

  private transform(): void {
    const scene = this.scene as GameScene;
    this.phase = 2;
    this.body.setVelocity(0, 0);
    this.body.setAllowGravity(false);
    if (scene.textures.exists(ART.chad2)) {
      this.setTexture(ART.chad2, P2.roar);
      this.nativeFacing = -1;
      this.body.setSize(70, 110);
      this.body.setOffset((192 - 70) / 2, 192 - 110 - 2);
      this.idleAnim = this.ensureHover();
    }
    this.hold(P2.roar, 1400);
    this.busyUntil = scene.time.now + 1400;
    this.contactDamage = 2;
    scene.cameras.main.shake(600, 0.012);
    sfx.play('roar');
    scene.cameras.main.flash(250, 160, 40, 255);
    scene.events.emit('chad:phase2');
  }

  private ensureHover(): string {
    const key = `${ART.chad2}-hover`;
    if (!this.scene.anims.exists(key)) {
      this.scene.anims.create({ key, frames: this.scene.anims.generateFrameNumbers(ART.chad2, { frames: [0, 1] }), frameRate: 4, repeat: -1 });
    }
    return key;
  }

  private thinkAir(time: number): void {
    const scene = this.scene as GameScene;
    const player = scene.player;
    const hoverY = this.floorY - 200;

    if (this.diving) {
      if (this.body.blocked.down || this.y > this.floorY - 60 || time > this.busyUntil) {
        this.diving = false;
        this.body.setVelocity(0, -260);
        this.busyUntil = time + 700;
      }
      return;
    }

    // Drift above the player.
    const targetX = Phaser.Math.Clamp(player.x, this.arenaLeftPx + 80, this.arenaRightPx - 80);
    this.body.setVelocity((targetX - this.x) * 1.2, (hoverY - this.y) * 2.5);

    const move = pick(['rain', 'dive', 'orb', 'dive'] as const);
    if (move === 'dive') {
      this.telegraph(P2.dive, 500);
      scene.time.delayedCall(500, () => {
        if (!this.alive) return;
        const angle = Math.atan2(scene.player.y - this.y, scene.player.x - this.x);
        this.body.setVelocity(Math.cos(angle) * 520, Math.sin(angle) * 520);
        this.diving = true;
        this.busyUntil = scene.time.now + 900;
      });
      this.busyUntil = time + 520;
    } else if (move === 'rain') {
      this.telegraph(P2.rain, 700);
      scene.time.delayedCall(700, () => {
        if (!this.alive) return;
        for (let i = 0; i < 7; i++) {
          const x = Phaser.Math.Between(this.arenaLeftPx + 40, this.arenaRightPx - 40);
          scene.time.delayedCall(i * 160, () => new Shot(scene, x, this.floorY - 420, 0, 230, { lifeMs: 3000, source: "Chad's fire rain" }));
        }
      });
      this.busyUntil = time + 2600;
    } else {
      this.telegraph(P2.orb, 800);
      scene.time.delayedCall(800, () => {
        if (!this.alive) return;
        const angle = Math.atan2(scene.player.y - this.y, scene.player.x - this.x);
        const drawn = scene.textures.exists(ART.fx);
        const orb = new Shot(scene, this.x, this.y, Math.cos(angle) * 140, Math.sin(angle) * 140, {
          damage: 2,
          lifeMs: 5000,
          source: "Chad's giant orb",
          ...(drawn ? { texture: ART.fx, frame: FX.orb } : {}),
        });
        if (drawn) orb.setScale(1.7);
        else orb.setScale(3).setTint(0xc060ff);
      });
      this.busyUntil = time + 2200;
    }
  }

  private telegraph(frame: number, ms: number): void {
    this.hold(frame, ms);
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(90, () => this.active && this.alive && this.clearTint());
  }

  protected onDefeated(): void {
    this.body.setAllowGravity(true);
    if (this.phase === 2 && this.scene.textures.exists(ART.chad2)) this.setFrame(8);
    (this.scene as GameScene).onFinalBossDefeated();
  }
}

