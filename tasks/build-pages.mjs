// Build the site GitHub Pages serves, into docs/.
//
// Pages is configured as "Deploy from a branch → main → /docs", so docs/ is the
// published site and it is COMMITTED. That is why this exists as its own task
// rather than just pointing `build` at docs/:
//
//   - it PRUNES the build (tasks/prune.mjs). The image masters are gitignored
//     precisely to keep ~290 MB out of this repository; an unpruned build would
//     copy them into docs/ and commit them straight back in.
//   - it writes .nojekyll, without which GitHub runs the output through Jekyll.
//
// The endpoint: a Pages build has no Escapp server injecting settings into the
// page, so without help the app renders nothing but Escapp's gate. Set
// VITE_ESCAPP_ENDPOINT and vite.config.js bakes it in, so the bare URL works.
// Left unset, the build still functions — the Escapp client then falls back to
// an ?escapp_endpoint= URL parameter.
console.log('Task started: build the GitHub Pages site into docs/.')

import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { pruneBuild, describePrune, mb, folderSize } from './prune.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')
const outDir = resolve(root, 'docs')

/* Everything in docs/ is build output, so it is safe to clear — the hand-written
   documentation that used to live here moved to documentation/ when Pages took
   the directory over. Guard anyway: refuse to wipe a directory that does not
   look like a build, so a mistaken outDir cannot delete someone's files. */
if (existsSync(outDir)) {
  const entries = readdirSync(outDir)
  const looksLikeBuild = entries.length === 0
    || existsSync(join(outDir, 'index.html'))
    || existsSync(join(outDir, '.nojekyll'))
  if (!looksLikeBuild) {
    console.error(`❌ ${outDir} does not look like a build directory (no index.html).`)
    console.error('   Refusing to delete it. Move its contents somewhere safe first.')
    process.exit(1)
  }
  rmSync(outDir, { recursive: true, force: true })
}

const endpoint = process.env.VITE_ESCAPP_ENDPOINT
console.log(endpoint
  ? `Escape room baked in: ${endpoint}`
  : 'No VITE_ESCAPP_ENDPOINT set — the site will need ?escapp_endpoint=… in the URL.')

try {
  execSync('npx vite build --outDir docs --emptyOutDir', { stdio: 'inherit', cwd: root })
} catch (error) {
  console.error('❌ Error during build:')
  console.error(error.message)
  process.exit(1)
}

console.log(describePrune(pruneBuild(outDir)))

// Without this, GitHub passes the output through Jekyll, which ignores paths
// beginning with an underscore and can quietly drop assets.
writeFileSync(join(outDir, '.nojekyll'), '')

const size = folderSize(outDir)
console.log(`✅ docs/ is ready (${mb(size)}). Commit it; Pages serves it from main → /docs.`)
if (!existsSync(join(outDir, 'index.html'))) {
  console.error('❌ docs/index.html is missing — the build did not land where expected.')
  process.exit(1)
}