import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { input } from '@/systems/InputManager';

type TouchAction = 'left' | 'right' | 'jump' | 'shoot' | 'grapple';

/**
 * On-screen controls for touch devices.
 *
 * They talk to the same InputManager as the keyboard, so the player code does
 * not know or care which one is in use. Add buttons here for new actions.
 */
export class TouchControls {
  private objects: Phaser.GameObjects.GameObject[] = [];

  constructor(private scene: Phaser.Scene) {
    scene.input.addPointer(3);

    this.makeButton(76, GAME.HEIGHT - 76, 38, '◀', 'left');
    this.makeButton(168, GAME.HEIGHT - 76, 38, '▶', 'right');
    this.makeButton(GAME.WIDTH - 84, GAME.HEIGHT - 92, 46, '⤒', 'jump');
    this.makeButton(GAME.WIDTH - 190, GAME.HEIGHT - 70, 34, '➶', 'shoot');
    this.makeButton(GAME.WIDTH - 110, GAME.HEIGHT - 196, 30, '⚓', 'grapple');
  }

  private makeButton(
    x: number,
    y: number,
    radius: number,
    glyph: string,
    action: TouchAction,
  ): void {
    const circle = this.scene.add
      .circle(x, y, radius, 0xffffff, 0.16)
      .setStrokeStyle(2, 0xffffff, 0.35)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: false });

    const label = this.scene.add
      .text(x, y, glyph, {
        fontFamily: GAME.FONT,
        fontSize: `${Math.round(radius * 0.8)}px`,
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);

    const press = (down: boolean) => {
      input.setTouch(action, down);
      circle.setFillStyle(0xffffff, down ? 0.34 : 0.16);
    };

    circle.on('pointerdown', () => press(true));
    circle.on('pointerup', () => press(false));
    circle.on('pointerout', () => press(false));
    circle.on('pointerupoutside', () => press(false));

    this.objects.push(circle, label);
  }

  destroy(): void {
    for (const action of ['left', 'right', 'jump', 'shoot', 'grapple'] as const) input.setTouch(action, false);
    this.objects.forEach((object) => object.destroy());
    this.objects = [];
  }
}
