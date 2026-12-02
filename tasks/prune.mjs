// Strip a build down to what the game actually serves.
//
// Shared by the two things that produce a distributable build:
//   tasks/package.mjs     the ZIP uploaded to Escapp
//   tasks/build-pages.mjs the site committed to docs/ for GitHub Pages
//
// Why it is needed at all: every picture under public/ has a lighter .webp copy
// and bgUrl()/assetUrl() ALWAYS serve that copy — code names the original and
// the resolver swaps it — so any original Vite copies into the build is weight
// nobody ever requests. On a machine that still holds the masters (they are
// gitignored, but the owner has them) an unpruned build is ~330 MB against the
// ~38 MB the game actually uses.
//
// For the Pages build this is not merely an optimisation: docs/ is COMMITTED, so
// an unpruned build would put the masters back into the repository that was
// deliberately slimmed to keep them out.

import { join } from 'node:path'
import { existsSync, rmSync, statSync, readdirSync, unlinkSync } from 'node:fs'
import { WEBP } from '../src/game/webpAssets.js'

/* Paths that exist in public/ but are never requested at runtime: source
   masters and an archive folder. A trailing slash means the whole folder.
   Relative to the build directory. */
export const EXCLUDE = [
  // Superseded art, explicitly parked. optimize-images.mjs skips it too.
  'bg/obsolete_for_now/',
  // The portal clip's master: abduction-scene.mp4/.webm are re-encoded from it
  // and are what PORTAL_VIDEO actually loads (see game/preloadAssets.js).
  'transitions-videos/abduction-scene-1.mp4',
]

export const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

/* Total bytes under a directory. */
export const folderSize = (dir) => readdirSync(dir, { withFileTypes: true })
  .reduce((sum, entry) => {
    const full = join(dir, entry.name)
    return sum + (entry.isDirectory() ? folderSize(full) : statSync(full).size)
  }, 0)

/* Prune `dir` in place. Returns what it did, for the caller to report. */
export function pruneBuild(dir) {
  const before = folderSize(dir)

  /* Drop each original that has an optimised copy present. The copy must
     actually exist in the build before the original goes — otherwise a missing
     .webp would turn into a missing image instead of a heavier one. */
  let images = 0
  let imageBytes = 0
  for (const [original, optimised] of Object.entries(WEBP)) {
    if (original === optimised) continue
    const originalPath = join(dir, original)
    if (!existsSync(originalPath) || !existsSync(join(dir, optimised))) continue
    imageBytes += statSync(originalPath).size
    unlinkSync(originalPath)
    images++
  }

  let excluded = 0
  let excludedBytes = 0
  for (const entry of EXCLUDE) {
    const target = join(dir, entry)
    if (!existsSync(target)) continue // already absent in a fresh clone
    excludedBytes += statSync(target).isDirectory() ? folderSize(target) : statSync(target).size
    rmSync(target, { recursive: true, force: true })
    excluded++
  }

  /* macOS metadata, which otherwise lands in the ZIP's root / the served site. */
  let junk = 0
  const dropJunk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name)
      if (entry.isDirectory()) dropJunk(full)
      else if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db') { unlinkSync(full); junk++ }
    }
  }
  dropJunk(dir)

  const after = folderSize(dir)
  return { images, imageBytes, excluded, excludedBytes, junk, before, after }
}

/* One line describing a prune, for the console. */
export function describePrune(r) {
  const parts = [`${r.images} original image(s) with a .webp copy (${mb(r.imageBytes)})`]
  if (r.excluded) parts.push(`${r.excluded} excluded path(s) (${mb(r.excludedBytes)})`)
  if (r.junk) parts.push(`${r.junk} OS metadata file(s)`)
  return `Pruned ${parts.join(', ')}: ${mb(r.before)} → ${mb(r.after)}.`
}
