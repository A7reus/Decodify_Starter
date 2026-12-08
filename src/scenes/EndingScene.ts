import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { ART, backgroundKey } from '@/content/art';
import { save } from '@/systems/SaveManager';
import { Button } from '@/ui/Button';
import type { RunResult } from '@/types';
import { formatTime } from './ResultScene';
import { music } from '@/systems/Music';

/** Portrait frames in `portraits.png`. */
const FACE = { nerd: 0, pookie: 1, chad: 2, gus: 6, nerdAngry: 7 } as const;

interface Page {
  left?: number;
  right?: number;
  /** Grey out the right-hand portrait (the beaten). */
  rightBeaten?: boolean;
  text: string;
}

export type EndingRoute = 'pacifist' | 'militarist';

/** Spare every citizen for the pacifist ending; harm any and you take the crown. */
export function endingRoute(citizensKilled: number): EndingRoute {
  return citizensKilled <= 0 ? 'pacifist' : 'militarist';
}

const PAGES: Record<EndingRoute, Page[]> = {
  pacifist: [
    {
      left: FACE.nerd,
      right: FACE.chad,
      rightBeaten: true,
      text: 'Chad drops his sword. "You crossed my whole kingdom, little brother, and never harmed one of my people. Why?"',
    },
    { left: FACE.nerd, right: FACE.chad, rightBeaten: true, text: '"Because they were never yours to hurt. Give me Pookie, and go home to Mom."' },
    { left: FACE.pookie, right: FACE.nerd, text: 'The cage lifts. Pookie runs to you. "I knew you\'d come. Can we please never visit your brother again?"' },
    {
      left: FACE.gus,
      right: FACE.pookie,
      text: 'The townsfolk you spared line the streets as you walk out together. Some of them are cheering. Most of them are cheering for Pookie.',
    },
  ],
  militarist: [
    {
      left: FACE.nerdAngry,
      right: FACE.chad,
      rightBeaten: true,
      text: 'Chad falls at your feet. Behind you, the Capitol is quiet. Too quiet: its people learned to hide when you pass.',
    },
    { left: FACE.chad, right: FACE.nerdAngry, text: '"Look at you, little brother," Chad laughs. "You fight just like me."' },
    {
      left: FACE.pookie,
      right: FACE.nerdAngry,
      text: 'The cage lifts. Pookie looks at you for a long moment. "Who did you hurt to get here?" Then she walks to Chad\'s side instead.',
    },
    {
      left: FACE.chad,
      right: FACE.nerdAngry,
      text: 'Chad rests a hand on her shoulder. "Told you, little brother." On the floor, your shadow has grown horns.',
    },
  ],
};

/**
 * The ending. Which one you get depends on how many citizens fell across your
 * latest clear of every stage (see SaveManager.recordKarma).
 */
export class EndingScene extends Phaser.Scene {
  private pages: Page[] = [];
  private index = 0;
  private result!: RunResult;
  private route: EndingRoute = 'pacifist';
  private layer?: Phaser.GameObjects.Container;
  private typing?: Phaser.Time.TimerEvent;
  private body?: Phaser.GameObjects.Text;
  private fullText = '';
  private backdrop?: Phaser.GameObjects.Image;
  private shade?: Phaser.GameObjects.Rectangle;
  private title?: Phaser.GameObjects.Text;

  constructor() {
    super(SCENES.ENDING);
  }

  create(data: RunResult): void {
    this.result = data;
    this.route = endingRoute(save.totalKarma());
    // A gentle forest theme for the hero, the Demon King's own theme for his successor.
    music.play(this.route === 'pacifist' ? 'forest' : 'final-boss');
    this.pages = PAGES[this.route];
    this.index = 0;

    // The route's illustration sits dimmed behind the dialogue, then is
    // revealed in full on the last page.
    const art = this.route === 'pacifist' ? ART.endingPacifist : ART.endingMilitarist;
    const bg = this.textures.exists(art) ? art : backgroundKey('capitol');
    if (this.textures.exists(bg)) {
      this.backdrop = this.add.image(0, 0, bg).setOrigin(0).setDisplaySize(GAME.WIDTH, GAME.HEIGHT).setTint(0x5a4a5e);
    }
    this.shade = this.add.rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, 0x120a16, 0.55).setOrigin(0);

    const title = this.route === 'pacifist' ? 'THE GENTLE HERO' : 'THE NEW DEMON KING';
    this.title = this.add
      .text(GAME.WIDTH / 2, 48, title, {
        fontFamily: GAME.FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: this.route === 'pacifist' ? '#ffe9a8' : '#ff8a8a',
        stroke: '#1a1020',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.input.keyboard?.on('keydown-SPACE', () => this.advance());
    this.input.keyboard?.on('keydown-ENTER', () => this.advance());
    this.input.on('pointerdown', () => this.advance());
    this.cameras.main.fadeIn(600, 0, 0, 0);
    this.showPage();
  }

  private showPage(): void {
    this.layer?.destroy();
    const page = this.pages[this.index];
    if (!page) return;
    const layer = this.add.container(0, 0).setDepth(DEPTH.overlay);
    this.layer = layer;

    const hasFaces = this.textures.exists(ART.portraits);
    const face = (x: number, frame: number | undefined, beaten = false) => {
      if (frame === undefined) return;
      const frameBox = this.add.rectangle(x, 210, 176, 176, 0x2a1838).setStrokeStyle(4, 0xe8b04a);
      layer.add(frameBox);
      if (!hasFaces) return;
      const image = this.add.image(x, 210, ART.portraits, frame).setDisplaySize(168, 168);
      if (beaten) image.setTint(0x6a6070);
      layer.add(image);
    };
    face(page.right === undefined ? GAME.WIDTH / 2 : 250, page.left);
    face(GAME.WIDTH - 250, page.right, page.rightBeaten);

    const box = this.add.rectangle(GAME.WIDTH / 2, 410, 820, 120, 0x120a16, 0.92).setStrokeStyle(2, 0x8a7a94);
    this.fullText = page.text;
    this.body = this.add.text(GAME.WIDTH / 2 - 390, 362, '', {
      fontFamily: GAME.FONT,
      fontSize: '20px',
      color: '#f4ecff',
      wordWrap: { width: 780 },
      lineSpacing: 6,
    });
    const hint = this.add
      .text(GAME.WIDTH / 2 + 400, 462, 'SPACE ▸', { fontFamily: GAME.MONO, fontSize: '13px', color: '#c9b8d8' })
      .setOrigin(1, 1);
    layer.add([box, this.body, hint]);

    // Typewriter effect; a key press completes the line first.
    let shown = 0;
    this.typing?.remove();
    this.typing = this.time.addEvent({
      delay: 22,
      repeat: this.fullText.length - 1,
      callback: () => {
        shown += 1;
        this.body?.setText(this.fullText.slice(0, shown));
      },
    });
  }

  private advance(): void {
    if (this.typing && this.typing.getRepeatCount() > 0) {
      this.typing.remove();
      this.typing = undefined;
      this.body?.setText(this.fullText);
      return;
    }
    this.index += 1;
    if (this.index < this.pages.length) this.showPage();
    else if (this.index === this.pages.length) this.showCredits();
  }

  private showCredits(): void {
    this.layer?.destroy();
    const layer = this.add.container(0, 0).setDepth(DEPTH.overlay);
    this.layer = layer;
    // Reveal the ending illustration; the stats sit in a panel at the bottom.
    this.backdrop?.clearTint();
    this.shade?.setVisible(false);
    this.title?.setY(36);
    layer.add(this.add.rectangle(GAME.WIDTH / 2, 438, 640, 176, 0x0c0610, 0.82).setStrokeStyle(2, 0xe8b04a));
    const karma = save.totalKarma();
    const lines = [
      'THE END',
      `Final stage time   ${formatTime(this.result.timeSec)}`,
      `Run score          ${this.result.runScore}`,
      `Innocents harmed   ${karma}`,
      this.route === 'pacifist'
        ? 'You spared everyone. Pookie is very proud of you.'
        : 'Spare every citizen to see the other ending.',
    ];
    layer.add(
      this.add
        .text(GAME.WIDTH / 2, 358, lines.join('\n'), {
          fontFamily: GAME.MONO,
          fontSize: '16px',
          color: '#f4ecff',
          align: 'center',
          lineSpacing: 3,
        })
        .setOrigin(0.5, 0),
    );
    layer.add(
      new Button(this, GAME.WIDTH / 2, 494, 'Back to title', {
        primary: true,
        onClick: () => this.scene.start(SCENES.TITLE),
      }),
    );
    this.input.keyboard?.once('keydown-ENTER', () => this.scene.start(SCENES.TITLE));
  }
}
