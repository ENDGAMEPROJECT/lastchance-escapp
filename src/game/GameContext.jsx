/* ============================================================
   GameContext — single source of truth for the LOCAL half of a run:
   which screen is showing, node progress, inventory, evidence.

   Escapp owns the rest. The countdown is the escape room's (mirrored into
   `timeLeft` from EscappContext, then ticked locally only to animate between
   server updates), and which districts are solved is reconciled from the
   server's solved-puzzle list — so a refresh, another device or a team-mate
   finishing a room all land here. Progress is only ever ADDED from Escapp,
   never removed: see SYNC_ESCAPP_PROGRESS.

   Rooms consume this with useGame(): they submit their answer with
   submitPuzzle(nodeId, answer, cb) for Escapp to verify, and call
   completeRoom() once the player leaves the cleared room.
   Progress model per node: 'locked' | 'available' | 'done'.
   ============================================================ */

import { createContext, useContext, useReducer, useEffect, useCallback, useRef, useMemo, useState } from 'react'
import { getNarrative } from './characters.js'
import { NarrativeContext } from './NarrativeContext.jsx'
import { useI18n } from '../i18n/index.jsx'
import dictionaries from '../i18n/dictionaries.js'
import { nodes, gameMinutes, ITEMS, startingItems } from './gameData.js'
import { DEBUG, DEBUG_SCREEN, DEBUG_POSTTEST_SCENARIO, DEBUG_CHARACTER } from './settings.js'
import { saveRun, loadRun, loadRunStamp, clearRun, clearRoomState } from './session.js'
import { playSound, preloadSound, playLoopFor } from './sound.js'
import { useEscapp } from './EscappContext.jsx'
import { resumeTarget } from './escapp.js'

const GameContext = createContext(null)

/* The clock the HUD shows is the ESCAPE ROOM's, not ours: Escapp owns it (see
   game/EscappContext.jsx). This is only the value shown before the server's
   first state arrives, and the fallback when the game runs without Escapp
   (debug mode). Keep it equal to the escape room's configured duration. */
/* Seconds on the clock at the start of a run. A function, not a constant: a
   content bundle can carry its own countdown and it is read after this module
   is evaluated (see settings.timerMinutes), so a value frozen here would
   silently ignore the room's. */
const startSeconds = () => gameMinutes() * 60

/* Key for the chosen character inside Escapp's storage (which is namespaced per
   escape room and per app already, so a bare name is enough). */
const CHARACTER_KEY = 'lastchance.character'

function initialProgress() {
  const p = {}
  nodes().forEach((n, i) => {
    // Debug mode unlocks every district so any puzzle can be opened directly.
    p[n.id] = DEBUG || i === 0 ? 'available' : 'locked'
  })
  return p
}

function debugPosttestState(state, scenario) {
  const timedOut = scenario === 'timeout'
  return {
    ...state,
    screen: 'posttest',
    timedOut,
    timeLeft: timedOut ? 0 : 300,
    running: false, // the post-test is not timed (see START_POSTTEST_DECISION)
    postDecision: true,
    posttestSession: state.posttestSession + 1,
    loseReason: null,
    activeNodeId: null,
    reviewNodeId: null,
    roomStarted: false,
    hintStep: null,
    progress: Object.fromEntries(nodes().map((node, i) => [
      node.id, !timedOut || i < 2 ? 'done' : i === 2 ? 'available' : 'locked',
    ])),
    inventory: timedOut ? [ITEMS.emojiCard] : Object.values(ITEMS),
    evidence: state.evidence, // keep what was gathered (e.g. via the debug "All evidence" button)
  }
}

const baseInitialState = {
  // Debug: skip the welcome/pretest and land on the map (or a ?screen= jump).
  screen: DEBUG ? DEBUG_SCREEN || 'map' : 'welcome', // 'welcome' | 'pretest' | 'enter' | 'map' | 'room' | 'posttest' | 'win' | 'lose'
  // Who the player is in the story. Escapp owns their real identity; this is
  // only the character they chose. Debug: ?character=max
  player: { character: DEBUG ? DEBUG_CHARACTER : 'mia' },
  /* Whether that character was actually CHOSEN, as opposed to being the 'mia'
     default above. The Escapp resume jump needs to tell those apart: landing a
     returning team straight on the map is only right if we know whose story to
     tell. Debug starts chosen (?character= supplies one). */
  characterChosen: DEBUG,
  timedOut: false, // ran out of time BEFORE finishing the puzzles
  posttestSession: 0,
  posttestEntry: null, // 'white' when the post-test is entered out of the return portal's whiteout
  loseReason: null, // why the friend bought — picks the lose-screen copy
  postDecision: false, // post-test reached the final call → clock runs & shows
  returnTalked: false, // the Physical Internet "go back" exchange has played → Final Decision is lit
  activeNodeId: null,
  reviewNodeId: null,
  roomStarted: false,
  hintStep: null,
  /* Getters, for the same reason as timeLeft below: this object is built when
     the module is evaluated, which is BEFORE a content bundle has been read —
     and a bundle decides which districts the room has. Resolved at import they
     would describe the full route in a room that only has three of it. */
  get progress() { return initialProgress() },
  /* Item[]. A run normally earns every tool as it goes; a room that leaves a
     district out starts with the tool that district would have handed over, or
     the districts after it could not be solved (gameData startingItems).
     Debug starts with the lot. */
  get inventory() { return DEBUG ? Object.values(ITEMS) : startingItems() },
  evidence: [], // { id, label } collected clues to use on Max
  /* A getter for the same reason, since this object is built at import time;
     spreading it resolves it to a number. It is only a placeholder: the real
     value comes from Escapp (SYNC_ESCAPP_TIME), and nothing counts down until
     it has. */
  get timeLeft() { return startSeconds() },
  // Has a value from the Escapp server arrived yet? Until it has, the clock
  // on screen is this build's own default and must not be trusted or ticked.
  escappSynced: false,
  running: false,
  reducedMotion: false,
  // Portal-arrival walkthrough of the HUD: null (not shown) | 'map' | 'bag' | 'hints'
  // (steady highlight) | 'done' (all shown) | 'ready' (Map starts the run).
  enterTour: null,
  /* Set by "Play again". Only a teacher can reopen an escape room, so Escapp
     still holds every puzzle as solved — and the resume sync would therefore
     throw the player straight back to the ending they just asked to replay.
     While this is set, the sync is ignored and the replay is purely local. */
  replaying: false,
}

export const initialState = DEBUG && DEBUG_SCREEN === 'posttest'
  ? debugPosttestState(baseInitialState, DEBUG_POSTTEST_SCENARIO)
  : baseInitialState

export function reducer(state, action) {
  switch (action.type) {
    case 'SUBMIT_WELCOME':
      return {
        ...state,
        player: { ...action.player, character: action.player.character === 'max' ? 'max' : 'mia' },
        characterChosen: true,
        screen: 'pretest',
      }

    case 'ENTER_INTERNET':
      // Pre-test → the "jack in" transition (explains Map/Bag). Clock is not
      // running yet; START_GAME starts it when the player commits.
      return { ...state, screen: 'enter', enterTour: null }

    case 'START_GAME':
      /* Reveals the clock in the HUD and starts the local tick. `timeLeft` is
         deliberately NOT reset here: it belongs to the escape room, which has
         been counting down since the team started it (SYNC_ESCAPP_TIME). */
      return { ...state, screen: 'map', running: true, hintStep: null, enterTour: null }

    case 'FINISH':
      // Final decision from the post-test resolves the game.
      if (state.screen === 'win' || state.screen === 'lose') return state
      if (action.outcome === 'win' && (state.timedOut || state.timeLeft <= 0)) {
        return { ...state, screen: 'lose', running: false, loseReason: state.timedOut ? 'notEnoughEvidenceConvincing' : 'timeUp' }
      }
      return { ...state, screen: action.outcome, running: false, loseReason: action.reason ?? state.loseReason }

    case 'START_POSTTEST_DECISION':
      if (state.screen !== 'posttest') return state
      /* The clock STOPS here. The post-test is the measurement — the same three
         items as the pre-test, compared across countries — so timing it means a
         wrong answer can no longer be told apart from a player who simply ran
         out, and the retry would drain the same clock that the player most
         needs in order to think. The remaining time stays on screen, frozen.

         The stake is unaffected: running out DURING the puzzles still sets
         timedOut, and the friend then buys whatever the player argues. */
      return { ...state, postDecision: true, running: false }

    case 'OPEN_NODE': {
      if (['posttest', 'win', 'lose'].includes(state.screen)) return state
      if (state.progress[action.id] !== 'available') return state
      const returningToRoom = state.activeNodeId === action.id
      return {
        ...state,
        screen: 'room',
        activeNodeId: action.id,
        reviewNodeId: null,
        roomStarted: returningToRoom ? state.roomStarted : false,
        hintStep: returningToRoom ? state.hintStep : null,
      }
    }

    case 'REVIEW_NODE':
      if (['posttest', 'win', 'lose'].includes(state.screen)) return state
      if (state.progress[action.id] !== 'done') return state
      return { ...state, screen: 'review', reviewNodeId: action.id }

    case 'START_ROOM':
      return { ...state, roomStarted: true }

    case 'SET_HINT_STEP':
      return { ...state, hintStep: action.step }

    case 'GO_MAP':
      if (['posttest', 'win', 'lose'].includes(state.screen)) return state
      return { ...state, screen: 'map', reviewNodeId: null }

    case 'DEBUG_SKIP_TO_PORTAL':
      // Debug-only: skip the welcome + pre-test and land on the "step inside"
      // portal arrival, clock stopped (START_GAME starts it as in a real run).
      if (!DEBUG) return state
      return { ...state, screen: 'enter', running: false, activeNodeId: null, reviewNodeId: null, enterTour: null }

    case 'SET_ENTER_TOUR':
      return state.enterTour === action.step ? state : { ...state, enterTour: action.step }

    case 'DEBUG_GATHER_EVIDENCE': {
      // Debug-only: as if every district had been solved — all marked done,
      // each room's evidence logged and every tool in the bag. Stays on the map.
      if (!DEBUG) return state
      const evidence = [...state.evidence]
      action.evidence.forEach((e) => { if (!evidence.some((x) => x.id === e.id)) evidence.push(e) })
      return {
        ...state,
        progress: Object.fromEntries(nodes().map((n) => [n.id, 'done'])),
        evidence,
        inventory: Object.values(ITEMS),
      }
    }

    case 'DEBUG_SET_CHARACTER':
      // Debug-only: switch which character the player plays (text + images follow).
      if (!DEBUG) return state
      return { ...state, player: { ...state.player, character: action.character === 'max' ? 'max' : 'mia' } }

    case 'GOTO_SCREEN': // debug-only jump
      // A named scenario ("Test · 5:00 / 0:00") rebuilds that post-test setup.
      if (DEBUG && action.screen === 'posttest' && action.scenario) return debugPosttestState(state, action.scenario)
      // Same scenario, but starting at the return cutscene (Physical Internet
      // dialogue → portal → white → post-test), clock paused as in a real run.
      if (DEBUG && action.screen === 'return' && action.scenario) {
        return { ...debugPosttestState(state, action.scenario), screen: 'return', running: false, posttestEntry: null, returnTalked: false }
      }
      // Plain post-test entry (the map's Final Decision node) keeps the real run
      // state — progress, evidence, clock — exactly like clearing the last district.
      if (action.screen === 'posttest') {
        return {
          ...state,
          screen: 'posttest',
          posttestSession: state.posttestSession + 1,
          posttestEntry: action.fromWhite ? 'white' : null,
          postDecision: true,
          running: false, // the post-test is not timed (see START_POSTTEST_DECISION)
          activeNodeId: null,
          reviewNodeId: null,
          roomStarted: false,
          hintStep: null,
        }
      }
      // Debug lose jumps name the cause, so the lose screen shows that copy.
      if (action.screen === 'lose' && action.reason) {
        return { ...state, screen: 'lose', running: false, loseReason: action.reason, activeNodeId: null, reviewNodeId: null }
      }
      return { ...state, screen: action.screen, activeNodeId: null, reviewNodeId: null }

    case 'COMPLETE_NODE': {
      if (state.timedOut || ['posttest', 'win', 'lose'].includes(state.screen)) return state
      const route = nodes()
      const idx = route.findIndex((n) => n.id === action.id)
      if (idx === -1) return state
      const progress = { ...state.progress, [action.id]: 'done' }
      const next = route[idx + 1]
      if (next && progress[next.id] === 'locked') progress[next.id] = 'available'
      const allDone = route.every((n) => progress[n.id] === 'done')
      return {
        ...state,
        progress,
        // Clearing the last district ends the puzzles → back to the Physical
        // Internet for the "go back" exchange (ReturnScreen), then the map,
        // whose Final Decision opens the portal into the post-test.
        screen: allDone ? 'return' : 'map',
        activeNodeId: null,
        reviewNodeId: null,
        roomStarted: false,
        hintStep: null,
        // The clock pauses during that cutscene; entering the post-test
        // (GOTO_SCREEN 'posttest') sets postDecision and resumes it.
        running: allDone ? false : state.running,
      }
    }

    case 'FINISH_RETURN_TALK':
      // The "go back" exchange is over → back on the map, where only the Final
      // Decision is left (it opens the portal). The clock stays paused.
      if (state.screen !== 'return') return state
      return { ...state, screen: 'map', returnTalked: true }

    case 'WIN':
      return { ...state, screen: 'win', running: false }

    case 'ADD_ITEM': {
      if (state.inventory.some((i) => i.id === action.item.id)) return state
      return { ...state, inventory: [...state.inventory, action.item] }
    }

    case 'ADD_EVIDENCE': {
      if (state.evidence.some((e) => e.id === action.evidence.id)) return state
      return { ...state, evidence: [...state.evidence, action.evidence] }
    }

    case 'TICK': {
      if (!state.running) return state
      /* Escapp owns this clock. Before its first value lands there is nothing
         to count down from — ticking the room's own default would start a
         second countdown minutes ahead of the team's real one, which is what
         a player sees as two clocks that disagree. */
      if (!state.escappSynced) return state
      const t = state.timeLeft - 1
      if (t <= 0) {
        /* Backstop only: the post-test now enters with the clock stopped, so
           this should be unreachable. If a future route starts it again,
           failing closed here beats a clock that silently never expires. */
        if (state.screen === 'posttest') {
          return { ...state, timeLeft: 0, running: false, screen: 'lose', loseReason: 'timeUp' }
        }
        /* Out of time before finishing the puzzles. The outcome is sealed —
           timedOut means the friend buys whatever is argued later — but the
           player is NOT pulled out of the room. Running out at puzzle 3 used to
           mean never seeing puzzles 4-6, which in a classroom throws away half
           the material over a clock. They finish at their own pace and face the
           friend when they choose; the map's Final Decision unlocks on timedOut
           so they can also end it at any moment. */
        return { ...state, timeLeft: 0, running: false, timedOut: true, escappSynced: true }
      }
      return { ...state, timeLeft: t }
    }

    case 'TOGGLE_MOTION':
      return { ...state, reducedMotion: !state.reducedMotion }

    case 'DISCARD_STALE_RUN':
      /* The saved run belongs to an escape room run Escapp has moved past — the
         room was restarted, the turn reset, or this browser played a different
         room. Escapp is the authority, so the local run is thrown away rather
         than reconciled: back to a clean slate, which the progress sync then
         fills in from the server. Not a replay, so `replaying` stays false. */
      return { ...initialState, reducedMotion: state.reducedMotion }

    case 'ADOPT_CHARACTER': {
      /* A character remembered in Escapp's own storage (see GameProvider). That
         storage is localStorage keyed per escape room, so it outlives the tab —
         which is what lets a returning team skip the welcome screen as well as
         the pre-test. Ignored once a choice exists, so it can never overwrite
         the player's own pick. */
      if (state.characterChosen) return state
      const character = action.character === 'max' ? 'max' : 'mia'
      return { ...state, player: { ...state.player, character }, characterChosen: true }
    }

    case 'SYNC_ESCAPP_TIME': {
      /* The escape room's clock, straight from the Escapp server. It is the
         authority, so it overwrites whatever the local tick had drifted to. */

      /* Except once the post-test's final decision has begun. The post-test is
         deliberately NOT timed (see START_POSTTEST_DECISION): it is the
         measurement, and draining the clock through it would make a wrong
         answer indistinguishable from a player who simply ran out. The
         remaining time stays frozen on screen, so later updates are ignored
         rather than quietly resuming the countdown behind the decision. */
      if (state.postDecision) return state
      if (['win', 'lose'].includes(state.screen)) return state

      const timeLeft = Math.max(0, Math.round(action.seconds))
      if (timeLeft === state.timeLeft) return state.escappSynced ? state : { ...state, escappSynced: true }
      if (timeLeft > 0) return { ...state, timeLeft, escappSynced: true }

      /* Out of time. Before the run has actually started — someone opening a
         room whose clock already expired — show 00:00 but do NOT seal the
         outcome: `timedOut` means "ran out DURING the puzzles", and setting it
         here would drop a player into a lost run before the intro. Escapp
         decides whether they may take part at all. */
      if (['welcome', 'pretest', 'enter'].includes(state.screen)) {
        return { ...state, timeLeft: 0, escappSynced: true }
      }
      /* Out of time during the puzzles. The outcome is sealed — the friend buys
         whatever is argued later — but the player is NOT pulled out of the room
         they are in; the map's Final Decision unlocks so they can end it when
         they choose. Same contract as TICK. */
      return { ...state, timeLeft: 0, running: false, timedOut: true, escappSynced: true }
    }

    case 'SYNC_ESCAPP_PROGRESS': {
      /* Escapp's solved-puzzle list is the authoritative record of progress: it
         is per TEAM and on the server, so it survives a refresh, a closed tab,
         another browser, and a team-mate doing the work. This reconciles the
         run against it — both the district states AND where the player stands.

         Two rules keep it from fighting the player:
           - progress is only ever ADDED, never removed;
           - the screen only ever moves FORWARD, and never while the player is
             mid-room, watching a cutscene or on an ending.
         `action` is a resumeTarget() (see game/escapp.js). */
      if (['win', 'lose'].includes(state.screen)) return state
      /* A local replay ignores the server's progress ENTIRELY, not just the
         jump: only a teacher can reopen an escape room, so Escapp still holds
         every puzzle solved, and marking the districts done would hand the
         player a fully-cleared map instead of the replay they asked for. */
      if (state.replaying) return state

      const progress = { ...state.progress }
      let changed = false
      action.doneNodeIds.forEach((id) => {
        if (progress[id] === 'done' || !(id in progress)) return
        progress[id] = 'done'
        changed = true
        const route = nodes()
        const next = route[route.findIndex((n) => n.id === id) + 1]
        if (next && progress[next.id] === 'locked') progress[next.id] = 'available'
      })
      /* The district Escapp says comes next must be openable even if the run
         that unlocked it is gone — otherwise a player resuming on a fresh tab
         lands on a map where everything is still locked. */
      if (action.nextNodeId && progress[action.nextNodeId] === 'locked') {
        progress[action.nextNodeId] = 'available'
        changed = true
      }

      let next = changed ? { ...state, progress } : state

      /* This team had ALREADY done the pre-test before this session started, so
         the intro and the pre-test chat are behind them — land on the map rather
         than making them sit through it again. `running` turns the HUD clock on,
         which START_GAME would otherwise have done.

         `resumeFromPretest` is deliberately computed from Escapp's state AT LOAD
         (see EscappContext.solvedAtLoad), never from the live list. Using the
         live one made solving the pre-test look like having solved it earlier,
         and the jump fired mid-run — skipping the portal-arrival cutscene the
         player was in the middle of watching.

         'enter' is NOT a jump-from screen. It is the portal arrival and the HUD
         walkthrough, and it is where the player legitimately IS in the moment
         after the pre-test; jumping from it would cut the cutscene short on a
         refresh too. From 'welcome' the jump skips it along with the pre-test,
         which is the intended shortcut for a returning team. */
      const INTRO_SCREENS = ['welcome', 'pretest']
      if (action.resumeFromPretest && INTRO_SCREENS.includes(next.screen) && action.knowCharacter) {
        next = { ...next, screen: 'map', running: true, enterTour: null, hintStep: null }
      }

      /* Every district is cleared, so the only thing left is the final
         conversation — and the map only lights its Final Decision station once
         `returnTalked` is set. That flag is local, so without this a resumed
         run would show a fully-cleared map with no way forward. Not applied
         during the 'return' cutscene itself, which is what normally sets it. */
      if (action.allNodesSolved && !next.returnTalked && next.screen !== 'return') {
        next = { ...next, returnTalked: true }
      }

      return next
    }

    case 'RESTORE':
      // A saved run, replacing the fresh state wholesale. The clock picks up
      // from the saved timeLeft, which the next Escapp state corrects.
      return action.state

    case 'RESET':
      return {
        ...initialState,
        posttestSession: state.posttestSession + 1,
        reducedMotion: state.reducedMotion,
        replaying: true,
      }

    default:
      return state
  }
}

export function GameProvider({ children }) {
  /* A run found in storage is restored straight away, with no resume-or-restart
     dialog. Escapp decides what "the current run" is: it authenticated the
     player, it holds which puzzles are solved, and restarting the escape room
     clears this storage for us (onErRestartCallback). So a refresh simply
     continues — asking would be offering a choice the player no longer owns.
     The saved run still matters because Escapp does not know about the local
     half of a run: inventory, evidence and each room's working state. */
  /* Spread the fallback: that resolves the getters above (the countdown, the
     progress map, the starting tools) now that the content bundle has been
     read, instead of leaving them to resolve on every property access. */
  const [state, dispatch] = useReducer(reducer, undefined, () => loadRun() || { ...initialState })
  /* The escape room: the clock, the solved puzzles, the submit helper, Escapp's
     own per-room storage (localStorage, so it outlives the tab), and the stamp
     identifying the current run. */
  const {
    escapp, remainingTime, solvedPuzzleIds, solvedAtLoad, submitPuzzle, allSolved, storage, runStamp,
  } = useEscapp()

  /* Does the saved run belong to the run Escapp is currently serving? Read once
     — after the first save it would always agree with itself.

     Computed during render rather than in an effect so the persist effect below
     can skip a save that is about to be discarded; otherwise it would re-stamp
     the stale state with the new stamp and launder it into looking current. */
  const [savedStamp] = useState(loadRunStamp)
  const staleRun = Boolean(runStamp && savedStamp && savedStamp !== runStamp)

  useEffect(() => {
    if (!staleRun) return
    clearRun()
    clearRoomState()
    dispatch({ type: 'DISCARD_STALE_RUN' })
  }, [staleRun])
  /* The characters' names are translatable (see getNarrative), so the
     narrative has to be rebuilt when the language changes. */
  const { locale } = useI18n()
  const narrative = useMemo(
    () => getNarrative(state.player.character, dictionaries[locale]?.names),
    [state.player.character, locale],
  )
  const runningRef = useRef(state.running)
  runningRef.current = state.running

  /* Persist every state change, so a refresh at any moment is recoverable.
     (saveRun ignores the welcome screen, so merely loading the page never
     creates a run.) */
  useEffect(() => {
    if (staleRun) return // about to be discarded — do not re-stamp it as current
    saveRun(state, runStamp)
  }, [state, runStamp, staleRun])

  /* ---- Escapp owns the clock and the solved puzzles. ---- */

  /* The escape room's remaining seconds, whenever the server reports them. The
     local tick below only animates the gap between these updates, and does not
     run at all until the first one has arrived — the room's own default is not
     the team's clock, and starting it would put a second countdown on screen
     minutes ahead of Escapp's.

     Without a client there is nothing to wait for: a debug or offline run has
     only the local clock, so it is seeded from the room's own duration once. */
  useEffect(() => {
    if (typeof remainingTime === 'number') {
      dispatch({ type: 'SYNC_ESCAPP_TIME', seconds: remainingTime })
      return
    }
    if (!escapp && DEBUG) dispatch({ type: 'SYNC_ESCAPP_TIME', seconds: gameMinutes() * 60 })
  }, [remainingTime, escapp])

  /* The character, remembered in Escapp's storage rather than ours. sessionStorage
     dies with the tab, and the character is exactly what the resume jump needs in
     order to skip the intro — so it is worth keeping where it survives. Read once
     the client is up; `ADOPT_CHARACTER` ignores it if a choice already exists. */
  const characterKnown = state.characterChosen
  useEffect(() => {
    if (characterKnown || !storage?.getSetting) return
    try {
      const saved = storage.getSetting(CHARACTER_KEY)
      if (saved === 'mia' || saved === 'max') dispatch({ type: 'ADOPT_CHARACTER', character: saved })
    } catch { /* storage unavailable — the welcome screen simply asks again */ }
  }, [characterKnown, storage])

  useEffect(() => {
    if (!characterKnown || !storage?.saveSetting) return
    try { storage.saveSetting(CHARACTER_KEY, state.player.character) } catch { /* ignore */ }
  }, [characterKnown, state.player.character, storage])

  /* Escapp's solved puzzles → district progress AND the player's position, so a
     refresh (or a new tab, or another device) resumes at whatever is left to
     solve rather than at the intro. See SYNC_ESCAPP_PROGRESS.

     `knowCharacter` gates the jump past the welcome screen: the character drives
     every line of dialogue and all the art, and Escapp does not know it, so
     skipping ahead without one would pick a story the player never chose. */
  useEffect(() => {
    if (!solvedPuzzleIds.length || state.replaying) return
    dispatch({
      type: 'SYNC_ESCAPP_PROGRESS',
      // Districts and the clock follow the LIVE list, so a team-mate clearing a
      // room shows up immediately.
      ...resumeTarget(solvedPuzzleIds),
      /* Where to put the player, though, is a question about the state this
         session STARTED in — otherwise solving something relocates you. */
      resumeFromPretest: resumeTarget(solvedAtLoad || []).pretestSolved,
      knowCharacter: characterKnown,
    })
  }, [solvedPuzzleIds, solvedAtLoad, characterKnown, state.replaying])

  // One global 1s clock; only counts while running. Purely cosmetic now — it
  // keeps the HUD moving between Escapp updates, which correct any drift.
  useEffect(() => {
    const id = setInterval(() => {
      if (runningRef.current) dispatch({ type: 'TICK' })
    }, 1000)
    return () => clearInterval(id)
  }, [])

  // Chime whenever a NEW object lands in the inventory (reducer dedupes, so
  // this only fires on genuine growth — one place covers every reward grant).
  const prevInvLen = useRef(state.inventory.length)
  useEffect(() => {
    if (state.inventory.length > prevInvLen.current) playSound('inventory.mp3')
    prevInvLen.current = state.inventory.length
  }, [state.inventory.length])
  useEffect(() => {
    preloadSound('inventory.mp3')
    preloadSound('wrong.mp3') // used by every puzzle's incorrect-answer feedback
    preloadSound('timeout.mp3')
    // The tunnel whoosh plays the instant EnterScreen mounts, so warming it
    // on that screen would already be too late.
    preloadSound('portal_whoosh.mp3')
  }, [])

  // The countdown reaching zero. One-shot: the clock can report 0 repeatedly
  // (the local tick and every Escapp update), and the alarm must sound once.
  const timeoutPlayed = useRef(false)
  useEffect(() => {
    if (state.timeLeft > 0 || timeoutPlayed.current) return
    timeoutPlayed.current = true
    // timeout.mp3 is authored as a ~0.9s seamless loop, so play it as one for
    // a few passes rather than a single clipped-sounding hit.
    playLoopFor('timeout.mp3', 3600)
  }, [state.timeLeft])

  /* The final conversation is available but has not been had yet — either every
     district is cleared, or the clock ran out and the player chose to keep
     going. This is the state worth protecting: closing the window here loses
     the post-test, and with it the only post-measure of what was learned. */
  const postTestPending = (state.timedOut
    || (nodes().every((n) => state.progress[n.id] === 'done') && state.returnTalked))
    && !['posttest', 'win', 'lose'].includes(state.screen)

  useEffect(() => {
    if (!postTestPending) return
    /* Browsers ignore any custom text and show their own wording, so this needs
       no translation — preventDefault is what raises the prompt at all. */
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [postTestPending])

  const submitWelcome = useCallback((player) => {
    // A new run starts here: no puzzle state from an earlier run in this tab.
    clearRoomState()
    dispatch({ type: 'SUBMIT_WELCOME', player })
  }, [])
  const enterInternet = useCallback(() => dispatch({ type: 'ENTER_INTERNET' }), [])
  const startGame = useCallback(() => {
    /* Committing to the run. The countdown itself belongs to the escape room —
       Escapp starts it when the team starts the room, not here — so this only
       reveals it in the HUD and begins the local tick. */
    dispatch({ type: 'START_GAME' })
  }, [])
  const finishGame = useCallback((outcome, reason) => dispatch({ type: 'FINISH', outcome, reason }), [])
  const startPosttestDecision = useCallback(() => dispatch({ type: 'START_POSTTEST_DECISION' }), [])
  const gotoScreen = useCallback((screen, scenario, reason) => dispatch({ type: 'GOTO_SCREEN', screen, scenario, reason }), [])
  // The return portal's exit: into the post-test, fading in from white.
  const enterPosttestFromWhite = useCallback(() => dispatch({ type: 'GOTO_SCREEN', screen: 'posttest', fromWhite: true }), [])
  const finishReturnTalk = useCallback(() => dispatch({ type: 'FINISH_RETURN_TALK' }), [])
  const skipToPortal = useCallback(() => dispatch({ type: 'DEBUG_SKIP_TO_PORTAL' }), [])
  const setCharacter = useCallback((character) => dispatch({ type: 'DEBUG_SET_CHARACTER', character }), [])
  const setEnterTour = useCallback((step) => dispatch({ type: 'SET_ENTER_TOUR', step }), [])
  const gatherAllEvidence = useCallback((evidence) => dispatch({ type: 'DEBUG_GATHER_EVIDENCE', evidence }), [])
  const openNode = useCallback((id) => dispatch({ type: 'OPEN_NODE', id }), [])
  const reviewNode = useCallback((id) => dispatch({ type: 'REVIEW_NODE', id }), [])
  const startRoom = useCallback(() => dispatch({ type: 'START_ROOM' }), [])
  const setHintStep = useCallback((step) => dispatch({ type: 'SET_HINT_STEP', step }), [])
  const goMap = useCallback(() => dispatch({ type: 'GO_MAP' }), [])
  const completeRoom = useCallback((id) => dispatch({ type: 'COMPLETE_NODE', id }), [])
  const addItem = useCallback((item) => dispatch({ type: 'ADD_ITEM', item }), [])
  const addEvidence = useCallback((evidence) => dispatch({ type: 'ADD_EVIDENCE', evidence }), [])
  /* "Play again" only replays OUR side of the run: the districts, the bag, the
     evidence. Escapp still holds the puzzles as solved, and only the teacher can
     restart an escape room, so this does not — and must not — reopen the
     puzzles server-side. */
  const reset = useCallback(() => {
    timeoutPlayed.current = false // a new run re-arms the time-up alarm
    clearRun()
    dispatch({ type: 'RESET' })
  }, [])
  const toggleMotion = useCallback(() => dispatch({ type: 'TOGGLE_MOTION' }), [])
  const winNow = useCallback(() => dispatch({ type: 'WIN' }), [])

  const hasItem = useCallback((id) => state.inventory.some((i) => i.id === id), [state.inventory])

  const activeNode = nodes().find((n) => n.id === state.activeNodeId) || null
  const reviewNodeData = nodes().find((n) => n.id === state.reviewNodeId) || null

  const value = {
    ...state,
    postTestPending,
    narrative,
    NODES: nodes(),
    ITEMS,
    activeNode,
    reviewNodeData,
    submitWelcome,
    enterInternet,
    startGame,
    finishGame,
    startPosttestDecision,
    gotoScreen,
    enterPosttestFromWhite,
    finishReturnTalk,
    skipToPortal,
    setCharacter,
    setEnterTour,
    gatherAllEvidence,
    openNode,
    reviewNode,
    startRoom,
    setHintStep,
    goMap,
    completeRoom,
    addItem,
    hasItem,
    addEvidence,
    reset,
    toggleMotion,
    winNow,
    /* Escapp, passed through so a room needs one hook rather than two.
       `submitPuzzle(key, answer, cb)` sends the player's answer for the server
       to verify and marks the puzzle solved if it is right. `key` is a node id,
       'pretest' or 'posttest' — see game/escapp.js. */
    submitPuzzle,
    allPuzzlesSolved: allSolved,
  }

  return (
    <GameContext.Provider value={value}>
      <NarrativeContext.Provider value={narrative}>{children}</NarrativeContext.Provider>
    </GameContext.Provider>
  )
}

export function useGame() {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGame must be used within GameProvider')
  return ctx
}

export function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
