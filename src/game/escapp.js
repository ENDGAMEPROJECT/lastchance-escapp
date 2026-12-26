/* ============================================================
   ESCAPP — which puzzles this app is linked to, and what the
   correct answer for each one is.

   The game is served/embedded by the Escapp platform. Escapp owns the
   participant's identity, the countdown and the escape state; the app only
   declares which puzzles it reports to and where the Escapp client's own
   images live (dialogs, notifications).

   The app sends the player's ACTUAL answer to Escapp, which verifies it
   against the solution configured for that puzzle in the authoring UI — the
   solutions below are therefore what you MUST enter there, and the app never
   grades them itself. They are deliberately language-independent: a localised
   build must produce the same string, or a Finnish team could not solve a room
   a Spanish one can (see the per-puzzle notes).

   Each entry also names the Escapp VALIDATOR to pick for that puzzle:
     caseinsensitive  compares trimmed, lower-cased, diacritics stripped
     exact            compares trimmed, byte for byte
     regex            the solution is a regular expression, tested against the
                      answer (diacritics stripped, case preserved)
   ============================================================ */

import { nodes } from './gameData.js'

/* Passed to `new window.ESCAPP(...)`. `imagesPath` is relative to index.html,
   so it resolves wherever Escapp serves the build from. The linked ids are
   whatever this room's puzzles number (see escappPuzzles) — a room with three
   districts links five puzzles, not nine. A getter, because the room is known
   only once its content bundle has been read. */
export const ESCAPP_CLIENT_SETTINGS = {
  imagesPath: './images/',
  get linkedPuzzleIds() { return escappPuzzles().map((p) => p.id) },
}

/* The nine puzzles, in the order they must appear in the escape room — Escapp
   identifies a puzzle by its POSITION (the client POSTs to /puzzles/<order>/…),
   so this list's order IS the configuration. Inserting one renumbers the rest.

   `key`  what the game passes to submitPuzzle(). For a node with a single
          puzzle this is just the node id, so a room can submit `node.id`.
   `node` the map node this puzzle belongs to, or null for the two tests.
          A node is 'done' only when EVERY puzzle of its own is solved.

   Most nodes own exactly one puzzle. Influencer Avenue owns two, because it is
   the only node with two genuinely separate challenges and a door between them
   (decode-and-place the sponsorship labels, then verify the products). As one
   puzzle, a team that finished the labels and stopped had nothing on the server
   to show for half the longest room, and resumed by redoing it. */
export const ESCAPP_PUZZLES = [
  {
    id: 1,
    key: 'pretest',
    node: null, // not a district
    validator: 'regex',
    solution: '^[A-D];[A-D];[A-D]$',
    /* A PERMISSIVE regex: any complete set of three answers counts as solved.

       The pre-test is diagnostic. It captures what the player believed BEFORE
       playing, to compare against the post-test, and the game deliberately lets
       them be wrong and walk on. Grading it would both wreck that measurement
       and — because Escapp can require earlier puzzles before later ones — let
       a pre-test that most players fail (which is the point) block the room.

       So the regex accepts any answer while the ANSWER ITSELF is still what the
       app submits, and Escapp stores it against the puzzle. The result: the
       pre-test never blocks anyone, and what each player actually answered is
       on the record for the pre/post comparison.

       Widen it to '^[A-D](;[A-D])*$' if the item bank ever changes length. */
  },
  {
    id: 2,
    key: 'link-district',
    node: 'link-district',
    validator: 'caseinsensitive',
    solution: 'suffix;httpNoS;weirdTld;homoglyph;typo',
    /* The red-flag quiz. The flag ids (LinkDistrict CORRECT_FLAGS) in FLAG_IDS
       order — ids, not the on-screen labels, and sorted canonically so the
       order the player ticked them in cannot change the answer. */
  },
  {
    id: 3,
    key: 'roulette-corridor',
    node: 'roulette-corridor',
    validator: 'regex',
    solution: '^(?=.*w1:rigged)(?=.*w3:rigged).*$',
    /* The whole trail of verdicts the player gave, in order and wrong ones
       included: `w1:fair;w1:rigged;w3:rigged`.

       NOT the final verdicts. The corridor only lets you finish once every
       wheel has been judged correctly, so the final verdicts are always
       `rigged;rigged` — a constant, carrying no information about what the
       player actually believed. The trail records whether they first took a
       rigged wheel for a fair one, which is the thing worth knowing here.

       The regex therefore asserts only what the room has already guaranteed:
       that each wheel (ROULETTE_WHEELS ids, both forced and so both rigged) was
       called rigged at some point. It always passes. That is deliberate — the
       grade is a formality and the answer is the data. `npm run check:escapp`
       derives the wheels' ids and verdicts and checks this accepts a correct
       trail while rejecting one that never calls a wheel rigged. */
  },
  {
    id: 4,
    key: 'influencer-labels',
    node: 'influencer-avenue',
    validator: 'caseinsensitive',
    solution: 'paid;gifted;collab',
    /* Stage 1: the three decoded post-its stuck on the posts they describe.

       The answer is WHERE each label ended up, not what it says. The decoded
       words are localised (PAID/PUBLI/MAKSETTU/PLAĆENO…), and a regex over
       those would be at the mercy of how the server strips diacritics — Ö, Ć
       and especially Ǌ, which has no canonical decomposition, do not behave
       alike. The placement is the gate anyway, and it is expressed in post
       IDS, which are identical in every language.

       Correct means each note on the post of the same id, so this is the POSTS
       order (see rooms/InfluencerAvenue.jsx). */
  },
  {
    id: 5,
    key: 'influencer-products',
    node: 'influencer-avenue',
    validator: 'caseinsensitive',
    solution: 'mass;ai;verified',
    /* Stage 2, the reverse-image search: one verdict per product in PRODUCTS
       order. Solving this is what clears the district. */
  },
  {
    id: 6,
    key: 'algorithm-room',
    node: 'algorithm-room',
    validator: 'exact',
    solution: '274181',
    /* The control-room door code (CODES.algorithmRoom), read off the Data
       Report. The room's one language-independent secret; the equations and
       the reflection after the door gate the room in-app. */
  },
  {
    id: 7,
    key: 'ads-corridor',
    node: 'ads-corridor',
    validator: 'regex',
    solution: '^(SAVE|CEBO|ANSA|TRIK)$',
    /* The exit code revealed under the posters by the Truth Flashlight.

       An alternation, because this code is the one thing in the game that is
       genuinely DIFFERENT per language: each locale writes its own poster copy
       and circles its own letters, so the wall spells SAVE in English, CEBO in
       Spanish, ANSA in Finnish and TRIK in Serbian. Escapp holds one solution
       per puzzle, so a single word would make the corridor unsolvable in three
       of the four languages.

       `npm run check:escapp` derives each locale's word from its translations
       and fails if one is not listed here (or if a word listed here is no
       longer produced by any locale) — so changing the posters in the sheet
       surfaces as a failed check rather than as a stuck class.

       The regex is matched against the answer with diacritics stripped and
       case preserved, and the room submits upper-cased. One consequence worth
       knowing: it accepts any locale's word whatever language is being played. */
  },
  {
    id: 8,
    key: 'persuasion-room',
    node: 'persuasion-room',
    validator: 'regex',
    solution: '^(FOOLED|TRAMPA|ANSOJA|OBMANA)$',
    /* The terminal password formed from the revealed letters — localised per
       language exactly like the Ads Corridor code above, and checked the same
       way by `npm run check:escapp`. */
  },
  {
    id: 9,
    key: 'posttest',
    node: null, // not a district
    validator: 'caseinsensitive',
    solution: 'A;D;C',
    /* The post-test asks the SAME items as the pre-test, which is what makes
       the two comparable. Unlike the pre-test this one IS graded: the game
       already requires every answer to be right (it retries the ones that are
       not), so by the time it is submitted the answer is the correct one. */
  },
]

/* ---- This room's puzzles ----

   The table above is the WHOLE route. A room may keep only some districts
   (room.json `puzzles`, gameData nodes()), and Escapp identifies a puzzle by
   its position: leaving one out renumbers everything after it. So the ids the
   app reports to are not the table's — they are these, counted off the
   districts the room actually has, with the two tests still first and last.

   The exported escape-room.json is built from the same selection, so the two
   agree by construction: puzzle 4 in a three-district room means the same
   thing to the app and to the server. Keyed by `key`, never by number, in the
   analysis — across rooms with different districts, position is not comparable.

   Worked out once per room, the first time anything asks: the bundle lands
   before the first render but after this module is evaluated. */
let resolved = null
export function escappPuzzles() {
  if (resolved) return resolved
  const present = new Set(nodes().map((node) => node.id))
  resolved = ESCAPP_PUZZLES
    .filter((puzzle) => puzzle.node === null || present.has(puzzle.node))
    .map((puzzle, index) => ({ ...puzzle, id: index + 1, fullRouteId: puzzle.id }))
  return resolved
}

/* The Escapp puzzle id for a submit key, or null if this room has no such
   puzzle — a district it left out submits nothing. */
export function escappPuzzleFor(key) {
  return escappPuzzles().find((p) => p.key === key)?.id ?? null
}

/* Every puzzle id belonging to a map node, in order. */
export function puzzleIdsForNode(nodeId) {
  return escappPuzzles().filter((p) => p.node === nodeId).map((p) => p.id)
}

/* The two tests are always part of a room, so these are always the first and
   last puzzle — functions all the same, since how many lie between them is the
   room's business. */
export const pretestPuzzleId = () => escappPuzzleFor('pretest')
export const posttestPuzzleId = () => escappPuzzleFor('posttest')

/* The map nodes in puzzle order, each listed once however many puzzles it owns.
   Derived from the table rather than from gameData's order, so a drift between
   the two is caught by `npm run check:escapp` rather than in a classroom. */
export const nodeIdsInPuzzleOrder = () => [...new Set(
  escappPuzzles().map((p) => p.node).filter(Boolean),
)]

/* ============================================================
   Where Escapp says the team has got to.

   Escapp's solved-puzzle list is the only authoritative record of progress: it
   is per TEAM and lives on the server, so it survives a refresh, a closed tab,
   a different browser and a team-mate doing the work. Everything else about a
   run (which screen, the bag, the evidence) is local and can simply be gone.

   So the position is derived from the puzzle list rather than restored from
   storage, and `resumeTarget()` is that derivation in one place.
   ============================================================ */
export function resumeTarget(solvedPuzzleIds) {
  const solved = new Set((solvedPuzzleIds || []).map(Number))
  /* A district counts as cleared only when EVERY puzzle it owns is solved, so
     Influencer Avenue needs both its labels and its verification. Finishing one
     of the two leaves the district open — which is the point of splitting it. */
  const nodeDone = (nodeId) => puzzleIdsForNode(nodeId).every((id) => solved.has(id))
  const route = nodeIdsInPuzzleOrder()
  return {
    // The pre-test is done, so the intro and the portal arrival are behind us.
    pretestSolved: solved.has(pretestPuzzleId()),
    // Districts the server considers cleared.
    doneNodeIds: route.filter(nodeDone),
    // Every district cleared → only the final conversation is left.
    allNodesSolved: route.every(nodeDone),
    posttestSolved: solved.has(posttestPuzzleId()),
    /* The district to open next, or null when there is none left. The game
       lands the player on the map rather than inside this room: the map is the
       hub, it shows what was already cleared, and a room entered cold would
       skip its briefing. */
    nextNodeId: route.find((nodeId) => !nodeDone(nodeId)) || null,
  }
}
