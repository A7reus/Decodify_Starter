import { describe, expect, it } from 'vitest';
import { artifactEffects, maxHearts } from '@/content/artifacts';

describe('artifactEffects', () => {
  it('is neutral with nothing owned', () => {
    const fx = artifactEffects([]);
    expect(fx).toEqual({ maxHpBonus: 0, invulnMult: 1, shieldMult: 1, boltDamage: 1, reloadMult: 1, speedMult: 1, coinValue: 1 });
  });

  it('applies blessings', () => {
    const fx = artifactEffects([
      { id: 'vigor', cursed: false, revealed: true },
      { id: 'fang', cursed: false, revealed: false },
      { id: 'lucky', cursed: false, revealed: true },
    ]);
    expect(fx.maxHpBonus).toBe(1);
    expect(fx.boltDamage).toBe(2);
    expect(fx.coinValue).toBe(2);
  });

  it('applies curses even before they are revealed', () => {
    const fx = artifactEffects([
      { id: 'vigor', cursed: true, revealed: false },
      { id: 'idol', cursed: true, revealed: false },
      { id: 'lucky', cursed: true, revealed: false },
    ]);
    expect(fx.maxHpBonus).toBe(-2);
    expect(fx.reloadMult).toBeGreaterThan(1);
    expect(fx.coinValue).toBe(0);
  });

  it('never drops below two hearts', () => {
    expect(maxHearts(5, { ...artifactEffects([]), maxHpBonus: -10 })).toBe(2);
    expect(maxHearts(5, artifactEffects([{ id: 'idol', cursed: false, revealed: true }]))).toBe(7);
  });
});
