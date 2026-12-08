import { beforeEach, describe, expect, it } from 'vitest';
import { GameState } from '@/systems/GameState';

describe('GameState', () => {
  let state: GameState;

  beforeEach(() => {
    state = new GameState();
    state.startRun('1-1');
  });

  it('starts a run with 3 lives and nothing collected', () => {
    expect(state.lives).toBe(3);
    expect(state.coins).toBe(0);
    expect(state.score).toBe(0);
    expect(state.levelCoins).toBe(0);
  });

  it('rolls back coins and score when the same level restarts', () => {
    state.startLevel('1-1'); // GameScene.create on first entry
    state.addCoin();
    state.addScore(100);
    expect(state.levelScore).toBe(110);

    state.loseLife();
    state.startLevel('1-1'); // death / R restart

    expect(state.coins).toBe(0);
    expect(state.score).toBe(0);
    expect(state.levelCoins).toBe(0);
    expect(state.lives).toBe(2); // the lost life is not refunded
  });

  it('cannot farm score by restarting repeatedly', () => {
    for (let i = 0; i < 5; i += 1) {
      state.startLevel('1-1');
      state.addCoin();
      state.addCoin();
    }
    expect(state.score).toBe(20);
    expect(state.coins).toBe(2);
  });

  it('keeps run totals when moving to the next level and tracks per-level values', () => {
    state.startLevel('1-1');
    state.addCoin();
    state.addScore(150);

    state.startLevel('1-2'); // ResultScene "next"
    state.startLevel('1-2'); // GameScene.create for the same entry
    expect(state.score).toBe(160);
    expect(state.levelScore).toBe(0);

    state.addCoin();
    expect(state.levelCoins).toBe(1);
    expect(state.levelScore).toBe(10);
    expect(state.coins).toBe(2);

    state.startLevel('1-2'); // restart 1-2 keeps 1-1's earnings
    expect(state.score).toBe(160);
    expect(state.coins).toBe(1);
  });

  it('never drops lives below zero', () => {
    expect(state.loseLife()).toBe(true);
    expect(state.loseLife()).toBe(true);
    expect(state.loseLife()).toBe(false);
    expect(state.loseLife()).toBe(false);
    expect(state.lives).toBe(0);
  });

  it('reset clears everything', () => {
    state.addCoin();
    state.reset();
    expect(state.score).toBe(0);
    expect(state.coins).toBe(0);
    expect(state.currentLevelId).toBe('');
  });
});
