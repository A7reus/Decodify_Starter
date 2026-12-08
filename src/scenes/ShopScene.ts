import Phaser from 'phaser';
import { roast } from '@/ai/roast';
import { GAME, SCENES } from '@/config/game';
import { ART, ITEM } from '@/content/art';
import { ARTIFACTS, ARTIFACT_FRAME, CLEANSE_PRICE, type ArtifactDef } from '@/content/artifacts';
import { save } from '@/systems/SaveManager';
import { runLog } from '@/systems/RunLog';
import { sfx } from '@/systems/Sfx';
import type { RunResult } from '@/types';
import { music } from '@/systems/Music';

export interface ShopData {
  /** Where ESC goes back to: the stage-clear screen (with its result) or stage select. */
  result?: RunResult;
}

const QUIPS = {
  hello: ['Mog has wares. Mog has VERY fair prices.', 'Shiny things! Some even work.', 'No refunds. Mog cannot read the word "refund".'],
  bought: ['Pleasure doing business!', 'Excellent choice. Probably.', 'Mog is sure that one is fine. Fairly sure.'],
  poor: ['Mog does not do credit.', 'Come back with more shinies.'],
  cleansed: ['Curse gone! Artifact also gone. Curses are greedy.'],
  owned: ['You already have one of those.'],
};

const pickQuip = (list: string[]) => list[Math.floor(Math.random() * list.length)] ?? '';

const ROW_H = 54;
const LIST_X = 40;
const LIST_Y = 112;

/**
 * Mog's Curios: spend gold on artifacts. Any of them may be secretly cursed;
 * you only find out when the next stage starts. Mog will lift a revealed
 * curse for a fee (the artifact goes with it).
 */
export class ShopScene extends Phaser.Scene {
  private data_: ShopData = {};
  private index = 0;
  private rows: Phaser.GameObjects.Container[] = [];
  private gold!: Phaser.GameObjects.Text;
  private detail!: Phaser.GameObjects.Text;
  private quip!: Phaser.GameObjects.Text;
  /** Mog's roast of the player's run, shown line by line until the player starts shopping. */
  private roastTimer?: Phaser.Time.TimerEvent;
  private shopping = false;
  private visit = 0;
  private cursor!: Phaser.GameObjects.Rectangle;

  constructor() {
    super(SCENES.SHOP);
  }

  create(data: ShopData): void {
    music.play('shop');
    this.data_ = data ?? {};
    this.index = 0;
    this.rows = [];

    if (this.textures.exists(ART.shopBg)) {
      this.add.image(0, 0, ART.shopBg).setOrigin(0).setDisplaySize(GAME.WIDTH, GAME.HEIGHT);
    } else {
      this.cameras.main.setBackgroundColor(0x1a1020);
    }
    this.add.rectangle(20, 20, 470, GAME.HEIGHT - 40, 0x120a16, 0.88).setOrigin(0).setStrokeStyle(2, 0xe8b04a);

    this.add.text(LIST_X, 34, "MOG'S CURIOS", {
      fontFamily: GAME.FONT,
      fontSize: '28px',
      fontStyle: 'bold',
      color: '#ffe9a8',
      stroke: '#1a1020',
      strokeThickness: 6,
    });
    if (this.textures.exists(ART.items)) this.add.image(LIST_X + 10, 86, ART.items, ITEM.coin).setScale(0.6);
    this.gold = this.add.text(LIST_X + 26, 86, '', { fontFamily: GAME.FONT, fontSize: '17px', color: '#ffd166' }).setOrigin(0, 0.5);

    this.cursor = this.add.rectangle(LIST_X - 8, LIST_Y, 446, ROW_H - 4, 0xe8b04a, 0.18).setOrigin(0).setStrokeStyle(2, 0xe8b04a);
    ARTIFACTS.forEach((artifact, i) => this.rows.push(this.makeRow(artifact, i)));

    this.detail = this.add.text(LIST_X, LIST_Y + ARTIFACTS.length * ROW_H + 6, '', {
      fontFamily: GAME.FONT,
      fontSize: '14px',
      color: '#eadcf5',
      wordWrap: { width: 430 },
      lineSpacing: 3,
    });
    this.add
      .text(LIST_X, GAME.HEIGHT - 34, '↑ ↓ choose    ENTER buy    ESC leave', { fontFamily: GAME.MONO, fontSize: '12px', color: '#c9b8d8' });

    // Mog's speech bubble, up near Mog on the right of the illustration.
    this.add.rectangle(560, 40, 370, 70, 0x120a16, 0.85).setOrigin(0).setStrokeStyle(2, 0x8a7a94);
    this.quip = this.add.text(574, 50, '', { fontFamily: GAME.FONT, fontSize: '15px', color: '#f4ecff', wordWrap: { width: 344 } });
    this.say(pickQuip(QUIPS.hello));
    this.startRoast();

    const kb = this.input.keyboard;
    kb?.on('keydown-UP', () => this.move(-1));
    kb?.on('keydown-W', () => this.move(-1));
    kb?.on('keydown-DOWN', () => this.move(1));
    kb?.on('keydown-S', () => this.move(1));
    kb?.on('keydown-ENTER', () => this.buy());
    kb?.on('keydown-SPACE', () => this.buy());
    kb?.on('keydown-ESC', () => this.leave());

    this.refresh();
  }

  private makeRow(artifact: ArtifactDef, i: number): Phaser.GameObjects.Container {
    const y = LIST_Y + i * ROW_H + ROW_H / 2 - 2;
    const row = this.add.container(0, 0);
    if (this.textures.exists(ART.artifacts)) {
      row.add(this.add.image(LIST_X + 18, y, ART.artifacts, artifact.frame));
      row.add(this.add.image(LIST_X + 18, y, ART.artifacts, ARTIFACT_FRAME.curse).setName('aura').setVisible(false));
    }
    row.add(this.add.text(LIST_X + 48, y - 10, artifact.name, { fontFamily: GAME.FONT, fontSize: '17px', color: '#f4ecff' }).setOrigin(0, 0.5));
    row.add(this.add.text(LIST_X + 48, y + 11, '', { fontFamily: GAME.FONT, fontSize: '12px', color: '#b8a8c8' }).setOrigin(0, 0.5).setName('status'));
    row.add(this.add.text(LIST_X + 420, y, '', { fontFamily: GAME.FONT, fontSize: '16px', color: '#ffd166' }).setOrigin(1, 0.5).setName('price'));
    const hit = this.add.rectangle(LIST_X - 8, y - ROW_H / 2 + 2, 446, ROW_H - 4, 0, 0).setOrigin(0).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => {
      if (this.index === i) this.buy();
      else {
        this.index = i;
        this.refresh();
      }
    });
    row.add(hit);
    return row;
  }

  private status(artifact: ArtifactDef): { text: string; price: string; aura: boolean } {
    const owned = save.artifacts.find((a) => a.id === artifact.id);
    if (!owned) return { text: artifact.blessing, price: `${artifact.price}g`, aura: false };
    if (!owned.revealed) return { text: 'Owned. Its true nature shows next stage...', price: '', aura: false };
    if (owned.cursed) return { text: `CURSED: ${artifact.curse}`, price: `lift ${CLEANSE_PRICE}g`, aura: true };
    return { text: `Owned: ${artifact.blessing}`, price: '', aura: false };
  }

  private refresh(): void {
    this.gold.setText(`${save.wallet} gold`);
    ARTIFACTS.forEach((artifact, i) => {
      const row = this.rows[i];
      if (!row) return;
      const s = this.status(artifact);
      (row.getByName('status') as Phaser.GameObjects.Text).setText(s.text).setColor(s.aura ? '#ff8a8a' : '#b8a8c8');
      (row.getByName('price') as Phaser.GameObjects.Text).setText(s.price);
      (row.getByName('aura') as Phaser.GameObjects.Image | null)?.setVisible(s.aura);
    });
    this.cursor.setY(LIST_Y + this.index * ROW_H);
    const current = ARTIFACTS[this.index];
    if (current) {
      const risk = current.curseChance >= 0.5 ? 'Mog has no idea what this does. Half the time it is wonderful.' : 'Mog swears it is not cursed. Mog swears a lot.';
      this.detail.setText(`${current.name}: ${current.blessing}.\n${risk}`);
    }
  }

  private move(step: number): void {
    this.index = (this.index + step + ARTIFACTS.length) % ARTIFACTS.length;
    sfx.play('block');
    this.refresh();
  }

  private buy(): void {
    // Any business at the counter interrupts Mog's roast.
    this.shopping = true;
    this.roastTimer?.remove();
    const artifact = ARTIFACTS[this.index];
    if (!artifact) return;
    const owned = save.artifacts.find((a) => a.id === artifact.id);
    if (owned) {
      if (owned.revealed && owned.cursed) {
        if (!save.spendGold(CLEANSE_PRICE)) return this.say(pickQuip(QUIPS.poor));
        save.removeArtifact(artifact.id);
        sfx.play('spend');
        this.say(pickQuip(QUIPS.cleansed));
      } else {
        this.say(pickQuip(QUIPS.owned));
      }
      this.refresh();
      return;
    }
    if (!save.spendGold(artifact.price)) {
      sfx.play('hurt');
      this.say(pickQuip(QUIPS.poor));
      return;
    }
    save.addArtifact({ id: artifact.id, cursed: Math.random() < artifact.curseChance, revealed: false });
    runLog.recordPurchase(artifact.name);
    sfx.play('spend');
    this.say(pickQuip(QUIPS.bought));
    const row = this.rows[this.index];
    if (row) this.tweens.add({ targets: row, x: 6, duration: 70, yoyo: true });
    this.refresh();
  }

  private say(text: string): void {
    this.quip.setText(`Mog: ${text}`);
  }

  /**
   * Mog teases the player about the run so far: template lines at once, the
   * AI's version if it arrives while the player is still just browsing.
   */
  private startRoast(): void {
    this.shopping = false;
    const visit = ++this.visit;
    const mog = roast('mog', "Mog's curio shop, where the Nerd spends his coins between stages.", 2);
    // Mog's greeting stays up for a moment. By then the model has usually
    // answered; if not, Mog uses his own words and the AI lines follow later.
    let greeted = false;
    let aiLines: string[] | null = null;
    this.time.delayedCall(1800, () => {
      greeted = true;
      this.playRoast(aiLines ?? mog.lines, visit);
    });
    void mog.ai.then((lines) => {
      if (!lines || visit !== this.visit || !this.sys.isActive()) return;
      aiLines = lines;
      if (greeted) this.playRoast(lines, visit);
    });
  }

  private playRoast(lines: string[], visit: number): void {
    if (lines.length === 0 || this.shopping || visit !== this.visit) return;
    this.roastTimer?.remove();
    let i = 0;
    const next = () => {
      if (this.shopping || visit !== this.visit) return;
      this.say(lines[i] ?? '');
      i += 1;
      if (i < lines.length) this.roastTimer = this.time.delayedCall(4500, next);
    };
    next();
  }

  private leave(): void {
    if (this.data_.result) this.scene.start(SCENES.RESULT, this.data_.result);
    else this.scene.start(SCENES.LEVEL_SELECT);
  }
}

