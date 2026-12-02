// Build the game and package it into a ZIP for uploading to Escapp.
// The ZIP's root contains index.html (i.e. the *contents* of dist/), which is
// what the Escapp platform expects when you upload a puzzle app.
//
// It also PRUNES the build before zipping. Every image in public/ has a lighter
// .webp copy (scripts/optimize-images.mjs), and bgUrl()/assetUrl() always serve
// that copy when one exists — so the originals ship without ever being
// requested. Unpruned that is ~280 MB of dead weight in a ~340 MB upload.
//
// The originals are deliberately NOT deleted from public/: those are the
// owner-supplied masters that optimize-images.mjs regenerates the copies from.
// Only this build output is slimmed.
console.log('Task started: package app into a ZIP file.')

import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, rmSync, mkdirSync, statSync, readdirSync, unlinkSync } from 'node:fs'
import { execSync } from 'node:child_process'
import AdmZip from 'adm-zip'
import { WEBP } from '../src/game/webpAssets.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const distFolder = resolve(__dirname, '../dist')
const zipFolder = resolve(__dirname, '../distZip')
const zipPath = join(zipFolder, 'lastchance-app.zip')

/* Things that live in public/ but are never requested at runtime: source
   masters and an archive folder. Kept in the repo, left out of the upload.
   A trailing slash means "this whole folder". Paths are relative to dist/. */
const EXCLUDE = [
  // Superseded art, explicitly parked. optimize-images.mjs skips it too.
  'bg/obsolete_for_now/',
  // The portal clip's master: abduction-scene.mp4/.webm are re-encoded from it
  // and are what PORTAL_VIDEO actually loads (see game/preloadAssets.js).
  'transitions-videos/abduction-scene-1.mp4',
]

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

/* Total bytes under a folder. */
const folderSize = (dir) => readdirSync(dir, { withFileTypes: true })
  .reduce((sum, entry) => {
    const full = join(dir, entry.name)
    return sum + (entry.isDirectory() ? folderSize(full) : statSync(full).size)
  }, 0)

// Clean previous build + zip output
if (existsSync(distFolder)) rmSync(distFolder, { recursive: true, force: true })
if (existsSync(zipFolder)) rmSync(zipFolder, { recursive: true, force: true })
mkdirSync(zipFolder, { recursive: true })

// Production build (relative base './', so it works wherever Escapp serves it).
try {
  execSync('npm run build', { stdio: 'inherit' })
} catch (error) {
  console.error('❌ Error during build:')
  console.error(error.message)
  process.exit(1)
}

const sizeBefore = folderSize(distFolder)

/* Drop each original that has an optimised copy present. The copy must actually
   exist in the build before the original goes — otherwise a missing .webp would
   turn into a missing image instead of a heavier one. */
let pruned = 0
let prunedBytes = 0
for (const [original, optimised] of Object.entries(WEBP)) {
  if (original === optimised) continue
  const originalPath = join(distFolder, original)
  if (!existsSync(originalPath) || !existsSync(join(distFolder, optimised))) continue
  prunedBytes += statSync(originalPath).size
  unlinkSync(originalPath)
  pruned++
}

/* Source masters and archived art (see EXCLUDE above). */
let excluded = 0
let excludedBytes = 0
for (const entry of EXCLUDE) {
  const target = join(distFolder, entry)
  if (!existsSync(target)) {
    console.warn(`  note: EXCLUDE entry '${entry}' is not in the build — stale?`)
    continue
  }
  excludedBytes += statSync(target).isDirectory() ? folderSize(target) : statSync(target).size
  rmSync(target, { recursive: true, force: true })
  excluded++
}

/* macOS metadata, which otherwise lands in the ZIP's root. */
let junk = 0
const dropJunk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) dropJunk(full)
    else if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db') { unlinkSync(full); junk++ }
  }
}
dropJunk(distFolder)

const sizeAfter = folderSize(distFolder)
console.log(
  `Pruned ${pruned} original image(s) with a .webp copy (${mb(prunedBytes)}), `
  + `${excluded} excluded path(s) (${mb(excludedBytes)})`
  + `${junk ? `, ${junk} OS metadata file(s)` : ''}: ${mb(sizeBefore)} → ${mb(sizeAfter)}.`,
)

// Zip the contents of dist/ (index.html ends up at the ZIP root)
const zip = new AdmZip()
zip.addLocalFolder(distFolder)
zip.writeZip(zipPath)

console.log(`✅ Task finished. ZIP created at: ${zipPath} (${mb(statSync(zipPath).size)})`)
