import { beforeEach, describe, expect, it } from 'vitest';
import { GameState } from '@/systems/GameState';

describe('GameState', () => {
  let state: GameState;

  beforeEach(() => {
    state = new GameState();
    state.startRun('1');
  });

  it('starts a run at full health with nothing collected', () => {
    expect(state.hp).toBe(state.maxHp);
    expect(state.coins).toBe(0);
    expect(state.score).toBe(0);
    expect(state.levelCoins).toBe(0);
    expect(state.potions).toEqual({ health: 0, shield: 0, ghost: 0 });
  });

  it('rolls back coins, score and potions when the same level restarts', () => {
    state.startLevel('1'); // GameScene.create on first entry
    state.addCoin();
    state.addScore(100);
    state.addPotion('shield');
    expect(state.levelScore).toBe(110);

    state.startLevel('1'); // R restart

    expect(state.coins).toBe(0);
    expect(state.score).toBe(0);
    expect(state.levelCoins).toBe(0);
    expect(state.potions.shield).toBe(0);
  });

  it('cannot farm score by restarting repeatedly', () => {
    for (let i = 0; i < 5; i += 1) {
      state.startLevel('1');
      state.addCoin();
      state.addCoin();
    }
    expect(state.score).toBe(20);
    expect(state.coins).toBe(2);
  });

  it('keeps run totals when moving to the next level and tracks per-level values', () => {
    state.startLevel('1');
    state.addCoin();
    state.addScore(150);
    state.addPotion('health');

    state.startLevel('3'); // ResultScene "next"
    state.startLevel('3'); // GameScene.create for the same entry
    expect(state.score).toBe(160);
    expect(state.levelScore).toBe(0);
    expect(state.potions.health).toBe(1);

    state.addCoin();
    expect(state.levelCoins).toBe(1);
    expect(state.levelScore).toBe(10);
    expect(state.coins).toBe(2);

    state.startLevel('3'); // restarting 3 keeps 1's earnings
    expect(state.score).toBe(160);
    expect(state.coins).toBe(1);
  });

  it('takes damage down to zero and reports when the player falls', () => {
    expect(state.damage(2)).toBe(true);
    expect(state.hp).toBe(state.maxHp - 2);
    expect(state.damage(99)).toBe(false);
    expect(state.hp).toBe(0);
  });

  it('heals up to max and reports how much was restored', () => {
    state.damage(3);
    expect(state.heal(2)).toBe(2);
    expect(state.heal(10)).toBe(1);
    expect(state.hp).toBe(state.maxHp);
  });

  it('respawn restores health and counts the fall', () => {
    state.damage(99);
    state.respawn();
    expect(state.hp).toBe(state.maxHp);
    expect(state.deaths).toBe(1);
  });

  it('only drinks potions it has', () => {
    expect(state.usePotion('ghost')).toBe(false);
    state.addPotion('ghost');
    expect(state.usePotion('ghost')).toBe(true);
    expect(state.usePotion('ghost')).toBe(false);
  });

  it('counts citizens per level attempt', () => {
    state.startLevel('3');
    state.killCitizen();
    state.killCitizen();
    expect(state.citizensKilled).toBe(2);
    state.startLevel('3');
    expect(state.citizensKilled).toBe(0);
  });

  it('reset clears everything', () => {
    state.addCoin();
    state.addPotion('health');
    state.reset();
    expect(state.score).toBe(0);
    expect(state.coins).toBe(0);
    expect(state.potions.health).toBe(0);
    expect(state.currentLevelId).toBe('');
  });
});
