import { registerEntity } from '@/core/Registry';
import { Coin } from '@/entities/Coin';
import { Goal } from '@/entities/Goal';
import { MovingPlatform } from '@/entities/MovingPlatform';
import { Npc } from '@/entities/Npc';
import { Walker } from '@/entities/enemies/Walker';
import { ART, OBJECT } from '@/content/art';
import { Checkpoint } from '@/entities/Checkpoint';
import { Citizen, type CitizenVariant } from '@/entities/Citizen';
import { Flyer } from '@/entities/enemies/Flyer';
import { DECKHAND, HELLGUARD, IMP_JAILER, Patroller, THORNLING } from '@/entities/enemies/Patroller';
import { Skarra } from '@/entities/bosses/Skarra';
import { Golem } from '@/entities/enemies/Golem';
import { SporeShooter } from '@/entities/enemies/SporeShooter';
import { Pickup } from '@/entities/Pickup';
import { Chest, Collectible, Crate, Gate, Lever, PressurePlate, createDecor } from '@/entities/Props';
import { GrapplePoint } from '@/entities/GrapplePoint';
import { Cage } from '@/entities/Cage';
import { Bilgefang } from '@/entities/bosses/Bilgefang';
import { Chad } from '@/entities/bosses/Chad';
import { POTION_KINDS, type PotionKind } from '@/systems/GameState';

/**
 * ┌──────────────────────────────────────────────────────────────────┐
 * │  YOUR GAME LIVES HERE                                            │
 * └──────────────────────────────────────────────────────────────────┘
 *
 * Every object in a level JSON is created by a factory registered below.
 * `"type": "coin"` in JSON -> the coin factory -> `new Coin(...)`.
 *
 * The built-ins are registered first. Add your own in the PARTICIPANT ZONE.
 *
 * The factory receives pixel coordinates (the level loader has already
 * converted the tile position for you).
 */

/* ------------------------------------------------------------ built-ins */

registerEntity('coin', (scene, spec) => new Coin(scene, spec.x, spec.y));

registerEntity('enemy.walker', (scene, spec) => new Walker(scene, spec.x, spec.y));

registerEntity('goal', (scene, spec) => new Goal(scene, spec.x, spec.y));

registerEntity('platform.moving', (scene, spec) => {
  return new MovingPlatform(scene, spec.x, spec.y, {
    dx: Number(spec.dx ?? 0),
    dy: Number(spec.dy ?? 0),
    speed: Number(spec.speed ?? 80),
  });
});

registerEntity('npc.keeper', (scene, spec) => {
  return new Npc(scene, spec.x, spec.y, {
    name: String(spec.name ?? 'Keeper'),
    lines: Array.isArray(spec.lines) ? spec.lines.map(String) : [],
    // Optional: `"texture": "npc-smith"` in level JSON after preloading
    // `assets/npc-smith.png`. See docs/CHARACTERS.md.
    texture: typeof spec.texture === 'string' ? spec.texture : undefined,
  });
});

/* ---------------------------------------------- Decodify: Rescue Pookie */

registerEntity('enemy.imp', (scene, spec) => new Patroller(scene, spec.x, spec.y, IMP_JAILER));
registerEntity('enemy.deckhand', (scene, spec) => new Patroller(scene, spec.x, spec.y, DECKHAND));
registerEntity('enemy.thornling', (scene, spec) => new Patroller(scene, spec.x, spec.y, THORNLING));
registerEntity('enemy.spore', (scene, spec) => new SporeShooter(scene, spec.x, spec.y));
registerEntity('enemy.golem', (scene, spec) => new Golem(scene, spec.x, spec.y));
registerEntity('enemy.wisp', (scene, spec) => new Flyer(scene, spec.x, spec.y, 'frost'));
registerEntity('enemy.hellguard', (scene, spec) => new Patroller(scene, spec.x, spec.y, HELLGUARD));
registerEntity('enemy.bat', (scene, spec) => new Flyer(scene, spec.x, spec.y, 'swoop'));
registerEntity('enemy.gull', (scene, spec) => new Flyer(scene, spec.x, spec.y, 'dive'));
registerEntity('enemy.emberimp', (scene, spec) => new Flyer(scene, spec.x, spec.y, 'caster'));

registerEntity('citizen', (scene, spec) => {
  const variant = Number(spec.variant ?? 0);
  return new Citizen(scene, spec.x, spec.y, (variant === 1 || variant === 2 ? variant : 0) as CitizenVariant);
});

/**
 * Bosses. `arenaLeft` is the tile column where the fight starts (a wall rises
 * one tile behind it); Chad also needs `arenaRight` to keep his flight inside.
 */
registerEntity('boss.bilgefang', (scene, spec) => new Bilgefang(scene, spec.x, spec.y, Number(spec.arenaLeft ?? 0)));
registerEntity('boss.skarra', (scene, spec) =>
  new Skarra(scene, spec.x, spec.y, Number(spec.arenaLeft ?? 0), Number(spec.arenaRight ?? 0)),
);
registerEntity('boss.chad', (scene, spec) =>
  new Chad(scene, spec.x, spec.y, Number(spec.arenaLeft ?? 0), Number(spec.arenaRight ?? 0)),
);

/** A ring the grapple can hook. */
registerEntity('grapple', (scene, spec) => new GrapplePoint(scene, spec.x, spec.y));

/** Pookie's cage: opens when the final boss falls. */
registerEntity('cage', (scene, spec) => new Cage(scene, spec.x, spec.y));

registerEntity('checkpoint', (scene, spec) => new Checkpoint(scene, spec.x, spec.y));

registerEntity('potion', (scene, spec) => {
  const kind = POTION_KINDS.find((k) => k === spec.kind) ?? 'health';
  return new Pickup(scene, spec.x, spec.y, kind);
});

/** Story characters. Each takes its lines from level JSON. */
const CAST = {
  'npc.gus': { name: 'Old Gus', texture: ART.gus, idleFrames: [0, 2], flip: false },
  'npc.mog': { name: 'Mog', texture: ART.mog, idleFrames: [0, 2], flip: false },
  'npc.pookie': { name: 'Pookie', texture: ART.pookie, idleFrames: [2, 2], flip: true },
} as const;

for (const [type, cast] of Object.entries(CAST)) {
  registerEntity(type, (scene, spec) =>
    new Npc(scene, spec.x, spec.y, {
      name: cast.name,
      lines: Array.isArray(spec.lines) ? spec.lines.map(String) : [],
      texture: cast.texture,
      idleFrames: [...cast.idleFrames],
      flip: spec.flip === undefined ? cast.flip : Boolean(spec.flip),
    }),
  );
}

/* ---------------------------------------------------------------- props */

const optString = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);
const potionKind = (value: unknown): PotionKind | undefined => POTION_KINDS.find((k) => k === value);

/** Breakable crate. `drop`: "coins", "key" or a potion kind. */
registerEntity('crate', (scene, spec) => new Crate(scene, spec.x, spec.y, optString(spec.drop)));
/** Treasure chest. `coins` (default 8), optional `potion`. */
registerEntity('chest', (scene, spec) => new Chest(scene, spec.x, spec.y, Number(spec.coins ?? 8), potionKind(spec.potion)));
/** Iron gate. `id` links it to levers/plates; `locked: true` needs a key instead. */
registerEntity('gate', (scene, spec) => new Gate(scene, spec.x, spec.y, String(spec.id ?? ''), spec.locked === true));
registerEntity('lever', (scene, spec) => new Lever(scene, spec.x, spec.y, String(spec.target ?? '')));
registerEntity('plate', (scene, spec) => new PressurePlate(scene, spec.x, spec.y, String(spec.target ?? '')));
registerEntity('key', (scene, spec) => new Collectible(scene, spec.x, spec.y, 'key'));
registerEntity('sack', (scene, spec) => new Collectible(scene, spec.x, spec.y, 'sack'));
/** Secret collectible: `kind` crystal | scroll | scrunchie; a scroll can carry `text`. */
registerEntity('secret', (scene, spec) => {
  const kind = (['crystal', 'scroll', 'scrunchie'] as const).find((k) => k === spec.kind) ?? 'crystal';
  return new Collectible(scene, spec.x, spec.y, kind, optString(spec.text));
});
/** Decoration: `kind` banner | celldoor | shopsign. */
registerEntity('decor', (scene, spec) => createDecor(scene, spec.x, spec.y, String(spec.kind ?? 'banner')));
/** Tutorial signpost with lines, like an NPC with no name. */
registerEntity('sign', (scene, spec) =>
  scene.textures.exists(ART.objects)
    ? new Npc(scene, spec.x, spec.y, {
        name: '',
        lines: Array.isArray(spec.lines) ? spec.lines.map(String) : [],
        texture: ART.objects,
        idleFrames: [OBJECT.sign],
      })
    : new Npc(scene, spec.x, spec.y, { name: 'Sign', lines: Array.isArray(spec.lines) ? spec.lines.map(String) : [] }),
);
