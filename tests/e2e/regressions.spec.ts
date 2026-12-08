import { expect, test, type Page } from '@playwright/test';

/**
 * Regression tests for bugs fixed in the starter. Each test names the bug.
 */

type AnyGame = any;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function isActive(page: Page, key: string): Promise<boolean> {
  return page.evaluate(
    (k) => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.isActive(k),
    key,
  );
}

async function boot(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => Boolean((window as { __DECODIFY__?: AnyGame }).__DECODIFY__?.isBooted));
  await page.waitForTimeout(700);
  await expect.poll(() => isActive(page, 'Title')).toBe(true);
}

async function toLevel(page: Page): Promise<void> {
  await boot(page);
  await page.keyboard.press('Enter');
  await expect.poll(() => isActive(page, 'LevelSelect')).toBe(true);
  await page.keyboard.press('Enter');
  await expect.poll(() => isActive(page, 'Game')).toBe(true);
  await page.waitForTimeout(400);
}

test('level select keyboard works after revisiting and pressing U', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  await page.keyboard.press('Enter');
  await expect.poll(() => isActive(page, 'LevelSelect')).toBe(true);

  // Leave and come back, then unlock everything (U restarts the scene).
  await page.keyboard.press('Escape');
  await expect.poll(() => isActive(page, 'Title')).toBe(true);
  await page.keyboard.press('Enter');
  await expect.poll(() => isActive(page, 'LevelSelect')).toBe(true);
  await page.keyboard.press('u');
  await page.waitForTimeout(300);

  const cardCount = await page.evaluate(
    () => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('LevelSelect').cards.length,
  );
  const levelCount = await page.evaluate(() =>
    (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene
      .getScene('LevelSelect')
      .cards.filter((c: AnyGame) => c.container.active).length,
  );
  expect(cardCount).toBe(levelCount);

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    () => {
      const game = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__;
      return game.scene.isActive('Game') && game.scene.getScene('Game').levelDef?.id === '1-2';
    },
    null,
    { timeout: 5000 },
  );
  expect(errors, errors.join('\n')).toEqual([]);
});

test('R during the death animation does not restart the level', async ({ page }) => {
  const errors = collectErrors(page);
  await toLevel(page);

  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    scene.player.y = scene.level.heightPx + 500;
  });
  await page.waitForTimeout(100);
  await page.keyboard.press('r');
  await page.waitForTimeout(100);

  // A restart would have re-run create() and cleared `dying`.
  const dying = await page.evaluate(
    () => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('Game').dying as boolean,
  );
  expect(dying).toBe(true);

  // The death transition then restarts on its own with one life lost.
  await page.waitForTimeout(1200);
  const lives = await page.evaluate(
    () => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('Hud').livesText.text as string,
  );
  expect(lives).toBe('♥♥♡');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('walking off the left edge is blocked by the world wall', async ({ page }) => {
  const errors = collectErrors(page);
  await toLevel(page);
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(2500);
  await page.keyboard.up('ArrowLeft');
  const state = await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    return { x: scene.player.body.left as number, dying: scene.dying as boolean };
  });
  expect(state.x).toBeGreaterThanOrEqual(0);
  expect(state.dying).toBe(false);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('pause is ignored while dying and the pause overlay draws above the HUD', async ({ page }) => {
  const errors = collectErrors(page);
  await toLevel(page);

  await page.keyboard.press('Escape');
  await expect.poll(() => isActive(page, 'Pause')).toBe(true);
  const order = await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__;
    return {
      pause: game.scene.getIndex('Pause') as number,
      hud: game.scene.getIndex('Hud') as number,
    };
  });
  expect(order.pause).toBeGreaterThan(order.hud);
  await page.keyboard.press('Escape');
  await expect.poll(() => isActive(page, 'Pause')).toBe(false);

  // Kill the player, then try the HUD pause path during the death animation.
  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    scene.player.y = scene.level.heightPx + 500;
  });
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    const game = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__;
    game.scene.getScene('Hud').pauseGame();
  });
  expect(await isActive(page, 'Pause')).toBe(false);
  expect(errors, errors.join('\n')).toEqual([]);
});
