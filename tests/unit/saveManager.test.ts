import { describe, expect, it } from 'vitest';
import { SaveManager, type StorageLike } from '@/systems/SaveManager';

function memoryStorage(): StorageLike & { dump: () => Map<string, string> } {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    dump: () => data,
  };
}

describe('SaveManager', () => {
  it('starts with only the first level unlocked', () => {
    const save = new SaveManager(memoryStorage());
    expect(save.isUnlocked('1')).toBe(true);
    expect(save.isUnlocked('3')).toBe(false);
  });

  it('persists unlocks across instances', () => {
    const storage = memoryStorage();
    const first = new SaveManager(storage);
    first.unlock('3');

    const second = new SaveManager(storage);
    expect(second.isUnlocked('3')).toBe(true);
  });

  it('keeps the best values, never the worst', () => {
    const save = new SaveManager(memoryStorage());
    save.recordBest('1', { coins: 10, score: 500 });
    save.recordBest('1', { coins: 4, score: 900 });

    expect(save.bestFor('1')).toEqual({ coins: 10, score: 900 });
  });

  it('resets to defaults', () => {
    const save = new SaveManager(memoryStorage());
    save.unlock('3');
    save.recordBest('1', { coins: 5, score: 50 });
    save.reset();

    expect(save.isUnlocked('3')).toBe(false);
    expect(save.bestFor('1')).toBeUndefined();
  });

  it('survives corrupt JSON', () => {
    const storage = memoryStorage();
    storage.setItem('decodify.save.v1', '{not json');
    const save = new SaveManager(storage);
    expect(save.isUnlocked('1')).toBe(true);
  });

  it('discards saves from an unknown version', () => {
    const storage = memoryStorage();
    storage.setItem('decodify.save.v1', JSON.stringify({ version: 99, unlocked: ['1-9'] }));
    const save = new SaveManager(storage);
    expect(save.isUnlocked('1-9')).toBe(false);
  });

  it('works with no storage at all (SSR / tests)', () => {
    const save = new SaveManager(null);
    expect(save.isUnlocked('1')).toBe(true);
    save.unlock('3');
    expect(save.isUnlocked('3')).toBe(true);
  });

  it('unlockAll unlocks every provided level id and persists', () => {
    const storage = memoryStorage();
    const first = new SaveManager(storage);
    first.unlockAll(['1', '3', '1-3']);

    const second = new SaveManager(storage);
    expect(second.isUnlocked('1')).toBe(true);
    expect(second.isUnlocked('3')).toBe(true);
    expect(second.isUnlocked('1-3')).toBe(true);
  });
});

describe('SaveManager karma', () => {
  it('keeps the latest clear per level and sums across levels', () => {
    const storage = memoryStorage();
    const save = new SaveManager(storage);
    save.recordKarma('1', 2);
    save.recordKarma('3', 1);
    save.recordKarma('1', 0); // replayed level 1 peacefully
    expect(save.totalKarma()).toBe(1);
    expect(new SaveManager(storage).totalKarma()).toBe(1);
  });

  it('treats old saves without karma as zero', () => {
    const storage = memoryStorage();
    storage.setItem('decodify.save.v1', JSON.stringify({ version: 1, unlocked: ['1'], best: {} }));
    expect(new SaveManager(storage).totalKarma()).toBe(0);
  });

  it('remembers learned abilities across reloads, once each', () => {
    const storage = memoryStorage();
    const first = new SaveManager(storage);
    expect(first.hasAbility('grapple')).toBe(false);
    first.unlockAbility('grapple');
    first.unlockAbility('grapple');
    const second = new SaveManager(storage);
    expect(second.hasAbility('grapple')).toBe(true);
    expect(second.snapshot.abilities).toEqual(['grapple']);
  });

  it('drops junk in a saved abilities list', () => {
    const storage = memoryStorage();
    storage.setItem('decodify.save.v1', JSON.stringify({ version: 1, unlocked: ['1'], best: {}, abilities: ['grapple', 7, null] }));
    expect(new SaveManager(storage).snapshot.abilities).toEqual(['grapple']);
  });

  it('keeps a wallet that cannot go negative', () => {
    const save = new SaveManager(memoryStorage());
    save.addGold(30);
    expect(save.spendGold(50)).toBe(false);
    expect(save.spendGold(20)).toBe(true);
    expect(save.wallet).toBe(10);
  });

  it('reveals newly bought artifacts once', () => {
    const storage = memoryStorage();
    const save = new SaveManager(storage);
    save.addArtifact({ id: 'fang', cursed: true, revealed: false });
    save.addArtifact({ id: 'fang', cursed: false, revealed: false });
    expect(save.artifacts).toHaveLength(1);
    expect(save.revealArtifacts()).toEqual([{ id: 'fang', cursed: true, revealed: true }]);
    expect(save.revealArtifacts()).toEqual([]);
    expect(new SaveManager(storage).artifacts[0]?.revealed).toBe(true);
  });
});
