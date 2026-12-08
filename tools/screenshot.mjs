#!/usr/bin/env node
/**
 * Dev helper: boot the game in headless Chromium, run a little script against
 * `window.__DECODIFY__`, and save a screenshot. Needs `npm run dev` running.
 *
 *   [SAVE_JSON='{...}'] [RUNLOG_JSON='{...}'] node tools/screenshot.mjs out.png "<js run in page>" [waitMs]
 *
 * The page script can be async and may use `game`; examples:
 *   "game.scene.start('Game', { levelId: '1' })"
 */
import { chromium } from '@playwright/test';

const [out = 'shot.png', script = '', wait = '1200'] = process.argv.slice(2);
const url = process.env.GAME_URL ?? 'http://localhost:5173/';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`);
});
// SAVE_JSON='{...}' seeds the save file before the game boots.
if (process.env.SAVE_JSON) {
  await page.addInitScript((json) => localStorage.setItem('decodify.save.v1', json), process.env.SAVE_JSON);
}
// RUNLOG_JSON='{...}' seeds the run log (what the NPC roasts are based on).
if (process.env.RUNLOG_JSON) {
  await page.addInitScript((json) => localStorage.setItem('decodify.runlog.v1', json), process.env.RUNLOG_JSON);
}
await page.goto(url);
await page.waitForFunction(() => window.__DECODIFY__?.isBooted);
await page.waitForTimeout(600);
if (script) {
  const result = await page.evaluate(`(async () => { const game = window.__DECODIFY__; ${script} })()`);
  if (result !== undefined) console.log(JSON.stringify(result));
}
await page.waitForTimeout(Number(wait));
await page.screenshot({ path: out });
for (const e of errors) console.log(e);
await browser.close();
