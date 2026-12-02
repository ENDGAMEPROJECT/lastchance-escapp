import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// https://vite.dev/config/
// The game is served/embedded by the Escapp platform, which can host it under
// any path, so the base is RELATIVE ('./') in every mode — never '/lastchance/'
// as the standalone build used. bgUrl()/soundUrl() keep prefixing BASE_URL, so
// asset paths follow automatically.
export default defineConfig(async ({ mode }) => {
  /* Dev only: load ./config.mjs (gitignored) to point the Escapp client at a
     real escape room while running `npm run dev`. In production the Escapp
     server injects window.ESCAPP_APP_SETTINGS into the page itself, so this
     plugin does nothing — see config.example.mjs. */
  let devSettings = null
  const configPath = resolve(process.cwd(), 'config.mjs')
  if (mode !== 'production' && existsSync(configPath)) {
    try {
      const mod = await import(pathToFileURL(configPath).href)
      devSettings = mod.ESCAPP_APP_SETTINGS || null
    } catch (error) {
      console.warn('vite: could not load config.mjs —', error.message)
    }
  }

  /* A production build has no Escapp server injecting settings into the page —
     which is fine when Escapp itself serves the app, but not when it is hosted
     somewhere else (GitHub Pages). Without an endpoint the client has nothing to
     validate against and the app renders only Escapp's gate.

     So a production build may name its escape room through VITE_ESCAPP_ENDPOINT
     (and optionally VITE_ESCAPP_LOCALE). Left unset, nothing is injected and the
     client falls back to an ?escapp_endpoint= URL parameter — which is also what
     keeps the ZIP uploaded to Escapp correct, since there the server provides
     the settings and a baked-in endpoint would override it.

     Deliberately NOT a `preview` flag: baking author-preview into a public build
     would route every answer to /check_solution and silently record nothing. */
  const prodEndpoint = process.env.VITE_ESCAPP_ENDPOINT
  if (!devSettings && prodEndpoint) {
    devSettings = {
      ...(process.env.VITE_ESCAPP_LOCALE ? { locale: process.env.VITE_ESCAPP_LOCALE } : {}),
      escappClientSettings: { endpoint: prodEndpoint },
    }
  }

  /* Inject window.ESCAPP_APP_SETTINGS exactly as the Escapp server does, so the
     client (and our synchronous locale lookup) find it on the page. */
  const escappSettingsPlugin = {
    name: 'escapp-app-settings',
    transformIndexHtml() {
      if (!devSettings) return
      return [{
        tag: 'script',
        injectTo: 'head-prepend',
        children: `window.ESCAPP_APP_SETTINGS = ${JSON.stringify(devSettings)};`,
      }]
    },
  }

  return {
    base: './',
    plugins: [react(), escappSettingsPlugin],
    server: {
      port: 5173,
      open: true,
    },
  }
})
