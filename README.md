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
| Double jump (once learned) | jump again in mid-air |
| Shoot the crossbow | `J` or `X` |
| Grapple hook (once learned) | `K` or `C`, on the ground or in the air: zips you to a glowing ring, or bites an enemy. While hanging, `Space` jumps off (hold a direction to leap that way); `K` or `Down` drops |
| Drink a potion | `1` health, `2` shield, `3` invisibility |
| Talk | walk up to a character |
| Pause / restart | `Esc` or `P` / `R` |
| Mute sound | `M` |
| Mog's shop (Stage Select, stage clear) | `S` |
| Unlock all stages (Stage Select) | `U` |
| Tuning panel | `~` (backtick) |

Touch devices get on-screen buttons automatically.

## Stages

| # | Stage | What is new |
| :-: | :--- | :--- |
| 1 | **The Dungeon** | Tutorial with Old Gus: movement, the crossbow, lanterns (checkpoints), potions, imp jailers and bats. |
| 2 | **Elior Forest** | Thornlings you must never stomp, spore shooters that lob arcing spores, mushroom springs up to the canopy, a ravine, and a locked gate whose key hides in a crate. |
| 3 | **Port City** | Townsfolk to protect, charging deckhands, diving gulls, the open sea, and the boss **Admiral Bilgefang**. Beating him teaches you the **grapple hook**. |
| 4 | **Mount Zaltana** | Grapple hops over icicle crevasses, rock golems that slam the ground (be in the air when the fists come down), ice-throwing frost wisps, and the harpy boss **General Skarra**. Beating her teaches you the **double jump**. |
| 5 | **The Capitol** | Lava chasms crossed by hooking from ring to ring, shielded hellguards, fireball-casting ember imps, and the two-phase final boss **Chad, the Demon King**. Pookie waits in a cage behind his throne. |

## What changed from the starter

- **Health instead of lives.** You have 5 hearts. Spikes, lava and the sea cost one heart and put you back on solid ground. Losing every heart returns you to the last lantern at full health, and nothing respawns, so dying never farms coins.
- **Crossbow combat.** Bolts, enemy health, hit flashes and knockback. Shielded hellguards block shots from the front. Stomping still works on most enemies.
- **Potions.** Health heals 2 hearts. Shield makes you invulnerable for 6s. Invisibility makes enemies lose track of you for 7s. Pick them up and drink them from the HUD slots.
- **Karma.** Citizens and nobles are innocent. Harming them is counted per stage and decides the ending: spare everyone for *The Gentle Hero*, or become *The New Demon King*.
- **Boss fights.** When you enter an arena, a gate closes behind you and a boss health bar appears.
  - **Bilgefang** throws his anchor on a chain and belly-slams shockwaves.
  - **Skarra** flings fans of wind blades, dives at you and lands winded (your chance to hit back), and below half health shakes hail loose from the peaks.
  - **Chad** slams fire waves, casts fireball spreads and summons imps. At half health he takes his winged form and dives, rains fire and throws a slow giant orb.
- **Mog's shop.** Coins carry over between stages. Spend them on artifacts (more hearts, longer invulnerability, stronger bolts, faster reload, speed, coin luck). Some are secretly cursed: the curse only shows once you play with it, and Mog will lift it for a fee.
- **Props and secrets.** Crates to shoot open, chests, keys and locked gates, levers and pressure plates, signs, and one hidden secret per stage.
- **Game feel.** Enemies flash white and red and squash when hit, damage numbers pop up, flyers drop out of the sky and land before fading, golems shake the screen, and dust puffs at your feet when you jump and land.
- **Double jump.** Learned from Skarra; a puff of wind marks the second jump.
- **Grapple hook.** Thrown from the ground or mid-air at the nearest ring or enemy in front of you (a reticle shows what it will hit, and walls block the line). On a ring, the Nerd is reeled in smoothly and hangs there; `Space` jumps off (and refills the double jump once you have it), so you can chain ring to ring. On an enemy, the hook deals 2 damage and snaps back.
- **New look.** Everything you see was generated for this game (see credits): characters, enemies, bosses, tilesets, items, effects, HUD parts, exit doors, the logo, painted parallax backgrounds and full-screen illustrations. Tiles autotile from their neighbours. If a sheet is missing, a code-drawn placeholder takes its place, so the game never shows a broken image.
- **Story.** An illustrated intro tells how Chad ambushed the Nerd and Pookie. The title screen and the kingdom-map stage select use their own illustrations, and each ending has its own final picture.
- **Music and sound.**
  - Every stage has its own theme. The generals share a boss theme, Chad has his own, and Mog's shop has shop ambience.
  - Tracks stream and cross-fade (`src/systems/Music.ts`), and quieten while paused.
  - Sound effects are recorded samples (`src/systems/Sfx.ts`), with a WebAudio synth for the rest and as the fallback, so a missing file just sounds different.
  - `tools/process_audio.py` trims silence so tracks loop cleanly, evens out loudness and re-encodes smaller (25 MB → 15.5 MB).
  - `M` mutes everything. With no audio support the game stays silent and runs normally.
- **New screens.** A HUD with hearts, potions, effect timers and the boss bar. A "knocked out" screen when you lose every heart. A stage-clear screen with time, falls and innocents harmed. A dialogue-driven ending with character portraits.
- **Bug fixes** to the starter, each with a regression test: level restart rollback, spring launches being clipped, pausing during death, input getting stuck, and others. See the git history.

## AI feature: the roast

The characters remember how you play and tease you about it.

- **Mog's shop:** after the greeting, Mog roasts your run so far, until you start shopping.
- **Old Gus and Mog in the stages:** their first lines are a jab at your record. Then they give their usual advice.
- **Chad, before the final battle:** a portrait speech in the throne room, roasting the whole run. He does not attack (or take damage) while he gloats.

**What they roast.** A run log (`src/systems/RunLog.ts`, saved in `localStorage`) records:

- what hit you and what knocked you out, for example "a bat" or "the lava";
- secrets you walked past, such as Pookie's scrunchie;
- coins and chests you missed, and potions you left behind;
- innocents harmed, cursed artifacts bought, and stages you needed several tries for.

`roastFacts()` ranks these by how much they sting.

**What the model decides and what the game guarantees.** The model (`openai/gpt-oss-120b` on Groq by default) only chooses the wording. It gets the top facts and a persona, with orders to use only those facts and quote numbers as given. The reply is cleaned up and capped at bubble size (`src/ai/roast.ts`).

Every roast also has hand-written templates built from the same facts:

- The templates show at once. The AI version replaces them only if it arrives in time.
- With the AI offline, slow or saying nonsense, you still get a roast based on your record. Nothing waits on the network.
- A player with a clean record gets Chad's authored speech instead.

An e2e test blocks the AI and checks this fallback.

**Setup (optional).** Copy `.env.example` to `.env.local`. For Groq:

```dotenv
FREELLMAPI_URL=https://api.groq.com/openai
AI_API_KEY=your-groq-key
VITE_AI_BASE_URL=/llm/v1
VITE_AI_MODEL=openai/gpt-oss-120b
```

`AI_API_KEY` has no `VITE_` prefix, so it is never bundled. The Vite dev proxy adds it on the server side, so the browser never sees it. A local FreeLLMAPI gateway also works (see `docs/AI.md`).

## How it is built

- **Levels are JSON** (`src/levels/world1/stage*.json`): an ASCII map plus objects (`enemy.deckhand`, `boss.bilgefang`, `grapple`, `potion`, `citizen`, `checkpoint`…), all registered in `src/content/index.ts`. `npm run validate` checks every level.
- **Bosses** extend `src/entities/bosses/Boss.ts`, which handles the arena gate, the health bar, poses and the defeat hook. Each boss only writes its own attack pattern.
- **Art pipeline:** `tools/process_art.py` turns the raw generated images (kept outside the repo) into game-ready sheets. It slices the grid, scales everything to one consistent size, hardens alpha, quantizes the palette and adds a 1px outline. It writes `public/assets/game/manifest.json`, and the game loads only what the manifest lists.

## Credits

- **Music and sound effects:** TODO: source and licence. Processed with `tools/process_audio.py`.
- **Art:** all art in `public/assets/game/` was generated by the team with ChatGPT (OpenAI) from our own prompts (characters, enemies, bosses, tilesets, items, effects, UI, doors, logo, backgrounds and illustrations), then processed with `tools/process_art.py`. Fallback placeholders are drawn in code (`src/core/placeholders.ts`).
- **Engine and starter:** [Phaser 3](https://phaser.io/) and the Decodify starter kit from the Decode December organizers.
- **Fonts:** system fonts only.

## Notes for judges

- On Stage Select, press **`U`** to unlock every stage. Stages 4 and 5 grant the abilities you would have learned by then (grapple, double jump), so each stage can be played on its own.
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
