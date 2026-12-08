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
  // These tests are about the stage select and play, so start past the story intro.
  await page.addInitScript(() => {
    if (!localStorage.getItem('decodify.save.v1')) {
      localStorage.setItem('decodify.save.v1', JSON.stringify({ version: 1, unlocked: ['1'], best: {}, introSeen: true }));
    }
  });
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
      return game.scene.isActive('Game') && game.scene.getScene('Game').levelDef?.id === '2';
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
    // Last heart: the fall is fatal instead of a teleport back.
    (window as { __DECODIFY_STATE__?: AnyGame }).__DECODIFY_STATE__.hp = 1;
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

  // The Nerd then respawns on his own, healed, with one fall counted.
  await expect
    .poll(() => page.evaluate(() => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('Game').dying as boolean), {
      timeout: 15000,
    })
    .toBe(false);
  const state = await page.evaluate(() => {
    const s = (window as { __DECODIFY_STATE__?: AnyGame }).__DECODIFY_STATE__;
    return { hp: s.hp as number, maxHp: s.maxHp as number, deaths: s.deaths as number };
  });
  expect(state.deaths).toBe(1);
  expect(state.hp).toBe(state.maxHp);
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
    (window as { __DECODIFY_STATE__?: AnyGame }).__DECODIFY_STATE__.hp = 1;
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

test('the Nerd spawns standing on the floor, not sunk into it', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  for (const id of ['1', '2', '3', '4', '5']) {
    await page.evaluate((levelId) => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.start('Game', { levelId }), id);
    // Feet on the top face of the start tile's floor, once he has settled.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const scene = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('Game');
            const p = scene.player;
            if (!p?.body.blocked.down) return 'airborne';
            const start = scene.levelDef.playerStart;
            // First solid tile below the start tile.
            let row = start.y + 1;
            while (row < 40 && !scene.level.isSolidAt(start.x * 32 + 16, row * 32 + 16)) row++;
            const floorTop = row * 32;
            return Math.round(p.body.bottom) === floorTop ? 'ok' : `feet at ${p.body.bottom}, floor at ${floorTop}`;
          }),
        { timeout: 10_000 },
      )
      .toBe('ok');
  }
  expect(errors, errors.join('\n')).toEqual([]);
});

test('with the AI offline, the roasts fall back to the run log and nothing breaks', async ({ page }) => {
  const errors = collectErrors(page);
  // The model is unreachable: every call to the gateway fails.
  await page.route('**/llm/**', (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem(
      'decodify.runlog.v1',
      JSON.stringify({
        version: 1,
        hits: { 'a bat': 3 },
        knockouts: { 'a bat': 2 },
        kills: {},
        levels: {
          '1': {
            name: 'The Dungeon', attempts: 1, clears: 1, knockouts: 2, coinsGot: 18, coinsTotal: 18,
            secretFound: false, secretKind: 'scrunchie', chestsMissed: 0, potionsMissed: 0, citizensHarmed: 0, timeSec: 60,
          },
        },
        purchases: [], cursesFound: 0, potionsDrunk: 0,
      }),
    );
  });
  await boot(page);
  await page.evaluate(() => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.start('Shop'));
  await expect
    .poll(() => page.evaluate(() => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('Shop').quip.text), {
      timeout: 15_000,
    })
    .toContain("Pookie's scrunchie");

  // Old Gus in the forest opens with the template jab, then his own lines.
  await page.evaluate(() => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.start('Game', { levelId: '2' }));
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scene = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('Game');
        const gus = scene.groups?.npcs.getChildren().find((n: AnyGame) => n.npcName === 'Old Gus');
        return gus ? gus.dialogue[0] : '';
      }),
    )
    .toContain("Pookie's scrunchie");
  // The browser logs the refused requests themselves; anything else is a real error.
  const real = errors.filter((e) => !e.includes('Failed to load resource'));
  expect(real, real.join('\n')).toEqual([]);
});

test('the grapple hook works mid-air: zip to a ring, hang, jump off; and it bites enemies', async ({ page }) => {
  // Headless runs in parallel can drop to a few frames a second (the game slows rather than
  // skipping time), so the waits here are generous.
  test.setTimeout(90_000);
  const errors = collectErrors(page);
  await boot(page);
  // Stage 5 grants the grapple. Clear the enemies so nothing interrupts the ring part.
  await page.evaluate(() => (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.start('Game', { levelId: '5' }));
  await page.waitForTimeout(2500);
  const ring = await page.evaluate(() => {
    const scene = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('Game');
    const enemies = scene.groups.enemies.getChildren().filter((e: AnyGame) => !e.bossName);
    (window as AnyGame).__enemies = enemies.map((e: AnyGame) => ({ e, x: e.x, y: e.y }));
    enemies.forEach((e: AnyGame) => e.setActive(false).setVisible(false).body.enable = false);
    const point = scene.grapplePoints.slice().sort((a: AnyGame, b: AnyGame) => a.x - b.x)[0];
    // Airborne, below and to the left of the first ring, facing it.
    scene.player.placeAt(point.x - 150, point.y + 150);
    scene.player.body.setVelocity(0, 0);
    return { x: point.x, y: point.y };
  });
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK' })));
  await page.waitForTimeout(100);
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyK' })));
  const state = () =>
    page.evaluate(() => {
      const scene = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('Game');
      return { mode: scene.grapple.mode, x: scene.player.x, y: scene.player.y, vy: scene.player.body.velocity.y };
    });
  await expect.poll(async () => (await state()).mode, { timeout: 20_000 }).toBe('hang');
  const hanging = await state();
  expect(Math.abs(hanging.x - ring.x)).toBeLessThan(2);
  expect(hanging.y).toBeGreaterThan(ring.y);
  // Still hanging a moment later: no drift, no fall.
  await page.waitForTimeout(400);
  expect(await state()).toMatchObject({ mode: 'hang', x: hanging.x, y: hanging.y });
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })));
  await expect.poll(async () => (await state()).mode, { timeout: 20_000 }).toBe('idle');
  expect((await state()).y).toBeLessThan(hanging.y);
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })));

  // The hook deals damage: back at the start, bring back an ember imp (hellguards block
  // frontal hits with their shields) in front of the Nerd and throw at it.
  const hp = await page.evaluate(() => {
    const scene = (window as { __DECODIFY__?: AnyGame }).__DECODIFY__.scene.getScene('Game');
    const imp = (window as AnyGame).__enemies.find((entry: AnyGame) => entry.e.label === 'an ember imp');
    (window as AnyGame).__imp = imp.e;
    const e = imp.e;
    const start = scene.levelDef.playerStart;
    scene.player.placeAt(start.x * 32 + 16, (start.y + 1) * 32);
    scene.player.body.setVelocity(0, 0);
    scene.player.facing = 1;
    scene.player.setFlipX(false);
    e.setActive(true).setVisible(true).body.enable = true;
    e.body.reset(scene.player.x + 140, scene.player.y - 60);
    return e.hp;
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK' })));
  await expect
    .poll(() => page.evaluate(() => { const e = (window as AnyGame).__imp; return e.alive ? e.hp : 0; }), { timeout: 20_000 })
    .toBeLessThan(hp);
  expect(errors, errors.join('\n')).toEqual([]);
});
