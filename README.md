# The Physical Internet — Educational Escape Room (Escapp)

An interactive, cyberpunk-styled escape room that teaches young people how online
**advertising, scams and fraudulent websites** actually work. The player travels a "physical
internet" city against the clock, gathers evidence, and convinces their friend — whichever
of the two characters they did not pick — not to buy a too-good-to-be-true viral deal. The
fake "today only" countdown does not end the run when it expires: the outcome is sealed, but
the player carries on through the remaining districts and still faces the conversation.

**This version runs on the [Escapp](https://github.com/IGLUE-project/escapp) platform.** It
is not a standalone website: Escapp serves it, authenticates the participant, owns the
countdown, and verifies every puzzle answer. There is no xAPI and no LRS — Escapp is the
record. See **[Running it on Escapp](#running-it-on-escapp)** for what that changes, and
`src/game/escapp.js` for the nine puzzles and the solutions you must configure.

Built with **React 18 + Vite**. All interactive elements are hand-built with HTML/CSS/SVG
(no game engine, no external UI libraries — zero runtime UI dependencies, beyond the Escapp
client itself in `public/escapp.js`). All copy runs through a lightweight in-house i18n layer.

Available in **English, Spanish, Finnish and Serbian**, with the two playable characters
renamed per language.

### Quickstart

```bash
git clone https://github.com/ENDGAMEPROJECT/lastchance-escapp.git
cd lastchance-escapp
npm install
npm run dev:debug     # play it immediately — no Escapp server needed
```

`dev:debug` unlocks every district and stubs out puzzle submission, which is the fastest way
to see the game. For the real thing you need an Escapp escape room with nine puzzles
configured: see **[Running it on Escapp](#running-it-on-escapp)**.

To produce the file you upload to Escapp:

```bash
npm run package       # → distZip/lastchance-app.zip
```

### Contents

- [Run it](#run-it) — every script, and what the checks are for
- [The game](#the-game) — the screens, the six districts, what each one teaches
- [Debug mode](#debug-mode) — jumping straight to any screen
- [Project structure](#project-structure)
- [Backgrounds & images](#backgrounds--images) · [Sound](#sound)
- [Resuming a run](#resuming-a-run) — what Escapp owns and what is local
- [Running it on Escapp](#running-it-on-escapp) — **the nine puzzles and their solutions**
- [Editing text / adding a language](#editing-text--adding-a-language)
- [Deploying](#deploying) — the Escapp ZIP, [GitHub Pages](#github-pages), [where the image masters are](#where-the-image-masters-are)
- [Licence](#licence) · [Funding & credits](#funding--credits)

## Run it

```bash
npm install       # installs into ./node_modules only
npm run dev        # dev server at http://localhost:5173 (needs config.mjs — see below)
npm run dev:debug  # dev server with debug mode on (all nodes unlocked, no Escapp needed)
npm run build      # production build into ./dist (relative base, './')
npm run preview    # preview the production build
npm run package    # build, then zip ./dist into ./distZip — this is what you upload
npm run check:i18n   # every referenced i18n key exists (static + dynamic)
npm run check:escapp # every puzzle's solution is still derivable from the content
npm run check:assets # every catalogued image exists, every used image is catalogued
npm run check:all    # all three, then a production build
npm run i18n:import  # pull translations from the Google Sheet into src/i18n/locales
npm run i18n:export  # mirror the Sheet to documentation/translations/*.csv, validating placeholders
```

Run `npm run check:all` before pushing: the three checks catch the mistakes a build
cannot see — a missing translation key, a puzzle whose answer no longer matches the solution
Escapp is holding, an image the preloader promises but nobody shipped.

`check:escapp` is the one that replaced `check:xapi`, and it guards a sharper failure. An
Escapp puzzle has **one** solution on the server for all four languages, so it re-derives
every solution from the content it comes from — per locale where that content is translated —
and fails if they have drifted. A translator changing a circled letter on a poster otherwise
makes that corridor unsolvable in that language only, silently, and you find out when a class
is sitting in front of it.

`check:i18n` guards the rest of what the Sheet can break from outside the repo: which
pre/post-test option is correct (in all four locales), whether an item has been reworded
since its slugs were written, and whether every language can still spell the Influencer
keypad word. All of these have gone wrong at least once.

## The game

The whole game runs inside a fixed **1280×720 (16:9) stage** that is scaled as a single unit
to fit the window and letterboxed (`components/Stage.jsx`), so the layout never reflows.

Flow of screens (see the `screen` state in `GameContext`, routed in `App.jsx`):

1. **Welcome** — pick a language and a character. (No alias or age: Escapp already knows
   who is playing. What is left are the two choices the *game* needs and Escapp cannot
   answer.) Each helps the other spot the NovaPad scam. **The two characters are named per language** (`names.<id>.nominative` in the Sheet): Mia/Max in English, María/Marcos in Spanish, Minna/Markku in Finnish, Mila/Marko in Serbian. Art, gender and the per-friend copy are keyed by ID, so a rename touches only the dialogue. This choice controls the speakers, hints, data report and ending throughout the run. The Algorithm Control Room displays the friend's figure: `max-figure-nobg.png` when playing Mia, `mia-figure-nobg.png` when playing Max.
2. **Pre-test chat** — a messaging-app conversation with the friend, who shows a viral
   flash-sale post (a live phone **Product Preview** with a spoofed URL and a ticking "today
   only" timer) and asks whether to buy. Three items, each a claim about the deal of which
   exactly one is true. Answers are recorded with no feedback — the same three return at the
   end — which is what makes the pair comparable.
3. **The Map** — four puzzle districts + two corridors on an oval "racetrack" progress map,
   under the escape room's countdown (40 minutes, set in Escapp), with an inventory **Bag**
   (tools + evidence).
4. **Post-test chat** — the finale: the player returns to the conversation and must use the
   evidence to talk the friend out of the purchase. **The clock stops here**, retries
   included, so a wrong answer is never confounded with running out of time to think. The
   game freezes the time it is showing and ignores further Escapp updates for the rest of the
   run; the escape room's own clock keeps running server-side, but by this point the outcome
   is already sealed by what happened during the puzzles.
5. **Win / Lose** — all three right and the countdown never expired during the puzzles, and
   the friend is convinced. If it did expire, the friend buys whatever is argued.

| # | Node | Type | Teaches |
|---|------|------|---------|
| 1 | **Link District** | Puzzle | Spot & block fraudulent look-alike URLs (typosquatting, homoglyphs, http vs https, odd TLDs). Doors open to reveal the site; order is shuffled. Reward: *Emoji Decoding Card*. |
| 2 | **Roulette Corridor** | Corridor | Spin two rigged wheels at least twice each and choose Rigged or Not rigged. Both are rigged, in the two opposite ways the lesson needs: one always lands on the same token coupon, the other never lands on a prize at all and nudges you to spin again. Icons accompany the translated labels; there are no extra reasoning choices. |
| 3 | **Influencer Avenue** | Puzzle | An explainer defines the three labels, then the player decodes the emoji notes with the *Emoji Card* **and drags each onto the post it describes**. Decoding gives the vocabulary; placing it needs the post's tell-tale sign. Then a simulated reverse-image-search to spot fake/AI products. Reward: *Data Report*. |
| 4 | **Algorithm Control Room** | Puzzle | How personalization equations target ads using your demographics, follows & insecurities. Reward: *Truth Flashlight*. |
| 5 | **Ads Corridor** | Corridor | A cursor-tracked "Truth Flashlight" (carried in from the Algorithm Room) burns away the gloss to reveal the fine print + a hidden exit code. |
| 6 | **Persuasion Lab** | Puzzle | Name the persuasion technique on each poster (FOMO, social proof, urgency…) by dragging frames onto them, then type the revealed password into the computer's terminal. No right/wrong feedback on placement, on purpose: it keeps the player reasoning rather than brute-forcing. The HUD carries a **Persuasion techniques** button in this room only. |

The finale is the **Post-test** conversation (there is no separate "Final Decision" node).

**Reward chain.** Solving a puzzle grants the tool the next one needs, revealed on the "cleared"
bar (`RoomFrame`'s `reward` prop): Link District → 🔑 *Emoji Card* (Influencer Avenue) →
📄 *Data Report* (opens the Algorithm Room) → 🔦 *Truth Flashlight* (Ads Corridor). Items live in
`ITEMS` (`gameData.js`); their names/descriptions are i18n'd under `items.*`.

## Debug mode

Handy for jumping straight to a screen or unlocking every node while building.

- Turn on with `npm run dev:debug`, or append **`?debug`** to the URL (`localhost:5173/?debug`).
- **`?screen=<name>`** jumps straight to a screen (implies debug): `pretest`, `enter` (portal arrival, intro skipped), `posttest`, `win`, `lose`. The **Skip intro → Portal** button (welcome/pre-test HUD and the map jump bar) does the same.
- **`?screen=posttest&scenario=inTime`**: all puzzles completed, 5 minutes left.
- **`?screen=posttest&scenario=timeout`**: time expired before all puzzles were completed; the post-test runs without a countdown.
- Debug buttons **Test · 5:00** and **Test · 0:00** on the Map and post-test/end-screen HUD restart either case with fresh answers.
- When on, the Map shows all nodes unlocked plus "jump to" buttons for the test/end screens.
- Flags live in `src/game/settings.js` (`DEBUG`, `DEBUG_SCREEN`).

## Project structure

```
src/
  main.jsx                 App bootstrap (EscappProvider → gate → I18nProvider → GameProvider)
  App.jsx                  Screen router + ROOMS registry + staged asset preload
  game/
    gameData.js            Node graph, items, codes, emoji key, narrative (structure)
    GameContext.jsx        Local run state: screen, progress, inventory, evidence; mirrors Escapp's clock
    escapp.js              The eight Escapp puzzles: ids, validators, solutions (the authority)
    EscappContext.jsx      Boots the Escapp client, validates the participant, submitPuzzle()
    settings.js            Tunables (timer, typewriter pacing, reminders) + DEBUG flags
    session.js             Local run persistence: the half of a run Escapp does not hold
    assets.js              bgUrl() — resolves public asset paths against the base URL
    preloadAssets.js       Preloads the current screen and its next destination
    sound.js               playSound()/preloadSound()/stopSound() + global mute (persisted); base-URL aware
  i18n/
    index.jsx              useT()/useI18n() hooks, provider, {var} interpolation, locale registry
    characterText.js       interpolate() + the character variables, incl. declined names
    dictionaries.js        Merges the generated locales with the local UI-copy files
    locales/
      en|es|fi|sr.js       Generated from the translation Sheet — do not edit by hand
      session.js           Session copy, preserved across an import
      fullscreen.js        Fullscreen/timer button labels, preserved across an import
      orientation.js       "Turn your phone" copy, preserved across an import
  components/
    Stage.jsx              Fixed 1280×720 stage, scaled to fit (exposes useStage().scale)
    HUD.jsx                Top bar: countdown, Bag, Map, sound on/off toggle
    GameMap.jsx            Serpentine district map / progress tracker (3D station art)
    RoomFrame.jsx          Shared room chrome (briefing gate, bg slot, dim overlay, reward reveal, "cleared" bar)
    RoomNav.jsx            In-room viewpoint navigator (◀ ▶ stations, e.g. Algorithm Room)
    Conversation.jsx       Messaging-app chat UI (typewriter, online/typing status) for the tests
    ProductPreview.jsx     Phone flash-sale post: spoofed non-clickable URL + live countdown
    Modal.jsx              Reusable neon modal
    screens/LandingCredits.jsx  EU funding + ENDGAME logos on the welcome screen
    dnd/Dnd.jsx            Pointer-based drag-and-drop primitive (scale-aware, tap-to-place)
    screens/               Welcome, Intro, Pretest, Posttest, EndScreens (Win/Lose)
  rooms/                   One component per district/corridor (+ co-located CSS)
  styles/global.css        Cyberpunk design system (tokens + utilities)
public/
  escapp.js                The Escapp client library (exposes window.ESCAPP)
  css/ fonts/ images/ webfonts/   Its styles and assets, for its dialogs and notifications
config.example.mjs         Copy to config.mjs (gitignored) to point dev at a real escape room
tasks/package.mjs          `npm run package` — build + zip for uploading to Escapp
scripts/escapp-check.mjs   `npm run check:escapp` — re-derives every puzzle solution
```

## Backgrounds & images

Every room is rendered inside `RoomFrame`, which accepts a `bgImage` prop and paints it
behind the interactive layer via the `.bg-slot` style (see `global.css`). Screens paint
their own `.bg-slot` directly.

**Important — use `bgUrl()` for every image path.** Escapp can serve the app from any path,
so the base is relative (`'./'`) and bare `/bg/...` paths break there. `src/game/assets.js`
exposes `bgUrl(name)`, which prefixes Vite's `import.meta.env.BASE_URL`.

1. Put an image in `public/bg/` (e.g. `public/bg/influencer.png`).
2. In that room's component: `import { bgUrl } from '../game/assets.js'` and pass
   `<RoomFrame node={node} bgImage={bgUrl('influencer.png')} …>`.
3. For a raw CSS background, use ``style={{ backgroundImage: `url(${bgUrl('map.png')})` }}``.
4. Add the file name to the appropriate room/screen group in `src/game/preloadAssets.js`.
   `GAME_IMAGES` collects those groups; it is never downloaded as one batch.
   `npm run check:assets` enforces both directions — a catalogue entry naming a file that is
   not there (which fails silently at runtime, by design, and shows up as a blank frame), and
   an image the source uses that the catalogue never mentions (which then downloads
   mid-scene, the exact stutter the preloader exists to prevent). Paths built from data at
   runtime cannot be read statically, so the check lists them for a human instead.
5. Tune opacity/blend in `.bg-slot` (global.css) if the image competes with the UI.

**Map station art** lives in `public/bg/map/` — `map-bg.png` (the city backdrop, no path baked in;
the neon trail is SVG drawn in `GameMap.jsx`), plus a `node-<key>-color.png` / `node-<key>-gray.png`
pair per station (`start, link, roulette, influencer, algorithm, ads, persuasion, final`) and
`lock-closed.png`. The node art is transparent 512×512 PNGs of an icon on a podium; the color and
gray renders must stay pixel-aligned, since the map swaps one file name for the other. Reference
them as `bgUrl('map/node-link-color.png')` — the folder is part of the name.

Notes: PNGs render best around **1376×768**; animated **GIFs** are supported (browsers clamp
very short frame delays, so encode e.g. 50 frames × 20 ms to play a 1 s loop). Prompt files
for generating these backgrounds live in `junk/bg_prompts/` (gitignored).

**Staged preloading.** Welcome loads its background, then prepares only the selected
character's pre-test images. During the pre-test, the shared portal video, arrival art and
map warm up. The arrival prepares the first room; the map prepares the next uncleared
node; each room prepares its successor (or the post-test after the last room).
Influencer images use the selected language, and reports/profile art use the friend's
character. At most three preload requests run together, with the current screen first.
Navigation replaces pending work, already loaded files are reused, and failed/stalled
requests do not block the queue. Screens still render immediately.

## Sound

Sound effects live in `public/sounds/` and play through `src/game/sound.js`:

- `playSound(name, volume?, startAt?)` — best-effort play (autoplay/missing-file errors are
  swallowed); `preloadSound(name)` warms a clip on room entry; `stopSound(name)` halts a long
  clip (e.g. the roulette spin whir). Paths resolve via `soundUrl()` against `BASE_URL`, so
  they resolve against the base URL wherever Escapp serves the build — the same rule as images.
- **Global mute** — `isMuted()/setMuted()` back the 🔊/🔇 toggle in the HUD; the choice is
  persisted to `localStorage` and `playSound` short-circuits when muted.
- Wired in for tactile feedback: door open/close/blocked/rotate (Link District), roulette
  spin + win, a "correct" twinkle and a shared `wrong.mp3` on any incorrect answer, and an
  inventory chime fired centrally from `GameContext` whenever a new item is earned.
- **Background ambience** — one looped bed at a time, named by the screen with
  `setAmbience('internet' | 'school' | null)` and cross-faded over `settings.ambience.fadeMs`.
  The tracks and their volumes are config (`settings.ambience.tracks`), so the school hum sits
  far quieter than the Physical Internet's. Muting pauses the bed and unmuting brings it back,
  rather than restarting it.

To add a sound: drop the file in `public/sounds/`, then `playSound('file.mp3')` (and optionally
`preloadSound('file.mp3')` on mount).

## Resuming a run

**Escapp decides what the current run is**, so there is no longer a resume-or-restart dialog
(`SessionDialog` is gone). A refresh simply continues: Escapp authenticated the player and
holds which puzzles are solved, and only a teacher can restart an escape room — so asking
the player to choose would be offering a choice that is no longer theirs.

Progress therefore comes from two places, and they are reconciled on every load:

- **Escapp** — which districts are solved. This survives a refresh, a different device, and
  a team-mate clearing a room while you are in another one. `SYNC_ESCAPP_PROGRESS` only ever
  *adds* progress and never moves the player, so it cannot fight what is on screen.
- **`sessionStorage`** — everything Escapp knows nothing about: which screen is showing, the
  bag, the evidence, and each room's working state. The reducer state is plain JSON, so it is
  saved on every change and restored on mount (`session.js`).

`sessionStorage` rather than `localStorage` on purpose: on a shared classroom machine the
next student starts their own run instead of inheriting the previous one. One marked line in
`session.js` switches it. When a teacher restarts the escape room, Escapp's
`onErRestartCallback` clears this storage too, so a replay starts genuinely fresh.
Persistence is off in debug mode.

Rooms keep their own working state — blocked doors, framed posters, decoded letters, which
products have been searched — through `useRoomState` (`er3:room:*` keys), so a refresh
mid-puzzle no longer restarts the puzzle. All six rooms use it.

**Restarting asks first**: "Play again" opens the end-options dialog rather than acting on
the click, because `reset()` drops the local run and the evidence with no way back. Note that
it replays only *our* side of a run — Escapp still holds the puzzles as solved, since
reopening them is a teacher's decision, not a player's.

The end-of-run **feedback survey** has been removed (`SurveyModal`, `SurveyButton`). It
reported only to the LRS, which this version does not have, so keeping it would have meant
collecting answers that nothing reads. Its translation keys are still in the Sheet and the
locale files, harmlessly, so it can come back if somewhere to send it does.

## Running it on Escapp

Escapp owns three things this game used to own itself. That is the whole shape of this
version, so it is worth stating plainly:

| | Owner | Where |
|---|---|---|
| **Identity** | Escapp | No alias/age form. The participant is whoever Escapp authenticated. |
| **The clock** | Escapp | `erState.remainingTime` (seconds) is mirrored into `timeLeft`; the local 1s tick only animates between server updates. |
| **Puzzle answers** | Escapp | The app submits what the player answered; the server verifies it against the configured solution. The game never grades. |

`src/game/EscappContext.jsx` boots the client (`window.ESCAPP`, loaded by `index.html` from
`public/escapp.js`), resolves the language, validates the participant, and **renders nothing
until validation succeeds** — during that phase the Escapp client owns the screen. It exposes
`submitPuzzle(key, answer, cb)`, which `GameContext` passes through so a room needs one hook
rather than two.

### The nine puzzles

Nine puzzles. Puzzle 1 is the pre-test, 9 is the post-test, and 2–8 are the six districts in
travel order — Influencer Avenue owning two of them. Escapp identifies a puzzle by its
**position**, so the order below *is* the configuration, and inserting one renumbers the rest.
**`src/game/escapp.js` is the authority** — it lists each puzzle's validator and solution with
the reasoning, and `npm run check:escapp` keeps it honest against the content.

| # | Puzzle | Verification | Solution |
|---|---|---|---|
| 1 | Pre-test | regex | `^[A-D];[A-D];[A-D]$` |
| 2 | Link District | relaxed | `suffix;httpNoS;weirdTld;homoglyph;typo` |
| 3 | Roulette Corridor | regex | `^(?=.*w1:rigged)(?=.*w3:rigged).*$` |
| 4 | Influencer — labels | relaxed | `paid;gifted;collab` |
| 5 | Influencer — products | relaxed | `mass;ai;verified` |
| 6 | Algorithm Control Room | exact | `274181` |
| 7 | Ads Corridor | regex | `^(SAVE\|CEBO\|ANSA\|TRIK)$` |
| 8 | Persuasion Lab | regex | `^(FOOLED\|TRAMPA\|ANSOJA\|OBMANA)$` |
| 9 | Post-test | relaxed | `A;D;C` |

Set every puzzle's **"How to enter the solution"** to *"Resource (internal or external)"*: the
app submits the answer, so Escapp's own text box in the header is not used.

**A district can own more than one puzzle**, and is cleared only when every one of them is
solved. Influencer Avenue is the only such district — it has two separate challenges with a
door between them (decode and place the sponsorship labels, then verify the products), and as
a single puzzle a team that finished the labels and stopped had nothing on the server to show
for half the longest room, and resumed by redoing it.

Two cases are worth knowing about before you configure anything:

- **The pre-test (1) is a permissive regex**, `^[A-D];[A-D];[A-D]$`. It is diagnostic: it
  captures what the player believed *before* playing, and the game deliberately lets them be
  wrong and walk on. Grading it would wreck that comparison — and because Escapp can require
  earlier puzzles before later ones, a pre-test most players fail (which is the point) would
  block the whole room. The regex accepts any answer while the answer *itself* is still what
  gets submitted and stored, so the pre/post comparison survives.
- **Two codes differ per language.** The Ads Corridor exit code and the Persuasion Lab
  password are spelled out of translated poster copy, so the wall reads `SAVE`/`FOOLED` in
  English but `CEBO`/`TRAMPA` in Spanish, `ANSA`/`ANSOJA` in Finnish and `TRIK`/`OBMANA` in
  Serbian. Escapp holds one solution per puzzle, so each is a regex alternation of all four.
  `check:escapp` verifies both directions: every locale's word is accepted, and no listed
  word has stopped being produced by any locale.

Set the escape room's **duration to 40 minutes** to match the story (`settings.timerMinutes`);
the clock the HUD shows is the escape room's, so the two should agree.

### Local development

`npm run dev` needs an escape room to talk to. Copy `config.example.mjs` to `config.mjs`
(gitignored), point `endpoint` at your room and set `preview: true` to play as the author
without assembling a team. A Vite plugin injects `window.ESCAPP_APP_SETTINGS` into
`index.html` exactly as the Escapp server does in production.

`npm run dev:debug` needs **no** Escapp server at all: debug mode renders without waiting for
validation and turns puzzle submissions into no-ops that report success, so `?debug`,
`?screen=posttest` and the other jumps still work offline.

## Editing text / adding a language

**A translation Google Sheet is the single source of truth.** `src/i18n/locales/{en,es,fi,sr}.js`
are generated from it and carry a "do not edit by hand" banner — an edit there survives until
the next import and then vanishes. The game ships in English, Spanish, Finnish and Serbian.

- **Edit copy**: change the cell in the Sheet, then `npm run i18n:import`.
- **Review copy**: `npm run i18n:export` mirrors every tab to `documentation/translations/<Tab>.csv`,
  which is readable, diffable and easy to bulk-edit before pasting back.
- **Validate**: `npm run check:i18n`, and the export reports any placeholder problem.

Interpolation uses `{name}` placeholders, e.g. `t('intro.hook')` with `{friend}`.

**Never translate a variable name.** `interpolate()` substitutes by exact name and leaves
anything else in the string, so a Serbian `{okrug}` where the call site passes `{district}`
ships literal braces to the player. The export repairs the cases it can prove and fails
loudly on the rest.

**Declined names.** `{friend}` only works as a subject. Finnish and Serbian inflect the name
itself, so a `names.<character>.<form>` row in the Sheet becomes the variable
`{friend_<form>}` — `names.mia.genitive` makes `{friend_genitive}` render "Minnan" in Finnish
and "Mile" in Serbian. One string then serves both characters, and a translator can add or
fix a case without a code change.

**The nominative comes from the Sheet too**, so a language can rename the characters outright:
`names.<id>.nominative` feeds `{friend}`, `{player}` and `{friend_nominative}` alike. Two
consequences: never compare the display name to decide who is speaking (use the character ID),
and a string that spells a name out instead of interpolating it will keep the old one.

**UI copy that must survive an import** — the resume dialog, the fullscreen and rotate
prompts — lives in small local files (`src/i18n/locales/session.js`, `fullscreen.js`,
`orientation.js`) merged in `dictionaries.js`. A Sheet value of the same key takes priority.

**Adding a language**: add a column to the Sheet, register the code in
`scripts/i18n-import.mjs` (`LANGS`) and in `src/i18n/index.jsx` (`LOCALE_NAMES`), and drop
an EU funding logo at `public/logos/eu-cofunded-<code>.png`. The Welcome picker populates
itself from `AVAILABLE_LOCALES`.

## Deploying

**You upload a ZIP to Escapp; there is no website to publish.**

```bash
npm run package     # build + prune + zip dist/ into distZip/lastchance-app.zip
```

Then attach that ZIP to the puzzle in the Escapp authoring UI. The ZIP's root holds
`index.html` (the *contents* of `dist/`, not the folder), which is what Escapp expects.

**The task prunes the build before zipping.** Every picture under `public/` has a lighter
`.webp` copy, and `bgUrl()`/`assetUrl()` always serve that copy — code names the original and
the resolver swaps it — so any original present is dead weight in the upload. The task drops
an original only when its `.webp` twin is there, plus `.DS_Store` and the paths in `EXCLUDE`
in `tasks/package.mjs`. In a fresh clone it finds little to do, because:

### GitHub Pages

`docs/` **is the built site**, committed, and GitHub Pages serves it from
*main → /docs* (Settings → Pages → Deploy from a branch). The hand-written
documentation that used to live there moved to `documentation/`.

```bash
VITE_ESCAPP_ENDPOINT="https://escapp.es/api/escapeRooms/<id>" npm run build:pages
git add docs && git commit -m "Rebuild the Pages site"
```

`build:pages` builds into `docs/`, **prunes** it (see below — unpruned it would commit the
~290 MB of masters straight back) and writes `.nojekyll`.

`VITE_ESCAPP_ENDPOINT` bakes the escape room into the page, the way the Escapp server would
inject it, so the bare URL works. **It is not optional in spirit:** a Pages build with no
endpoint has nothing to validate against and shows only Escapp's login gate on a blank page.
Left unset the build still works, but the link then needs
`?escapp_endpoint=https://…/api/escapeRooms/<id>` to be playable at all.

Either way a visitor must sign in to Escapp and be in a team on an active shift — Pages hosts
the app, it does not bypass the platform. The Escapp API sends permissive CORS headers, so
being on a different origin is fine. One build points at one escape room.

The relative base (`'./'`) means this needs no path configuration: there is no client-side
routing, so every reference resolves correctly under `/lastchance-escapp/`.

Note that the **standalone** version already has a public Pages site at
<https://endgameproject.github.io/lastchance/>, which needs no Escapp server. If what you want
is a link anyone can play, that is the one.

### Where the image masters are

**This repository tracks only the files the game actually serves.** The originals behind the
`.webp` copies are gitignored, along with `bg/obsolete_for_now/` and the portal clip's master
— none of which is ever requested at runtime. That is ~290 MB the repo does not carry.

They are not lost: all of them are versioned in
[ENDGAMEPROJECT/lastchance](https://github.com/ENDGAMEPROJECT/lastchance), the standalone
version of this game. Copy one across if you need to edit the artwork or re-run
`scripts/optimize-images.mjs` — that script needs the master, and is the one workflow this
trade-off costs you. Nothing at runtime needs them, which was verified by resolving all 446
media files in `public/` through the real resolver and confirming every one lands on a file
the pruned build contains.

The base path is **relative** (`'./'`) in every mode, because Escapp can serve the app from
any path — the standalone version's `/lastchance/` base is gone, as is the GitHub Pages
deploy. Keep referencing assets through `bgUrl()` / `soundUrl()` anyway (above): they prefix
`import.meta.env.BASE_URL`, and a bare absolute path that happens to work in dev will break
wherever Escapp mounts the build.

`.github/workflows/ci.yml` runs `npm run check:all` on push and on pull requests. It
deliberately does not deploy anything: a build with no escape room behind it has no
participant to validate, so it would render nothing but the Escapp login dialog.

After re-uploading, hard-reload before concluding anything is broken: the hashed bundle is
new but a cached `index.html` can still point at the old one.

## Licence

Two licences, because this repository is a program and a set of teaching materials in one:

| | Covers | Licence |
|---|---|---|
| **Code** | `src/`, `scripts/`, `tasks/`, the build config | [EUPL-1.2](LICENSE) — the European Union Public Licence |
| **Content** | the game's text and translations, and the art, sound and video under `public/` | [CC BY-NC-SA 4.0](LICENSE-CONTENT) |

**EUPL-1.2** for the code: it is the EU's own licence, OSI-approved, published in all 24
official languages with every version equally authentic, and it carries a compatibility
clause so EUPL code can be combined with GPL, AGPL, MPL, EPL and CC BY-SA work.

**CC BY-NC-SA 4.0** for the content: reuse, translate and remix it for teaching, with
attribution, non-commercially, sharing derivatives under the same terms.

Note that the two differ on commercial use — the code is free for it, the content is not — so
a commercial redistribution of the *game* needs separate permission for the content.

Some files are neither: the Escapp client, Font Awesome and the bundled fonts keep their own
licences. See **[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)**, and read it before reusing
anything under `public/`.

## Funding & credits

<img src="documentation/eu-cofunded-readme.png" alt="Co-funded by the European Union" height="60">

Produced within the **ENDGAME** project — *Escaping New Disinformation through Gamified
cross-border Media literacy Education* — at <https://endgameproject.github.io/>.

Funded by the European Union. Views and opinions expressed are however those of the
author(s) only and do not necessarily reflect those of the European Union or the European
Education and Culture Executive Agency (EACEA). Neither the European Union nor EACEA can be
held responsible for them.

The emblem above sits on a dark panel because the file is the *WHITE* variant — white
artwork, which would be invisible on a light README background. The welcome screen carries
the same two logos (`components/screens/LandingCredits.jsx`). The
EU emblem ships as one officially-issued file per language —
`public/logos/eu-cofunded-<locale>.png`, the horizontal RGB *WHITE* variants from the
Commission's co-funded logo packs, white artwork on transparent for a dark background. A
locale with no file falls back to English, so adding a language is a new file.
