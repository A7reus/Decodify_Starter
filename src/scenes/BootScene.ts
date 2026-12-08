import Phaser from 'phaser';
import { ART } from '@/content/art';
import { GAME, SCENES } from '@/config/game';
import { loadTuningOverrides } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { registerAnimations } from '@/core/animations';
import { createBackground } from '@/core/background';
import { createPlaceholderTextures } from '@/core/placeholders';
import { createGameTextures } from '@/core/textures';
import { loadGameArt } from '@/content/art';
import { PLAYER_SPEC } from '@/content/player';
import { save } from '@/systems/SaveManager';
import { music } from '@/systems/Music';

/**
 * Boot: build the generated art and restore tuning, then move on.
 * Nothing is drawn here — this scene exists so the rest of the game can assume
 * textures already exist. Animations are registered at the end of preload, so
 * custom spritesheets have loaded by then.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENES.BOOT);
  }

  create(): void {
    loadTuningOverrides();
    createGameTextures(this);
    createPlaceholderTextures(this);
    this.scene.start(SCENES.PRELOAD);
  }
}

/**
 * Preload: the place to load external files.
 *
 * The starter has none, so this scene is instant. It is still here because
 * every workshop participant eventually adds a sprite, and this is where it
 * goes. See docs/CHARACTERS.md for the full draw → export → load walkthrough.
 */
export class PreloadScene extends Phaser.Scene {
  constructor() {
    super(SCENES.PRELOAD);
  }

  preload(): void {
    loadGameArt(this);
    // Ready-made examples live in public/assets/demo-*.png. Uncomment to try
    // them before drawing your own (see docs/CHARACTERS.md).
    // this.load.spritesheet('demo-hero', 'assets/demo-hero.png', {
    //   frameWidth: 32,
    //   frameHeight: 32,
    // });
    // this.load.image('demo-npc', 'assets/demo-npc.png');
    // this.load.spritesheet('demo-enemy', 'assets/demo-enemy.png', {
    //   frameWidth: 32,
    //   frameHeight: 32,
    // });
    //
    // Your hero: an 8-frame strip, 32×32 per frame (256×32 total).
    // this.load.spritesheet('my-hero', 'assets/hero.png', {
    //   frameWidth: 32,
    //   frameHeight: 32,
    // });
    //
    // NPC or single sprite: a 32×32 PNG with a transparent background.
    // this.load.image('npc-smith', 'assets/npc-smith.png');
    //
    // Then point `PLAYER_SPEC.texture` (src/content/player.ts) or the level
    // object's `"texture"` at the new key.
  }

  create(): void {
    // Animations are registered *after* preload, so a custom hero sheet is
    // guaranteed to exist when the animation frames are resolved.
    registerAnimations(this, PLAYER_SPEC);
    this.scene.start(SCENES.TITLE);
  }
}

export class TitleScene extends Phaser.Scene {
  private resetArmed = false;
  private footer!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENES.TITLE);
  }

  create(): void {
    music.play('dungeon');
    // The disarm timer dies with the scene, so never carry an armed reset
    // into a new visit (one R would otherwise erase progress).
    this.resetArmed = false;
    const centerX = GAME.WIDTH / 2;

    if (this.textures.exists(ART.titleBg)) {
      // The illustration: the Nerd on a cliff, Chad's castle, Pookie in the tower.
      this.add.image(0, 0, ART.titleBg).setOrigin(0).setDisplaySize(GAME.WIDTH, GAME.HEIGHT);
    } else {
      createBackground(this, resolveTheme('capitol'), GAME.WIDTH);
      this.add.rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, 0x0c0610, 0.45).setOrigin(0);
    }
    // Bottom shade so the prompts read over the art.
    this.add.rectangle(0, GAME.HEIGHT - 180, GAME.WIDTH, 180, 0x0c0610, 0.7).setOrigin(0);

    if (this.textures.exists(ART.logo)) {
      const logo = this.add.image(centerX, 112, ART.logo).setScale(0.82);
      this.tweens.add({ targets: logo, y: 118, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else {
      this.add
        .text(centerX, 110, 'DECODIFY', {
          fontFamily: GAME.FONT,
          fontSize: '72px',
          fontStyle: 'bold',
          color: '#ffe9a8',
          stroke: '#1a1020',
          strokeThickness: 10,
        })
        .setOrigin(0.5)
        .setShadow(0, 6, '#00000055', 12);
      this.add
        .text(centerX, 172, 'RESCUE POOKIE', {
          fontFamily: GAME.FONT,
          fontSize: '22px',
          fontStyle: 'bold',
          color: '#ff9a9a',
          stroke: '#1a1020',
          strokeThickness: 5,
        })
        .setOrigin(0.5);
    }

    this.add
      .text(centerX, 372, "Your brother Chad became the Demon King and kidnapped Pookie.\nGo get her back. Spare his people, or don't. They'll remember.", {
        fontFamily: GAME.FONT,
        fontSize: '15px',
        color: '#f4ecff',
        align: 'center',
        lineSpacing: 4,
      })
      .setOrigin(0.5, 0)
      .setShadow(0, 2, '#000000', 6, true, true);

    const prompt = this.add
      .text(centerX, 432, 'Press ENTER or tap to play', {
        fontFamily: GAME.FONT,
        fontSize: '24px',
        color: '#ffd166',
      })
      .setOrigin(0.5)
      .setShadow(0, 3, '#00000066', 6);
    this.tweens.add({ targets: prompt, alpha: 0.55, duration: 700, yoyo: true, repeat: -1 });

    this.add
      .text(centerX, 474, 'A/D move   SPACE jump   J shoot   K grapple   1-3 potions   M mute   ESC pause', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#eadcf5',
      })
      .setOrigin(0.5);

    this.footer = this.add
      .text(centerX, GAME.HEIGHT - 24, 'Decode December 2026   ·   R resets saved progress', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: '#c9d6e8',
      })
      .setOrigin(0.5);

    this.input.keyboard?.on('keydown-ENTER', () => this.play());
    this.input.keyboard?.on('keydown-SPACE', () => this.play());
    this.input.once('pointerdown', () => this.play());
    this.input.keyboard?.on('keydown-R', () => this.resetProgress());
  }

  private play(): void {
    // First visit: tell the story before the stage select.
    this.scene.start(save.introSeen ? SCENES.LEVEL_SELECT : SCENES.STORY);
  }

  private resetProgress(): void {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.footer.setText('Press R again to erase saved progress').setColor('#ffb4b4');
      this.time.delayedCall(2500, () => {
        this.resetArmed = false;
        this.footer.setText('Decode December 2026   ·   R resets saved progress').setColor('#c9d6e8');
      });
      return;
    }

    save.reset();
    this.resetArmed = false;
    this.footer.setText('Progress erased.').setColor('#b7f0c8');
  }
}
