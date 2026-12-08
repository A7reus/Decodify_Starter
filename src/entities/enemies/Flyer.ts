import { ART, ENEMY_FRAMES, FX } from '@/content/art';
import { ensureLoop } from '@/core/anim';
import { PH } from '@/core/placeholders';
import { Enemy } from '@/entities/Enemy';
import { Shot } from '@/entities/Shot';
import type { GameScene } from '@/scenes/GameScene';

export type FlyerMode = 'swoop' | 'dive' | 'caster' | 'frost';

/**
 * Airborne enemies. They ignore gravity and drift around a home point.
 *  - swoop  (bat):   hovers, swoops at the player when close, flies back.
 *  - dive   (gull):  patrols side to side, dives when the player is below.
 *  - caster (imp):   hovers at range and lobs fireballs, telegraphed by a flash.
 *  - frost  (wisp):  a caster that throws slower, harder-hitting ice shards.
 */
export class Flyer extends Enemy {
  private readonly homeX: number;
  private readonly homeY: number;
  private readonly mode: FlyerMode;
  private phase = Math.random() * Math.PI * 2;
  private aiState: 'idle' | 'attack' | 'return' = 'idle';
  private stateUntil = 0;
  private nextShotAt = 0;
  private patrolDir = 1;
  private readonly drawn: boolean;
  private readonly flapAnim: string;

  constructor(scene: GameScene, x: number, y: number, mode: FlyerMode) {
    const artKey = { swoop: ART.bat, dive: ART.gull, caster: ART.emberImp, frost: ART.wisp }[mode];
    const drawn = !!artKey && scene.textures.exists(artKey);
    const texture = drawn && artKey ? artKey : { swoop: PH.bat, dive: PH.gull, caster: PH.emberImp, frost: PH.emberImp }[mode];
    super(scene, x, y, texture, 0);
    this.drawn = drawn;
    this.mode = mode;
    this.label = { swoop: 'a bat', dive: 'a seagull', caster: 'an ember imp', frost: 'a frost wisp' }[mode];
    this.fallOnDeath = true;
    this.homeX = x;
    this.homeY = y;
    const casts = mode === 'caster' || mode === 'frost';
    this.hp = casts ? 2 : 1;
    this.points = casts ? 200 : 120;
    if (mode === 'frost' && !drawn) this.setTint(0x9fd8ff);
    this.body.setAllowGravity(false);
    if (drawn) {
      // 64px sheets: the creature is drawn in the bottom half of the frame.
      if (mode === 'frost') {
        this.body.setSize(24, 26);
        this.body.setOffset(20, 34);
      } else {
        this.body.setSize(30, 20);
        this.body.setOffset(17, 38);
      }
      this.deadFrame = ENEMY_FRAMES.defeated;
      this.flapAnim = ensureLoop(scene, texture, 7, [...ENEMY_FRAMES.walk]);
    } else {
      this.body.setSize(24, 20);
      this.body.setOffset(8, 10);
      this.flapAnim = ensureLoop(scene, texture, mode === 'caster' ? 4 : 8);
    }
    this.play(this.flapAnim);
    scene.groups.enemies.add(this);
  }

  protected tick(time: number, delta: number): void {
    const scene = this.scene as GameScene;
    const player = scene.player;
    const hidden = scene.isPlayerHidden();
    this.phase += delta / 400;
    const dx = player ? player.x - this.x : 0;
    const dy = player ? player.y - this.y : 0;
    this.setFlipX(dx < 0);

    if (this.mode === 'caster' || this.mode === 'frost') {
      this.body.setVelocity(Math.cos(this.phase) * 30, Math.sin(this.phase * 1.3) * 26 + (this.homeY - this.y));
      if (!hidden && player && Math.hypot(dx, dy) < 380 && time >= this.nextShotAt) {
        const frost = this.mode === 'frost';
        this.nextShotAt = time + (frost ? 2800 : 2400);
        this.setTintFill(frost ? 0xcff4ff : 0xffd24a); // telegraph
        scene.time.delayedCall(90, () => {
          if (!this.active || !this.alive) return;
          this.clearTint();
          if (frost && !this.drawn) this.setTint(0x9fd8ff);
        });
        if (this.drawn) {
          // Staff forward, fireball forming.
          this.anims.stop();
          this.setFrame(ENEMY_FRAMES.attack);
        }
        scene.time.delayedCall(350, () => {
          if (!this.active || !this.alive) return;
          if (this.drawn) this.play(this.flapAnim);
          const len = Math.max(1, Math.hypot(dx, dy));
          if (frost) {
            const look = scene.textures.exists(ART.fx) ? { texture: ART.fx, frame: FX.ice } : {};
            const shard = new Shot(scene, this.x, this.y, (dx / len) * 150, (dy / len) * 150, { ...look, source: "a frost wisp's ice shard" });
            shard.setRotation(Math.atan2(dy, dx) - (shard.flipX ? Math.PI : 0));
          } else {
            new Shot(scene, this.x, this.y, (dx / len) * 190, (dy / len) * 190, { source: "an ember imp's fireball" });
          }
        });
      }
      return;
    }

    if (this.aiState === 'idle') {
      if (this.mode === 'swoop') {
        this.body.setVelocity(Math.cos(this.phase) * 40, Math.sin(this.phase * 2) * 30 + (this.homeY - this.y) * 2);
        if (!hidden && player && Math.abs(dx) < 220 && dy > -20 && dy < 200) this.beginAttack(time, dx, dy, 230);
      } else {
        if (Math.abs(this.x - this.homeX) > 120) this.patrolDir = Math.sign(this.homeX - this.x);
        this.body.setVelocity(this.patrolDir * 70, (this.homeY - this.y) * 2);
        if (!hidden && player && Math.abs(dx) < 90 && dy > 40 && dy < 320) this.beginAttack(time, dx, dy, 320);
      }
    } else if (this.aiState === 'attack') {
      if (time > this.stateUntil || this.body.blocked.down || this.body.blocked.left || this.body.blocked.right) {
        this.aiState = 'return';
      }
    } else {
      const hx = this.homeX - this.x;
      const hy = this.homeY - this.y;
      const len = Math.hypot(hx, hy);
      if (len < 8) this.aiState = 'idle';
      else this.body.setVelocity((hx / len) * 110, (hy / len) * 110);
    }
  }

  private beginAttack(time: number, dx: number, dy: number, speed: number): void {
    this.aiState = 'attack';
    if (this.drawn) {
      this.anims.stop();
      this.setFrame(ENEMY_FRAMES.attack);
      this.scene.time.delayedCall(700, () => this.active && this.alive && this.play(this.flapAnim));
    }
    this.stateUntil = time + 900;
    const len = Math.max(1, Math.hypot(dx, dy));
    this.body.setVelocity((dx / len) * speed, (dy / len) * speed);
  }
}
