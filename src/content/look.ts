import type Phaser from 'phaser';

/** A texture + frame pair. */
export interface Look {
  key: string;
  frame: number;
  /** True when the real (generated) art is used, false for the placeholder. */
  art: boolean;
}

/**
 * Pick the generated art when its sheet was loaded, else the code-drawn
 * placeholder. Every entity goes through this, so missing art never breaks a level.
 */
export function pickLook(scene: Phaser.Scene, artKey: string, artFrame: number, fallbackKey: string, fallbackFrame = 0): Look {
  return scene.textures.exists(artKey)
    ? { key: artKey, frame: artFrame, art: true }
    : { key: fallbackKey, frame: fallbackFrame, art: false };
}
