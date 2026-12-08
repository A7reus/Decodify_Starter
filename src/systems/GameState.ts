import { bus } from '@/core/EventBus';

/**
 * Run state that must survive a scene restart: lives, coins, score.
 *
 * Kept as a module singleton on purpose — restarting the GameScene (death,
 * retry) should not wipe the run. Coins and score earned during a failed
 * attempt are rolled back, though: the level's coins respawn on restart, so
 * keeping them would let a player farm points with R.
 */
export class GameState {
  lives = 3;
  /** Coins collected across the whole run. */
  coins = 0;
  score = 0;
  currentLevelId = '';

  /** Run totals when the current level was first entered. */
  private coinsAtLevelStart = 0;
  private scoreAtLevelStart = 0;

  /** Coins collected in the current level attempt. */
  get levelCoins(): number {
    return this.coins - this.coinsAtLevelStart;
  }

  /** Score earned in the current level attempt. */
  get levelScore(): number {
    return this.score - this.scoreAtLevelStart;
  }

  startRun(levelId: string): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.currentLevelId = '';
    this.startLevel(levelId);
  }

  /**
   * Begin an attempt at a level. Entering a different level keeps the run's
   * totals; re-entering the same level (death, R, pause → restart) rolls coins
   * and score back to what they were when the level was first entered.
   */
  startLevel(levelId: string): void {
    if (levelId === this.currentLevelId) {
      this.coins = this.coinsAtLevelStart;
      this.score = this.scoreAtLevelStart;
    } else {
      this.currentLevelId = levelId;
      this.coinsAtLevelStart = this.coins;
      this.scoreAtLevelStart = this.score;
    }
  }

  addCoin(): void {
    this.coins += 1;
    this.addScore(10);
    bus.emit('coins:changed', { coins: this.coins });
  }

  addScore(points: number): void {
    this.score += points;
    bus.emit('score:changed', { score: this.score });
  }

  /** Returns true when the player still has lives left. */
  loseLife(): boolean {
    this.lives = Math.max(0, this.lives - 1);
    bus.emit('lives:changed', { lives: this.lives });
    return this.lives > 0;
  }

  reset(): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.coinsAtLevelStart = 0;
    this.scoreAtLevelStart = 0;
    this.currentLevelId = '';
  }
}

export const gameState = new GameState();
