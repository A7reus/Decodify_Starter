import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { ART } from '@/content/art';
import { save } from '@/systems/SaveManager';
import { music } from '@/systems/Music';

const PANELS = [
  'The Nerd and Pookie went on holiday to visit his big brother, Chad. Chad had become king of a demon kingdom. That should have been the first clue.',
  "At the border gate, Chad's soldiers ambushed them. The Nerd was thrown in the dungeon, and Chad carried Pookie off to his castle.",
  "But nobody checked the Nerd's pockets. One hairpin later, the cell door was open. Time to bring Pookie home.",
];

/**
 * The story so far: three illustrated panels with captions. Shown once, the
 * first time the player leaves the title screen. SPACE/ENTER/click advance,
 * ESC skips. Without the illustrations it still tells the story in text.
 */
export class StoryScene extends Phaser.Scene {
  private index = 0;
  private layer?: Phaser.GameObjects.Container;
  private leaving = false;

  constructor() {
    super(SCENES.STORY);
  }

  create(): void {
    music.play('dungeon');
    this.index = 0;
    this.leaving = false;
    this.cameras.main.setBackgroundColor(0x0c0610);
    this.input.keyboard?.on('keydown-SPACE', () => this.next());
    this.input.keyboard?.on('keydown-ENTER', () => this.next());
    this.input.keyboard?.on('keydown-ESC', () => this.finish());
    this.input.on('pointerdown', () => this.next());
    this.show();
  }

  private show(): void {
    this.layer?.destroy();
    const layer = this.add.container(0, 0);
    this.layer = layer;

    const key = ART.story[this.index];
    if (key && this.textures.exists(key)) {
      const image = this.add.image(GAME.WIDTH / 2, GAME.HEIGHT / 2, key).setDisplaySize(GAME.WIDTH, GAME.HEIGHT);
      // Slow push-in, like a storybook camera.
      const base = image.scale;
      this.tweens.add({ targets: image, scale: base * 1.06, duration: 9000, ease: 'Sine.easeOut' });
      layer.add(image);
    }
    layer.add(this.add.rectangle(0, GAME.HEIGHT - 110, GAME.WIDTH, 110, 0x0c0610, 0.82).setOrigin(0));
    layer.add(
      this.add.text(40, GAME.HEIGHT - 96, PANELS[this.index] ?? '', {
        fontFamily: GAME.FONT,
        fontSize: '19px',
        color: '#f4ecff',
        wordWrap: { width: GAME.WIDTH - 80 },
        lineSpacing: 6,
      }),
    );
    layer.add(
      this.add
        .text(GAME.WIDTH - 20, GAME.HEIGHT - 14, `${this.index + 1}/${PANELS.length}   SPACE next   ESC skip`, {
          fontFamily: GAME.MONO,
          fontSize: '12px',
          color: '#c9b8d8',
        })
        .setOrigin(1, 1),
    );
    layer.setDepth(DEPTH.overlay);
    this.cameras.main.fadeIn(350, 0, 0, 0);
  }

  private next(): void {
    if (this.leaving) return;
    this.index += 1;
    if (this.index >= PANELS.length) this.finish();
    else this.show();
  }

  private finish(): void {
    if (this.leaving) return;
    this.leaving = true;
    save.markIntroSeen();
    this.cameras.main.fadeOut(300, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(SCENES.LEVEL_SELECT));
  }
}
