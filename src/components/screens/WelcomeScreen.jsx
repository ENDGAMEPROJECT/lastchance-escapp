import { useCallback, useEffect, useState } from 'react'
import { useGame } from '../../game/GameContext.jsx'
import { useI18n, useT, localeName } from '../../i18n/index.jsx'
import { bgUrl, assetUrl } from '../../game/assets.js'
import { roomSetting } from '../../content/external.js'
import { preloadGameAssets } from '../../game/preloadAssets.js'
import { IS_PHONE } from '../../game/device.js'
import RotatePrompt from './RotatePrompt.jsx'
import LandingCredits from './LandingCredits.jsx'
import './welcome.css'

// Flag per language (drawn by the self-hosted emoji font, see game/emojiFont.js).
const FLAGS = { en: '🇬🇧', es: '🇪🇸', fi: '🇫🇮', sr: '🇷🇸' }

/* First screen: pick a character and a language.

   It used to ask for an alias and an age as well. Escapp owns identity now — it
   authenticated the player and knows their team — so asking again would collect
   a second, unrelated name for the same person. What is left are the two choices
   the GAME needs and Escapp cannot answer: who the player is in the story (which
   decides the characters, their art and every "{friend}" in the script), and the
   language, which starts from the escape room's setting and can be changed here.
   The language list is populated from the registered locales, so new languages
   appear automatically. */
export default function WelcomeScreen() {
  const { submitWelcome } = useGame()
  const t = useT()
  const { locale, setLocale, locales } = useI18n()
  // Nothing picked by default: the player must choose a character and confirm a
  // language before entering.
  const [character, setCharacter] = useState(null)
  const [languageChosen, setLanguageChosen] = useState(false)
  const [err, setErr] = useState('')
  // Phones: the validated entry waits behind the "turn your phone" screen.
  const [pending, setPending] = useState(null)
  const continueToGame = useCallback(() => submitWelcome(pending), [pending, submitWelcome])

  useEffect(() => {
    preloadGameAssets({ screen: 'welcome', character: character || 'mia' })
  }, [character])

  const onSubmit = (e) => {
    e.preventDefault()
    if (!character) return setErr(t('welcome.characterError'))
    if (!languageChosen) return setErr(t('welcome.languageError'))
    const entry = { character }

    if (IS_PHONE) setPending(entry)
    else submitWelcome(entry)
  }

  return (
    <div className="scene welcome-scene">
      <div className="bg-slot" style={{ backgroundImage: `url(${bgUrl('welcome.gif')})` }} />
      <form className="welcome-card panel clip panel-glow-cyan fade-in" onSubmit={onSubmit}>
        {roomSetting('branding.logo', '') && (
          <img className="welcome-logo" src={assetUrl(roomSetting('branding.logo', ''))} alt="" draggable={false} />
        )}
        <h1 className="welcome-title">
          {t('welcome.titleLead')} <span className="grad">{t('welcome.titleAccent')}</span>
        </h1>
        <p className="welcome-tag mono">{t('welcome.tagline')}</p>

        <fieldset className="welcome-character">
          <legend>{t('welcome.characterLabel')}</legend>
          <div className="character-picker">
            <label className={`character-option is-mia ${character === 'mia' ? 'on' : ''}`}>
              <input type="radio" name="character" value="mia" checked={character === 'mia'} onChange={() => { setErr(''); setCharacter('mia') }} />
              <img className="character-figure" src={bgUrl('algorithm-room/mia-figure-nobg.png')} alt="" draggable={false} />
              <span className="character-name">{t('welcome.characterMia')}</span>
            </label>
            <label className={`character-option is-max ${character === 'max' ? 'on' : ''}`}>
              <input type="radio" name="character" value="max" checked={character === 'max'} onChange={() => { setErr(''); setCharacter('max') }} />
              <img className="character-figure" src={bgUrl('algorithm-room/max-figure-nobg.png')} alt="" draggable={false} />
              <span className="character-name">{t('welcome.characterMax')}</span>
            </label>
          </div>
        </fieldset>

        <div className="welcome-field">
          <span>{t('welcome.languageLabel')}</span>
          <div className="lang-picker">
            {locales.map((code) => (
              <button
                type="button"
                key={code}
                className={`lang-chip ${languageChosen && locale === code ? 'on' : ''}`}
                aria-pressed={languageChosen && locale === code}
                onClick={() => { setErr(''); setLocale(code); setLanguageChosen(true) }}
              >
                {localeName(code)} <span className="lang-flag" aria-hidden="true">{FLAGS[code]}</span>
              </button>
            ))}
          </div>
        </div>

        {err && <div className="banner wrong shake">{err}</div>}

        <button type="submit" className="btn btn-cyan btn-lg welcome-start">
          <svg className="welcome-start-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v8M6.6 6.6a7.5 7.5 0 1 0 10.8 0" /></svg>
          {t('welcome.start')}
        </button>
      </form>
      <LandingCredits />
      {pending && <RotatePrompt onContinue={continueToGame} />}
    </div>
  )
}
