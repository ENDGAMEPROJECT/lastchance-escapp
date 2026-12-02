// DEV ONLY. Copy this file to `config.mjs` (gitignored) to run the game locally
// against a real Escapp escape room with `npm run dev`. In production the Escapp
// server injects these settings into the page itself, so config.mjs is unused.
//
// Set `endpoint` to your escape room's API URL and `preview: true` so you can
// play as the author without assembling a participant team.
//
// The escape room must have NINE puzzles, in this ORDER (Escapp identifies a
// puzzle by its position, so the order is the configuration). src/game/escapp.js
// is the authority — it carries each one's validator and the reasoning:
//
//   1  pre-test                 regex   ^[A-D];[A-D];[A-D]$
//   2  Link District            relaxed suffix;httpNoS;weirdTld;homoglyph;typo
//   3  Roulette Corridor        regex   ^(?=.*w1:rigged)(?=.*w3:rigged).*$
//   4  Influencer — labels      relaxed paid;gifted;collab
//   5  Influencer — products    relaxed mass;ai;verified
//   6  Algorithm Room           exact   274181
//   7  Ads Corridor             regex   ^(SAVE|CEBO|ANSA|TRIK)$
//   8  Persuasion Lab           regex   ^(FOOLED|TRAMPA|ANSOJA|OBMANA)$
//   9  post-test                relaxed A;D;C
//
// Influencer Avenue is the one district with TWO puzzles: it has two separate
// challenges with a door between them, and as a single puzzle a team that
// finished the labels and stopped had nothing on the server to show for it.
//
// Set every puzzle's "How to enter the solution" to "Resource (internal or
// external)" — the app submits the answer, so Escapp's own text box is not used.
//
// Set the escape room's duration to 40 minutes to match the story's countdown
// (settings.timerMinutes in src/game/settings.js); the clock the game shows is
// the escape room's, so the two should agree.

// ---------------------------------------------------------------------------
// WHICH MODE DO YOU ACTUALLY WANT?
//
// Preview mode is NOT the default choice. The Escapp client forces
// `readonly: true` in preview (`i.preview && (n.readonly = !0)`), so every
// answer goes to /check_solution instead of /submit: it is VERIFIED, but the
// puzzle is never marked solved. No progress accumulates, so nothing restores
// on a refresh and the resume logic has nothing to work from.
//
// For real submissions you do not need a second account. The server decides
// participation like this (helpers/utils.js, checkTurnoAccess):
//
//   if (preview && privileged)          -> PARTICIPANT   (readonly)
//   else if (teams.length > 0)          -> PARTICIPANT   (real /submit)
//   else if (!preview && privileged)    -> AUTHOR        (nothing is sent)
//
// The author branch is only reached when you have NO team. So the simplest way
// to test the real path is to put your own account in a team:
//
//   1. give the escape room an ASYNCHRONOUS shift, so it is always active
//      (a "pending" shift yields NOT_ACTIVE);
//   2. join it, which puts you in a team;
//   3. start the escape room when the client offers to (that sets the team's
//      startTime — without it you get NOT_STARTED);
//   4. delete config.mjs entirely, so preview is off.
//
// Then the team branch applies, /submit is used, and progress persists.
// Everything else (endpoint, email, token, locale) can travel in the URL, so
// this file is only ever needed to turn preview ON.
//
// If a submission is silently not arriving, the console now prints the exact
// `participation` value — see game/EscappContext.jsx.
// ---------------------------------------------------------------------------

export let ESCAPP_APP_SETTINGS = {
  // Starting language: "en" | "es" | "fi" | "sr". Escapp normally provides this,
  // and the in-game picker can still override it.
  locale: 'en',

  escappClientSettings: {
    // Your escape room's API endpoint, e.g. https://escapp.es/api/escapeRooms/123
    endpoint: 'https://escapp.es/api/escapeRooms/<YOUR_ESCAPE_ROOM_ID>',
    // Author preview mode: play without a real participant session.
    preview: true,
    rtc: false,
  },
}
