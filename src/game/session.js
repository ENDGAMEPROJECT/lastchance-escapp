/* ============================================================
   Local run persistence — the half of a run Escapp does not know about.

   Escapp holds the authoritative state: who the player is, the clock, and
   which puzzles are solved. It knows nothing about the rest of a run —
   which screen is showing, what is in the bag, the evidence gathered, and
   each room's working state — so that is what lives here. The whole
   reducer state is JSON, so it is stored as-is and restored by RESTORE.

   Restoring is unconditional: GameContext applies a saved run on mount
   with no resume-or-restart prompt, because Escapp decides what the
   current run is and clears this storage when an escape room is restarted
   (onErRestartCallback). See GameContext for that reasoning.

   sessionStorage, not localStorage, on purpose. It survives a refresh —
   which is the point — but not closing the tab, so the next person to sit
   at a shared classroom machine starts their own run instead of inheriting
   the previous one. Swap the two lines marked below for localStorage if a
   run should outlive the tab.

   timeLeft is stored with the rest, but it is only a starting value: the
   next state from Escapp overwrites it, because the escape room's clock
   keeps running whether the page is open or not.
   ============================================================ */

import { DEBUG } from './settings.js'

const KEY = 'er3:run'
/* Per-room puzzle state. Rooms keep their own working state — decoded
   letters, which products have been searched, which stamps are down — and
   none of it is in the reducer, so a refresh used to drop the player back
   at the start of a puzzle they had half solved. Saved under one key per
   value so a room can adopt this piece by piece. */
const ROOM_PREFIX = 'er3:room:'
const VERSION = 2

/* Debug entry points (?debug, ?screen=) build their own state, so persisting
   them would mean a stale debug run greets the next normal load. */
const enabled = !DEBUG

const store = () => sessionStorage // ← localStorage to outlive the tab

/* Every save is STAMPED with the escape room run it belongs to —
   `<erId>:<startTime>` (see EscappContext.runStamp). Escapp is the authority on
   what the current run is, and local storage has no business outliving it: a
   teacher restarting the room, a team's turn being reset, or this browser having
   played a different room all produce a save that must not be honoured. Without
   the stamp, that save would silently put the player back into a run the server
   no longer recognises. A mismatch is discarded rather than reconciled. */
export function saveRun(state, stamp = null) {
  if (!enabled) return
  // 'welcome' is not a run: saving it would overwrite a real run with an empty one.
  if (!state || state.screen === 'welcome') return
  try {
    store().setItem(KEY, JSON.stringify({ v: VERSION, savedAt: Date.now(), stamp, state }))
  } catch { /* private mode, quota — a lost save must never break the game */ }
}

/* The raw saved payload, or null. */
function readRun() {
  if (!enabled) return null
  try {
    const raw = store().getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.v !== VERSION) return null       // older shape: ignore
    const { state } = parsed
    if (!state || typeof state !== 'object') return null
    if (!state.screen || state.screen === 'welcome') return null
    if (!state.progress || typeof state.progress !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

/* The saved run state, or null when there is nothing usable. */
export function loadRun() {
  return readRun()?.state ?? null
}

/* The escape room run the saved state belongs to, or null when it predates
   stamping / there is no save. The caller compares it with Escapp's current
   stamp and discards the run on a mismatch. */
export function loadRunStamp() {
  const parsed = readRun()
  return parsed ? parsed.stamp ?? null : null
}

export function clearRun() {
  try {
    store().removeItem(KEY)
  } catch { /* ignore */ }
  // Starting over must not leave a half-solved puzzle behind.
  clearRoomState()
}

/* Drop every room's saved puzzle state. Called by clearRun and also when a
   brand-new run begins (the welcome form): room state can outlive the run
   record — the run isn't saved on the welcome screen, and a new run in the
   same tab never goes through "start over" — and a stale 'roulette.solved'
   would open the next run's roulette already cleared. */
export function clearRoomState() {
  try {
    const s = store()
    for (let i = s.length - 1; i >= 0; i--) {
      const k = s.key(i)
      if (k && k.startsWith(ROOM_PREFIX)) s.removeItem(k)
    }
  } catch { /* ignore */ }
}

export function loadRoomValue(key, fallback) {
  if (!enabled) return fallback
  try {
    const raw = store().getItem(ROOM_PREFIX + key)
    return raw === null ? fallback : JSON.parse(raw)
  } catch {
    return fallback
  }
}

export function saveRoomValue(key, value) {
  if (!enabled) return
  try { store().setItem(ROOM_PREFIX + key, JSON.stringify(value)) } catch { /* ignore */ }
}

/* The chosen language, kept beside the run. Without this a refresh would
   restore the run but revert the interface to English — and the language
   picker only exists on the welcome screen, which a resumed run never
   returns to. Not gated on DEBUG and not cleared by clearRun(): it is a
   preference, not part of the run, and a debug reload should not silently
   switch language either. */
const LOCALE_KEY = 'er3:locale'

export function loadLocale() {
  try { return sessionStorage.getItem(LOCALE_KEY) || null } catch { return null }
}

export function saveLocale(code) {
  try { sessionStorage.setItem(LOCALE_KEY, code) } catch { /* ignore */ }
}
