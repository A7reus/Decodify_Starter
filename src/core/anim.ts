import Phaser from 'phaser';

/** Create (once) a looping animation over every frame of a strip texture. */
export function ensureLoop(scene: Phaser.Scene, texture: string, frameRate = 6, frames?: number[]): string {
  const key = `${texture}-loop${frames ? `-${frames.join('_')}` : ''}`;
  if (!scene.anims.exists(key)) {
    scene.anims.create({
      key,
      frames: frames
        ? frames.map((frame) => ({ key: texture, frame }))
        : scene.anims.generateFrameNumbers(texture),
      frameRate,
      repeat: -1,
    });
  }
  return key;
}
