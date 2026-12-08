import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { bus } from '@/core/EventBus';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { save } from '@/systems/SaveManager';
import { Button } from '@/ui/Button';
import type { RunResult } from '@/types';

/** Formats seconds as m:ss. */
export function formatTime(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** End-of-level screen. */
export class ResultScene extends Phaser.Scene {
  private result!: RunResult;

  constructor() {
    super(SCENES.RESULT);
  }

  create(data: RunResult): void {
    this.result = data;
    const level = getLevel(data.levelId);
    const next = nextLevel(data.levelId);
    const best = save.bestFor(data.levelId);

    this.add
      .rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, 0x120a16, 0.95)
      .setOrigin(0)
      .setDepth(DEPTH.background);

    this.add
      .text(GAME.WIDTH / 2, 92, 'STAGE CLEAR', {
        fontFamily: GAME.FONT,
        fontSize: '54px',
        fontStyle: 'bold',
        color: '#ffe9a8',
        stroke: '#1a1020',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.add
      .text(GAME.WIDTH / 2, 146, level?.name ?? data.levelId, {
        fontFamily: GAME.FONT,
        fontSize: '22px',
        color: '#eadcf5',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    const lines = [
      `Time              ${formatTime(data.timeSec)}`,
      `Coins             ${data.coins}`,
      `Level score       ${data.score}`,
      `Run score         ${data.runScore}`,
      `Falls             ${data.deaths}`,
      `Innocents harmed  ${data.citizensKilled}`,
      ...(data.secretsTotal ? [`Secrets found     ${data.secrets ?? 0} / ${data.secretsTotal}`] : []),
    ];

    this.add
      .text(GAME.WIDTH / 2, 186, lines.join('\n'), {
        fontFamily: GAME.MONO,
        fontSize: '16px',
        color: '#eadcf5',
        align: 'left',
        lineSpacing: 3,
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.overlay);

    if (data.citizensKilled === 0) {
      this.add
        .text(GAME.WIDTH / 2, 352, 'No innocents harmed. Pookie would be proud.', {
          fontFamily: GAME.FONT,
          fontSize: '15px',
          color: '#9af0b8',
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);
    }

    if (best) {
      this.add
        .text(GAME.WIDTH / 2, 374, `best here   ${best.coins} coins  ·  ${best.score} pts`, {
          fontFamily: GAME.MONO,
          fontSize: '14px',
          color: '#b8a8c8',
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);
    }

    if (next) {
      new Button(this, GAME.WIDTH / 2, 420, `Next: ${next.name}`, {
        primary: true,
        onClick: () => this.startNext(next.id),
      });
      new Button(this, GAME.WIDTH / 2, 476, 'Replay this stage', { onClick: () => this.retry() });
    } else {
      new Button(this, GAME.WIDTH / 2, 420, 'Back to stage select', {
        primary: true,
        onClick: () => this.toSelect(),
      });
      new Button(this, GAME.WIDTH / 2, 476, 'Replay this stage', { onClick: () => this.retry() });
    }

    this.add
      .text(
        GAME.WIDTH / 2,
        GAME.HEIGHT - 20,
        next ? 'ENTER  next      R  replay      S  shop      ESC  stage select' : 'ENTER / ESC  stage select      R  replay      S  shop',
        { fontFamily: GAME.MONO, fontSize: '13px', color: '#c9b8d8' },
      )
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    // Mog's shop: spend the gold this run has earned.
    new Button(this, GAME.WIDTH - 130, 448, `Mog's Shop (${save.wallet}g)`, {
      width: 210,
      onClick: () => this.scene.start(SCENES.SHOP, { result: this.result }),
    });
    this.input.keyboard?.on('keydown-S', () => this.scene.start(SCENES.SHOP, { result: this.result }));

    // ENTER always triggers the highlighted (primary) button.
    this.input.keyboard?.on('keydown-ENTER', () => {
      if (next) this.startNext(next.id);
      else this.toSelect();
    });
    this.input.keyboard?.on('keydown-ESC', () => this.toSelect());
    this.input.keyboard?.on('keydown-R', () => this.retry());
  }

  private startNext(levelId: string): void {
    gameState.startLevel(levelId);
    this.scene.start(SCENES.GAME, { levelId });
  }

  private retry(): void {
    gameState.startRun(this.result.levelId);
    this.scene.start(SCENES.GAME, { levelId: this.result.levelId });
  }

  private toSelect(): void {
    bus.emit('toast', { text: '' });
    gameState.reset();
    this.scene.start(SCENES.LEVEL_SELECT);
  }
}
