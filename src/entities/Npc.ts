import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { ensureLoop } from '@/core/anim';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';

export interface NpcOptions {
  name: string;
  lines: string[];
  /** Optional texture key. Defaults to the built-in robot. */
  texture?: string;
  /** For 64x64 character sheets: frames to loop while idle. */
  idleFrames?: number[];
  /** Mirror the art (sheets drawn facing the other way). */
  flip?: boolean;
}

/**
 * A friendly NPC with a speech bubble.
 *
 * This is the smallest possible "my own content" example: give it a name and
 * some lines in level JSON and it is alive. See docs/CHALLENGES.md.
 */
export class Npc extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.StaticBody;

  readonly npcName: string;
  private lines: string[];
  private lineIndex = 0;
  private nextTalkAt = 0;
  private bubble?: Phaser.GameObjects.Text;
  private label: Phaser.GameObjects.Text;
  private bubbleY = -24;

  constructor(scene: GameScene, x: number, y: number, options: NpcOptions) {
    const large = Boolean(options.idleFrames);
    // 64x64 sheets stand on the tile floor: shift up so the feet line up.
    super(scene, x, large ? y - 16 : y, options.texture ?? TEX.npc, options.idleFrames?.[0] ?? 0);
    this.npcName = options.name;
    this.lines = options.lines.length > 0 ? options.lines : ['...'];

    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.setDepth(DEPTH.npcs);
    if (large) {
      this.body.setSize(40, 44);
      this.body.setOffset(12, 19);
      if (options.idleFrames && options.texture) {
        this.play(ensureLoop(scene, options.texture, 2, options.idleFrames));
      }
    } else {
      this.body.setSize(26, 28);
      this.body.setOffset(3, 4);
    }
    this.setFlipX(Boolean(options.flip));
    scene.groups.npcs.add(this);
    this.bubbleY = large ? -26 : -24;

    this.label = scene.add
      .text(x, y + 19, this.npcName, {
        fontFamily: GAME.FONT,
        fontSize: '12px',
        color: '#ffe9a8',
        stroke: '#1a1020',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.npcs);

    this.once('destroy', () => {
      this.label.destroy();
      this.bubble?.destroy();
    });
  }

  /**
   * Replace the dialogue and restart at the first line.
   *
   * Use this for dynamic dialogue: give the NPC fallback lines in level JSON,
   * then swap in generated lines when (and if) they arrive. See docs/AI.md.
   */
  /** The current dialogue, in order. */
  get dialogue(): readonly string[] {
    return this.lines;
  }

  /** True once the player has heard at least one line. */
  get hasSpoken(): boolean {
    return this.lineIndex > 0;
  }

  setLines(lines: string[]): void {
    if (lines.length === 0) return;
    this.lines = lines;
    this.lineIndex = 0;
  }

  /** Show the next line. Ignored if the player is still reading. */
  talk(time: number): void {
    if (time < this.nextTalkAt) return;
    this.nextTalkAt = time + 1200;

    const line = this.lines[this.lineIndex % this.lines.length];
    this.lineIndex += 1;
    this.showBubble(line);
  }

  private showBubble(line: string): void {
    this.bubble?.destroy();

    const bubble = this.scene.add
      .text(this.x, this.y + this.bubbleY, line, {
        fontFamily: GAME.FONT,
        fontSize: '12px',
        color: '#0d1117',
        backgroundColor: '#f4f8ff',
        padding: { x: 8, y: 6 },
        align: 'center',
        wordWrap: { width: 200 },
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.npcs + 1)
      .setAlpha(0);

    this.bubble = bubble;

    this.scene.tweens.add({
      targets: bubble,
      alpha: 1,
      y: bubble.y - 6,
      duration: 140,
      ease: 'Back.easeOut',
    });

    this.scene.time.delayedCall(3600, () => {
      if (this.bubble !== bubble) return;
      this.scene.tweens.add({
        targets: bubble,
        alpha: 0,
        duration: 200,
        onComplete: () => {
          if (this.bubble === bubble) this.bubble = undefined;
          bubble.destroy();
        },
      });
    });
  }
}
