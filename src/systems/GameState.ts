import { bus } from '@/core/EventBus';

export type PotionKind = 'health' | 'shield' | 'ghost';
export const POTION_KINDS: PotionKind[] = ['health', 'shield', 'ghost'];

const MAX_HP = 5;

interface LevelSnapshot {
  coins: number;
  score: number;
  potions: Record<PotionKind, number>;
}

function noPotions(): Record<PotionKind, number> {
  return { health: 0, shield: 0, ghost: 0 };
}

/**
 * Run state that must survive a scene restart: health, coins, score, potions,
 * and the karma counters that decide the ending.
 *
 * Kept as a module singleton on purpose. Dying does not restart the scene (the
 * player respawns at a checkpoint), so nothing in the world respawns to be
 * farmed. A full level restart (R) rolls the level's earnings back.
 */
export class GameState {
  maxHp = MAX_HP;
  hp = MAX_HP;
  /** Coins collected across the whole run. */
  coins = 0;
  score = 0;
  deaths = 0;
  /** Citizens killed in the current level attempt (karma for the ending). */
  citizensKilled = 0;
  potions = noPotions();
  currentLevelId = '';
  /** Keys carried in this stage (they open locked gates). */
  keys = 0;
  /** Secret collectibles found in this stage. */
  secrets = 0;

  /** Run totals when the current level was first entered. */
  private atLevelStart: LevelSnapshot = { coins: 0, score: 0, potions: noPotions() };

  /** Coins collected in the current level attempt. */
  get levelCoins(): number {
    return this.coins - this.atLevelStart.coins;
  }

  /** Score earned in the current level attempt. */
  get levelScore(): number {
    return this.score - this.atLevelStart.score;
  }

  startRun(levelId: string): void {
    this.coins = 0;
    this.score = 0;
    this.potions = noPotions();
    this.currentLevelId = '';
    this.startLevel(levelId);
  }

  /**
   * Begin an attempt at a level. Entering a different level keeps the run's
   * totals; re-entering the same level (R, pause → restart) rolls coins,
   * score and potions back to what they were when the level was first entered.
   * Health and the level's karma always start fresh.
   */
  startLevel(levelId: string): void {
    if (levelId === this.currentLevelId) {
      this.coins = this.atLevelStart.coins;
      this.score = this.atLevelStart.score;
      this.potions = { ...this.atLevelStart.potions };
    } else {
      this.currentLevelId = levelId;
      this.atLevelStart = { coins: this.coins, score: this.score, potions: { ...this.potions } };
    }
    this.hp = this.maxHp;
    this.deaths = 0;
    this.citizensKilled = 0;
    this.keys = 0;
    this.secrets = 0;
  }

  addCoin(amount = 1): void {
    this.coins += amount;
    this.addScore(10 * amount);
    bus.emit('coins:changed', { coins: this.coins });
  }

  addScore(points: number): void {
    this.score += points;
    bus.emit('score:changed', { score: this.score });
  }

  /** Take damage. Returns true while the player is still standing. */
  damage(amount = 1): boolean {
    this.hp = Math.max(0, this.hp - amount);
    bus.emit('hp:changed', { hp: this.hp, maxHp: this.maxHp });
    return this.hp > 0;
  }

  /** Heal up to max. Returns how much was actually restored. */
  heal(amount: number): number {
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    bus.emit('hp:changed', { hp: this.hp, maxHp: this.maxHp });
    return this.hp - before;
  }

  /** Back on your feet at a checkpoint. */
  respawn(): void {
    this.deaths += 1;
    this.hp = this.maxHp;
    bus.emit('hp:changed', { hp: this.hp, maxHp: this.maxHp });
  }

  addPotion(kind: PotionKind): void {
    this.potions[kind] += 1;
    bus.emit('potions:changed', { ...this.potions });
  }

  /** Spend one potion. False when there is none to drink. */
  usePotion(kind: PotionKind): boolean {
    if (this.potions[kind] <= 0) return false;
    this.potions[kind] -= 1;
    bus.emit('potions:changed', { ...this.potions });
    return true;
  }

  addKey(): void {
    this.keys += 1;
  }

  /** Spend a key on a locked gate. False when there is none. */
  useKey(): boolean {
    if (this.keys <= 0) return false;
    this.keys -= 1;
    return true;
  }

  findSecret(): void {
    this.secrets += 1;
    this.addScore(500);
  }

  killCitizen(): void {
    this.citizensKilled += 1;
    bus.emit('karma:changed', { citizensKilled: this.citizensKilled });
  }

  reset(): void {
    this.hp = this.maxHp;
    this.coins = 0;
    this.score = 0;
    this.deaths = 0;
    this.citizensKilled = 0;
    this.potions = noPotions();
    this.atLevelStart = { coins: 0, score: 0, potions: noPotions() };
    this.currentLevelId = '';
  }
}

export const gameState = new GameState();
