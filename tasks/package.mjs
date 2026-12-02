// Build the game and package it into a ZIP for uploading to Escapp.
// The ZIP's root contains index.html (i.e. the *contents* of dist/), which is
// what the Escapp platform expects when you upload a puzzle app.
//
// The build is pruned first — see tasks/prune.mjs for why that matters.
console.log('Task started: package app into a ZIP file.')

import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, rmSync, mkdirSync, statSync } from 'node:fs'
import { execSync } from 'node:child_process'
import AdmZip from 'adm-zip'
import { pruneBuild, describePrune, mb } from './prune.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const distFolder = resolve(__dirname, '../dist')
const zipFolder = resolve(__dirname, '../distZip')
const zipPath = join(zipFolder, 'lastchance-app.zip')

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

console.log(describePrune(pruneBuild(distFolder)))

// Zip the contents of dist/ (index.html ends up at the ZIP root)
const zip = new AdmZip()
zip.addLocalFolder(distFolder)
zip.writeZip(zipPath)

console.log(`✅ Task finished. ZIP created at: ${zipPath} (${mb(statSync(zipPath).size)})`)
