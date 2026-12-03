import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { GameProvider } from './game/GameContext.jsx'
import { EscappProvider, EscappGate, useEscapp } from './game/EscappContext.jsx'
import { I18nProvider } from './i18n/index.jsx'
import './styles/global.css'
import { loadEmojiFont } from './game/emojiFont.js'
import { initConfig } from './content/config.js'
import { initExternalContent, externalLocales } from './content/external.js'
import { applyExternalLocales } from './i18n/dictionaries.js'

loadEmojiFont()

/* The starting language comes from Escapp (the escape room's app settings, or
   ?locale= in the URL). I18nProvider still prefers a language saved for this
   run, so the in-game picker keeps overriding it — see game/EscappContext.jsx.

   The gate sits inside EscappProvider, not around it: the provider has to mount
   for the Escapp client to boot and validate the participant at all. */
function EscappApp() {
  const { locale } = useEscapp()
  return (
    <EscappGate>
      <I18nProvider initialLocale={locale}>
        <GameProvider>
          <App />
        </GameProvider>
      </I18nProvider>
    </EscappGate>
  )
}

/* A content bundle served next to index.html, if there is one, is read BEFORE
   the first render.

   Not after, and not in an effect: the dictionaries, the countdown, the codes
   and the answer key are all read by the first render — and EscappProvider
   resolves the starting language synchronously on its very first one. Arriving
   late would mean a flash of the built-in room, or threading reloads through
   every provider. With no bundle this resolves immediately and the game runs on
   what it was built with; neither loader can fail the boot.

   An async function rather than top-level await, which the browsers this builds
   for do not all support. */
async function start() {
  const [, hasContent] = await Promise.all([initConfig(), initExternalContent()])
  if (hasContent) applyExternalLocales(externalLocales())

  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <EscappProvider>
        <EscappApp />
      </EscappProvider>
    </React.StrictMode>,
  )
}

start()
