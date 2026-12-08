import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { bus } from '@/core/EventBus';
import { PH } from '@/core/placeholders';
import { ART, ITEM, UI } from '@/content/art';
import { pickLook } from '@/content/look';
import { potionLook } from '@/entities/Pickup';
import { getLevel } from '@/levels/worlds';
import type { GameScene } from '@/scenes/GameScene';
import { POTION_KINDS, gameState, type PotionKind } from '@/systems/GameState';
import { TouchControls } from '@/ui/TouchControls';

const BAR_H = 52;
const SLOT = 40;

interface PotionSlot {
  frame: Phaser.GameObjects.Rectangle;
  icon: Phaser.GameObjects.Image;
  count: Phaser.GameObjects.Text;
  timer: Phaser.GameObjects.Rectangle;
}

/**
 * Heads-up display, running as a parallel scene above the game.
 *
 * It listens to the event bus rather than reaching into GameScene. That keeps
 * the HUD replaceable: delete this file and the game still runs.
 */
export class HudScene extends Phaser.Scene {
  private hearts: Phaser.GameObjects.Image[] = [];
  private coinsText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private slots = new Map<PotionKind, PotionSlot>();
  private toast!: Phaser.GameObjects.Text;
  private touch?: TouchControls;
  private unsubscribers: Array<() => void> = [];
  private levelId = '';
  private toastTimer?: Phaser.Time.TimerEvent;
  private boss?: { bar: Phaser.GameObjects.Rectangle; name: Phaser.GameObjects.Text; frame: Phaser.GameObjects.Container; width: number };
  /** Heart frames: full and empty (drawn UI sheet or placeholder). */
  private heartFrames = { full: 0, empty: 1 };

  constructor() {
    super(SCENES.HUD);
  }

  create(data: { levelId?: string }): void {
    this.levelId = data.levelId ?? gameState.currentLevelId;
    const level = getLevel(this.levelId);
    this.hearts = [];
    this.slots.clear();
    this.boss = undefined;

    this.add
      .rectangle(0, 0, GAME.WIDTH, BAR_H, 0x120a16, 0.82)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud - 1);
    this.add.rectangle(0, BAR_H, GAME.WIDTH, 2, 0xe8b04a, 0.5).setOrigin(0).setDepth(DEPTH.hud - 1);

    const heart = pickLook(this, ART.ui, UI.heart, PH.heart, 0);
    this.heartFrames = heart.art ? { full: UI.heart, empty: UI.heartEmpty } : { full: 0, empty: 1 };
    for (let i = 0; i < gameState.maxHp; i++) {
      this.hearts.push(
        this.add
          .image(24 + i * 24, 17, heart.key, heart.frame)
          .setScale(heart.art ? 0.7 : 1.25)
          .setDepth(DEPTH.hud),
      );
    }
    this.hearts.forEach((h) => h.setData('base', h.scale));

    const coin = pickLook(this, ART.items, ITEM.coin, PH.coin);
    this.add.image(26, 39, coin.key, coin.frame).setScale(coin.art ? 0.55 : 1).setDepth(DEPTH.hud);
    this.coinsText = this.add
      .text(40, 39, '', { fontFamily: GAME.FONT, fontSize: '15px', color: '#ffe9a8' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);
    this.scoreText = this.add
      .text(100, 39, '', { fontFamily: GAME.MONO, fontSize: '13px', color: '#c9b8d8' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.add
      .text(GAME.WIDTH / 2, BAR_H / 2, level?.name ?? '', {
        fontFamily: GAME.FONT,
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#1a1020',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud);

    POTION_KINDS.forEach((kind, i) => this.createSlot(kind, GAME.WIDTH - 200 + i * (SLOT + 8), i + 1));

    this.add
      .text(GAME.WIDTH - 26, BAR_H / 2, '❚❚', { fontFamily: GAME.MONO, fontSize: '18px', color: '#ffffff' })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.pauseGame());

    this.toast = this.add
      .text(GAME.WIDTH / 2, 96, '', {
        fontFamily: GAME.FONT,
        fontSize: '17px',
        color: '#ffffff',
        backgroundColor: '#120a16e6',
        padding: { x: 16, y: 10 },
        align: 'center',
        wordWrap: { width: 640 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setAlpha(0);

    this.refreshStats();

    this.unsubscribers.push(
      bus.on('coins:changed', () => this.refreshStats()),
      bus.on('score:changed', () => this.refreshStats()),
      bus.on('hp:changed', ({ hp }) => this.refreshHearts(hp)),
      bus.on('potions:changed', () => this.refreshPotions()),
      bus.on('effect:changed', ({ effect, durationMs }) => this.startTimer(effect, durationMs)),
      bus.on('boss:changed', ({ name, hp, maxHp }) => this.showBoss(name, hp, maxHp)),
      bus.on('toast', ({ text }) => this.showToast(text)),
      bus.on('boss:taunt', (taunt) => this.showTaunt(taunt.speaker, taunt.portrait, taunt.lines, taunt.msPerLine)),
    );

    if (level?.hint) {
      this.time.delayedCall(400, () => this.showToast(level.hint ?? ''));
    }

    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      this.touch = new TouchControls(this);
    }

    this.events.once('shutdown', () => {
      this.unsubscribers.forEach((off) => off());
      this.unsubscribers = [];
      this.touch?.destroy();
      this.touch = undefined;
    });
  }

  private createSlot(kind: PotionKind, x: number, key: number): void {
    const y = BAR_H / 2;
    const frame = this.add
      .rectangle(x, y, SLOT, SLOT, 0x2a1838, 1)
      .setStrokeStyle(2, 0xe8b04a, 0.7)
      .setDepth(DEPTH.hud);
    if (this.textures.exists(ART.ui)) {
      // Drawn slot frame on top of the plain one.
      frame.setFillStyle(0x2a1838, 0).setStrokeStyle(0);
      this.add.image(x, y, ART.ui, UI.slot).setDisplaySize(SLOT + 4, SLOT + 4).setDepth(DEPTH.hud);
    }
    const look = potionLook(this, kind);
    const icon = this.add
      .image(x, y - 1, look.key, look.frame)
      .setScale(look.art ? 0.9 : 1)
      .setDepth(DEPTH.hud);
    this.add
      .text(x - SLOT / 2 + 3, y - SLOT / 2 + 1, String(key), { fontFamily: GAME.MONO, fontSize: '10px', color: '#c9b8d8' })
      .setDepth(DEPTH.hud);
    const count = this.add
      .text(x + SLOT / 2 - 3, y + SLOT / 2 - 2, '', {
        fontFamily: GAME.FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#1a1020',
        strokeThickness: 3,
      })
      .setOrigin(1, 1)
      .setDepth(DEPTH.hud);
    const timer = this.add
      .rectangle(x - SLOT / 2, y + SLOT / 2 + 3, SLOT, 3, 0x7ff5e0)
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud)
      .setVisible(false);
    this.slots.set(kind, { frame, icon, count, timer });
  }

  private refreshStats(): void {
    this.coinsText.setText(`${gameState.levelCoins}`);
    this.scoreText.setText(`SCORE ${gameState.score}`);
    this.refreshHearts(gameState.hp);
    this.refreshPotions();
  }

  private refreshHearts(hp: number): void {
    this.hearts.forEach((heart, i) => {
      const full = i < hp;
      const wasFull = heart.frame.name === String(this.heartFrames.full);
      heart.setFrame(full ? this.heartFrames.full : this.heartFrames.empty);
      if (wasFull && !full) {
        const base = (heart.getData('base') as number) ?? 1;
        this.tweens.add({ targets: heart, scale: base * 1.45, duration: 90, yoyo: true });
      }
    });
  }

  private refreshPotions(): void {
    for (const [kind, slot] of this.slots) {
      const n = gameState.potions[kind];
      slot.count.setText(n > 0 ? `${n}` : '');
      slot.icon.setAlpha(n > 0 ? 1 : 0.25);
    }
  }

  private startTimer(effect: 'shield' | 'ghost', durationMs: number): void {
    const slot = this.slots.get(effect);
    if (!slot) return;
    this.tweens.killTweensOf(slot.timer);
    slot.timer.setVisible(durationMs > 0).setScale(1, 1);
    if (durationMs <= 0) return;
    this.tweens.add({
      targets: slot.timer,
      scaleX: 0,
      duration: durationMs,
      onComplete: () => slot.timer.setVisible(false),
    });
  }

  private showBoss(name: string, hp: number, maxHp: number): void {
    // maxHp 0 means the fight is over: hide the bar.
    if (maxHp <= 0) {
      if (this.boss) for (const part of [this.boss.bar, this.boss.name, this.boss.frame]) part.setVisible(false);
      return;
    }
    if (!this.boss) {
      const width = 420;
      const y = GAME.HEIGHT - 28;
      const frame = this.add.container(0, 0).setDepth(DEPTH.hud);
      frame.add(this.add.rectangle(GAME.WIDTH / 2, y, width + 8, 18, 0x120a16, 0.9).setStrokeStyle(2, 0xe8b04a));
      if (this.textures.exists(ART.ui)) {
        // Ornate horned end caps from the UI sheet.
        frame.add(this.add.image(GAME.WIDTH / 2 - width / 2 - 14, y, ART.ui, UI.barLeft).setScale(1.2));
        frame.add(this.add.image(GAME.WIDTH / 2 + width / 2 + 14, y, ART.ui, UI.barRight).setScale(1.2));
      }
      const bar = this.add
        .rectangle(GAME.WIDTH / 2 - width / 2, y, width, 10, 0xd8303f)
        .setOrigin(0, 0.5)
        .setDepth(DEPTH.hud + 1);
      const label = this.add
        .text(GAME.WIDTH / 2, y - 20, name, {
          fontFamily: GAME.FONT,
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#ffd2d2',
          stroke: '#1a1020',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.hud);
      this.boss = { bar, name: label, frame, width };
    }
    for (const part of [this.boss.bar, this.boss.name, this.boss.frame]) part.setVisible(true);
    this.boss.name.setText(name);
    this.tweens.add({ targets: this.boss.bar, scaleX: Math.max(0, hp / maxHp), duration: 160 });
  }

  /** A boss's pre-fight speech: portrait, name, and the lines typed out one by one. */
  private showTaunt(speaker: string, portrait: number, lines: string[], msPerLine: number): void {
    if (lines.length === 0) return;
    const w = 720;
    const h = 104;
    const x = (GAME.WIDTH - w) / 2;
    // Up top, under the HUD bar, so it never hides the fight.
    const y = BAR_H + 66;
    const parts: Array<Phaser.GameObjects.Rectangle | Phaser.GameObjects.Image | Phaser.GameObjects.Text> = [];
    const panel = this.add.rectangle(x, y, w, h, 0x120a16, 0.92).setOrigin(0).setStrokeStyle(2, 0xc0392b);
    parts.push(panel);
    let textX = x + 18;
    if (this.textures.exists(ART.portraits)) {
      parts.push(this.add.image(x + 14, y + 12, ART.portraits, portrait).setOrigin(0).setDisplaySize(80, 80));
      textX = x + 110;
    }
    const name = this.add.text(textX, y + 12, speaker.toUpperCase(), {
      fontFamily: GAME.FONT,
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#ff8a8a',
    });
    const body = this.add.text(textX, y + 36, '', {
      fontFamily: GAME.FONT,
      fontSize: '17px',
      color: '#f4ecff',
      wordWrap: { width: x + w - textX - 18 },
      lineSpacing: 2,
    });
    parts.push(name, body);
    for (const part of parts) part.setDepth(DEPTH.hud + 5).setAlpha(0);
    this.tweens.add({ targets: parts, alpha: 1, duration: 200 });

    lines.forEach((line, i) => {
      this.time.delayedCall(i * msPerLine, () => {
        if (!body.active) return;
        // Typewriter: reveal the line a few characters at a time.
        let shown = 0;
        body.setText('');
        this.time.addEvent({
          delay: 22,
          repeat: line.length - 1,
          callback: () => body.active && body.setText(line.slice(0, ++shown)),
        });
      });
    });
    this.time.delayedCall(lines.length * msPerLine, () =>
      this.tweens.add({ targets: parts, alpha: 0, duration: 300, onComplete: () => parts.forEach((part) => part.destroy()) }),
    );
  }

  private showToast(text: string): void {
    this.tweens.killTweensOf(this.toast);
    // Cancel the previous toast's fade-out so it cannot cut this one short.
    this.toastTimer?.remove(false);
    this.toastTimer = undefined;
    if (!text) {
      this.toast.setAlpha(0);
      return;
    }
    this.toast.setText(text).setAlpha(0);

    this.tweens.add({
      targets: this.toast,
      alpha: 1,
      duration: 180,
      onComplete: () => {
        this.toastTimer = this.time.delayedCall(4200, () => {
          this.tweens.add({ targets: this.toast, alpha: 0, duration: 400 });
        });
      },
    });
  }

  private pauseGame(): void {
    if (this.scene.isPaused(SCENES.GAME)) return;
    // Go through the game scene so its finished/dying guards apply.
    (this.scene.get(SCENES.GAME) as GameScene).pauseGame();
  }
}
