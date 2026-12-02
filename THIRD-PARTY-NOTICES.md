# Third-party notices

This repository ships files that belong to other people. They are **not** covered by this
project's own licences (`LICENSE` for the code, `LICENSE-CONTENT` for the game content) and
remain under the terms below. Keep each component's own licence file with it when
redistributing.

Everything listed here is either required by the Escapp platform or loaded by the game at
runtime. Nothing here is a build-time dependency — see `package.json` for those, which are
installed rather than vendored.

---

## Escapp client

| | |
|---|---|
| Files | `public/escapp.js`, `public/escapp.js.LICENSE`, `public/css/`, `public/images/`, `public/webfonts/`, `public/fonts/` |
| Source | <https://github.com/IGLUE-project/escapp> |
| Licence | See `public/escapp.js.LICENSE`, which ships alongside the bundle |

The Escapp platform's own client library, vendored because `index.html` loads it directly and
the app cannot run outside Escapp without it. It is a pre-built bundle that in turn includes
other libraries — **jQuery v3.7.1** (MIT) among them, plus components noted as MIT, ISC and
GPL. Their notices are preserved verbatim in `public/escapp.js.LICENSE`.

Its stylesheets (`public/css/`), dialog images (`public/images/`) and the fonts they reference
come from the same source.

## Font Awesome Free 5.8.1

| | |
|---|---|
| Files | `public/css/fontawesome.css`, `public/webfonts/fa-brands-400.*`, `fa-regular-400.*`, `fa-solid-900.*` |
| Source | <https://fontawesome.com> |
| Licence | Icons **CC BY 4.0**, fonts **SIL OFL 1.1**, code **MIT** — <https://fontawesome.com/license/free> |

Used by the Escapp client's interface, not by the game itself.

## Metal Mania

| | |
|---|---|
| Files | `public/fonts/MetalMania-Regular.ttf`, `public/webfonts/MetalMania-Regular.ttf`, and the `MetalMania_License.txt` beside each |
| Copyright | © 2012 Open Window |
| Licence | **SIL Open Font License, Version 1.1** |

Referenced by the Escapp client's `public/css/fonts.css`.

## Noto Color Emoji

| | |
|---|---|
| Files | `public/fonts/emoji/noto-color-emoji.woff2`, `public/fonts/emoji/OFL.txt` |
| Copyright | © 2013 Google LLC |
| Licence | **SIL Open Font License, Version 1.1** |

Self-hosted on purpose: the Influencer Avenue decoder puzzle keys letters to emoji, and the
puzzle is unsolvable if the player's browser draws a different emoji set from the one the
clues were authored against. See `src/game/emojiFont.js`.

## Orbitron and Rajdhani

| | |
|---|---|
| Loaded from | Google Fonts, at runtime (see `index.html`) — not redistributed here |
| Licence | **SIL Open Font License, Version 1.1** |

The display and UI typefaces. The game falls back to system fonts when they cannot be
fetched, so it stays playable offline.

---

## Game assets

The backgrounds, character art, sounds and video under `public/` are the project's own and
fall under `LICENSE-CONTENT`, **except** for anything listed above. If you reuse this
repository, satisfy yourself about the provenance of individual media files before relying on
that: some artwork was produced for the project with generative tools, and licence terms for
such output vary by jurisdiction and by the tool used.
