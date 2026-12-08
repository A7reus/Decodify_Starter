import { describe, expect, it } from 'vitest';
import { fallbackRoast, sanitizeRoast } from '@/ai/roast';
import { RunLog, roastFacts } from '@/systems/RunLog';

function battered(): RunLog {
  const log = new RunLog(null);
  log.startLevel('1', 'The Dungeon');
  log.recordHit('a bat');
  log.recordKnockout('1');
  log.completeLevel('1', 'The Dungeon', {
    coinsGot: 18,
    coinsTotal: 18,
    secretFound: false,
    secretKind: 'scrunchie',
    chestsMissed: 0,
    potionsMissed: 0,
    citizensHarmed: 0,
    timeSec: 90,
  });
  return log;
}

describe('fallbackRoast', () => {
  it('says nothing to a player with a clean record', () => {
    expect(fallbackRoast('mog', roastFacts(new RunLog(null).data), 2)).toEqual([]);
  });

  it('builds lines from the worst facts, in each voice', () => {
    const facts = roastFacts(battered().data);
    const mog = fallbackRoast('mog', facts, 2);
    expect(mog).toHaveLength(2);
    expect(mog[0]).toContain("Pookie's scrunchie");
    expect(mog[1]).toMatch(/^Mog saw a bat/);
    expect(fallbackRoast('chad', facts, 1)[0]).toContain('The Dungeon');
  });
});

describe('sanitizeRoast', () => {
  it('strips speaker names, markdown and quotes, and drops junk lines', () => {
    const lines = sanitizeRoast(
      ['Mog: **Mog** saw the "bat" win.', 'ok', 'x'.repeat(200), 'Chad:  You   call that a jump?'],
      3,
    );
    expect(lines).toEqual(['Mog saw the bat win.', 'You call that a jump?']);
  });

  it('keeps at most the requested number of lines', () => {
    expect(sanitizeRoast(['First line here.', 'Second line here.', 'Third line here.'], 2)).toHaveLength(2);
  });
});
