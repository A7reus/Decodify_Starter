# Decodify: The Nerd Strikes Back

A 2D pixel-art platformer built on the Decodify starter (Phaser 3 + TypeScript + Vite) for **Decode December: Online Preliminary Hackathon**.

Your brother Chad became the Demon King and kidnapped your girlfriend, Pookie. Armed with a crossbow, a bag of potions and a strong opinion about family, the Nerd fights through Chad's kingdom to bring her home. How you treat the kingdom's people on the way decides how the story ends.

## Quickstart

Install **Node 22.12+ LTS**, then:

```bash
npm install
npm run dev
```

Open the printed URL, press Enter twice, and play. On Windows PowerShell, use `npm.cmd` if script execution is blocked.

## Controls

| Action | Keys |
| :--- | :--- |
| Move | `A` / `D` or Left / Right |
| Jump (hold for higher) | `Space`, `W`, `Z`, or Up |
| Shoot the crossbow | `J` or `X` |
| Grapple hook (once learned) | `K` or `C` near a glowing ring; jump or `K` again to let go |
| Drink a potion | `1` health, `2` shield, `3` invisibility |
| Talk | walk up to a character |
| Pause / restart | `Esc` or `P` / `R` |
| Mute sound | `M` |
| Unlock all stages (Stage Select) | `U` |
| Tuning panel | `~` (backtick) |

Touch devices get on-screen buttons automatically.

## Stages

| # | Stage | What is new |
| :-: | :--- | :--- |
| 1 | **The Dungeon** | Tutorial with Old Gus: movement, the crossbow, lanterns (checkpoints), potions, imp jailers and bats. |
| 3 | **Port City** | Townsfolk to protect, charging deckhands, diving gulls, the open sea, and the boss **Admiral Bilgefang**. Beating him teaches you the **grapple hook**. |
| 5 | **The Capitol** | Lava chasms crossed by swinging between rings, shielded hellguards, fireball-casting ember imps, and the two-phase final boss **Chad, the Demon King**. Pookie waits in a cage behind his throne. |

Stages 2 (Elior Forest) and 4 (Mount Zaltana, with the double jump) are planned. The story and progression already leave room for them.

## What changed from the starter

- **Health instead of lives.** You have 5 hearts. Spikes, lava and the sea cost one heart and put you back on solid ground. Losing every heart returns you to the last lantern at full health, and nothing respawns, so dying never farms coins.
- **Crossbow combat.** Bolts, enemy health, hit flashes and knockback. Shielded hellguards block shots from the front. Stomping still works on most enemies.
- **Potions.** Health heals 2 hearts. Shield makes you invulnerable for 6s. Invisibility makes enemies lose track of you for 7s. Pick them up and drink them from the HUD slots.
- **Karma.** Citizens and nobles are innocent. Harming them is counted per stage and decides the ending: spare everyone for *The Gentle Hero*, or become *The New Demon King*.
- **Boss fights.** When you enter an arena, a gate closes behind you and a boss health bar appears.
  - **Bilgefang** throws his anchor on a chain and belly-slams shockwaves.
  - **Chad** slams fire waves, casts fireball spreads and summons imps. At half health he takes his winged form and dives, rains fire and throws a slow giant orb.
- **Grapple hook.** Swinging is a real pendulum: pump by holding the direction you are swinging in, then let go to keep your momentum. Walls and floors still block you while you swing.
- **New look.** Everything you see was generated for this game (see credits): characters, enemies, bosses, tilesets, items, effects, HUD parts, exit doors, the logo, painted parallax backgrounds and full-screen illustrations. Tiles autotile from their neighbours. If a sheet is missing, a code-drawn placeholder takes its place, so the game never shows a broken image.
- **Story.** An illustrated intro tells how Chad ambushed the Nerd and Pookie. The title screen and the kingdom-map stage select use their own illustrations, and each ending has its own final picture.
- **Sound.** Every action has a sound effect, synthesised live with WebAudio (`src/systems/Sfx.ts`), so there are no audio files to load. It stays silent and safe where audio is unavailable.
- **New screens.** A HUD with hearts, potions, effect timers and the boss bar. A "knocked out" screen when you lose every heart. A stage-clear screen with time, falls and innocents harmed. A dialogue-driven ending with character portraits.
- **Bug fixes** to the starter, each with a regression test: level restart rollback, spring launches being clipped, pausing during death, input getting stuck, and others. See the git history.

## How it is built

- **Levels are JSON** (`src/levels/world1/stage*.json`): an ASCII map plus objects (`enemy.deckhand`, `boss.bilgefang`, `grapple`, `potion`, `citizen`, `checkpoint`…), all registered in `src/content/index.ts`. `npm run validate` checks every level.
- **Bosses** extend `src/entities/bosses/Boss.ts`, which handles the arena gate, the health bar, poses and the defeat hook. Each boss only writes its own attack pattern.
- **Art pipeline:** `tools/process_art.py` turns the raw generated images (kept outside the repo) into game-ready sheets. It slices the grid, scales everything to one consistent size, hardens alpha, quantizes the palette and adds a 1px outline. It writes `public/assets/game/manifest.json`, and the game loads only what the manifest lists.

## Credits

- **Art:** all art in `public/assets/game/` was generated by the team with ChatGPT (OpenAI) from our own prompts (characters, enemies, bosses, tilesets, items, effects, UI, doors, logo, backgrounds and illustrations), then processed with `tools/process_art.py`. Fallback placeholders are drawn in code (`src/core/placeholders.ts`).
- **Engine and starter:** [Phaser 3](https://phaser.io/) and the Decodify starter kit from the Decode December organizers.
- **Fonts:** system fonts only.

## Notes for judges

- On Stage Select, press **`U`** to unlock every stage. Stage 5 grants the grapple even if you skipped Bilgefang.
- `npm run check` passes: identity check, secret scan, level validation, typecheck, unit tests and build. `npm run test:e2e` runs the Playwright smoke and regression tests.

## Scripts and submission check

Run `npm run check` before submitting. It verifies that the `Decodify` name is intact, checks `src/` for hardcoded API keys, and runs `validate`, `typecheck`, `test`, and `build`.

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Start Vite dev server with hot reload |
| `npm run check` | Run Decodify identity check, secret scan, `validate`, `typecheck`, `test`, and `build` |
| `npm run build` | Type-check and build static files into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run Vitest unit tests |
| `npm run test:e2e` | Run Playwright smoke test (`npx playwright install chromium` once) |
| `npm run validate` | Validate every level JSON |
| `npm run format` | Run Prettier across the project |

## Deploying (optional)

`vite.config.ts` sets `base: './'`, so `dist/` works on Vercel, Netlify, or GitHub Pages. Never commit `.env.local` or put real provider keys in `VITE_` variables.

## Note for organizers and judges

Read [docs/Decodify_Problem_Statement.pdf](docs/Decodify_Problem_Statement.pdf) and [docs/CHALLENGES.md](docs/CHALLENGES.md) before kickoff. On Level Select, press **`U`** to unlock every level in a team's build immediately so you can reach custom levels in seconds.
