import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { ART, FX, ITEM, OBJECT } from '@/content/art';
import { bus } from '@/core/EventBus';
import { PH } from '@/core/placeholders';
import { Coin } from '@/entities/Coin';
import { Pickup } from '@/entities/Pickup';
import type { GameScene } from '@/scenes/GameScene';
import { gameState, POTION_KINDS, type PotionKind } from '@/systems/GameState';
import { sfx } from '@/systems/Sfx';

/**
 * Level props from `objects.png` and `items.png`: breakable crates, chests,
 * locked gates with keys, levers, pressure plates, secret collectibles and
 * plain decorations. All are plain level-JSON objects (see content/index.ts).
 */

const FLOOR = GAME.TILE_SIZE / 2;
const hasObjects = (scene: Phaser.Scene) => scene.textures.exists(ART.objects);

/** Something the Nerd can touch (chests, levers, plates, collectibles). */
export interface Touchable {
  touch(scene: GameScene): void;
}

/** Something a crossbow bolt can hit (crates, levers). */
export interface Shootable {
  shot(scene: GameScene): void;
}

/** A static sprite standing on the floor of its tile. */
abstract class FloorProp extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.StaticBody;

  constructor(scene: GameScene, x: number, y: number, frame: number, fallback: string, body: { w: number; h: number }) {
    const drawn = hasObjects(scene);
    super(scene, x, y + FLOOR, drawn ? ART.objects : fallback, drawn ? frame : 0);
    this.setOrigin(0.5, 1);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.body.setSize(body.w, body.h);
    this.body.setOffset((this.width - body.w) / 2, this.height - body.h);
    this.setDepth(DEPTH.items - 1);
  }
}

/** Wooden crate: two bolts (or one stomp-through) to break, may hold loot. */
export class Crate extends FloorProp implements Shootable {
  private hp = 2;
  constructor(
    scene: GameScene,
    x: number,
    y: number,
    private readonly drop?: string,
  ) {
    super(scene, x, y, OBJECT.crate, PH.cage, { w: 32, h: 32 });
    if (!hasObjects(scene)) this.setDisplaySize(32, 32).setTint(0x9a6a3a);
    scene.groups.blockers.add(this);
  }

  shot(scene: GameScene): void {
    if (!this.active) return;
    this.hp -= 1;
    sfx.play('hit');
    scene.flashFx(this.x, this.y - 16, FX.sparkSmall, 1);
    if (this.hp > 0) {
      if (hasObjects(scene)) this.setFrame(OBJECT.crateCracked);
      scene.tweens.add({ targets: this, x: this.x + 2, duration: 40, yoyo: true, repeat: 2 });
      return;
    }
    this.smash(scene);
  }

  private smash(scene: GameScene): void {
    const x = this.x;
    const y = this.y - 16;
    scene.flashFx(x, y, FX.dustBig, 1.6);
    scene.burst(x, y, 0xb07a44, 12);
    sfx.play('kill');
    this.destroy();
    if (!this.drop) return;
    if (this.drop === 'coins') {
      for (let i = -1; i <= 1; i++) new Coin(scene, x + i * 14, y - 6);
    } else if ((POTION_KINDS as string[]).includes(this.drop)) {
      new Pickup(scene, x, y - 4, this.drop as PotionKind);
    } else if (this.drop === 'key') {
      new Collectible(scene, x, y - 4, 'key');
    }
  }
}

/** Treasure chest: opens on touch for a pile of coins (and maybe a potion). */
export class Chest extends FloorProp implements Touchable {
  private opened = false;
  get isOpen(): boolean {
    return this.opened;
  }
  constructor(
    scene: GameScene,
    x: number,
    y: number,
    private readonly coins = 8,
    private readonly potion?: PotionKind,
  ) {
    super(scene, x, y, OBJECT.chest, PH.cage, { w: 36, h: 30 });
    if (!hasObjects(scene)) this.setDisplaySize(36, 30).setTint(0xc89a40);
    scene.groups.props.add(this);
  }

  touch(scene: GameScene): void {
    if (this.opened) return;
    this.opened = true;
    if (hasObjects(scene)) this.setFrame(OBJECT.chestOpen);
    sfx.play('coin');
    gameState.addCoin(this.coins);
    scene.flashFx(this.x, this.y - 30, FX.burst, 1.8);
    scene.popNumber(this.x, this.y - 50, `+${this.coins}`, '#ffd166');
    if (this.potion) new Pickup(scene, this.x, this.y - 50, this.potion);
  }
}

/** Iron bars blocking the way. Opened by a key (if `locked`) or a lever/plate with the same id. */
export class Gate extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.StaticBody;
  isOpen = false;

  constructor(
    scene: GameScene,
    x: number,
    y: number,
    readonly gateId: string,
    readonly locked: boolean,
  ) {
    const drawn = hasObjects(scene);
    super(scene, x, y + FLOOR, drawn ? ART.objects : PH.cage, drawn ? OBJECT.cellDoor : 0);
    this.setOrigin(0.5, 1).setDisplaySize(36, 96);
    if (locked) this.setTint(0xd8c890);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.body.setSize(32, 96);
    this.setDepth(DEPTH.items);
    scene.groups.blockers.add(this);
    if (locked) {
      // A little key icon so the player knows what it wants.
      const icon = drawn && scene.textures.exists(ART.items) ? scene.add.image(x, y + FLOOR - 110, ART.items, ITEM.key).setScale(0.7) : undefined;
      icon?.setDepth(DEPTH.items);
      if (icon) scene.tweens.add({ targets: icon, y: icon.y - 4, duration: 600, yoyo: true, repeat: -1 });
      this.once('opened', () => icon?.destroy());
    }
  }

  /** The Nerd walked into it: a locked gate takes a key if he has one. */
  bump(): void {
    if (this.isOpen || !this.locked) return;
    if (gameState.useKey()) {
      this.open();
    } else if (!this.getData('warned')) {
      this.setData('warned', true);
      bus.emit('toast', { text: 'Locked. There must be a key somewhere.' });
    }
  }

  open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.emit('opened');
    this.body.enable = false;
    sfx.play('gate');
    this.scene.tweens.add({ targets: this, y: this.y - 90, alpha: 0, duration: 700, ease: 'Quad.easeIn' });
  }
}

/** Pull it (touch) or shoot it: opens every gate with the same id. */
export class Lever extends FloorProp implements Touchable, Shootable {
  private pulled = false;
  constructor(
    scene: GameScene,
    x: number,
    y: number,
    private readonly target: string,
  ) {
    super(scene, x, y, OBJECT.leverLeft, PH.cage, { w: 30, h: 30 });
    if (!hasObjects(scene)) this.setDisplaySize(24, 30);
    scene.groups.props.add(this);
  }
  touch(scene: GameScene): void {
    this.pull(scene);
  }
  shot(scene: GameScene): void {
    this.pull(scene);
  }
  private pull(scene: GameScene): void {
    if (this.pulled) return;
    this.pulled = true;
    if (hasObjects(scene)) this.setFrame(OBJECT.leverRight);
    sfx.play('block');
    scene.openGates(this.target);
  }
}

/** Step on it to open the gates with the same id. */
export class PressurePlate extends FloorProp implements Touchable {
  private pressed = false;
  constructor(
    scene: GameScene,
    x: number,
    y: number,
    private readonly target: string,
  ) {
    super(scene, x, y, OBJECT.plate, PH.cage, { w: 30, h: 10 });
    if (!hasObjects(scene)) this.setDisplaySize(30, 8);
    scene.groups.props.add(this);
  }
  touch(scene: GameScene): void {
    if (this.pressed) return;
    this.pressed = true;
    this.y += 3;
    this.setTint(0x9adfff);
    sfx.play('block');
    scene.openGates(this.target);
  }
}

export type CollectibleKind = 'key' | 'crystal' | 'scroll' | 'scrunchie' | 'sack' | 'heart';
const COLLECTIBLE_FRAME: Record<CollectibleKind, number> = {
  key: ITEM.key,
  crystal: ITEM.crystal,
  scroll: ITEM.scroll,
  scrunchie: ITEM.scrunchie,
  sack: ITEM.sack,
  heart: ITEM.heart,
};

/** Keys, coin sacks and the secret collectibles (crystal, lore scroll, Pookie's scrunchie). */
export class Collectible extends Phaser.Physics.Arcade.Sprite implements Touchable {
  declare body: Phaser.Physics.Arcade.StaticBody;
  private taken = false;

  constructor(
    scene: GameScene,
    x: number,
    y: number,
    readonly kind: CollectibleKind,
    private readonly text?: string,
  ) {
    const drawn = scene.textures.exists(ART.items);
    super(scene, x, y, drawn ? ART.items : PH.coin, drawn ? COLLECTIBLE_FRAME[kind] : 0);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.body.setSize(24, 24);
    this.setDepth(DEPTH.items);
    scene.groups.props.add(this);
    if (kind === 'heart') {
      // Dropped by a defeated enemy: blinks, then vanishes if left alone.
      this.setScale(0.8);
      scene.time.delayedCall(6000, () => this.active && !this.taken && scene.tweens.add({ targets: this, alpha: 0.2, duration: 120, yoyo: true, repeat: 8 }));
      scene.time.delayedCall(8200, () => this.active && !this.taken && this.destroy());
    } else if (kind !== 'key' && kind !== 'sack') {
      // Secrets glint so a sharp eye can spot them.
      scene.tweens.add({ targets: this, alpha: 0.65, duration: 500, yoyo: true, repeat: -1 });
    }
    scene.tweens.add({ targets: this, y: y - 5, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  touch(scene: GameScene): void {
    if (this.taken) return;
    this.taken = true;
    this.body.enable = false;
    scene.tweens.killTweensOf(this);
    scene.tweens.add({ targets: this, y: this.y - 24, alpha: 0, scale: 1.8, duration: 260, onComplete: () => this.destroy() });
    scene.flashFx(this.x, this.y, FX.burst, 1.5);
    // Hearts and coin sacks are small finds; keys and secrets get the fanfare.
    sfx.play(this.kind === 'heart' || this.kind === 'sack' ? 'potion' : 'relic');
    if (this.kind === 'heart') {
      const healed = gameState.heal(1);
      scene.popNumber(this.x, this.y - 20, healed > 0 ? '+1 ♥' : '+50', healed > 0 ? '#ff6b81' : '#ffd166');
      if (healed === 0) gameState.addScore(50);
    } else if (this.kind === 'key') {
      gameState.addKey();
      bus.emit('toast', { text: 'Got a key. It opens a locked gate.' });
    } else if (this.kind === 'sack') {
      gameState.addCoin(10);
      scene.popNumber(this.x, this.y - 20, '+10', '#ffd166');
    } else {
      gameState.findSecret();
      const found: Record<string, string> = {
        crystal: 'Secret found: a golden crystal shard!',
        scrunchie: "Secret found: Pookie's scrunchie. She'll want this back.",
        scroll: 'Secret found: a lore scroll.',
      };
      bus.emit('toast', { text: this.text ? `"${this.text}"` : (found[this.kind] ?? 'Secret found!') });
    }
  }
}

const DECOR_FRAME: Record<string, number> = {
  banner: OBJECT.banner,
  celldoor: OBJECT.cellDoor,
  shopsign: OBJECT.shopSign,
  chest: OBJECT.chestOpen,
};

/** Pure decoration from objects.png: banners, broken cell doors, the shop sign. */
export function createDecor(scene: GameScene, x: number, y: number, kind: string): Phaser.GameObjects.GameObject {
  // No art: decorations are optional, so leave an empty marker.
  if (!hasObjects(scene)) return scene.add.zone(x, y, 1, 1);
  return scene.add
    .image(x, y + FLOOR, ART.objects, DECOR_FRAME[kind] ?? OBJECT.banner)
    .setOrigin(0.5, 1)
    .setDepth(DEPTH.items - 2);
}
