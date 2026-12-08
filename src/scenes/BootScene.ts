import Phaser from 'phaser';
import { ART } from '@/content/art';
import { ensureLoop } from '@/core/anim';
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
    // The disarm timer dies with the scene, so never carry an armed reset
    // into a new visit (one R would otherwise erase progress).
    this.resetArmed = false;

    const theme = resolveTheme('capitol');
    createBackground(this, theme, GAME.WIDTH);
    // Darken the throne room so the title reads on top of it.
    this.add.rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, 0x0c0610, 0.45).setOrigin(0);

    const centerX = GAME.WIDTH / 2;

    // Chad looms on his throne with Pookie beside him: the whole plot in one look.
    if (this.textures.exists(ART.chad)) {
      const chad = this.add.sprite(GAME.WIDTH - 150, 330, ART.chad, 0).setScale(1.4).setFlipX(true);
      chad.play(ensureLoop(this, ART.chad, 2, [0, 1]));
    }
    if (this.textures.exists(ART.pookie)) {
      this.add.sprite(GAME.WIDTH - 266, 366, ART.pookie, 0).setScale(1.5);
    }

    this.add
      .text(centerX, 150, 'DECODIFY', {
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
      .text(centerX, 214, 'THE NERD STRIKES BACK', {
        fontFamily: GAME.FONT,
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#ff9a9a',
        stroke: '#1a1020',
        strokeThickness: 5,
      })
      .setOrigin(0.5);

    this.add
      .text(170, 250, 'Your brother Chad became the Demon King\nand kidnapped Pookie. Go get her back.\nSpare his people, or don\'t. They\'ll remember.', {
        fontFamily: GAME.FONT,
        fontSize: '15px',
        color: '#eadcf5',
        align: 'center',
        lineSpacing: 4,
      })
      .setOrigin(0.5, 0)
      .setShadow(0, 2, '#000000', 4);

    const hero = this.add.sprite(centerX, 300, PLAYER_SPEC.texture, 0).setScale(3);
    hero.play('player-run');
    this.tweens.add({
      targets: hero,
      y: 284,
      duration: 420,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.add
      .text(centerX, 392, 'Press ENTER or tap to play', {
        fontFamily: GAME.FONT,
        fontSize: '24px',
        color: '#ffd166',
      })
      .setOrigin(0.5)
      .setShadow(0, 3, '#00000066', 6);

    this.add
      .text(
        centerX,
        444,
        'A/D move   SPACE jump   J shoot   K grapple   1-3 potions   M mute   ESC pause',
        {
          fontFamily: GAME.MONO,
          fontSize: '13px',
          color: '#eadcf5',
        },
      )
      .setOrigin(0.5);

    this.footer = this.add
      .text(centerX, GAME.HEIGHT - 28, 'Decode December 2026   ·   R resets saved progress', {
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
    this.scene.start(SCENES.LEVEL_SELECT);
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
