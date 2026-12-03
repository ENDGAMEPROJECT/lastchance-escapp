/* ============================================================
   TEST ITEMS — the pre-test / post-test question bank, declared in
   stable English, independently of any translation.

   The pre-test and the post-test ask the SAME items (i18n
   `story.rounds`), which is what makes them comparable.

   What this file is FOR, now that there is no LRS: it declares which
   option is correct for each item (`correct`), in a form that does not
   move with the player's language. The two tests are Escapp puzzles with
   ONE configured solution between all four locales, so every locale must
   mark the same option correct — `npm run check:i18n` (dynamic pass)
   enforces that per language, and `npm run check:escapp` checks that the
   letters here still spell the solution in game/escapp.js. `textHash`
   catches a translation whose wording drifted away from the item it is
   supposed to be asking.

   The slugs and English names are not read by the game. They are the
   stable identifiers for an item across languages and across the two
   tests, for analysing the answers Escapp stores — and the checker keeps
   them unique.

   Indexed by position in `story.rounds`. Keep in sync with it — the
   `npm run check:i18n` dynamic pass fails if the two drift.
   ============================================================ */

import { externalTestItems } from '../content/external.js'

export const TEST_ITEMS = [
  {
    // i18n title: "The Timer"
    slug: 'q1-artificial-urgency',
    /* Re-read against the options on 2 Dec 2026 after a copy edit to their
       wording: the title is still "The Timer", each slug below still describes
       its option, and A is still the one true statement. Same item, new words,
       so only the hash moved. */
    textHash: 'c6afef6497', // of the English title + the four option texts
    name: 'Spotting artificial urgency (the countdown)',
    correct: 'A',
    options: {
      A: 'countdown-can-be-fake',          // CORRECT
      B: 'prize-link-is-safe',
      C: 'social-ad-means-safe-shop',
      D: 'real-shops-ask-card-in-chat',
    },
  },
  {
    // i18n title: "The Source & Feed"
    slug: 'q2-ad-targeting',
    textHash: '003a43921c', // of the English title + the four option texts
    name: 'Why the ad appeared: algorithmic targeting vs. folk theories',
    correct: 'D',
    options: {
      A: 'phone-mic-listening',
      B: 'everyone-sees-the-same-ads',
      C: 'celebrity-means-safe',
      D: 'algorithm-tracked-search-history', // CORRECT
    },
  },
  {
    /* i18n title: "The Destination".

       Renamed from `q3-url-inspection` / "Judging a link by its full URL": the
       November 2026 rewrite of the sheet turned this item from URL reading into
       distinguishing a genuine warning sign (an implausible price) from false
       trust signals (reviews, a brand logo, a look-alike domain that "is the
       same site"). The old id named a question that is no longer asked, so
       keeping it would have pooled two different items under one activity —
       worse than a visible break. Answers recorded before 17 Nov 2026 belong
       to the old item and are not comparable with these. */
    slug: 'q3-trust-signals',
    textHash: '5c7898cf86', // of the English title + the four option texts
    name: 'Telling a genuine warning sign from false trust signals',
    correct: 'C',
    options: {
      A: 'lookalike-domain-is-same-site',
      B: 'five-star-reviews-mean-real',
      C: 'implausible-price-is-warning',   // CORRECT
      D: 'brand-logo-means-official',
    },
  },
]

/* The item at a position in `story.rounds`, with a safe fallback so an added
   question reports as `qN-unnamed` rather than crashing a run. */
/* The bank in force: a content bundle's (content/test-items.json) if there is
   one, otherwise the built-in one. Read on every call, never captured — the
   bundle arrives after this module is evaluated. */
export const testItems = () => externalTestItems() || TEST_ITEMS

export function testItem(index) {
  return testItems()[index] || {
    slug: `q${index + 1}-unnamed`,
    name: `Question ${index + 1}`,
    options: {},
  }
}

/* The slug for the option the player picked, by its i18n option key (A–D).
   Falls back to the raw key so an added option is still identifiable. */
export function optionSlug(index, key) {
  return testItem(index).options[key] || `option-${key}`
}
