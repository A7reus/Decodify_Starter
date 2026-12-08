/**
 * Mog's artifacts. Each is a real upgrade, but any of them may be secretly
 * cursed (the Mystery Idol is a coin flip between a big blessing and a curse).
 * A curse is hidden when you buy it and reveals itself at the start of the
 * next stage. Effects are pure data so they can be unit tested.
 */

export type ArtifactId = 'vigor' | 'aegis' | 'fang' | 'sandals' | 'lucky' | 'idol';

export interface ArtifactDef {
  id: ArtifactId;
  name: string;
  price: number;
  /** Frame in artifacts.png. */
  frame: number;
  blessing: string;
  curse: string;
  /** Chance the artifact is cursed, 0..1. */
  curseChance: number;
}

export const ARTIFACTS: ArtifactDef[] = [
  { id: 'vigor', name: 'Ring of Vigor', price: 25, frame: 0, blessing: '+1 heart', curse: '-1 heart', curseChance: 0.25 },
  { id: 'aegis', name: 'Iron Aegis', price: 25, frame: 1, blessing: 'Longer safety after a hit', curse: 'Shield potions last half as long', curseChance: 0.25 },
  { id: 'fang', name: 'Ember Fang', price: 30, frame: 2, blessing: 'Bolts deal double damage', curse: 'The crossbow reloads slowly', curseChance: 0.25 },
  { id: 'sandals', name: 'Swift Sandals', price: 20, frame: 3, blessing: 'Run 15% faster', curse: 'Run 15% slower', curseChance: 0.25 },
  { id: 'lucky', name: 'Lucky Coin', price: 20, frame: 4, blessing: 'Coins are worth double', curse: 'Coins are worth nothing', curseChance: 0.25 },
  { id: 'idol', name: 'Mystery Idol', price: 15, frame: 5, blessing: '+2 hearts', curse: '-1 heart and slower reloads', curseChance: 0.5 },
];

export const ARTIFACT_FRAME = { curse: 6, blessed: 7, priceTag: 8 } as const;
/** Gold Mog charges to lift a revealed curse (the artifact is destroyed). */
export const CLEANSE_PRICE = 10;

export interface OwnedArtifact {
  id: ArtifactId;
  cursed: boolean;
  /** False until the next stage starts: you don't know yet. */
  revealed: boolean;
}

export interface ArtifactEffects {
  maxHpBonus: number;
  invulnMult: number;
  shieldMult: number;
  boltDamage: number;
  reloadMult: number;
  speedMult: number;
  coinValue: number;
}

export function artifactDef(id: string): ArtifactDef | undefined {
  return ARTIFACTS.find((a) => a.id === id);
}

/** Combine everything owned into one set of modifiers. */
export function artifactEffects(owned: readonly OwnedArtifact[]): ArtifactEffects {
  const fx: ArtifactEffects = { maxHpBonus: 0, invulnMult: 1, shieldMult: 1, boltDamage: 1, reloadMult: 1, speedMult: 1, coinValue: 1 };
  for (const { id, cursed } of owned) {
    switch (id) {
      case 'vigor':
        fx.maxHpBonus += cursed ? -1 : 1;
        break;
      case 'aegis':
        if (cursed) fx.shieldMult *= 0.5;
        else fx.invulnMult *= 1.5;
        break;
      case 'fang':
        if (cursed) fx.reloadMult *= 1.8;
        else fx.boltDamage = 2;
        break;
      case 'sandals':
        fx.speedMult *= cursed ? 0.85 : 1.15;
        break;
      case 'lucky':
        fx.coinValue = cursed ? 0 : fx.coinValue * 2;
        break;
      case 'idol':
        if (cursed) {
          fx.maxHpBonus -= 1;
          fx.reloadMult *= 1.4;
        } else fx.maxHpBonus += 2;
        break;
    }
  }
  return fx;
}

/** Hearts with artifacts applied; never below 2. */
export function maxHearts(base: number, effects: ArtifactEffects): number {
  return Math.max(2, base + effects.maxHpBonus);
}
