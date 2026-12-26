/* Static checks for the Escapp layer (src/game/escapp.js + its call sites).

   This replaces the old `check:xapi`. The stakes are different now: an Escapp
   puzzle has ONE solution configured on the server for all four languages, and
   the app only submits what the player answered. So the failure this guards
   against is not a malformed statement — it is a build whose content can no
   longer produce the answer the server is holding, which makes a room
   unsolvable for a whole class with nothing in the console to show why.

   It checks three things:

     1. Call sites. Every submitPuzzle('<key>') / checkPuzzle('<key>') in src/
        names a key that exists in ESCAPP_PUZZLES.
     2. The table itself. Unique ids, a known validator, a non-empty solution,
        one puzzle per node in NODES order, and linkedPuzzleIds that matches.
     3. The answers. Each solution is re-derived from the content it comes from
        — per locale where the content is translated — and compared. This is the
        one that catches a translator changing a circled letter.

   Run with `npm run check:escapp` (also part of `npm run check:all`). */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import dictionaries from '../src/i18n/dictionaries.js'
import { NODES, CODES } from '../src/game/gameData.js'
import { ROULETTE_WHEELS } from '../src/game/rouletteData.js'
import { TEST_ITEMS } from '../src/game/testItems.js'
import {
  ESCAPP_PUZZLES, ESCAPP_CLIENT_SETTINGS, escappPuzzleFor, puzzleIdsForNode,
  escappPuzzles, nodeIdsInPuzzleOrder,
} from '../src/game/escapp.js'

const SRC = 'src'
const VALIDATORS = new Set(['exact', 'caseinsensitive', 'regex', 'range'])
const problems = []
const ok = (cond, msg) => { if (!cond) problems.push(msg) }

const walk = (dir) => readdirSync(dir).flatMap((entry) => {
  const full = path.join(dir, entry)
  return statSync(full).isDirectory() ? walk(full) : [full]
})
const files = walk(SRC).filter((f) => /\.jsx?$/.test(f))

const byKey = new Map(ESCAPP_PUZZLES.map((p) => [p.key, p]))
const solutionFor = (key) => byKey.get(key)?.solution

/* ---- 1. Call sites ---- */
let callSites = 0
for (const file of files) {
  const src = readFileSync(file, 'utf8')
  for (const m of src.matchAll(/\b(?:submitPuzzle|checkPuzzle)\(\s*'([\w-]+)'/g)) {
    callSites++
    ok(byKey.has(m[1]), `${file}: submits unknown puzzle key '${m[1]}'`)
  }
}
/* Every puzzle must actually be submitted from somewhere, or it can never be
   solved and the escape room stalls on it for good.

   A node whose single puzzle is named after it submits `node.id` through a
   variable; a node with several (Influencer Avenue) has to name each key
   literally, since one `node.id` cannot stand for two puzzles. Both forms are
   accepted, but only in the room that owns the node — a key submitted from the
   wrong room would report another district's progress. */
for (const puzzle of ESCAPP_PUZZLES) {
  const owner = puzzle.node ? NODES.find((n) => n.id === puzzle.node) : null
  if (puzzle.node) {
    ok(owner, `puzzle ${puzzle.id} ('${puzzle.key}') names node '${puzzle.node}', which is not in NODES`)
  }
  const candidates = owner
    ? files.filter((f) => f.endsWith(`${owner.component}.jsx`))
    : files
  ok(!owner || candidates.length > 0, `no room component file for node '${puzzle.node}'`)

  const literal = new RegExp(`submitPuzzle\\(\\s*'${puzzle.key}'`)
  const soleForNode = owner && puzzleIdsForNode(puzzle.node).length === 1 && puzzle.key === puzzle.node
  const submitted = candidates.some((file) => {
    const src = readFileSync(file, 'utf8')
    return literal.test(src) || (soleForNode && /submitPuzzle\(node\.id/.test(src))
  })
  ok(submitted,
    `puzzle ${puzzle.id} ('${puzzle.key}') is never submitted`
    + (owner ? ` from ${owner.component}.jsx — that district can never be cleared` : ' from src/'))
}
/* A node with several puzzles must not also submit through `node.id`: that key
   resolves to no puzzle at all, so the answer would vanish silently. */
for (const node of NODES) {
  if (puzzleIdsForNode(node.id).length < 2) continue
  const file = files.find((f) => f.endsWith(`${node.component}.jsx`))
  if (!file) continue
  ok(!/submitPuzzle\(node\.id/.test(readFileSync(file, 'utf8')),
    `${file}: node '${node.id}' owns ${puzzleIdsForNode(node.id).length} puzzles, so submitPuzzle(node.id, …) `
    + 'resolves to nothing — each stage must name its own key')
}

/* ---- 2. The table ---- */
const ids = ESCAPP_PUZZLES.map((p) => p.id)
ok(new Set(ids).size === ids.length, `puzzle ids must be unique, got ${ids.join(', ')}`)
ok(new Set(ESCAPP_PUZZLES.map((p) => p.key)).size === ids.length, 'puzzle keys must be unique')
for (const p of ESCAPP_PUZZLES) {
  ok(VALIDATORS.has(p.validator),
    `puzzle ${p.id} ('${p.key}') has validator '${p.validator}' — must be one of ${[...VALIDATORS].join(', ')}`)
  ok(typeof p.solution === 'string' && p.solution.length > 0,
    `puzzle ${p.id} ('${p.key}') has no solution`)
  if (p.validator === 'regex') {
    try { new RegExp(p.solution) } catch (e) {
      problems.push(`puzzle ${p.id} ('${p.key}') solution is not a valid regex: ${e.message}`)
    }
  }
}
/* The districts must appear in escapp.js in the same order as NODES: that order
   is what maps a solved-puzzle list back onto the map, and what resumeTarget()
   walks to find the next district. Checked for the WHOLE route — with no
   content bundle to read, that is what escappPuzzles() resolves to, and a room
   with fewer districts is that list filtered and renumbered. */
const routeNodeIds = nodeIdsInPuzzleOrder()
ok(routeNodeIds.length === NODES.length,
  `escapp.js covers ${routeNodeIds.length} district(s) but NODES has ${NODES.length}`)
NODES.forEach((node, index) => {
  ok(routeNodeIds[index] === node.id,
    `district order differs: NODES[${index}] is '${node.id}' but escapp.js has `
    + `'${routeNodeIds[index]}' in that position`)
  ok(puzzleIdsForNode(node.id).length > 0, `node '${node.id}' owns no Escapp puzzle`)
})
/* With the whole route, the resolved ids must be the table's own: the renumber
   only ever bites when a room leaves a district out. */
escappPuzzles().forEach((puzzle) => {
  ok(puzzle.id === puzzle.fullRouteId,
    `puzzle '${puzzle.key}' resolves to ${puzzle.id} on the whole route but the table says ${puzzle.fullRouteId}`)
})
/* A node's puzzles must be contiguous and ascending, or "the district is done
   when its last puzzle is solved" stops meaning anything. */
for (const nodeId of routeNodeIds) {
  const ids = puzzleIdsForNode(nodeId)
  const contiguous = ids.every((id, i) => i === 0 || id === ids[i - 1] + 1)
  ok(contiguous, `node '${nodeId}' has non-contiguous puzzle ids [${ids.join(', ')}]`)
}
const linked = [...ESCAPP_CLIENT_SETTINGS.linkedPuzzleIds].sort((a, b) => a - b)
ok(JSON.stringify(linked) === JSON.stringify([...ids].sort((a, b) => a - b)),
  `linkedPuzzleIds is [${linked.join(', ')}] but the puzzles are [${[...ids].sort((a, b) => a - b).join(', ')}]`)

/* ---- 3. The answers, re-derived from the content ---- */

/* Pull a non-exported array out of a room's source. Fails loudly rather than
   silently passing if the shape it looks for ever changes. */
function roomArray(file, name) {
  const src = readFileSync(file, 'utf8')
  const block = src.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\]`))
  ok(block, `could not find the ${name} array in ${file}`)
  if (!block) return null
  // Drop commented-out entries: they are not in the puzzle.
  return block[1].split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n')
}

// -- Puzzle 2, Link District: CORRECT_FLAGS in FLAG_IDS order --
const linkSrc = readFileSync('src/rooms/LinkDistrict.jsx', 'utf8')
const flagIds = linkSrc.match(/const FLAG_IDS = \[([^\]]*)\]/)
const correctFlags = linkSrc.match(/const CORRECT_FLAGS = \[([^\]]*)\]/)
ok(flagIds && correctFlags, 'could not find FLAG_IDS / CORRECT_FLAGS in rooms/LinkDistrict.jsx')
if (flagIds && correctFlags) {
  const list = (m) => [...m[1].matchAll(/'([\w-]+)'/g)].map((x) => x[1])
  const all = list(flagIds)
  const right = list(correctFlags)
  const derived = all.filter((id) => right.includes(id)).join(';')
  ok(derived === solutionFor('link-district'),
    `link-district: the quiz answers to '${derived}' but escapp.js has '${solutionFor('link-district')}'`)
}

/* -- Roulette Corridor: the TRAIL of verdicts, not the final ones.

   The room submits every verdict the player gave (`<wheelId>:<verdict>`), so
   the solution is a regex asserting each wheel was eventually judged correctly.
   Checked behaviourally rather than by string comparison: build the trails this
   room can actually produce and assert which ones the configured regex accepts.
   That survives a reworded regex, and catches one that stopped covering a
   wheel — which would make the corridor unsolvable. */
{
  const key = 'roulette-corridor'
  const verdictFor = (w) => (w.forced === null ? 'fair' : 'rigged')
  const wrongFor = (w) => (verdictFor(w) === 'rigged' ? 'fair' : 'rigged')
  let re = null
  try { re = new RegExp(solutionFor(key)) } catch { /* reported by the table checks */ }

  if (re) {
    // The trail a player leaves by getting every wheel right first time.
    const clean = ROULETTE_WHEELS.map((w) => `${w.id}:${verdictFor(w)}`)
    ok(re.test(clean.join(';')),
      `${key}: the regex rejects a correct trail '${clean.join(';')}' — the corridor would be unsolvable`)

    // Guessing wrong first, on every wheel, must still be accepted: the room
    // lets a player retry, and the trail is meant to record that they did.
    const messy = ROULETTE_WHEELS.flatMap((w) => [`${w.id}:${wrongFor(w)}`, `${w.id}:${verdictFor(w)}`])
    ok(re.test(messy.join(';')),
      `${key}: the regex rejects a trail with retries '${messy.join(';')}' — retrying must not fail the puzzle`)

    // Order must not matter: wheels can be judged in any order.
    ok(re.test([...clean].reverse().join(';')),
      `${key}: the regex depends on the order the wheels were judged in`)

    /* And it must actually require EVERY wheel. A regex that forgot one would
       pass a trail where that wheel was never judged correctly — silently
       accepting a half-finished corridor. */
    for (const omitted of ROULETTE_WHEELS) {
      const partial = ROULETTE_WHEELS
        .map((w) => `${w.id}:${w === omitted ? wrongFor(w) : verdictFor(w)}`)
        .join(';')
      ok(!re.test(partial),
        `${key}: the regex accepts '${partial}', where wheel '${omitted.id}' was never judged correctly`)
    }
  }

  /* The room builds the trail from the wheel ids, so the regex has to name the
     same ones. A renamed wheel would otherwise never match. */
  for (const wheel of ROULETTE_WHEELS) {
    ok(solutionFor(key).includes(wheel.id),
      `${key}: wheel '${wheel.id}' is not mentioned in the solution '${solutionFor(key)}'`)
  }
}

/* -- Influencer Avenue, stage 1: the labels, answered as the post each note was
   stuck on. Correct means note X on post X, so the answer is the POSTS ids in
   order — see checkPlacement() in the room. */
const postsBlock = roomArray('src/rooms/InfluencerAvenue.jsx', 'POSTS')
if (postsBlock) {
  const ids = [...postsBlock.matchAll(/^\s*id:\s*'([\w-]+)'/gm)].map((m) => m[1])
  ok(ids.length > 0, 'POSTS: no live entries found')
  ok(ids.join(';') === solutionFor('influencer-labels'),
    `influencer-labels: the posts answer to '${ids.join(';')}' but escapp.js has '${solutionFor('influencer-labels')}'`)
  /* Each note is named after the post it belongs on, so NOTE_ORDER must be a
     permutation of the post ids — otherwise a note exists with nowhere correct
     to go and stage 1 is unsolvable. */
  const noteOrder = readFileSync('src/rooms/InfluencerAvenue.jsx', 'utf8').match(/const NOTE_ORDER = \[([^\]]*)\]/)
  ok(noteOrder, 'could not find NOTE_ORDER in rooms/InfluencerAvenue.jsx')
  if (noteOrder) {
    const notes = [...noteOrder[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1])
    ok([...notes].sort().join(';') === [...ids].sort().join(';'),
      `NOTE_ORDER [${notes.join(', ')}] is not a permutation of the POSTS ids [${ids.join(', ')}]`)
  }
}

// -- Influencer Avenue, stage 2: one verdict per product, in PRODUCTS order --
const productsBlock = roomArray('src/rooms/InfluencerAvenue.jsx', 'PRODUCTS')
if (productsBlock) {
  const verdicts = [...productsBlock.matchAll(/^\s*verdict:\s*'([\w-]+)'/gm)].map((m) => m[1])
  ok(verdicts.length > 0, 'PRODUCTS: no verdicts found')
  ok(verdicts.join(';') === solutionFor('influencer-products'),
    `influencer-products: products answer to '${verdicts.join(';')}' but escapp.js has '${solutionFor('influencer-products')}'`)
}

// -- Puzzle 5, Algorithm Control Room: the door code --
ok(CODES.algorithmRoom === solutionFor('algorithm-room'),
  `algorithm-room: CODES.algorithmRoom is '${CODES.algorithmRoom}' but escapp.js has '${solutionFor('algorithm-room')}'`)

/* -- Puzzles 6 and 7: codes spelled out of TRANSLATED copy.

   These are the ones worth the whole script. Each language writes its own
   poster text and circles its own letters, so the wall spells a DIFFERENT word
   per language (SAVE / CEBO / ANSA / TRIK). Escapp holds one solution per
   puzzle, so each of these is configured as a regex alternation listing every
   language's word.

   Both directions are checked: every locale's word must be accepted by the
   regex (or that language cannot finish the room), and every alternative in the
   regex must still be produced by some locale (or it is a stale leftover that
   lets players enter a word no wall shows). Either way the sheet changing a
   circled letter fails here, rather than in front of a class. */
function lettersPuzzle({ key, file, arrayName, i18nKey, byTextIndex }) {
  const block = roomArray(file, arrayName)
  if (!block) return
  const ids = [...block.matchAll(/^\s*\{?\s*id:\s*'([\w-]+)'/gm)].map((m) => m[1])
  const indices = byTextIndex
    ? [...block.matchAll(/textIndex:\s*(\d+)/g)].map((m) => Number(m[1]))
    : ids.map((_, i) => i)
  ok(ids.length > 0 && ids.length === indices.length,
    `${arrayName}: ${ids.length} entr(ies) but ${indices.length} text index(es)`)

  const solution = solutionFor(key)
  let re = null
  try { re = new RegExp(solution) } catch { /* reported by the table checks */ }

  const words = new Set()
  for (const [code, dictionary] of Object.entries(dictionaries)) {
    const posters = i18nKey.split('.').reduce((acc, part) => (acc == null ? acc : acc[part]), dictionary)
    ok(Array.isArray(posters), `${code}: ${i18nKey} is missing or not an array`)
    if (!Array.isArray(posters)) continue
    ok(posters.length >= indices.length,
      `${code}: ${i18nKey} has ${posters.length} entr(ies), the room shows ${indices.length}`)
    const word = indices.map((i) => posters[i]?.letter || '?').join('').toUpperCase()
    words.add(word)
    if (re) {
      ok(re.test(word),
        `${code}: ${i18nKey} letters spell '${word}', which escapp.js's solution `
        + `'${solution}' does not accept — ${code} players could not finish this room`)
    }
  }

  /* The other direction: strip ^( … )$ and compare the alternatives with the
     words the locales actually produce. Only attempted for that simple shape,
     so a hand-written regex of another form is left alone. */
  const alternation = solution.match(/^\^\(([^)]*)\)\$$/)
  if (alternation) {
    for (const alt of alternation[1].split('|')) {
      ok(words.has(alt.toUpperCase()),
        `${key}: escapp.js accepts '${alt}' but no locale's ${i18nKey} spells it — `
        + 'remove it, or the room accepts a code no wall shows')
    }
  }
}

lettersPuzzle({
  key: 'ads-corridor',
  file: 'src/rooms/AdsCorridor.jsx',
  arrayName: 'POSTERS',
  i18nKey: 'rooms.ads.posters',
  byTextIndex: true, // the wall order is not the i18n order
})
lettersPuzzle({
  key: 'persuasion-room',
  file: 'src/rooms/PersuasionRoom.jsx',
  arrayName: 'POSTERS',
  i18nKey: 'rooms.persuasion.posters',
  byTextIndex: false, // poster N takes poster text N
})

/* -- Puzzles 1 and 8, the two tests: the correct option letters.

   The post-test is graded on them, so they must equal its solution exactly. The
   pre-test is NOT graded — its solution is a permissive regex — so what matters
   there is only that a real answer can satisfy it. Both are checked against
   every locale by the i18n dynamic pass, which is what guarantees each language
   marks the same option correct. */
const testAnswer = TEST_ITEMS.map((item) => item.correct).join(';')
ok(testAnswer === solutionFor('posttest'),
  `posttest: the items' correct options are '${testAnswer}' but escapp.js has '${solutionFor('posttest')}'`)
const pretestRe = (() => {
  try { return new RegExp(solutionFor('pretest')) } catch { return null }
})()
if (pretestRe) {
  ok(pretestRe.test(testAnswer),
    `pretest: its regex '${solutionFor('pretest')}' does not match a correct answer ('${testAnswer}')`)
  /* And it must accept a WRONG answer too, or a failed pre-test would block the
     room — which is the whole reason it is a permissive regex. */
  const wrong = TEST_ITEMS.map((item) => (item.correct === 'A' ? 'B' : 'A')).join(';')
  ok(pretestRe.test(wrong),
    `pretest: its regex '${solutionFor('pretest')}' rejects the wrong answer '${wrong}' — `
    + 'the pre-test is diagnostic and must never block a player who answers incorrectly')
}

if (problems.length) {
  console.error(`\n❌ ${problems.length} Escapp problem(s):`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log(
  `✅ Escapp consistent: ${ESCAPP_PUZZLES.length} puzzles, ${callSites} literal call site(s), `
  + `solutions re-derived across ${Object.keys(dictionaries).length} locale(s), in ${files.length} files.`,
)
