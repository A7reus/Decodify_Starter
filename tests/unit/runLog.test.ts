import { describe, expect, it } from 'vitest';
import { RunLog, RUN_LOG_KEY, roastFacts } from '@/systems/RunLog';
import type { StorageLike } from '@/systems/SaveManager';

function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const clear = {
  coinsGot: 30,
  coinsTotal: 30,
  secretFound: true,
  secretKind: 'crystal',
  chestsMissed: 0,
  potionsMissed: 0,
  citizensHarmed: 0,
  timeSec: 120,
};

describe('RunLog', () => {
  it('blames the last hit for a knockout and persists it', () => {
    const storage = memoryStorage();
    const log = new RunLog(storage);
    log.startLevel('1', 'The Dungeon');
    log.recordHit('the spikes');
    log.recordHit('a bat');
    log.recordKnockout('1');

    const again = new RunLog(storage);
    expect(again.data.knockouts).toEqual({ 'a bat': 1 });
    expect(again.data.hits).toEqual({ 'the spikes': 1, 'a bat': 1 });
    expect(again.data.levels['1']?.knockouts).toBe(1);
  });

  it('survives a corrupt log', () => {
    const storage = memoryStorage();
    storage.setItem(RUN_LOG_KEY, '{not json');
    expect(new RunLog(storage).data.hits).toEqual({});
  });

  it('works without storage', () => {
    const log = new RunLog(null);
    log.recordHit('a gull');
    expect(log.data.hits['a gull']).toBe(1);
  });
});

describe('roastFacts', () => {
  it('has nothing to say about a fresh player', () => {
    expect(roastFacts(new RunLog(null).data)).toEqual([]);
  });

  it('ranks a missed scrunchie and knockouts above small stuff', () => {
    const log = new RunLog(null);
    log.startLevel('1', 'The Dungeon');
    log.recordHit('a bat');
    log.recordKnockout('1');
    log.recordKill('an imp jailer');
    log.completeLevel('1', 'The Dungeon', { ...clear, secretFound: false, secretKind: 'scrunchie', coinsGot: 5, chestsMissed: 1 });

    const facts = roastFacts(log.data);
    expect(facts[0]?.text).toBe("walked right past Pookie's scrunchie in The Dungeon");
    expect(facts.map((f) => f.kind)).toEqual(expect.arrayContaining(['knockout', 'coins', 'chests']));
    expect(facts.find((f) => f.kind === 'knockout')?.text).toBe('was knocked out by a bat once');
  });

  it('notices harmed citizens and cursed purchases', () => {
    const log = new RunLog(null);
    log.startLevel('3', 'Port City');
    log.completeLevel('3', 'Port City', { ...clear, citizensHarmed: 2 });
    log.recordCurse();
    const kinds = roastFacts(log.data).map((f) => f.kind);
    expect(kinds).toContain('citizens');
    expect(kinds).toContain('curse');
  });

  it('does not report a secret missed on a stage that was never cleared', () => {
    const log = new RunLog(null);
    log.startLevel('2', 'Elior Forest');
    expect(roastFacts(log.data).some((f) => f.kind === 'secret')).toBe(false);
  });
});
