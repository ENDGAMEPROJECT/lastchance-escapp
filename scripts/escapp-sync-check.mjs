/* Behavioural checks for the Escapp→game state sync, run against the REAL reducer.

   `escapp-check.mjs` verifies the puzzle table and the answers; this verifies what
   happens when Escapp pushes state at us. The reducer is bundled with esbuild and
   exercised in Node (the same trick as posttest-check.mjs) because these paths are
   driven by server callbacks, so no render or build ever evaluates them.

   The cases here are the ones that are easy to get wrong and invisible when you do:
   a clock that resumes behind the frozen post-test, a team joining a room whose time
   already expired and landing in a lost run before the intro, START_GAME wiping the
   escape room's remaining time, and progress sync that moves the player or un-solves
   a district. Run with `npm run check:escapp`.

   esbuild comes in transitively with Vite rather than as its own dependency — the
   same way scripts/posttest-check.mjs already uses it, and in keeping with this
   repo's "no new npm dependencies" rule.
*/
import assert from 'node:assert'
import { build } from 'esbuild'
import { resumeTarget } from '../src/game/escapp.js'

const result = await build({
  entryPoints: ['src/game/GameContext.jsx'], bundle: true, write: false,
  platform: 'node', format: 'esm', define: { 'import.meta.env': '{}' },
})
const { reducer, initialState } = await import(
  'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'))

const NODE_IDS = Object.keys(initialState.progress)
const mid = (over = {}) => ({ ...initialState, screen: 'map', running: true, timeLeft: 2400, ...over })

/* --- SYNC_ESCAPP_TIME --- */
// normal update
assert.equal(reducer(mid(), { type: 'SYNC_ESCAPP_TIME', seconds: 1800 }).timeLeft, 1800)
// rounding + clamping
assert.equal(reducer(mid(), { type: 'SYNC_ESCAPP_TIME', seconds: -5 }).timeLeft, 0)
assert.equal(reducer(mid(), { type: 'SYNC_ESCAPP_TIME', seconds: 1799.6 }).timeLeft, 1800)
// expiry DURING the puzzles seals the outcome but keeps the player in place
const out = reducer(mid({ screen: 'room', activeNodeId: NODE_IDS[2] }), { type: 'SYNC_ESCAPP_TIME', seconds: 0 })
assert.equal(out.timedOut, true); assert.equal(out.running, false)
assert.equal(out.screen, 'room', 'must not pull the player out of the room')
assert.equal(out.activeNodeId, NODE_IDS[2])
// expiry BEFORE the run starts shows 00:00 but must not seal a loss
for (const screen of ['welcome', 'pretest', 'enter']) {
  const cold = reducer(mid({ screen, running: false }), { type: 'SYNC_ESCAPP_TIME', seconds: 0 })
  assert.equal(cold.timeLeft, 0, screen)
  assert.equal(cold.timedOut, false, `${screen} must not set timedOut`)
  assert.equal(cold.screen, screen, `${screen} must not change screen`)
}
// the post-test freezes the clock: later syncs are ignored
const frozen = mid({ screen: 'posttest', postDecision: true, running: false, timeLeft: 900 })
assert.equal(reducer(frozen, { type: 'SYNC_ESCAPP_TIME', seconds: 10 }).timeLeft, 900)
assert.equal(reducer(frozen, { type: 'SYNC_ESCAPP_TIME', seconds: 0 }), frozen, 'frozen state untouched')
// endings are never rewritten
for (const screen of ['win', 'lose']) {
  const done = mid({ screen, running: false, timeLeft: 123 })
  assert.equal(reducer(done, { type: 'SYNC_ESCAPP_TIME', seconds: 0 }), done, screen)
}

/* --- SYNC_ESCAPP_PROGRESS: progress --- */
const sync = (over = {}) => ({ type: 'SYNC_ESCAPP_PROGRESS', doneNodeIds: [], nextNodeId: null,
  pretestSolved: false, allNodesSolved: false, posttestSolved: false,
  resumeFromPretest: false, knowCharacter: true, ...over })

// marks solved nodes done and unlocks the next one
const p1 = reducer(mid(), sync({ doneNodeIds: [NODE_IDS[0]] }))
assert.equal(p1.progress[NODE_IDS[0]], 'done')
assert.equal(p1.progress[NODE_IDS[1]], 'available')
// out-of-order / team-mate progress still unlocks correctly
const p2 = reducer(mid(), sync({ doneNodeIds: NODE_IDS.slice(0, 3) }))
assert.equal(p2.progress[NODE_IDS[3]], 'available')
// never un-solves, never moves the player, idempotent
assert.equal(reducer(p2, sync({ doneNodeIds: [NODE_IDS[0]] })), p2, 'no-op is identical')
assert.equal(p2.screen, 'map'); assert.equal(p2.activeNodeId, null)
// unknown ids are ignored rather than creating progress entries
assert.equal(reducer(mid(), sync({ doneNodeIds: ['not-a-node'] })).progress['not-a-node'], undefined)
// endings are not rewritten
const won = mid({ screen: 'win' })
assert.equal(reducer(won, sync({ doneNodeIds: NODE_IDS, allNodesSolved: true })), won)
// the next district must be openable even on a fresh tab where nothing unlocked it
const fresh = reducer({ ...initialState }, sync({ resumeFromPretest: true, nextNodeId: NODE_IDS[0] }))
assert.equal(fresh.progress[NODE_IDS[0]], 'available')

/* --- SYNC_ESCAPP_PROGRESS: position (resume where Escapp says you are) --- */
// a team that had ALREADY done the pre-test skips the intro and the pre-test chat
for (const screen of ['welcome', 'pretest']) {
  const r = reducer({ ...initialState, screen }, sync({ resumeFromPretest: true, nextNodeId: NODE_IDS[0] }))
  assert.equal(r.screen, 'map', `${screen} → map`)
  assert.equal(r.running, true, `${screen} starts the HUD clock`)
}
// ...but NOT while the character is unknown: that would pick a story nobody chose
const noChar = reducer({ ...initialState, screen: 'welcome' },
  sync({ resumeFromPretest: true, nextNodeId: NODE_IDS[0], knowCharacter: false }))
assert.equal(noChar.screen, 'welcome', 'must still ask who the player is')

/* REGRESSION: finishing the pre-test must not cut the portal arrival short.
   Submitting puzzle 1 marks it solved, which fires a sync while the player is on
   the 'enter' screen watching the Physical Internet cutscene and the HUD tour.
   Read as "this team has done the pre-test before", that threw them to the map
   and the transition looked instant. Two things stop it: the jump is driven by
   Escapp's state AT LOAD (resumeFromPretest), not the live list, and 'enter' is
   not a jump-from screen at all. */
const arriving = { ...initialState, screen: 'enter', enterTour: 'map' }
// what actually happens when the pre-test submit lands mid-run:
const live = reducer(arriving, sync({ pretestSolved: true, resumeFromPretest: false, nextNodeId: NODE_IDS[0] }))
assert.equal(live.screen, 'enter', 'the portal arrival must keep playing')
assert.equal(live.enterTour, 'map', 'and the HUD walkthrough must not be reset')
// even a genuine resume must not interrupt the arrival once the player is in it
const resumed = reducer(arriving, sync({ resumeFromPretest: true, nextNodeId: NODE_IDS[0] }))
assert.equal(resumed.screen, 'enter', "'enter' is never jumped from")
// a team-mate solving a room must not relocate a player sitting in the pre-test
const inPretest = reducer({ ...initialState, screen: 'pretest' },
  sync({ doneNodeIds: [NODE_IDS[0]], pretestSolved: true, resumeFromPretest: false }))
assert.equal(inPretest.screen, 'pretest', 'live progress never moves the player')
assert.equal(inPretest.progress[NODE_IDS[0]], 'done', 'but it does still record the district')
// ...and never from a screen that is already further along
for (const screen of ['map', 'room', 'review', 'return', 'posttest']) {
  const r = reducer(mid({ screen }), sync({ resumeFromPretest: true, doneNodeIds: [NODE_IDS[0]] }))
  assert.equal(r.screen, screen, `${screen} must not be rewound or jumped`)
}
// mid-room the player is left exactly where they are
const inRoom = reducer(mid({ screen: 'room', activeNodeId: NODE_IDS[2] }),
  sync({ resumeFromPretest: true, doneNodeIds: [NODE_IDS[0], NODE_IDS[1]] }))
assert.equal(inRoom.screen, 'room'); assert.equal(inRoom.activeNodeId, NODE_IDS[2])

// every district solved → the Final Decision must be reachable, or the map is a dead end
const allDone = reducer(mid(), sync({ doneNodeIds: NODE_IDS, allNodesSolved: true }))
assert.equal(allDone.returnTalked, true)
assert.ok(NODE_IDS.every((id) => allDone.progress[id] === 'done'))
// ...except during the 'return' cutscene, which is what normally sets it
assert.equal(reducer(mid({ screen: 'return' }), sync({ doneNodeIds: NODE_IDS, allNodesSolved: true })).returnTalked,
  false, "the cutscene still owns returnTalked")

// "Play again" is a LOCAL replay: Escapp still holds everything solved, and the
// sync must not throw the player back to the ending they asked to replay.
const replay = reducer(mid({ screen: 'win' }), { type: 'RESET' })
assert.equal(replay.replaying, true)
assert.equal(replay.screen, 'welcome')
const afterReplay = reducer(replay, sync({ resumeFromPretest: true, doneNodeIds: NODE_IDS, allNodesSolved: true }))
assert.equal(afterReplay.screen, 'welcome', 'a replay must not be fast-forwarded')
assert.ok(NODE_IDS.slice(1).every((id) => afterReplay.progress[id] !== 'done'), 'replay keeps districts unsolved')

/* --- a district with TWO puzzles is only done when both are solved --- */
/* Influencer Avenue owns puzzles 4 and 5. Solving the labels must NOT clear the
   district, or a team would be waved past the half they have not done. This is
   resumeTarget()'s job, so it is checked against the real table. */
{
  const partial = resumeTarget([1, 2, 3, 4])
  assert.ok(!partial.doneNodeIds.includes('influencer-avenue'),
    'labels alone must not clear Influencer Avenue')
  assert.equal(partial.nextNodeId, 'influencer-avenue', 'it is still the district to finish')
  assert.equal(partial.allNodesSolved, false)

  const whole = resumeTarget([1, 2, 3, 4, 5])
  assert.ok(whole.doneNodeIds.includes('influencer-avenue'), 'both stages clear it')
  assert.equal(whole.nextNodeId, 'algorithm-room', 'and the next district opens')

  // Out of order: stage 2 without stage 1 still leaves the district open.
  assert.ok(!resumeTarget([1, 2, 3, 5]).doneNodeIds.includes('influencer-avenue'))

  // Every district solved → the run is complete regardless of the two tests.
  const all = resumeTarget([2, 3, 4, 5, 6, 7, 8])
  assert.equal(all.allNodesSolved, true)
  assert.equal(all.nextNodeId, null)

  // The reducer must agree: a half-done district is 'available', not 'done'.
  const r = reducer(mid(), { type: 'SYNC_ESCAPP_PROGRESS', ...partial, knowCharacter: true })
  assert.notEqual(r.progress['influencer-avenue'], 'done')
  assert.equal(r.progress['influencer-avenue'], 'available', 'and it must be openable')
}

/* --- the character, and stale local runs --- */
// a character remembered in Escapp storage unblocks the resume jump
const adopted = reducer({ ...initialState }, { type: 'ADOPT_CHARACTER', character: 'max' })
assert.equal(adopted.player.character, 'max')
assert.equal(adopted.characterChosen, true)
// ...but it can never overwrite a choice the player actually made
const chosen = reducer(initialState, { type: 'SUBMIT_WELCOME', player: { character: 'mia' } })
assert.equal(reducer(chosen, { type: 'ADOPT_CHARACTER', character: 'max' }).player.character, 'mia')
// a run from an escape room run Escapp has moved past is thrown away, not merged
const stale = reducer(mid({ screen: 'room', activeNodeId: NODE_IDS[3], timedOut: true }),
  { type: 'DISCARD_STALE_RUN' })
assert.equal(stale.screen, initialState.screen)
assert.equal(stale.timedOut, false)
assert.equal(stale.activeNodeId, null)
assert.equal(stale.replaying, false, 'a discard is not a replay — the sync must refill it')
assert.deepEqual(stale.progress, initialState.progress)

/* --- START_GAME must not reset the escape room's clock --- */
const started = reducer(mid({ screen: 'enter', running: false, timeLeft: 777 }), { type: 'START_GAME' })
assert.equal(started.timeLeft, 777, 'START_GAME must keep Escapp\'s remaining time')
assert.equal(started.running, true)
assert.equal(started.screen, 'map')

/* --- welcome no longer carries alias/age --- */
assert.deepEqual(Object.keys(initialState.player), ['character'])
assert.equal(reducer(initialState, { type: 'SUBMIT_WELCOME', player: { character: 'max' } }).player.character, 'max')

console.log('✅ Escapp sync reducer checks passed.')
