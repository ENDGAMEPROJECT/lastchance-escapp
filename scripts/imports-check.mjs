/* Catches identifiers that are USED but never imported or declared.

   Why this exists: `vite build` is blind to undefined identifiers. It bundles
   happily and the failure only appears in the browser, as
   "useState is not defined" — and only on the code path that runs it, which for
   a hook means the moment a particular component mounts. A screen nobody opened
   during testing can ship broken.

   This bit during the Escapp port: a hook was dropped from GameContext's React
   import while removing xAPI, then a later edit used it again. The build passed,
   every other check passed, and the game died at startup.

   It deliberately checks a NAMED LIST rather than attempting real scope
   analysis. A regex cannot know JavaScript's scoping rules, so a general
   "undefined variable" pass would drown in false positives (destructuring,
   parameters, catch bindings, labels). A fixed list of things that are always
   imported — React's hooks, the few DOM/React helpers — is checkable with no
   guessing, and covers the mistake that actually happens.

   Run with `npm run check:imports` (part of `npm run check:all`).
*/
import { readdirSync, statSync, readFileSync } from 'node:fs'
import path from 'node:path'

/* Names that can only ever arrive via an import in this codebase. */
const MUST_BE_IMPORTED = [
  'useState', 'useEffect', 'useRef', 'useMemo', 'useCallback', 'useReducer',
  'useContext', 'useLayoutEffect', 'useId', 'useTransition',
  'createContext', 'forwardRef', 'memo', 'createPortal', 'createRoot',
]

/* Matches a whole import statement, including the multi-line form
   (`import {\n  a, b,\n} from 'x'`) — missing that was the first version's bug,
   and it reported every name in such a file as undefined. */
const IMPORT_RE = /^import\b[\s\S]*?from\s*['"][^'"]+['"]\s*;?$|^import\s*['"][^'"]+['"]\s*;?$/gm

const walk = (dir) => readdirSync(dir).flatMap((entry) => {
  const full = path.join(dir, entry)
  return statSync(full).isDirectory() ? walk(full) : [full]
})
const files = walk('src').filter((f) => /\.jsx?$/.test(f))

const problems = []

for (const file of files) {
  const source = readFileSync(file, 'utf8')
  const imports = (source.match(IMPORT_RE) || []).join('\n')
  const body = source.replace(IMPORT_RE, '')

  const bound = new Set()
  // Named and namespace imports: `{ a, b as c }`
  for (const block of imports.matchAll(/\{([^}]*)\}/g)) {
    for (const part of block[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim()
      if (name) bound.add(name)
    }
  }
  // Default imports: `import React from 'react'`
  for (const m of imports.matchAll(/^import\s+([A-Za-z_$][\w$]*)/gm)) bound.add(m[1])
  // Anything declared in the file itself (a local helper of the same name).
  for (const m of body.matchAll(/(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/g)) bound.add(m[1])

  for (const name of MUST_BE_IMPORTED) {
    // Called as a function, and not as a property (`React.useState`).
    const used = new RegExp(`(?<![\\w.$])${name}\\s*\\(`).test(body)
    if (used && !bound.has(name)) {
      problems.push(`${file}: uses ${name}() but never imports or declares it`)
    }
  }
}

if (problems.length) {
  console.error(`\n❌ ${problems.length} undefined identifier(s) — these build fine and crash in the browser:`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log(`✅ No undefined identifiers: checked ${MUST_BE_IMPORTED.length} names across ${files.length} files.`)
