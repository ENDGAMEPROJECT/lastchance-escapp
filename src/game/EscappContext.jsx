/* ============================================================
   EscappContext — boots the Escapp client (window.ESCAPP), authenticates the
   participant, and makes Escapp state available to the rest of the game.

   Escapp owns three things this app used to own itself:

     identity  — there is no alias/age form any more; the participant is whoever
                 Escapp authenticated. (The character and language pickers stay:
                 they choose which story is told, not who is playing.)
     the clock — the countdown is the escape room's, not a local setInterval.
                 `remainingTime` (seconds) is the authority; GameContext mirrors
                 it into `timeLeft` and ticks locally only to animate between
                 server updates.
     progress  — which puzzles are solved lives on the Escapp server, so a
                 refresh, a different device or a team-mate solving a room all
                 restore the same progress. GameContext reconciles node progress
                 from `solvedPuzzleIds` on every change.

   Puzzle answers are NOT graded here: the app sends the player's actual answer
   and Escapp verifies it against the solution configured in the authoring UI
   (see game/escapp.js for the solutions you must configure there).

   Nothing is rendered until the participant is validated — during that phase
   the Escapp client draws its own login/validation UI over the page.
   ============================================================ */

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import dictionaries from '../i18n/dictionaries.js'
import { roomDefaultLanguage } from '../content/external.js'
import { ESCAPP_CLIENT_SETTINGS, escappPuzzleFor } from './escapp.js'
import { DEBUG } from './settings.js'
import { clearRun, clearRoomState } from './session.js'
import { dismissBootScreen } from '../boot.js'

const EscappContext = createContext(null)

/* The client and its callbacks are global, so React 18 StrictMode's double
   mount must not create two of them (two clients means two auth dialogs). */
let clientSingleton = null

/* The languages the game has text for. Read from the dictionaries rather than
   from i18n/index.jsx, so adding a locale there is picked up automatically —
   and read on every call, never captured, because a content bundle replaces
   the dictionaries (and with them the set of languages) before the first
   render but after this module is evaluated. */
const availableLocales = () => Object.keys(dictionaries)

/* Normalize an Escapp locale ("es-ES") to a language the game has text for. */
const normalizeLocale = (locale) => {
  const base = String(locale || '').split('-')[0].toLowerCase()
  return availableLocales().includes(base) ? base : null
}

/* The language to start in, in priority order:
     1. ?locale= / ?lang= in the URL — the convention the Escapp client uses
     2. the escape room's app settings (appSettings.locale)
     3. English
   The in-game picker still overrides this afterwards (and that choice is
   remembered for the run — see session.js), so this is only the starting point.

   Resolved SYNCHRONOUSLY, from window.ESCAPP_APP_SETTINGS rather than from the
   client's getAppSettings(): the settings are already on the page (the Escapp
   server injects them in production, the Vite plugin in dev), so the language is
   known on the very first render. Reading it from the client instead would mean
   I18nProvider had already mounted in English by the time it arrived. */
function resolveLocale(appSettings) {
  let fromUrl = null
  try {
    const params = new URLSearchParams(window.location.search)
    fromUrl = params.get('locale') || params.get('lang')
  } catch { /* ignore */ }
  const fromPage = typeof window !== 'undefined' ? window.ESCAPP_APP_SETTINGS : null
  return normalizeLocale(fromUrl)
    || normalizeLocale(appSettings?.locale)
    || normalizeLocale(fromPage?.locale)
    /* A bundled room need not carry English, so fall back to the language it
       names as its own default, and only then to English. */
    || normalizeLocale(roomDefaultLanguage('en'))
    || 'en'
}

export function EscappProvider({ children }) {
  const [escapp, setEscapp] = useState(null)
  const [appSettings, setAppSettings] = useState(null)
  const [storage, setStorage] = useState(null)
  const [locale, setLocale] = useState(() => resolveLocale(null))
  /* `ready` gates the whole app tree. In debug mode it starts true so the game
     is playable without an Escapp server at all (see below). */
  const [ready, setReady] = useState(DEBUG)
  /* Which Escapp puzzle ids are solved. An array (not a Set) so a change is a
     new value React can compare — team-mates solving rooms arrive here too. */
  const [solvedPuzzleIds, setSolvedPuzzleIds] = useState([])
  /* What was ALREADY solved when this session loaded, captured once.

     This is what "where should I resume?" must be answered from. The live list
     above changes as the player solves things, and treating that as a resume
     signal relocates them mid-run: finishing the pre-test marked puzzle 1
     solved, which read as "this team has done the pre-test before" and threw
     the player past the portal-arrival cutscene they were watching. A team-mate
     solving a room would do the same from the other side.

     null until the first state arrives, which means "not known yet" rather than
     "nothing solved". */
  const [solvedAtLoad, setSolvedAtLoad] = useState(null)
  const [allSolved, setAllSolved] = useState(false)
  /* Seconds left on the escape room's clock, straight from the server, and the
     room's full duration. null until the first state arrives. */
  const [remainingTime, setRemainingTime] = useState(null)
  const [duration, setDuration] = useState(null)
  /* Identifies the current run: it changes when the room is (re)started. */
  const [erStartTime, setErStartTime] = useState(null)
  const [erId, setErId] = useState(null)

  const initRef = useRef(false)

  /* Read Escapp-owned state off the client after anything that can change it. */
  const syncFromClient = useCallback((client) => {
    try {
      const solved = (client.getSolvedPuzzles?.() || []).map(Number).filter(Number.isFinite)
      setSolvedPuzzleIds(solved)
      // Only the first reading counts; later ones are progress, not a resume.
      setSolvedAtLoad((current) => current ?? solved)
      setAllSolved(!!client.getAllPuzzlesSolved?.())
      const settings = client.getSettings?.() || {}
      if (typeof settings.remainingTime === 'number') setRemainingTime(settings.remainingTime)
      if (typeof settings.duration === 'number') setDuration(settings.duration)
      if (settings.erId !== undefined && settings.erId !== null) setErId(settings.erId)
    } catch (error) {
      console.warn('[escapp] could not read client state:', error)
    }
  }, [])

  useEffect(() => {
    if (initRef.current) return
    initRef.current = true

    if (typeof window === 'undefined' || typeof window.ESCAPP === 'undefined') {
      /* The client ships in public/escapp.js and is loaded by index.html, so
         this only happens if that script was removed or failed to load. Debug
         mode carries on regardless (`ready` is already true): the game is then
         fully playable offline, and every puzzle submission is a no-op that
         reports success — which is what the debug jumps need anyway. */
      console.error(
        '[escapp] window.ESCAPP not found — this game must be served by an Escapp escape room.'
        + (DEBUG ? ' Debug mode: running without Escapp, submissions are no-ops.' : ''),
      )
      return
    }

    /* 1. The client itself. It reads window.ESCAPP_APP_SETTINGS from the page:
          in production the Escapp server injects it, and in local dev the Vite
          plugin injects it from config.mjs (see vite.config.js). */
    /* A plain copy: the client writes the page's settings into the object it is
       given, and linkedPuzzleIds is a getter, which cannot be written to. */
    const client = clientSingleton || new window.ESCAPP({ ...ESCAPP_CLIENT_SETTINGS })
    clientSingleton = client
    setEscapp(client)
    setStorage(client.getStorage?.() || null)

    /* 2. Author/server settings — which fixes the starting language. */
    const settings = client.getAppSettings?.() || {}
    setAppSettings(settings)
    setLocale(resolveLocale(settings))

    /* 3. State changes pushed by Escapp: the clock, a team-mate solving a
          room, the teacher restarting the escape room. */
    client.registerCallback?.('onNewErStateCallback', (erState) => {
      try {
        syncFromClient(client)
        if (erState && typeof erState.remainingTime === 'number') setRemainingTime(erState.remainingTime)
        if (erState && typeof erState.duration === 'number') setDuration(erState.duration)
        if (erState && typeof erState.startTime !== 'undefined') setErStartTime(erState.startTime ?? null)
      } catch (error) {
        console.warn('[escapp] onNewErStateCallback failed:', error)
      }
    })

    client.registerCallback?.('onErRestartCallback', () => {
      try {
        /* The escape room was restarted, so the player starts completely fresh.
           Escapp resets its own stored state; everything of OURS lives in
           sessionStorage (the saved run and each room's working state), so drop
           that too and reload, or a replay would inherit the old run. */
        clearRun()
        clearRoomState()
        setSolvedPuzzleIds([])
        setAllSolved(false)
        window.location.reload()
      } catch (error) {
        console.warn('[escapp] onErRestartCallback failed:', error)
      }
    })

    /* 4. Validate the participant. The app tree renders only once this
          succeeds — until then the Escapp client owns the screen. */
    client.validate?.((success, erState) => {
      try {
        if (!success) {
          /* Escapp shows the player its own dialog, but it says nothing to the
             developer — and a failed validation renders a blank page, which
             looks exactly like a broken build. The usual causes, in order:
             logged in as the room's AUTHOR without preview mode (see
             config.mjs), not a member of a team, no active turn, or a stale
             escapp_token. */
          console.error(
            '[escapp] participant validation failed — the app will not render.'
            + ' Check: author vs. participant (preview mode), team membership,'
            + ' an active turn, and the escapp_token.',
            { participation: client.getSettings?.()?.user?.participation },
          )
          return
        }
        if (erState && typeof erState.startTime !== 'undefined') setErStartTime(erState.startTime ?? null)
        if (erState && typeof erState.remainingTime === 'number') setRemainingTime(erState.remainingTime)
        if (erState && typeof erState.duration === 'number') setDuration(erState.duration)
        syncFromClient(client)
        setReady(true)
        /* The game has something to render now, so the boot screen can go. It
           sits at z-index 40 and the Escapp client's own dialogs at 9999, so
           while the participant is logging in they see Escapp's form over a
           "Loading…" backdrop rather than over a black page. */
        dismissBootScreen()
      } catch (error) {
        console.warn('[escapp] validate callback failed:', error)
      }
    })
  }, [syncFromClient])

  /* Submit a puzzle answer for server-side verification.

       key       - a node id ('link-district'…) or 'pretest' / 'posttest'
       solution  - the player's actual answer, as a string
       onResult(success, erState)

     Escapp decides whether the answer is right, and marks the puzzle solved if
     it is. Without a client (debug / offline) this reports success so the game
     stays playable. */
  const submitPuzzle = useCallback((key, solution, onResult) => {
    const puzzleId = escappPuzzleFor(key)
    if (puzzleId === null) {
      console.warn('[escapp] no puzzle id for', key)
      onResult?.(false, null)
      return
    }
    if (!escapp) {
      if (!DEBUG) console.warn('[escapp] not ready — cannot submit puzzle', puzzleId)
      onResult?.(DEBUG, null)
      return
    }
    /* submitPuzzle() returns early WITHOUT issuing a request when the user is
       not a valid participant — an author outside preview mode, most often — so
       say so here. Otherwise the answer simply never arrives and the only clue
       is an Escapp dialog that does not mention which puzzle. */
    if (escapp.isUserValidParticipant?.() === false) {
      console.error(
        `[escapp] puzzle ${puzzleId} ('${key}') NOT sent: this user is not a valid participant.`
        + ' An author must run in preview mode (see config.mjs); a participant needs a team'
        + ' and an active turn.',
        { participation: escapp.getSettings?.()?.user?.participation, preview: escapp.isPreviewMode?.() },
      )
    }
    try {
      escapp.submitPuzzle(puzzleId, String(solution), {}, (success, erState) => {
        syncFromClient(escapp)
        onResult?.(success, erState)
      })
    } catch (error) {
      console.warn('[escapp] submitPuzzle failed:', error)
      onResult?.(false, null)
    }
  }, [escapp, syncFromClient])

  /* There is deliberately NO checkPuzzle wrapper here.

     The client's checkPuzzle() is just submitPuzzle() with `readonly: true`,
     which POSTs to /check_solution: the answer is verified and the attempt is
     recorded, but the puzzle is never marked SOLVED. Every answer this game
     sends is a real one, so every one of them must count — a wrapper that
     silently failed to record progress is the last thing this needs sitting
     within reach. All eight puzzles go through submitPuzzle above.

     Note that preview mode forces `readonly` on regardless (`i.preview &&
     (n.readonly = !0)` in the client), which is why an author testing the room
     never accumulates progress. That is the client's decision, not ours. */

  const isPuzzleSolved = useCallback(
    (key) => solvedPuzzleIds.includes(escappPuzzleFor(key)),
    [solvedPuzzleIds],
  )

  /* Identity of the CURRENT escape room run: the room plus when it started.
     Local storage is stamped with this so a save cannot outlive the run it came
     from — a restarted room, a reset turn, or a browser that played a different
     room all change the stamp, and GameContext then throws the stale run away
     instead of putting the player back into a run Escapp no longer recognises.

     null until the room has actually started, which means "do not judge yet"
     rather than "no run": nothing is discarded on the strength of a null. */
  const runStamp = erId !== null && erStartTime !== null && erStartTime !== undefined
    ? `${erId}:${erStartTime}`
    : null

  const value = {
    escapp,
    appSettings,
    storage,
    locale,
    ready,
    solvedPuzzleIds,
    solvedAtLoad,
    isPuzzleSolved,
    allSolved,
    remainingTime,
    duration,
    erId,
    erStartTime,
    runStamp,
    submitPuzzle,
  }

  return <EscappContext.Provider value={value}>{children}</EscappContext.Provider>
}

export function useEscapp() {
  const ctx = useContext(EscappContext)
  if (!ctx) throw new Error('useEscapp must be used within EscappProvider')
  return ctx
}

/* Renders children only once Escapp has validated the participant. Kept apart
   from the provider so the gate can sit INSIDE it: the provider must mount (and
   boot the client) for validation to ever happen. */
export function EscappGate({ children }) {
  const { ready } = useEscapp()
  return ready ? children : null
}
