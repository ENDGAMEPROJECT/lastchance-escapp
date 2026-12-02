# Agent handoff

Practical notes for an AI agent (or new dev) picking up this repo. Read `README.md` first
for the product/feature overview; this file is about **how to work here without breaking things**.

## What this is

An educational, cyberpunk escape-room web app (React 18 + Vite) that teaches teens how online
ads/scams/fraud work. Fixed 1280×720 stage, hand-built HTML/CSS/SVG interactions, in-house i18n.
No game engine, **zero runtime UI dependencies** — keep it that way.

## Standing constraints (do NOT violate)

These are hard rules from the repo owner. Breaking them is worse than not finishing a task.

1. **No system-level installs.** `npm install` into the project's `./node_modules` is fine.
   Do **not** install anything globally or add new npm dependencies.
2. **Stay inside the project directory.** Do not read or write files outside this repo. (Scratch
   files go in `junk/`, which is gitignored.)
3. **Commits use the owner's name ONLY.** Author is `Sonsoles López Pernas`. **Never** add a
   `Co-Authored-By:` trailer or any other attribution.
4. **Only commit/push when explicitly asked.** Then keep commits scoped and messages factual.
5. **Every image path must go through `bgUrl()`** (see Gotchas) — bare `/bg/...` breaks in prod.

## Commands

```bash
npm run dev          # dev server — needs config.mjs (an Escapp room) to get past validation
npm run dev:debug    # dev + debug mode: no Escapp needed, all nodes unlocked, jump buttons
npm run build        # prod build into ./dist (relative base './')
npm run preview      # serve the prod build
npm run package      # build + zip into distZip/ — this is what gets uploaded to Escapp
npm run check:i18n   # MUST pass — verifies every referenced i18n key exists
npm run check:escapp # MUST pass — every puzzle's solution is still derivable from the content
```

Always `npm run build` after CSS/JSX changes to catch breakage, `npm run check:i18n` after
touching any `t('...')` key or locale file, and `npm run check:escapp` after touching
`game/escapp.js`, a room's answer, or any poster/test copy.

**Use `dev:debug` for most work.** Plain `npm run dev` renders nothing until the Escapp client
validates a participant, so without a `config.mjs` pointing at a real escape room you get the
Escapp login dialog and an empty page — which looks exactly like a broken build.

## Architecture in 30 seconds

- `main.jsx` → `EscappProvider` → `EscappGate` → `I18nProvider` → `GameProvider` → `App.jsx`.
  The gate is **inside** the provider: the provider has to mount for the client to boot and
  validate at all. Nothing renders until validation succeeds (debug mode excepted).
- `App.jsx` is a **screen router** (`screen` state): `welcome | pretest | posttest | win | lose | room`.
  In `room`, it looks up the active node's component in the `ROOMS` registry.
- `components/Stage.jsx` renders a fixed **1280×720** box scaled with `transform: scale()` to fit
  the window. `useStage().scale` exposes the factor — needed for any pointer-coordinate math.
- `game/GameContext.jsx` holds the **local** run state: screen, node progress, inventory,
  evidence. It does not own the clock or the solved puzzles — see the Escapp section below.
- `game/EscappContext.jsx` boots the Escapp client and exposes `submitPuzzle(key, answer, cb)`;
  `game/escapp.js` is the authoritative table of the nine puzzles and their solutions
  (a district may own more than one — Influencer Avenue owns two).
- `game/gameData.js` is the **structure** (6 nodes, items, codes, emoji key, narrative). Display
  text is NOT here — it's in i18n.
- `game/settings.js` = tunables + `DEBUG`/`DEBUG_SCREEN`.
- `game/assets.js` = `bgUrl()`; `game/preloadAssets.js` warms bg images at startup;
  `game/sound.js` = `playSound`/`preloadSound`/`stopSound` + global mute (localStorage).
- `rooms/*` = one component (+ co-located CSS) per district/corridor.
- `components/` = shared UI: `RoomFrame` (room chrome), `HUD`, `GameMap` (oval progress map),
  `Conversation` (chat), `ProductPreview` (phone post), `RoomNav`, `Modal`, `dnd/Dnd`.
- `i18n/` = `useT()`/`useI18n()`, `{var}` interpolation, `en.js` + per-room `en/*.js` fragments.

## Gotchas & conventions (the stuff that bites)

- **Asset paths / base URL.** Escapp serves the build from any path, so the base is relative
  (`'./'`). Use `bgUrl('file.png')` from
  `game/assets.js` (prefixes `import.meta.env.BASE_URL`) for **every** image — room `bgImage`
  props, `.bg-slot` backgrounds, gifs. Bare `/bg/...` works in dev but 404s in prod. Add new
  backgrounds to `GAME_IMAGES` in `game/preloadAssets.js` too.
- **Images are served as WebP.** `bgUrl()`/`assetUrl()` swap each original for its optimised
  copy listed in `game/webpAssets.js` (generated). After adding or replacing an image, run
  `npm install sharp --no-save` then `node scripts/optimize-images.mjs`. Without that the new
  image still works, just at full weight. Keep referencing the original filename in code.
- **i18n is mandatory.** No hard-coded user-facing strings in components. Add keys to `en.js`
  (shell) or `en/<room>.js` (a room), reference via `t('...')`, then run `check:i18n`.
- **Fixed stage + scale.** Any drag/hit-test/cursor math must divide screen coords by
  `useStage().scale` to get design pixels (see `rooms/PersuasionRoom.jsx` `toLocal`, `dnd/Dnd.jsx`,
  `rooms/AdsCorridor.jsx` `moveBeam`). Don't assume 1:1 pixels.
- **`.bg-slot` stacking.** The background slot sits at `z-index:-1` inside a `.scene`/`.room-scene`
  that has `isolation: isolate`. To darken the background image, render a sibling overlay at the
  same `-1` layer (see `RoomFrame`'s `dimBackground` → `.bg-blackout`). Avoid `position: fixed`
  overlays inside the scaled stage — stacking gets unpredictable.
- **CSS perspective.** `rotateY`/perspective only apply through direct children of the element
  holding `perspective`. If a tilt looks flat, the transform is probably on too deep a descendant
  (this bit the Persuasion Lab frames — fixed by moving the transform up to the direct child).
- **Sounds mirror the image rule.** Play via `game/sound.js` (`playSound`), which resolves
  `public/sounds/*` through `soundUrl()`/`BASE_URL` — never hardcode `/sounds/...`. The global
  mute is applied automatically inside `playSound`. The inventory chime is fired **centrally** in
  `GameContext` when the inventory grows — don't add per-room "got item" sounds.
- **Focus-scroll jump.** Clicking a focusable element (`role="button"`, inputs) inside the scaled,
  `overflow:hidden` stage makes the browser scroll it "into view" and shoves the whole scene. If a
  click "jumps the screen", add `onMouseDown={(e) => e.preventDefault()}` so it doesn't take focus
  (keyboard Tab+Enter still works). See the `AdsCorridor` posters.
- **Transform vs. animations.** The global `.shake` (and similar) animate `transform`, which
  overrides any static `transform` on the same element. Offset an element's position with
  `top/left` (or a wrapper), not `transform`, if it can also shake/animate. (Bit the Persuasion
  computer terminal — a wrong password made it jump.)
- **GIF frame delays.** Browsers clamp very short delays; to "play a whole gif in ~1s" re-encode
  to many frames × ~20ms (e.g. 50×20ms), not one frame with delay=1.
- **Non-breaking spaces.** Copy pasted into `en.js` has occasionally introduced U+00A0, which
  breaks exact-match string edits. Normalize to plain spaces if an edit won't match.
- **Debug jumps.** `?debug`, `?screen=pretest|enter|posttest|win|lose`, or `npm run dev:debug`. `skipToPortal()` (GameContext) + `DebugPortalButton` skip the intro to the portal arrival — debug only.

## Escapp (read this before touching a puzzle)

Escapp owns **identity**, **the clock** and **puzzle verification**. The consequences that
actually bite:

- **Never grade an answer locally and call the room solved.** A room submits what the player
  typed with `submitPuzzle(node.id, answer, cb)` and acts on the callback. Where a room still
  compares locally (the Link District quiz, the roulette verdicts) it is only to choose which
  *error message* to show — the pass/fail is the server's.
- **`game/escapp.js` is the authority** on puzzle ids, validators and solutions, and the
  solutions must be configured identically in the Escapp authoring UI. Changing a room's
  answer format means changing both, plus whatever the server holds.
- **Puzzle ids are POSITIONS, not database ids.** The client POSTs to
  `/puzzles/<order>/submit`, so inserting a puzzle renumbers every one after it and the
  escape room has to be reordered to match. `check:escapp` enforces that the districts appear
  in the same order as `NODES` and that each node's ids are contiguous.
- **A node may own several puzzles** and is cleared only when all of them are solved
  (Influencer Avenue owns two). Such a room must submit each stage by its own literal key —
  `submitPuzzle(node.id, …)` resolves to nothing there, and `check:escapp` fails on it.
- **One solution serves all four languages.** This is the trap: the Ads Corridor code and the
  Persuasion password are spelled out of *translated* poster copy, so each locale produces a
  different word and the solution is a regex alternation of all four. `npm run check:escapp`
  re-derives every solution per locale and fails if they drift — it is the only thing standing
  between a sheet edit and a room that is unsolvable in Finnish.
- **The pre-test must never block.** Its solution is a permissive regex on purpose: it is
  diagnostic, players are *meant* to get it wrong, and Escapp can gate later puzzles on
  earlier ones. Do not "fix" it into a graded answer.
- **The clock is `erState.remainingTime`** (seconds), mirrored into `timeLeft`; the local 1s
  tick only animates between server updates. The post-test freezes it deliberately
  (`postDecision` → time syncs are ignored) — see `SYNC_ESCAPP_TIME`.
- **Debug mode runs without Escapp**: `ready` starts true and submissions become no-ops that
  report success. Handy, but it means debug never exercises the real submit path.

## Deploy

Two outputs, both pruned by `tasks/prune.mjs`:

- `npm run package` → `distZip/lastchance-app.zip`, uploaded to the Escapp puzzle.
- `npm run build:pages` → `docs/`, which is COMMITTED and served by GitHub Pages
  (main → /docs). Set `VITE_ESCAPP_ENDPOINT` so the bare URL has a room to validate
  against, or the page is just Escapp's gate. Hand-written docs live in
  `documentation/`; never put files in `docs/` by hand, `build:pages` wipes it.

**The prune is load-bearing for `docs/`**, not just an optimisation: the masters are
gitignored to keep ~290 MB out of the repo, and an unpruned Pages build would commit
them back in.

There is nothing to publish. `npm run package` builds, **prunes** and zips `dist/` into
`distZip/lastchance-app.zip`, which you upload to the puzzle in the Escapp authoring UI.
`.github/workflows/ci.yml` only runs `npm run check:all`. `dist/` and `distZip/` are
gitignored — never commit build output. If the uploaded app loads but images are missing,
suspect a bare `/bg/...` path that skipped `bgUrl()`.

**The image masters are NOT in this repo.** Only what the game serves is tracked: the
originals behind the `.webp` copies are gitignored (see the block at the end of
`.gitignore`), as are `public/bg/obsolete_for_now/` and the portal clip's master. All of them
live in `ENDGAMEPROJECT/lastchance` — copy one across if you need to edit artwork or re-run
`scripts/optimize-images.mjs`, which is the only workflow that needs them.

So **after adding or replacing an image**: generate its `.webp` (optimize-images.mjs), and
expect git to ignore the original. If a new image has no `.webp` copy it WILL be tracked and
served at full weight — that is the fallback, not a bug, but check it is what you meant.
`tasks/package.mjs` still prunes on upload, and its `EXCLUDE` list is where a large asset the
app never fetches should go.

## Scratch / working files

`junk/` is gitignored — put brainstorming, test images, and generated background prompts there
(`junk/bg_prompts/`). `.claude/settings.local.json` allows writing `junk/**/*.md`.

## Current state (as of this handoff)

- **This repo is the Escapp port of the standalone game (`../ER3`).** xAPI was removed
  wholesale — `game/xapi.js`, `scripts/xapi-check.mjs`, the `.env` LRS credentials and the
  GitHub Pages deploy are all gone — and Escapp took over identity, the clock and puzzle
  verification. Also removed with it: the end-of-run feedback survey (it reported only to the
  LRS), the resume-or-restart dialog (Escapp decides what the current run is), and the
  alias/age fields on the welcome screen.
- Known pre-existing failure, inherited from `../ER3` and **not** caused by the port:
  `npm run check:i18n` fails on `story.rounds[0]` with a `textHash` drift. The option slugs
  still fit the wording, so the fix is to re-read them and update `textHash` in
  `game/testItems.js` — a content judgement, left for the owner. It makes `check:all` fail.
- Six map nodes wired and playable; pre-test and post-test conversations in place (post-test is
  the finale — there is no separate "Final Decision" node/screen).
- Backgrounds & sounds are owner-supplied in `public/bg/` and `public/sounds/`; every path goes
  through `bgUrl()` / `soundUrl()`.
- Feature set added this cycle (all live): **sound system** (`game/sound.js`) wired across rooms
  with a **HUD mute toggle**; **reward reveal** on the cleared bar with a tool chain
  (Link → Emoji Card → Influencer → Data Report → Algorithm → Truth Flashlight → Ads); the
  **Persuasion Lab** click-to-open computer screen (`computer.png`) for the password + a background
  end animation (`persuasion_animation.gif` → `persuasion_end.png`); and the **Influencer Avenue**
  reverse-image-search revamp (animated "searching the web" → web-match result rows, side-by-side
  classify buttons).
- **REVERTED — do not reintroduce without asking:** a "physical space" interactivity pass (cursor
  **parallax**, an **ambient** dust/glow/vignette layer, a **held-tool** badge, a step-in **bloom**,
  and drag-weight) was prototyped and then rolled back by the owner — they specifically disliked the
  background shifting with the cursor and the puzzle-entry sound. The `useParallax` hook and
  `Ambient` component were deleted. The "look-around viewpoints" (`RoomNav` panning) idea was
  discussed but never built.
- Open cosmetic threads the owner iterates on live: exact perspective match of Persuasion frames
  to posters, and owner-provided background-image sizing/blur. Confirm before large refactors.
