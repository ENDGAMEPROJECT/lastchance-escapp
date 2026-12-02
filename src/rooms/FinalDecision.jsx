import { useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../game/GameContext.jsx'
import { useT } from '../i18n/index.jsx'
import { bgUrl } from '../game/assets.js'
import { mergePosttestAnswers, passedPosttest, pendingPosttestQuestions, posttestOutcome } from '../game/posttestOutcome.js'
import InPersonTest from '../components/screens/InPersonTest.jsx'
import '../components/screens/conversation-screen.css'

/* POST-TEST — a mastery pass through the shared InPersonTest scene, then the
   final decision. What that decision means depends on how the player got here:

   - Puzzles finished in time (timedOut === false):
       SUCCESS (all answers correct) → friend doesn't buy.
       FAIL → retry only unanswered/incorrect questions while time remains.
       If the countdown hits zero the reducer ends the run.
   - Time ran out before finishing (timedOut === true):
       The friend buys either way — SUCCESS and FAIL only change the copy on
       the lose screen ("convincing but not enough evidence" vs "not convinced").

   The remaining time covers the post-test and retries. A player who already
   ran out of time can finish the post-test, but cannot prevent the purchase. */
export default function FinalDecision() {
  const { finishGame, startPosttestDecision, timedOut, timeLeft, narrative, submitPuzzle } = useGame()
  const t = useT()
  const script = t('story.posttest')
  const vars = { friend: narrative.friend, product: narrative.product }
  // Opening exchange before the first question (friend = NPC, player = you).
  // `pose`: the speaker's emotion pose (public/characters/*-<pose>.png); no
  // pose = neutral. Memoized: this screen re-renders every clock tick.
  const intro = useMemo(() => [
    { who: 'friend', text: script.friend.responses[0] },
    { who: 'player', text: script.player.responses[0] },
    { who: 'player', text: script.player.responses[1] },
    { who: 'friend', text: script.friend.responses[1], pose: 'ashamed' },
    { who: 'player', text: script.player.responses[2], pose: 'frustrated' },
    { who: 'friend', text: script.friend.responses[2] },
  ], [script])
  const [phase, setPhase] = useState('test') // 'test' | 'retry'
  const [run, setRun] = useState(0) // bump to replay the mastery pass
  const totalQuestions = t('story.rounds').length
  const [answers, setAnswers] = useState(() => Array(totalQuestions).fill(false))
  /* The option letter standing for each question. A retry only re-asks the ones
     still wrong, so letters accumulate across passes the same way `answers` do —
     and by the time every answer is right, this IS the correct answer. */
  const letters = useRef(Array(totalQuestions).fill(''))
  const [questionIndices, setQuestionIndices] = useState(() => pendingPosttestQuestions([], totalQuestions))

  useEffect(() => { startPosttestDecision() }, [startPosttestDecision])

  const resolveAttempt = (attempt, attemptLetters = []) => {
    const nextAnswers = mergePosttestAnswers(answers, questionIndices, attempt)
    setAnswers(nextAnswers)
    // Keep the letter for every question this pass actually asked.
    questionIndices.forEach((index) => {
      if (attemptLetters[index]) letters.current[index] = attemptLetters[index]
    })
    const passed = passedPosttest(nextAnswers, totalQuestions)

    const result = posttestOutcome({ timedOut, timeLeft, passed })
    // A retry is still an open assessment, so nothing is submitted yet.
    if (result.outcome === 'retry') {
      setPhase('retry')
      return
    }
    /* The run is ending. Send the post-test to Escapp (puzzle 8) as the option
       letters in question order. Fired and forgotten: the outcome is already
       decided by the game — Escapp's verdict must not be able to hold up, or
       change, the ending the player has earned. */
    submitPuzzle('posttest', letters.current.join(';'))
    finishGame(result.outcome, result.reason)
  }

  if (phase === 'retry') {
    return (
      <div className="scene convo-scene">
        <div className="bg-slot" style={{ backgroundImage: `url(${bgUrl('conversation.png')})` }} />
        <div className="convo-layout">
          <div className="pt-retry panel clip fade-in">
            <p className="pt-retry-line">{t('story.posttest.retryFriend', vars)}</p>
            <div className="pt-retry-actions">
              <button
                className="btn btn-lg btn-green"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  const retrying = pendingPosttestQuestions(answers, totalQuestions)
                  setQuestionIndices(retrying)
                  setRun((n) => n + 1)
                  setPhase('test')
                }}
              >
                {t('story.posttest.retryAgain', vars)}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <InPersonTest
      key={run}
      script={script}
      requirePhoneView={false}
      quietPhone
      assessment
      questionIndices={questionIndices}
      skipOpening={run > 0}
      onComplete={resolveAttempt}
      assessmentEnding={(passed) => timedOut
        ? t(passed ? 'end.lose.reasons.notEnoughEvidenceConvincing.body' : 'end.lose.reasons.notEnoughEvidenceUnconvincing.body', vars)
        : t(passed ? 'story.posttest.convinced' : 'story.posttest.retryFriend', vars)}
      intro={intro}
      replyPose="explaining"
      // Convinced → the player relaxes (neutral); retry / time-up → frustrated.
      endingPose={(passed) => (!timedOut && passed ? null : 'frustrated')}
      mastery
    />
  )
}
