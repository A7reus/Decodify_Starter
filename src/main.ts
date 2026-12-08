import Phaser from 'phaser';
// Side-effect import: registers every entity type used by level JSON.
import '@/content';

import { GAME } from '@/config/game';
import { TUNING } from '@/config/physics';
import { gameState } from '@/systems/GameState';
import { CAPTURED_KEY_CODES } from '@/systems/InputManager';
import { BootScene, PreloadScene, TitleScene } from '@/scenes/BootScene';
import { GameScene } from '@/scenes/GameScene';
import { HudScene } from '@/scenes/HudScene';
import { LevelSelectScene } from '@/scenes/LevelSelectScene';
import { PauseScene } from '@/scenes/PauseScene';
import { ResultScene } from '@/scenes/ResultScene';
import { EndingScene } from '@/scenes/EndingScene';
import { StoryScene } from '@/scenes/StoryScene';
import { ShopScene } from '@/scenes/ShopScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME.WIDTH,
  height: GAME.HEIGHT,
  backgroundColor: '#0d1117',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: {
    keyboard: {
      // Stop arrows/Space from scrolling the page. Phaser calls preventDefault
      // *after* its own key handlers run; doing it earlier (in InputManager)
      // made Phaser ignore these keys in every scene.
      capture: CAPTURED_KEY_CODES,
    },
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: TUNING.gravity },
      // Flip this to true to see every collision body. Very useful.
      debug: false,
    },
  },
  scene: [
    BootScene,
    PreloadScene,
    TitleScene,
    LevelSelectScene,
    GameScene,
    HudScene,
    PauseScene,
    ResultScene,
    EndingScene,
    StoryScene,
    ShopScene,
  ],
};

const game = new Phaser.Game(config);

declare global {
  interface Window {
    /** Exposed for Playwright and for poking at the game in devtools. */
    __DECODIFY__?: Phaser.Game;
    /** Run state (hearts, coins, potions, karma), for tests and devtools. */
    __DECODIFY_STATE__?: typeof gameState;
  }
}

window.__DECODIFY__ = game;
window.__DECODIFY_STATE__ = gameState;

export default game;
