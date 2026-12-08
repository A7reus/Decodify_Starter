import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { backgroundKey, tilesetKey } from '@/content/art';
import { TILE_FRAME } from '@/utils/autotile';
import type { Theme } from '@/types';

/**
 * Cheap parallax backdrop: three layers of shapes at different scroll factors.
 * No textures, no assets. Swap in tile sprites if you want a richer look.
 */
export function createBackground(scene: Phaser.Scene, theme: Theme, widthPx: number): void {
  scene.cameras.main.setBackgroundColor(theme.sky);

  // Painted far background from the art pipeline, repeated sideways.
  const bgKey = theme.tiles ? backgroundKey(theme.tiles) : '';
  if (bgKey && scene.textures.exists(bgKey)) {
    const factor = 0.3;
    const span = widthPx * factor + GAME.WIDTH;
    for (let x = 0, i = 0; x < span; x += GAME.WIDTH, i++) {
      scene.add
        .image(x, 0, bgKey)
        .setOrigin(0)
        // Mirror every other copy: the painting's edges don't tile, mirrored edges always meet.
        .setFlipX(i % 2 === 1)
        .setDisplaySize(GAME.WIDTH, GAME.HEIGHT)
        .setScrollFactor(factor, 0)
        .setDepth(DEPTH.background)
        // Dim the painting a little so the playfield reads in front of it.
        .setTint(0xa8a4b4);
    }
    addNearLayer(scene, `${bgKey}-near`, widthPx);
    return;
  }

  // Indoor placeholder: the tileset's background-wall tile, darkened, in parallax.
  const wallKey = theme.tiles ? tilesetKey(theme.tiles) : '';
  const fallbackKey = theme.tilesFallback ? tilesetKey(theme.tilesFallback.name) : '';
  const wallTexture = scene.textures.exists(wallKey) ? wallKey : scene.textures.exists(fallbackKey) ? fallbackKey : '';
  if (theme.backdrop === 'wall' && wallTexture) {
    const factor = 0.55;
    const wall = scene.add
      .tileSprite(0, 0, widthPx * factor + GAME.WIDTH, GAME.HEIGHT * 2, wallTexture, TILE_FRAME.wall)
      .setOrigin(0)
      .setScrollFactor(factor, 0.55)
      .setDepth(DEPTH.background)
      .setTint(theme.tilesFallback && wallTexture === fallbackKey ? theme.tilesFallback.tint : 0xffffff)
      .setAlpha(0.55);
    wall.setTileScale(2, 2);
    // Pools of torchlight so the wall isn't a flat pattern.
    const glow = scene.add.graphics().setScrollFactor(factor, 0.55).setDepth(DEPTH.background + 1);
    for (let x = 160; x < widthPx * factor + GAME.WIDTH; x += 420) {
      // Many faint rings approximate a soft radial falloff.
      for (let r = 170; r > 10; r -= 16) {
        glow.fillStyle(theme.accent, 0.018);
        glow.fillCircle(x, 210, r);
      }
    }
    return;
  }

  if (!theme.outdoor && theme.backdrop) {
    // Indoor theme with no art at all: keep it dark and simple.
    return;
  }

  // Sun / moon, pinned to the camera.
  const sun = scene.add
    .graphics()
    .setScrollFactor(0)
    .setDepth(DEPTH.hills - 1);
  sun.fillStyle(0xffffff, 0.18);
  sun.fillCircle(GAME.WIDTH - 150, 110, 80);
  sun.fillStyle(0xffffff, 0.3);
  sun.fillCircle(GAME.WIDTH - 150, 110, 52);

  const farWidth = widthPx * 0.25 + GAME.WIDTH;
  const far = scene.add.graphics().setScrollFactor(0.25).setDepth(DEPTH.hills);
  far.fillStyle(theme.hillFar, 1);
  for (let x = -80; x < farWidth + 200; x += 180) {
    far.fillEllipse(x, GAME.HEIGHT - 6, 340, 220);
  }

  const nearWidth = widthPx * 0.45 + GAME.WIDTH;
  const near = scene.add
    .graphics()
    .setScrollFactor(0.45)
    .setDepth(DEPTH.hills + 1);
  near.fillStyle(theme.hillNear, 1);
  for (let x = 40; x < nearWidth + 200; x += 240) {
    near.fillEllipse(x, GAME.HEIGHT + 18, 420, 210);
  }

  const cloudWidth = widthPx * 0.1 + GAME.WIDTH;
  const clouds = scene.add.graphics().setScrollFactor(0.1).setDepth(DEPTH.clouds);
  clouds.fillStyle(theme.cloud, 0.75);
  let seed = 3;
  for (let x = 0; x < cloudWidth + 300; x += 260) {
    const y = 70 + ((seed = (seed * 7 + 5) % 11) / 11) * 110;
    clouds.fillEllipse(x, y, 150, 34);
    clouds.fillEllipse(x + 50, y - 12, 100, 30);
  }
}

/** Silhouette mid-layer (transparent top half), tiled sideways at 0.6 parallax. */
function addNearLayer(scene: Phaser.Scene, key: string, widthPx: number): void {
  if (!scene.textures.exists(key)) return;
  const factor = 0.6;
  scene.add
    .tileSprite(0, 0, widthPx * factor + GAME.WIDTH, GAME.HEIGHT, key)
    .setOrigin(0)
    .setScrollFactor(factor, 0)
    .setDepth(DEPTH.hills)
    .setAlpha(0.9);
}
