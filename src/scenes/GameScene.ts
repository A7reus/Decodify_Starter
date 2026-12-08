import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { TUNING } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { createBackground } from '@/core/background';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { ART, FX, ITEM } from '@/content/art';
import { artifactDef, artifactEffects, maxHearts, type ArtifactEffects } from '@/content/artifacts';
import { createPlayer } from '@/content/player';
import { Bolt } from '@/entities/Bolt';
import type { Boss } from '@/entities/bosses/Boss';
import type { Checkpoint } from '@/entities/Checkpoint';
import type { Citizen } from '@/entities/Citizen';
import type { Coin } from '@/entities/Coin';
import type { Enemy } from '@/entities/Enemy';
import type { GrapplePoint } from '@/entities/GrapplePoint';
import type { MovingPlatform } from '@/entities/MovingPlatform';
import { Npc } from '@/entities/Npc';
import type { Pickup } from '@/entities/Pickup';
import { Chest, Collectible, Crate, Gate, Lever, type Touchable } from '@/entities/Props';
import { runLog } from '@/systems/RunLog';
import { roast, type Roaster } from '@/ai/roast';
import { PLAYER_ANIM, type Player } from '@/entities/Player';
import type { Shot } from '@/entities/Shot';
import type { Spring } from '@/entities/Spring';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState, type PotionKind } from '@/systems/GameState';
import { Grapple } from '@/systems/Grapple';
import { input } from '@/systems/InputManager';
import { LevelManager } from '@/systems/LevelManager';
import { save } from '@/systems/SaveManager';
import { sfx } from '@/systems/Sfx';
import { TuningPanel } from '@/ui/TuningPanel';
import type { LevelDef, RunResult } from '@/types';
import { music, type TrackName } from '@/systems/Music';

export interface WorldGroups {
  coins: Phaser.Physics.Arcade.Group;
  enemies: Phaser.Physics.Arcade.Group;
  npcs: Phaser.Physics.Arcade.StaticGroup;
  springs: Phaser.Physics.Arcade.StaticGroup;
  hazards: Phaser.Physics.Arcade.StaticGroup;
  platforms: Phaser.Physics.Arcade.Group;
  bolts: Phaser.Physics.Arcade.Group;
  enemyShots: Phaser.Physics.Arcade.Group;
  citizens: Phaser.Physics.Arcade.Group;
  pickups: Phaser.Physics.Arcade.Group;
  checkpoints: Phaser.Physics.Arcade.StaticGroup;
  /** Solid props: crates and gates. */
  blockers: Phaser.Physics.Arcade.StaticGroup;
  /** Touchable props: chests, levers, plates, keys and secrets. */
  props: Phaser.Physics.Arcade.StaticGroup;
}

interface GameSceneData {
  levelId?: string;
}

/** Crossbow cooldown between shots, ms. */
const SHOOT_COOLDOWN_MS = 320;
/** Damage a stomp deals (a bolt deals 1). */
const STOMP_DAMAGE = 2;
/** Chance that a defeated enemy leaves a heart behind. */
const HEART_DROP_CHANCE = 0.12;
const POTION_MS = { shield: 6000, ghost: 7000 } as const;
const HEAL_AMOUNT = 2;

/**
 * The level scene: builds the world, owns the player, and resolves every
 * interaction (collect, stomp, shoot, hurt, respawn, finish).
 *
 * Health replaces lives: damage costs hearts; at zero the Nerd respawns at the
 * last lit lantern with full health. Spikes and pits cost one heart and put
 * him back on the last safe ground. Nothing in the world respawns, so dying
 * never farms coins.
 */
export class GameScene extends Phaser.Scene {
  groups!: WorldGroups;
  level!: LevelManager;
  player!: Player;
  levelDef!: LevelDef;
  /** Bosses register themselves here when spawned. */
  bosses: Boss[] = [];
  /** Grapple rings register themselves here when spawned. */
  grapplePoints: GrapplePoint[] = [];
  private grapple?: Grapple;
  /** Set when the final boss falls: the exit leads to the ending. */
  private finale = false;

  private finished = false;
  private dying = false;
  private tuning?: TuningPanel;
  /** Last-seen platform positions, so we can compute their per-frame motion. */
  private platformPrev = new Map<MovingPlatform, { x: number; y: number }>();
  private respawnPoint = { x: 0, y: 0 };
  private lastSafe = { x: 0, y: 0 };
  private groundedFor = 0;
  private nextShotAt = 0;
  private shieldUntil = 0;
  private ghostUntil = 0;
  private startedAt = 0;
  /** Coins picked up from the map (not from chests or sacks), for the run log. */
  private coinsPicked = 0;
  /** Modifiers from Mog's artifacts, fixed for the whole stage. */
  private effects: ArtifactEffects = artifactEffects([]);
  /** For jump/landing dust: were we on the ground last frame, and how fast were we falling. */
  private wasGrounded = true;
  private lastFallSpeed = 0;
  private shieldAura?: Phaser.GameObjects.Arc | Phaser.GameObjects.Image;

  constructor() {
    super(SCENES.GAME);
  }

  create(data: GameSceneData): void {
    const levelId = data.levelId ?? gameState.currentLevelId;
    const def = getLevel(levelId);
    if (!def) {
      this.scene.start(SCENES.LEVEL_SELECT);
      return;
    }

    this.levelDef = def;
    this.playStageMusic();
    this.finished = false;
    this.dying = false;
    this.platformPrev.clear();
    this.bosses = [];
    this.grapplePoints = [];
    this.finale = false;
    this.nextShotAt = 0;
    this.shieldUntil = 0;
    this.ghostUntil = 0;
    this.groundedFor = 0;
    this.startedAt = this.time.now;
    this.coinsPicked = 0;
    this.effects = artifactEffects(save.artifacts);
    gameState.maxHp = maxHearts(5, this.effects);
    gameState.startLevel(def.id);
    input.clearTransient();

    this.physics.world.gravity.y = TUNING.gravity;

    const theme = resolveTheme(def.theme);
    createBackground(this, theme, (def.map[0]?.length ?? 0) * GAME.TILE_SIZE);

    this.groups = {
      coins: this.physics.add.group({ allowGravity: false }),
      enemies: this.physics.add.group(),
      npcs: this.physics.add.staticGroup(),
      springs: this.physics.add.staticGroup(),
      hazards: this.physics.add.staticGroup(),
      platforms: this.physics.add.group({ allowGravity: false }),
      bolts: this.physics.add.group({ allowGravity: false }),
      enemyShots: this.physics.add.group({ allowGravity: false }),
      citizens: this.physics.add.group(),
      pickups: this.physics.add.group({ allowGravity: false }),
      checkpoints: this.physics.add.staticGroup(),
      blockers: this.physics.add.staticGroup(),
      props: this.physics.add.staticGroup(),
    };

    this.level = new LevelManager(this, def);
    this.level.build();
    this.roastFromNpcs(def);
    runLog.startLevel(def.id, def.name);
    // Boss levels: the exit stays shut until the boss falls.
    if (this.bosses.length > 0) this.level.goal?.seal();

    const spawn = this.level.tileToWorld(def.playerStart.x, def.playerStart.y);
    this.player = createPlayer(this, spawn.x, spawn.y);
    // Stand on the floor of the start tile. Spawning at the tile centre left
    // the feet inside the floor below, and the Nerd sank through it.
    const body = this.player.body;
    const feetBelowCentre = (body.offset.y + body.height) * this.player.scaleY - this.player.displayOriginY * this.player.scaleY;
    spawn.y = Math.min(spawn.y, spawn.y + GAME.TILE_SIZE / 2 - feetBelowCentre - 1);
    this.player.placeAt(spawn.x, spawn.y);
    this.respawnPoint = { ...spawn };
    this.grapple = new Grapple(this, this.player, this.grapplePoints, () => this.hasAbility('grapple'), {
      enemies: () => this.groups.enemies.getChildren() as Enemy[],
      hitEnemy: (enemy, damage) => this.hookHitsEnemy(enemy, damage),
      // Tiles, plus gates and crates (they are not part of the tile map).
      solidAt: (x, y) =>
        this.level.isSolidAt(x, y) ||
        this.groups.blockers.getChildren().some((child) => {
          const body = (child as Phaser.GameObjects.Sprite).body as Phaser.Physics.Arcade.StaticBody | null;
          return !!body?.enable && x >= body.left && x <= body.right && y >= body.top && y <= body.bottom;
        }),
    });
    this.player.canAirJump = () => this.hasAbility('doublejump');
    // Double jump: a puff of feather-light wind under his feet.
    this.player.on('airjump', () => this.flashFx(this.player.x, this.player.body.bottom - 4, FX.wind, 0.9));
    this.lastSafe = { ...spawn };

    this.shieldAura = (
      this.textures.exists(ART.fx)
        ? this.add.image(spawn.x, spawn.y, ART.fx, FX.shield).setScale(2.2).setAlpha(0.85)
        : this.add.circle(spawn.x, spawn.y, 30, 0xffd24a, 0.16).setStrokeStyle(2, 0xffe48a, 0.8)
    )
      .setDepth(DEPTH.player + 1)
      .setVisible(false);

    this.setupCamera();
    this.setupCollisions();

    // HUD is a parallel scene so it never scrolls or fades with the camera.
    this.scene.launch(SCENES.HUD, { levelId: def.id });
    this.player.speedMult = this.effects.speedMult;
    this.player.invulnMult = this.effects.invulnMult;
    this.revealArtifacts();
    this.scene.bringToTop(SCENES.HUD);

    bus.emit('level:started', {
      levelId: def.id,
      name: def.name,
      hint: def.hint,
      coins: gameState.levelCoins,
      score: gameState.score,
    });

    this.bindKeys();

    this.events.once('shutdown', () => {
      this.scene.stop(SCENES.HUD);
      this.tuning?.destroy();
      this.tuning = undefined;
    });
  }

  override update(time: number, delta: number): void {
    if (!this.level || !this.player) return;

    // Live-tunable gravity.
    this.physics.world.gravity.y = TUNING.gravity;

    if (this.finished || this.dying) return;

    this.player.update(time, delta);
    this.grapple?.update(delta);
    this.footDust();
    this.carryRiders();
    this.trackSafeGround(delta);
    this.updateEffects(time);

    if (input.consumeShoot()) this.shoot(time);

    if (this.player.y > this.level.heightPx + 64) this.hazardHit();
  }

  /** Learned from a boss, or granted by the level (so skipping ahead still works). */
  hasAbility(ability: string): boolean {
    return save.hasAbility(ability) || (this.levelDef.abilities ?? []).includes(ability);
  }

  /** True while the invisibility potion is active: enemies lose track of you. */
  isPlayerHidden(): boolean {
    return this.time.now < this.ghostUntil;
  }

  /* ------------------------------------------------------------- setup */

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.level.widthPx, Math.max(this.level.heightPx, GAME.HEIGHT));
    cam.startFollow(this.player, true, 0.14, 0.14);
    cam.setDeadzone(150, 90);
    cam.fadeIn(220, 0, 0, 0);
  }

  private setupCollisions(): void {
    const { solids, oneways } = this.level;
    const g = this.groups;

    this.physics.add.collider(this.player, solids);
    this.physics.add.collider(this.player, oneways);
    this.physics.add.collider(this.player, g.platforms);
    this.physics.add.collider(this.player, g.blockers, (_p, object) => {
      if (object instanceof Gate) object.bump();
    });

    for (const walkers of [g.enemies, g.citizens]) {
      this.physics.add.collider(walkers, solids);
      this.physics.add.collider(walkers, oneways);
      this.physics.add.collider(walkers, g.platforms);
      this.physics.add.collider(walkers, g.blockers);
    }
    this.physics.add.collider(g.enemies, g.enemies);

    this.physics.add.collider(g.bolts, solids, (bolt) => this.boltSpark(bolt as Bolt));
    this.physics.add.collider(g.bolts, g.blockers, (bolt, object) => {
      const b = bolt as Bolt;
      if (b.spent) return;
      if (object instanceof Crate) {
        b.consume();
        object.shot(this);
      } else this.boltSpark(b);
    });
    this.physics.add.overlap(g.bolts, g.props, (bolt, object) => {
      const b = bolt as Bolt;
      if (b.spent || !(object instanceof Lever)) return;
      b.consume();
      object.shot(this);
    });
    this.physics.add.collider(g.enemyShots, g.blockers, (shot) => (shot as Shot).pop());
    this.physics.add.overlap(g.bolts, g.enemies, (bolt, enemy) => this.boltHitsEnemy(bolt as Bolt, enemy as Enemy));
    this.physics.add.overlap(g.bolts, g.citizens, (bolt, citizen) => {
      const b = bolt as Bolt;
      if (b.spent) return;
      b.consume();
      this.harmCitizen(citizen as Citizen);
    });

    this.physics.add.collider(g.enemyShots, solids, (shot) => (shot as Shot).pop());
    this.physics.add.overlap(this.player, g.enemyShots, (_p, shot) => {
      const s = shot as Shot;
      if (!s.body.enable) return;
      s.pop();
      this.hurtPlayer(s.x, s.damage, s.source);
    });

    this.physics.add.overlap(this.player, g.coins, (_p, object) => this.handleCoin(object as Coin));
    this.physics.add.overlap(this.player, g.pickups, (_p, object) => this.handlePickup(object as Pickup));
    this.physics.add.overlap(this.player, g.enemies, (_p, object) => this.handleEnemy(object as Enemy));
    this.physics.add.overlap(this.player, g.citizens, (_p, object) => this.handleCitizenTouch(object as Citizen));
    this.physics.add.overlap(this.player, g.hazards, () => this.hazardHit());
    this.physics.add.overlap(this.player, g.springs, (_p, object) => this.handleSpring(object as Spring));
    this.physics.add.overlap(this.player, g.npcs, (_p, object) => (object as Npc).talk(this.time.now));
    this.physics.add.overlap(this.player, g.props, (_p, object) => (object as unknown as Touchable).touch(this));
    this.physics.add.overlap(this.player, g.checkpoints, (_p, object) => this.handleCheckpoint(object as Checkpoint));

    if (this.level.goal) {
      this.physics.add.overlap(this.player, this.level.goal, () => {
        if (!this.level.goal?.sealed) this.completeLevel();
      });
    }
  }

  private bindKeys(): void {
    const kb = this.input.keyboard;
    kb?.on('keydown-ESC', () => this.pauseGame());
    kb?.on('keydown-P', () => this.pauseGame());
    kb?.on('keydown-R', () => {
      // Not while dying: the respawn transition owns what happens next.
      if (!this.finished && !this.dying) this.scene.restart({ levelId: this.levelDef.id });
    });
    kb?.on('keydown-ONE', () => this.drinkPotion('health'));
    kb?.on('keydown-TWO', () => this.drinkPotion('shield'));
    kb?.on('keydown-THREE', () => this.drinkPotion('ghost'));
    kb?.on('keydown-M', () => bus.emit('toast', { text: sfx.toggleMute() ? 'Sound off (M)' : 'Sound on (M)' }));
    kb?.on('keydown-BACKTICK', () => {
      if (!this.tuning) this.tuning = new TuningPanel(this);
      this.tuning.toggle();
    });
  }

  /* ------------------------------------------------------------ combat */

  private shoot(time: number): void {
    if (time < this.nextShotAt) return;
    this.nextShotAt = time + SHOOT_COOLDOWN_MS * this.effects.reloadMult;
    const dir = this.player.direction;
    new Bolt(this, this.player.x + dir * 22, this.player.y + 6, dir);
    this.player.playAction(PLAYER_ANIM.shoot, 180);
    sfx.play('shoot');
  }

  /** The grapple hook bit an enemy. */
  private hookHitsEnemy(enemy: Enemy, damage: number): void {
    if (!enemy.alive) return;
    const killed = enemy.hit(damage, this.player.x);
    this.burst(enemy.x, enemy.y, killed ? 0x9a6cff : 0xffe9a8, killed ? 10 : 6);
    this.flashFx(enemy.body.center.x, enemy.body.center.y, FX.sparkBig, 1.2);
    this.popNumber(enemy.x, enemy.body.top - 6, String(damage), killed ? '#ffd166' : '#ffffff');
    this.cameras.main.shake(60, 0.003);
    if (killed) this.flashFx(enemy.x, enemy.y, FX.poof, 1.6);
    sfx.play(killed ? 'kill' : 'hit');
    if (killed) this.onEnemyKilled(enemy);
  }

  private boltHitsEnemy(bolt: Bolt, enemy: Enemy): void {
    if (bolt.spent || !enemy.alive) return;
    bolt.consume();
    const damage = this.effects.boltDamage;
    const killed = enemy.hit(damage, bolt.x - bolt.dir * 20);
    this.burst(enemy.x, enemy.y, killed ? 0x9a6cff : 0xffffff, killed ? 10 : 4);
    this.flashFx(bolt.x, bolt.y, FX.sparkSmall, 1);
    this.popNumber(enemy.x, enemy.body.top - 6, String(damage), killed ? '#ffd166' : '#ffffff');
    if (killed) this.flashFx(enemy.x, enemy.y, FX.poof, 1.6);
    sfx.play(killed ? 'kill' : 'hit');
    if (killed) this.onEnemyKilled(enemy);
  }

  /** Score, and now and then a heart for the Nerd. Bosses never drop one. */
  private onEnemyKilled(enemy: Enemy): void {
    gameState.addScore(enemy.points);
    runLog.recordKill(enemy.label);
    if ((this.bosses as Enemy[]).includes(enemy) || Math.random() >= HEART_DROP_CHANCE) return;
    const x = enemy.x;
    const y = enemy.body.top;
    this.time.delayedCall(200, () => new Collectible(this, x, y, 'heart'));
  }

  private boltSpark(bolt: Bolt): void {
    if (bolt.spent) return;
    bolt.stick();
    this.burst(bolt.x, bolt.y, 0xffe9a8, 3);
  }

  private handleEnemy(enemy: Enemy): void {
    if (!enemy.alive || this.dying) return;

    const player = this.player;
    const stomping = player.body.velocity.y > 40 && player.body.bottom <= enemy.body.top + 14;

    if (stomping && enemy.stompable) {
      const killed = enemy.hit(STOMP_DAMAGE, player.x);
      player.bounce();
      this.burst(enemy.x, enemy.y, 0x9a6cff, killed ? 10 : 5);
      this.cameras.main.shake(70, 0.0035);
      this.flashFx(enemy.x, enemy.body.top, killed ? FX.poof : FX.sparkBig, killed ? 1.6 : 1.2);
      this.popNumber(enemy.x, enemy.body.top - 6, String(STOMP_DAMAGE), killed ? '#ffd166' : '#ffffff');
      sfx.play(killed ? 'kill' : 'stomp');
      if (killed) this.onEnemyKilled(enemy);
      return;
    }

    if (this.isPlayerHidden()) return;
    this.hurtPlayer(enemy.x, enemy.contactDamage, enemy.label);
  }

  /** Touching a citizen is harmless, but landing on one hurts them. */
  private handleCitizenTouch(citizen: Citizen): void {
    const player = this.player;
    const stomping = player.body.velocity.y > 80 && player.body.bottom <= citizen.body.top + 10;
    if (!stomping) return;
    player.bounce();
    this.harmCitizen(citizen);
  }

  private harmCitizen(citizen: Citizen): void {
    if (!citizen.hit()) return;
    gameState.killCitizen();
    sfx.play('scream');
    this.burst(citizen.x, citizen.y, 0xb0a0c0, 8);
    bus.emit('toast', {
      text:
        gameState.citizensKilled === 1
          ? 'That was an innocent townsperson. Pookie would not like that.'
          : `Innocents harmed here: ${gameState.citizensKilled}`,
    });
  }

  /** Damage from enemies and projectiles. Respects i-frames and the shield potion. */
  hurtPlayer(fromX: number, amount: number, source = 'a monster'): void {
    if (this.dying || this.finished) return;
    if (this.time.now < this.shieldUntil) return;
    if (!this.player.hurt(fromX, this.time.now)) return;
    runLog.recordHit(source);
    // A hit knocks the Nerd off the rope.
    if (this.grapple?.active) {
      this.grapple.release();
      this.player.body.setVelocity(this.player.x < fromX ? -180 : 180, -200);
    }
    this.burst(this.player.x, this.player.y, 0xff6b6b, 5);
    this.cameras.main.shake(90, 0.004);
    sfx.play('hurt');
    if (!gameState.damage(amount)) this.killPlayer();
  }

  /** Spikes and pits: lose a heart and go back to the last safe ground. */
  private hazardHit(): void {
    if (this.dying || this.finished) return;
    if (this.player.isInvulnerable(this.time.now) && this.player.y <= this.level.heightPx) return;
    this.cameras.main.shake(120, 0.006);
    sfx.play('hurt');
    this.burst(this.player.x, Math.min(this.player.y, this.level.heightPx), 0xff6b6b, 6);
    runLog.recordHit(this.hazardName(this.player.y > this.level.heightPx));
    if (!gameState.damage(1)) {
      this.killPlayer();
      return;
    }
    this.grapple?.release();
    this.player.placeAt(this.lastSafe.x, this.lastSafe.y);
    this.player.grantInvulnerability(900);
    this.cameras.main.flash(120, 255, 80, 80);
  }

  /**
   * Old Gus and Mog open with a jab at how the run has gone so far (template
   * lines at once, the AI's version if it lands before you talk to them),
   * then fall back to their authored lines.
   */
  private roastFromNpcs(def: LevelDef): void {
    const voices: Record<string, { who: Roaster; context: string }> = {
      'Old Gus': { who: 'gus', context: `Old Gus greets the Nerd at the start of ${def.name}.` },
      Mog: { who: 'mog', context: `Mog's market stall in ${def.name}; his shop opens after each stage.` },
    };
    for (const child of this.groups.npcs.getChildren()) {
      if (!(child instanceof Npc)) continue;
      const voice = voices[child.npcName];
      if (!voice) continue;
      const authored = [...child.dialogue];
      const jab = roast(voice.who, voice.context, 2);
      if (jab.lines.length > 0) child.setLines([...jab.lines, ...authored]);
      void jab.ai.then((lines) => {
        if (lines && child.active && !child.hasSpoken) child.setLines([...lines, ...authored]);
      });
    }
  }

  /** The stage's own theme (also what plays again after a boss falls). */
  playStageMusic(): void {
    const tracks: Record<string, TrackName> = {
      dungeon: 'dungeon',
      forest: 'forest',
      port: 'port',
      mountain: 'mountain',
      capitol: 'capitol',
    };
    music.play(tracks[this.levelDef.theme ?? ''] ?? 'dungeon');
  }

  /** How the run log names this stage's spikes and pits. */
  private hazardName(fell: boolean): string {
    const names: Record<string, [spike: string, pit: string]> = {
      dungeon: ['the dungeon spikes', 'a bottomless pit'],
      forest: ['the thorn brambles', 'the forest ravine'],
      port: ['the spikes', 'the sea'],
      mountain: ['the icicles', 'a crevasse'],
      capitol: ['the lava', 'a pit'],
    };
    const pair = names[this.levelDef.theme ?? ''] ?? ['the spikes', 'a pit'];
    return fell ? pair[1] : pair[0];
  }

  /** Remember where the Nerd last stood firmly, for hazard respawns. */
  private trackSafeGround(delta: number): void {
    const body = this.player.body;
    if (!body.blocked.down || this.player.isInvulnerable(this.time.now)) {
      this.groundedFor = 0;
      return;
    }
    this.groundedFor += delta;
    // Only trust ground we have stood on for a moment, with solid tiles under
    // both feet (not the lip of a pit or a moving platform).
    const below = body.bottom + 4;
    const firm = this.level.isSolidAt(body.left + 1, below) && this.level.isSolidAt(body.right - 1, below);
    if (this.groundedFor > 150 && firm) {
      this.lastSafe = { x: this.player.x, y: this.player.y - 2 };
    }
  }

  /* ------------------------------------------------------------- items */

  private handleCoin(coin: Coin): void {
    if (!coin.collect()) return;
    this.coinsPicked += 1;
    gameState.addCoin(this.effects.coinValue);
    sfx.play('coin');
    this.flashFx(coin.x, coin.y, FX.sparkSmall, 0.9);
    this.burst(coin.x, coin.y, 0xffd166, 6);
  }

  private handlePickup(pickup: Pickup): void {
    if (!pickup.collect()) return;
    gameState.addPotion(pickup.kind);
    sfx.play('potion');
    this.flashFx(pickup.x, pickup.y, FX.burst, 1.4);
    const names: Record<PotionKind, string> = {
      health: 'Health Potion (press 1)',
      shield: 'Invincibility Potion (press 2)',
      ghost: 'Invisibility Potion (press 3)',
    };
    bus.emit('toast', { text: `Got: ${names[pickup.kind]}` });
    this.burst(pickup.x, pickup.y, 0xffffff, 6);
  }

  private drinkPotion(kind: PotionKind): void {
    if (this.dying || this.finished || this.scene.isPaused()) return;
    if (kind === 'health' && gameState.hp >= gameState.maxHp) {
      bus.emit('toast', { text: 'Already at full health.' });
      return;
    }
    if (!gameState.usePotion(kind)) return;
    runLog.recordPotion();
    sfx.play('drink');
    const now = this.time.now;
    if (kind === 'health') {
      gameState.heal(HEAL_AMOUNT);
      this.burst(this.player.x, this.player.y, 0x7fff9a, 10);
      this.flashFx(this.player.x, this.player.y - 10, FX.heal, 1.8);
    } else if (kind === 'shield') {
      const shieldMs = POTION_MS.shield * this.effects.shieldMult;
      this.shieldUntil = now + shieldMs;
      bus.emit('effect:changed', { effect: 'shield', durationMs: shieldMs });
    } else {
      this.ghostUntil = now + POTION_MS.ghost;
      bus.emit('effect:changed', { effect: 'ghost', durationMs: POTION_MS.ghost });
    }
  }

  private updateEffects(time: number): void {
    const shield = time < this.shieldUntil;
    this.shieldAura?.setVisible(shield).setPosition(this.player.x, this.player.y + 8);
    if (shield) this.shieldAura?.setScale(1 + 0.05 * Math.sin(time / 90));
    this.player.ghostAlpha = time < this.ghostUntil ? 0.35 : 1;
  }

  private handleCheckpoint(checkpoint: Checkpoint): void {
    if (!checkpoint.activate()) return;
    this.respawnPoint = { x: checkpoint.x, y: checkpoint.y - 40 };
    gameState.heal(gameState.maxHp);
    sfx.play('checkpoint');
    bus.emit('toast', { text: 'Lantern lit: you will return here. Health restored.' });
    this.burst(checkpoint.x, checkpoint.y - 34, 0x7ff5e0, 12);
  }

  private handleSpring(spring: Spring): void {
    const player = this.player;
    // Only launch when not already travelling upward: avoids re-triggering.
    if (player.body.velocity.y < -50 || !spring.canTrigger()) return;
    spring.trigger();
    player.springBounce();
    sfx.play('spring');
    this.burst(spring.x, spring.y - 8, 0xff8ba5, 6);
  }

  /* ------------------------------------------------------------- state */

  private killPlayer(): void {
    if (this.dying || this.finished) return;
    this.dying = true;
    runLog.recordKnockout(this.levelDef.id);
    this.player.kill();
    this.cameras.main.shake(140, 0.009);
    sfx.play('death');
    if (!this.textures.exists(ART.gameOver)) {
      this.time.delayedCall(900, () => this.respawnPlayer());
      return;
    }
    // Out of hearts: a beat on the "knocked out" illustration, then back to the lantern.
    this.time.delayedCall(600, () => this.showKnockout());
    this.time.delayedCall(1700, () => this.respawnPlayer());
  }

  private showKnockout(): void {
    if (this.finished) return;
    const art = this.add.image(0, 0, ART.gameOver).setOrigin(0).setDisplaySize(GAME.WIDTH, GAME.HEIGHT);
    const label = this.add
      .text(GAME.WIDTH / 2, GAME.HEIGHT / 2 - 20, 'KNOCKED OUT', {
        fontFamily: GAME.FONT,
        fontSize: '48px',
        fontStyle: 'bold',
        color: '#ff8a8a',
        stroke: '#1a1020',
        strokeThickness: 8,
      })
      .setOrigin(0.5);
    const sub = this.add
      .text(GAME.WIDTH / 2, GAME.HEIGHT / 2 + 30, 'Back to the last lantern...', { fontFamily: GAME.FONT, fontSize: '18px', color: '#f4ecff' })
      .setOrigin(0.5);
    const parts = [art, label, sub];
    for (const part of parts) part.setScrollFactor(0).setDepth(DEPTH.overlay + 10).setAlpha(0);
    this.tweens.add({ targets: parts, alpha: 1, duration: 220 });
    this.time.delayedCall(1100, () =>
      this.tweens.add({ targets: parts, alpha: 0, duration: 300, onComplete: () => parts.forEach((x) => x.destroy()) }),
    );
  }

  private respawnPlayer(): void {
    if (this.finished) return;
    this.cameras.main.fadeIn(300, 0, 0, 0);
    this.player.revive(this.respawnPoint.x, this.respawnPoint.y);
    this.lastSafe = { ...this.respawnPoint };
    this.shieldUntil = 0;
    this.ghostUntil = 0;
    gameState.respawn();
    input.clearTransient();
    this.dying = false;
  }

  completeLevel(): void {
    if (this.finished || this.dying) return;
    this.finished = true;

    this.player.body.setVelocity(0, 0);
    this.player.body.enable = false;

    save.recordBest(this.levelDef.id, {
      coins: gameState.levelCoins,
      score: gameState.levelScore,
    });
    save.recordKarma(this.levelDef.id, gameState.citizensKilled);
    const objects = this.levelDef.objects ?? [];
    const props = this.groups.props.getChildren();
    runLog.completeLevel(this.levelDef.id, this.levelDef.name, {
      coinsGot: this.coinsPicked,
      coinsTotal: objects.filter((o) => o.type === 'coin').length,
      secretFound: gameState.secrets > 0,
      secretKind: objects.find((o) => o.type === 'secret')?.kind as string | undefined,
      chestsMissed: props.filter((p) => p instanceof Chest && !p.isOpen).length,
      potionsMissed: this.groups.pickups.countActive(),
      citizensHarmed: gameState.citizensKilled,
      timeSec: Math.round((this.time.now - this.startedAt) / 1000),
    });
    save.addGold(gameState.levelCoins);

    const next = nextLevel(this.levelDef.id);
    if (next) save.unlock(next.id);

    bus.emit('level:complete', {
      levelId: this.levelDef.id,
      coins: gameState.levelCoins,
      score: gameState.levelScore,
    });

    this.burst(this.player.x, this.player.y - 24, 0x7ef2d0, 18);
    sfx.play('clear');
    this.cameras.main.flash(180, 255, 255, 255);

    this.time.delayedCall(550, () => this.finishRun());
  }

  private finishRun(): void {
    const result: RunResult = {
      levelId: this.levelDef.id,
      coins: gameState.levelCoins,
      score: gameState.levelScore,
      runScore: gameState.score,
      deaths: gameState.deaths,
      citizensKilled: gameState.citizensKilled,
      timeSec: Math.round((this.time.now - this.startedAt) / 1000),
      secrets: gameState.secrets,
      secretsTotal: (this.levelDef.objects ?? []).filter((o) => o.type === 'secret').length,
    };

    this.scene.stop(SCENES.HUD);
    this.scene.start(this.finale ? SCENES.ENDING : SCENES.RESULT, result);
  }

  /**
   * The Nerd crossed into a boss arena: raise a wall one tile behind the
   * arena's left edge so there is no running away.
   */
  sealArena(tileX: number): void {
    const size = this.level.tileSize;
    const x = (tileX - 1) * size;
    const rows = this.levelDef.map.length;
    const height = rows * size;
    const wall = this.add.rectangle(x + size / 2, height / 2, size, height, 0x000000, 0);
    this.physics.add.existing(wall, true);
    this.level.solids.add(wall);
    const bars = this.add.graphics().setDepth(DEPTH.items);
    for (let row = 0; row < rows; row++) {
      if (this.level.isSolidAt(x + size / 2, row * size + size / 2)) continue;
      bars.fillStyle(0x2a2230, 0.85).fillRect(x, row * size, size, size);
      bars.fillStyle(0x8a7a94, 1).fillRect(x + 6, row * size, 4, size).fillRect(x + 22, row * size, 4, size);
    }
    bars.setAlpha(0);
    this.tweens.add({ targets: bars, alpha: 1, duration: 300 });
    sfx.play('gate');
    // Shove the player off the wall if they stood on its column.
    if (this.player.x < x + size + 12) this.player.x = x + size + 14;
    // A fall during the fight must not respawn outside the sealed wall.
    this.respawnPoint = { x: x + size * 2.5, y: this.player.y };
    this.lastSafe = { ...this.respawnPoint };
  }

  /** A general falls: learn their technique and open the way out. */
  onBossDefeated(ability: string): void {
    save.unlockAbility(ability);
    sfx.play('boom');
    this.showRelic(ability === 'doublejump' ? ITEM.relicFeather : ITEM.relicHook);
    this.level.goal?.unseal();
    const names: Record<string, string> = {
      grapple: 'GRAPPLE HOOK learned! K throws it: zip to glowing rings, or bite enemies. Space jumps off a ring.',
      doublejump: 'DOUBLE JUMP learned! Jump again in mid-air.',
    };
    bus.emit('toast', { text: names[ability] ?? 'The way is open.' });
    bus.emit('boss:changed', { name: '', hp: 0, maxHp: 0 });
  }

  /** Open every gate wired to this id (levers and pressure plates call this). */
  openGates(id: string): void {
    let opened = false;
    for (const child of this.groups.blockers.getChildren()) {
      if (child instanceof Gate && child.gateId === id && !child.isOpen) {
        child.open();
        opened = true;
        this.cameras.main.shake(120, 0.003);
      }
    }
    if (opened) bus.emit('toast', { text: 'Somewhere, a gate creaks open.' });
  }

  /** Artifacts bought since the last stage show their true nature now. */
  private revealArtifacts(): void {
    const fresh = save.revealArtifacts();
    fresh.forEach((artifact, i) => {
      const def = artifactDef(artifact.id);
      if (!def) return;
      if (artifact.cursed) runLog.recordCurse();
      this.time.delayedCall(900 + i * 2200, () => {
        bus.emit('toast', {
          text: artifact.cursed ? `Your ${def.name} was CURSED! ${def.curse}.` : `Your ${def.name} is genuine: ${def.blessing}.`,
        });
        sfx.play(artifact.cursed ? 'roar' : 'potion');
        this.flashFx(this.player.x, this.player.y - 30, artifact.cursed ? FX.poof : FX.burst, 2);
      });
    });
  }

  /** Little damage number that floats up from a hit. */
  popNumber(x: number, y: number, text: string, color = '#ffffff'): void {
    const label = this.add
      .text(x, y, text, { fontFamily: GAME.FONT, fontSize: '16px', fontStyle: 'bold', color, stroke: '#1a1020', strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(DEPTH.effects + 2);
    this.tweens.add({ targets: label, y: y - 26, alpha: 0, duration: 520, ease: 'Quad.easeOut', onComplete: () => label.destroy() });
  }

  /** Dust at the Nerd's feet when he jumps off the ground or lands hard. */
  private footDust(): void {
    const body = this.player.body;
    const grounded = body.blocked.down;
    const feet = body.bottom - 6;
    if (this.wasGrounded && !grounded && body.velocity.y < -200 && !this.player.swinging) {
      this.flashFx(this.player.x, feet, FX.dustSmall, 0.9);
    } else if (!this.wasGrounded && grounded && this.lastFallSpeed > 380) {
      sfx.play('land');
      this.flashFx(this.player.x, feet, FX.dustBig, Math.min(1.5, this.lastFallSpeed / 500));
    }
    this.wasGrounded = grounded;
    this.lastFallSpeed = Math.max(0, body.velocity.y);
  }

  /** A one-shot effect frame from the FX sheet that pops and fades. */
  flashFx(x: number, y: number, frame: number, scale = 1): void {
    if (!this.textures.exists(ART.fx)) return;
    const fx = this.add.image(x, y, ART.fx, frame).setDepth(DEPTH.effects).setScale(scale * 0.6);
    this.tweens.add({ targets: fx, scale, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => fx.destroy() });
  }

  /** The relic a general drops: rises over the Nerd in a golden burst. */
  private showRelic(itemFrame: number): void {
    sfx.play('relic');
    if (!this.textures.exists(ART.items)) return;
    const x = this.player.x;
    const y = this.player.y - 70;
    const rays = this.textures.exists(ART.fx) ? this.add.image(x, y, ART.fx, FX.burst).setScale(3).setDepth(DEPTH.effects) : undefined;
    const relic = this.add.image(x, y + 30, ART.items, itemFrame).setScale(0.5).setDepth(DEPTH.effects + 1);
    this.tweens.add({ targets: relic, y, scale: 2, duration: 500, ease: 'Back.easeOut' });
    if (rays) this.tweens.add({ targets: rays, angle: 90, duration: 2200 });
    this.time.delayedCall(2200, () => {
      this.tweens.add({ targets: [relic, rays].filter(Boolean), alpha: 0, duration: 400, onComplete: () => { relic.destroy(); rays?.destroy(); } });
    });
  }

  /** Chad is beaten: the cage opens and the exit leads to the ending. */
  onFinalBossDefeated(): void {
    this.finale = true;
    sfx.play('boom');
    this.level.goal?.unseal();
    this.events.emit('finale');
    bus.emit('toast', { text: 'Chad is beaten! Free Pookie!' });
    bus.emit('boss:changed', { name: '', hp: 0, maxHp: 0 });
  }

  /** Pause entry point shared by the keyboard and the HUD pause button. */
  pauseGame(): void {
    if (this.finished || this.dying) return;
    this.scene.pause();
    this.scene.launch(SCENES.PAUSE, { levelId: this.levelDef.id });
  }

  /* -------------------------------------------------------- platform ride */

  /**
   * Carry whoever stands on a moving platform by its per-frame motion.
   *
   * We cannot use `platform.body.deltaX()` here: Arcade resets its delta after
   * the physics step, so by the time the scene's `update` runs it is always 0.
   * Instead we remember where each platform was last frame and move the rider
   * by the difference.
   */
  private carryRiders(): void {
    const body = this.player.body;
    const seen = new Set<MovingPlatform>();

    for (const child of this.groups.platforms.getChildren()) {
      const platform = child as MovingPlatform;
      const platformBody = platform.body;
      if (!platformBody || !platformBody.enable) continue;

      seen.add(platform);
      const prev = this.platformPrev.get(platform);
      const dx = prev ? platform.x - prev.x : 0;
      const dy = prev ? platform.y - prev.y : 0;
      this.platformPrev.set(platform, { x: platform.x, y: platform.y });
      if (dx === 0 && dy === 0) continue;

      if (!body.blocked.down) continue;
      if (Math.abs(body.bottom - platformBody.top) > 8) continue;
      if (body.right <= platformBody.left || body.left >= platformBody.right) continue;

      this.player.x += dx;
      this.player.y += dy;
    }

    for (const platform of this.platformPrev.keys()) {
      if (!seen.has(platform)) this.platformPrev.delete(platform);
    }
  }

  /* ------------------------------------------------------------ effects */

  burst(x: number, y: number, tint: number, quantity: number): void {
    const emitter = this.add.particles(x, y, TEX.particle, {
      speed: { min: 60, max: 190 },
      angle: { min: 200, max: 340 },
      lifespan: 420,
      gravityY: 520,
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      tint,
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(quantity);
    this.time.delayedCall(700, () => emitter.destroy());
  }
}
