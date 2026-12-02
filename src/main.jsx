import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { GameProvider } from './game/GameContext.jsx'
import { EscappProvider, EscappGate, useEscapp } from './game/EscappContext.jsx'
import { I18nProvider } from './i18n/index.jsx'
import './styles/global.css'
import { loadEmojiFont } from './game/emojiFont.js'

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

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <EscappProvider>
      <EscappApp />
    </EscappProvider>
  </React.StrictMode>,
)
