import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Lesson, Stage } from '../types.ts'
import { STAGES } from '../types.ts'
import { findLesson } from '../lib/lessons.ts'
import {
  createPlayer,
  previewVoice,
  useRankedVoices,
  useVoiceStatus,
  type Player,
} from '../lib/player.ts'
import { recognitionSupported, startAttempt, type Attempt, type Session } from '../lib/speech.ts'
import { band, joinsWithSpaces, scoreAttempt, type Score } from '../lib/score.ts'
import {
  progressFor,
  reattachAudio,
  recordScore,
  setCue,
  setStage,
  setVoice,
  useStore,
} from '../lib/store.ts'
import { useCopy, type Copy } from '../lib/i18n.ts'
import { navigate } from '../lib/useRoute.ts'

export default function Study({ id }: { id: string }) {
  const { imported } = useStore()
  const t = useCopy()
  const lesson = findLesson(id, imported)

  if (!lesson) {
    return (
      <div className="empty">
        <p>404</p>
        <a className="btn" href="#/">
          {t.backToLibrary}
        </a>
      </div>
    )
  }

  // Keying on the source forces a clean remount (and a fresh player) when an imported
  // lesson has its audio re-attached, instead of leaving a stale Audio element behind.
  const sourceKey = lesson.source.kind === 'audio' ? lesson.source.url : 'tts'
  return <StudyLoop key={lesson.id + sourceKey} lesson={lesson} />
}

function StudyLoop({ lesson }: { lesson: Lesson }) {
  const t = useCopy()
  useStore() // re-render when progress is written
  const saved = progressFor(lesson.id)

  const [stage, setLocalStage] = useState<Stage>(saved.stage)
  const [cue, setLocalCue] = useState(() => Math.min(saved.cue, lesson.cues.length - 1))
  const [rate, setRate] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [activeCue, setActiveCue] = useState(-1)
  const [finished, setFinished] = useState(false)

  /**
   * The player owns a real resource — an audio element, or the speech-synthesis queue —
   * so it is built on demand and released on unmount. It must be *re-creatable*, not
   * merely created once: React's development StrictMode mounts, unmounts and remounts,
   * which runs the disposal, and disposing an audio player clears its `src` for good.
   * Holding one instance across that cycle left every file-backed lesson silent. Speech
   * synthesis hid the bug for weeks because cancelling speech is harmless and reversible.
   *
   * The lesson is captured on first render rather than tracked: this component is keyed
   * by lesson and source, so a genuine change remounts it. Following the prop instead
   * would rebuild the player whenever an unrelated store write gave the object a new
   * identity, cutting playback off mid-line.
   */
  const [ownLesson] = useState(lesson)
  const playerRef = useRef<Player | null>(null)
  const player = useCallback(() => {
    playerRef.current ??= createPlayer(ownLesson)
    return playerRef.current
  }, [ownLesson])

  useEffect(
    () => () => {
      playerRef.current?.dispose()
      playerRef.current = null
    },
    [],
  )

  /**
   * A YouTube lesson brings its own element. It is built imperatively by the API, so
   * React adopts the node rather than rendering it — and YouTube requires its player be
   * genuinely on screen, so this is a real slot in the layout, not a hidden one.
   */
  const stageRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const surface = player().element
    const slot = stageRef.current
    if (!surface || !slot || slot.contains(surface)) return
    slot.appendChild(surface)
  }, [player])

  // Each play run takes a ticket; a run that has been superseded stops touching state.
  const run = useRef(0)

  const stop = useCallback(() => {
    run.current++
    player().stop()
    setPlaying(false)
    setActiveCue(-1)
  }, [player])

  const play = useCallback(
    async (from: number, to: number) => {
      const mine = ++run.current
      const current = player()
      current.stop()
      setPlaying(true)
      await current.play(from, to, { rate, onCue: setActiveCue })
      if (mine !== run.current) return
      setPlaying(false)
      setActiveCue(-1)
    },
    [player, rate],
  )

  // Never let audio outlive the screen it belongs to.
  useEffect(() => stop, [stop, stage, cue])

  const goStage = (next: Stage) => {
    stop()
    setLocalStage(next)
    setLocalCue(0)
    setFinished(false)
    setStage(lesson.id, next)
  }

  const tabRefs = useRef<Partial<Record<Stage, HTMLButtonElement | null>>>({})

  const onTabKeys = (event: KeyboardEvent<HTMLButtonElement>) => {
    const at = STAGES.indexOf(stage)
    const to =
      event.key === 'ArrowRight' ? (at + 1) % STAGES.length
      : event.key === 'ArrowLeft' ? (at - 1 + STAGES.length) % STAGES.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? STAGES.length - 1
      : -1
    if (to === -1) return
    event.preventDefault()
    goStage(STAGES[to])
    // All four buttons stay mounted, so focus can move before React re-renders.
    tabRefs.current[STAGES[to]]?.focus()
  }

  const clampCue = useCallback(
    (n: number) => Math.max(0, Math.min(n, lesson.cues.length - 1)),
    [lesson.cues.length],
  )

  const goCue = useCallback(
    (next: number) => {
      stop()
      setLocalCue(clampCue(next))
    },
    [clampCue, stop],
  )

  /**
   * Relative moves take the previous value from React rather than from the closure.
   * Holding an arrow key fires faster than the component re-renders, and reading `cue`
   * from the closure meant every repeat computed the same destination.
   */
  const stepCue = useCallback(
    (delta: number) => {
      stop()
      setLocalCue((prev) => clampCue(prev + delta))
    },
    [clampCue, stop],
  )

  // Persist wherever the move came from - button, keyboard, or stage change.
  useEffect(() => {
    setCue(lesson.id, cue)
  }, [lesson.id, cue])

  // Blind listen plays the lesson end to end; every other stage works one line.
  useHotkey(' ', () => {
    if (playing) return stop()
    void (stage === 'blind' ? play(0, lesson.cues.length - 1) : play(cue, cue))
  })
  useHotkey('escape', stop, playing)
  useHotkey('arrowleft', () => stepCue(-1), stage !== 'blind')
  useHotkey('arrowright', () => stepCue(1), stage !== 'blind')

  // Unconditionally, not behind the `kind === 'tts'` check - `&&` would short-circuit
  // the hook call.
  const voiceStatus = useVoiceStatus(lesson.lang)
  const noVoice = lesson.source.kind === 'tts' && voiceStatus === 'missing'

  if (finished) {
    return (
      <div className="panel done-panel">
        <h2>{t.done}</h2>
        <p>{t.doneDesc}</p>
        <div className="controls" style={{ justifyContent: 'center' }}>
          <a className="btn" href="#/review">
            {t.review}
          </a>
          <a className="btn primary" href="#/">
            {t.backToLibrary}
          </a>
        </div>
      </div>
    )
  }

  const shared = { lesson, cue, goCue, play, stop, playing, activeCue, rate, setRate, player, t }

  return (
    <>
      <div className="study-head">
        <button className="iconbtn" onClick={() => navigate('/')} aria-label={t.backToLibrary}>
          ←
        </button>
        <div>
          <h1 lang={lesson.lang}>{lesson.title}</h1>
          <p>
            {lesson.lang} · {lesson.level} · {lesson.cues.length} {t.of.trim() === '/' ? 'lines' : '句'}
          </p>
        </div>
      </div>

      {/*
        A real tab pattern, not just the roles. It previously announced "tab" to a
        screen reader while providing none of what that promises: no panel association,
        and no arrow-key navigation, so the advertised keyboard model simply did not
        work. Only the selected tab is in the tab order — arrow keys move between them,
        which is what the role tells users to expect.
      */}
      <div className="stages" role="tablist" aria-label={t.stagesLabel}>
        {STAGES.map((s) => (
          <button
            key={s}
            id={`stage-tab-${s}`}
            ref={(node) => {
              tabRefs.current[s] = node
            }}
            role="tab"
            className="stage-tab"
            aria-selected={stage === s}
            aria-controls="stage-panel"
            tabIndex={stage === s ? 0 : -1}
            onKeyDown={onTabKeys}
            onClick={() => goStage(s)}
          >
            {t[s]}
          </button>
        ))}
      </div>

      <div
        className="panel"
        id="stage-panel"
        role="tabpanel"
        aria-labelledby={`stage-tab-${stage}`}
      >
        <p className="stage-desc">{t[`${stage}Desc`]}</p>

        {/* Blurred during blind listen: burned-in subtitles would defeat the stage,
            and the video is still playing and still visible, just not readable. */}
        <div
          ref={stageRef}
          className={`stage-surface${stage === 'blind' ? ' veiled' : ''}`}
          aria-hidden={stage === 'blind'}
        />

        {stage === 'blind' && <BlindStage {...shared} onDone={() => goStage('close')} />}
        {stage === 'close' && <CloseStage {...shared} onDone={() => goStage('shadow')} />}
        {stage === 'shadow' && <ShadowStage {...shared} onDone={() => goStage('score')} />}
        {stage === 'score' && <ScoreStage {...shared} onDone={() => setFinished(true)} />}

        {noVoice && <p className="note warn">{t.noVoice}</p>}
        {lesson.needsAudio && <ReattachNote lesson={lesson} t={t} />}
        {lesson.source.kind === 'tts' && !noVoice && (
          <VoicePicker lang={lesson.lang} sample={lesson.cues[cue]?.text ?? ''} t={t} />
        )}
      </div>

      {/* Hidden on narrow screens, where there is no keyboard to press. */}
      <p className="shortcuts">{t.shortcuts}</p>
    </>
  )
}

/* ---------------------------------------------------------------- hotkeys */

/**
 * A single-key shortcut, scoped to whichever stage mounts it.
 *
 * Shortcuts matter more here than in most apps: shadowing means replaying one line
 * dozens of times, and reaching for the mouse each time breaks the rhythm the practice
 * is trying to build.
 */
function useHotkey(key: string, action: () => void, enabled = true) {
  const latest = useRef(action)
  latest.current = action

  useEffect(() => {
    if (!enabled) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== key) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // Not every keydown targets an element - `document` and `window` have no
      // `closest`, and assuming otherwise throws inside the listener and silently
      // swallows the shortcut.
      const target = event.target instanceof Element ? event.target : null
      // Typing always wins.
      if (target?.closest('input, textarea, select')) return
      // Space and the arrows already mean something on a focused control; hijacking
      // them there would make the button under the cursor do someone else's job.
      if (key === ' ' && target?.closest('button, a')) return
      if (key.startsWith('arrow') && target?.closest('[role="tab"]')) return

      event.preventDefault()
      latest.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [key, enabled])
}

/* ------------------------------------------------------------------ shared */

type StageProps = {
  lesson: Lesson
  cue: number
  goCue: (n: number) => void
  play: (from: number, to: number) => Promise<void>
  stop: () => void
  playing: boolean
  activeCue: number
  /** Owned by StudyLoop, because `play` closes over it - a per-stage copy would
   *  update the buttons while leaving playback at the old speed. */
  rate: number
  setRate: (n: number) => void
  /** Lazily built, so callers ask for it rather than holding one across a remount. */
  player: () => Player
  t: Copy
  onDone: () => void
}

function RatePicker({ rate, setRate, t }: { rate: number; setRate: (n: number) => void; t: Copy }) {
  return (
    <div className="rates" role="group" aria-label={t.speed}>
      {[0.6, 0.8, 1].map((r) => (
        <button key={r} className="rate" aria-pressed={rate === r} onClick={() => setRate(r)}>
          {r}×
        </button>
      ))}
    </div>
  )
}

function CueNav({ cue, lesson, goCue, t, onDone }: StageProps) {
  const last = cue >= lesson.cues.length - 1
  return (
    <div className="footer-nav">
      <button className="btn ghost" onClick={() => goCue(cue - 1)} disabled={cue === 0}>
        ← {t.prev}
      </button>
      <span className="spacer" />
      {last ? (
        <button className="btn primary" onClick={onDone}>
          {t.nextStage} →
        </button>
      ) : (
        <button className="btn" onClick={() => goCue(cue + 1)}>
          {t.next} →
        </button>
      )}
    </div>
  )
}

const PlayIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 5v14l11-7z" />
  </svg>
)
const StopIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
)

/* ------------------------------------------------------------------- blind */

function BlindStage({
  lesson,
  play,
  stop,
  playing,
  activeCue,
  rate,
  setRate,
  player,
  t,
  onDone,
}: StageProps) {
  const [heardThrough, setHeardThrough] = useState(false)
  // Where the next press of play starts. Scrubbing moves it, so seeking while stopped
  // actually resumes from there instead of being overwritten by the next play().
  const [from, setFrom] = useState(0)

  const onSeek = (seconds: number) => {
    const idx = lesson.cues.findIndex((c) => seconds < c.end)
    setFrom(idx === -1 ? lesson.cues.length - 1 : idx)
    if (playing) player().seek(seconds)
  }

  // Deliberately no text anywhere on this screen. The whole point of the stage is to
  // sit with not understanding, and a visible transcript makes that impossible.
  return (
    <>
      <button
        className={`bigplay${playing ? ' playing' : ''}`}
        onClick={async () => {
          if (playing) return stop()
          await play(from, lesson.cues.length - 1)
          setHeardThrough(true)
          setFrom(0) // it ran to the end; start over next time
        }}
        aria-label={playing ? t.stop : t.playAll}
      >
        {playing ? <StopIcon /> : <PlayIcon />}
      </button>

      <Scrubber player={player} playing={playing} onSeek={onSeek} label={t.seekLabel} />

      <p className="counter">
        {activeCue >= 0 ? `${activeCue + 1} ${t.of} ${lesson.cues.length}` : `${lesson.cues.length}`}
      </p>
      <div className="dots" aria-hidden="true">
        {lesson.cues.map((c, i) => (
          <i key={c.id} className={i === activeCue ? 'on' : i < activeCue ? 'done' : ''} />
        ))}
      </div>

      <div className="controls">
        <RatePicker rate={rate} setRate={setRate} t={t} />
      </div>

      <div className="footer-nav">
        <span className="spacer" />
        <button className={`btn${heardThrough ? ' primary' : ''}`} onClick={onDone}>
          {t.nextStage} →
        </button>
      </div>
    </>
  )
}

/**
 * Scrub bar for file-backed lessons. Renders nothing for synthesised speech, which has
 * no timeline to scrub — the player reports that rather than the UI guessing.
 *
 * A native range input: keyboard-operable and screen-reader-labelled for free, where a
 * hand-rolled drag handle would be neither.
 */
function Scrubber({
  player,
  playing,
  onSeek,
  label,
}: {
  player: () => Player
  playing: boolean
  onSeek: (seconds: number) => void
  label: string
}) {
  const [pos, setPos] = useState({ at: 0, total: 0 })

  useEffect(() => {
    const read = () => setPos(player().position())
    read()
    // A plain interval, not rAF: this needs to survive a hidden tab for the same reason
    // the cue tracking does, and 200ms is smooth enough for a progress bar.
    const id = setInterval(read, 200)
    return () => clearInterval(id)
  }, [player, playing])

  if (!pos.total) return null

  return (
    <div className="scrub">
      <span className="clock">{clock(pos.at)}</span>
      <input
        type="range"
        className="scrub-range"
        min={0}
        max={pos.total}
        step={0.1}
        value={Math.min(pos.at, pos.total)}
        aria-label={label}
        onChange={(event) => {
          const seconds = Number(event.target.value)
          setPos((p) => ({ ...p, at: seconds })) // track the drag without waiting for the poll
          onSeek(seconds)
        }}
      />
      <span className="clock">{clock(pos.total)}</span>
    </div>
  )
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/* ------------------------------------------------------------------- close */

function CloseStage(props: StageProps) {
  const { lesson, cue, play, playing, stop, rate, setRate, t } = props
  const [showText, setShowText] = useState(false)
  const [showTranslation, setShowTranslation] = useState(false)

  // Reset the reveals on every new line, or the stage stops testing anything.
  useEffect(() => {
    setShowText(false)
    setShowTranslation(false)
  }, [cue])

  useHotkey('t', () => setShowText((v) => !v))

  const line = lesson.cues[cue]

  return (
    <>
      <p className="counter">
        {cue + 1} {t.of} {lesson.cues.length}
      </p>

      {showText ? (
        <p className="line" lang={lesson.lang}>
          {line.text}
        </p>
      ) : (
        <p className="line blank">🔊</p>
      )}

      {showTranslation && line.translation && (
        <p className="translation" lang={lesson.translationLang}>
          {line.translation}
        </p>
      )}

      <div className="controls">
        <button className="btn primary" onClick={() => (playing ? stop() : play(cue, cue))}>
          {playing ? t.stop : t.replay}
        </button>
        <button className="btn" onClick={() => setShowText((v) => !v)}>
          {showText ? t.hideText : t.revealText}
        </button>
        {line.translation && (
          <button className="btn" onClick={() => setShowTranslation((v) => !v)}>
            {showTranslation ? t.hideTranslation : t.revealTranslation}
          </button>
        )}
        <RatePicker rate={rate} setRate={setRate} t={t} />
      </div>

      <CueNav {...props} />
    </>
  )
}

/* ------------------------------------------------------------------ shadow */

function ShadowStage(props: StageProps) {
  const { lesson, cue, play, playing, stop, rate, setRate, t } = props
  const line = lesson.cues[cue]
  const mic = useMic(lesson.lang)
  const { reset } = mic

  // Drop the previous recording when the line changes, so the playback button never
  // plays back a take belonging to a different sentence.
  useEffect(() => reset(), [cue, reset])

  useHotkey('r', () => void (mic.state === 'recording' ? mic.finish() : mic.begin()))

  return (
    <>
      <p className="counter">
        {cue + 1} {t.of} {lesson.cues.length}
      </p>
      <p className="line" lang={lesson.lang}>
        {line.text}
      </p>
      {line.translation && (
        <p className="translation" lang={lesson.translationLang}>
          {line.translation}
        </p>
      )}

      <div className="controls">
        <button className="btn" onClick={() => (playing ? stop() : play(cue, cue))}>
          {playing ? t.stop : t.original}
        </button>

        {mic.state === 'recording' ? (
          <button className="btn rec" onClick={() => void mic.finish()}>
            <span className="recording-dot" />
            {t.stopRecord}
          </button>
        ) : (
          <button className="btn primary" onClick={() => void mic.begin()} disabled={mic.state === 'working'}>
            {t.record}
          </button>
        )}

        {mic.attempt?.audioUrl && (
          <button className="btn" onClick={() => new Audio(mic.attempt!.audioUrl!).play()}>
            ▶ {t.yourVoice}
          </button>
        )}

        <RatePicker rate={rate} setRate={setRate} t={t} />
      </div>

      <MicNotes mic={mic} t={t} />
      <CueNav {...props} />
    </>
  )
}

/* ------------------------------------------------------------------- score */

function ScoreStage(props: StageProps) {
  const { lesson, cue, play, playing, stop, t } = props
  const line = lesson.cues[cue]
  const mic = useMic(lesson.lang)
  const { reset } = mic
  const [score, setScore] = useState<Score | null>(null)
  const [nothingHeard, setNothingHeard] = useState(false)

  useEffect(() => {
    setScore(null)
    setNothingHeard(false)
    reset()
  }, [cue, reset])

  const attempt = async () => {
    const result = await mic.finish()
    // The recogniser stays silent rather than returning an empty string when it picks
    // nothing up. Say so - otherwise stopping the recording just does nothing visible.
    if (result?.heard == null) return setNothingHeard(true)
    setNothingHeard(false)
    const next = scoreAttempt(line.text, result.heard, lesson.lang)
    setScore(next)
    recordScore(lesson.id, line.id, next.percent)
  }

  const gap = joinsWithSpaces(lesson.lang) ? ' ' : ''

  useHotkey('r', () => {
    if (mic.state === 'recording') return void attempt()
    setScore(null)
    void mic.begin()
  })

  const hint = score && { strong: t.scoreStrong, fair: t.scoreFair, weak: t.scoreWeak }[band(score.percent)]

  return (
    <>
      <p className="counter">
        {cue + 1} {t.of} {lesson.cues.length}
      </p>

      {score ? (
        <>
          <div className="scoreline">
            <span className={`scorenum ${band(score.percent)}`}>{score.percent}</span>
            <span className="scorehint">{hint}</span>
          </div>
          <p className="tokens" lang={lesson.lang}>
            {score.tokens.map((tok, i) => (
              <span key={i} className={tok.hit ? '' : 'miss'}>
                {tok.token}
                {i < score.tokens.length - 1 ? gap : ''}
              </span>
            ))}
          </p>
          <p className="heard">
            <b>{t.heard}</b>
            <br />
            {mic.attempt?.heard || '—'}
          </p>
          <p className="translation" lang={lesson.translationLang}>
            {line.translation}
          </p>
        </>
      ) : (
        <p className="line blank">
          {mic.state === 'recording' ? t.listening : line.translation || '🎙'}
        </p>
      )}

      <div className="controls">
        {mic.state === 'recording' ? (
          <button className="btn rec" onClick={() => void attempt()}>
            <span className="recording-dot" />
            {t.stopRecord}
          </button>
        ) : (
          <button
            className="btn primary"
            onClick={() => {
              setScore(null)
              void mic.begin()
            }}
            disabled={mic.state === 'working' || !recognitionSupported}
          >
            {score ? t.tryAgain : t.record}
          </button>
        )}
        <button className="btn" onClick={() => (playing ? stop() : play(cue, cue))}>
          {playing ? t.stop : t.original}
        </button>
        {mic.attempt?.audioUrl && (
          <button className="btn ghost" onClick={() => new Audio(mic.attempt!.audioUrl!).play()}>
            ▶ {t.yourVoice}
          </button>
        )}
      </div>

      {!recognitionSupported && <p className="note warn">{t.noRecognition}</p>}
      {nothingHeard && mic.attempt?.error === undefined && <p className="note warn">{t.noSpeech}</p>}
      <MicNotes mic={mic} t={t} />
      <CueNav {...props} onDone={props.onDone} />
    </>
  )
}

/* --------------------------------------------------------------------- mic */

type Mic = ReturnType<typeof useMic>

function useMic(lang: string) {
  const [state, setState] = useState<'idle' | 'recording' | 'working'>('idle')
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const session = useRef<Session | null>(null)
  const lastUrl = useRef<string | null>(null)

  const reset = useCallback(() => {
    if (lastUrl.current) {
      URL.revokeObjectURL(lastUrl.current) // recordings add up fast otherwise
      lastUrl.current = null
    }
    setAttempt(null)
    setState('idle')
  }, [])

  const begin = useCallback(async () => {
    reset()
    setState('working')
    try {
      session.current = await startAttempt(lang)
      setState('recording')
    } catch {
      setState('idle')
      setAttempt({ audioUrl: null, heard: null, error: 'not-allowed' })
    }
  }, [lang, reset])

  const finish = useCallback(async () => {
    const current = session.current
    if (!current) return null
    session.current = null
    setState('working')
    const result = await current.stop()
    lastUrl.current = result.audioUrl
    setAttempt(result)
    setState('idle')
    return result
  }, [])

  useEffect(() => () => void session.current?.stop(), []) // release the mic on unmount

  return { state, attempt, begin, finish, reset }
}

function MicNotes({ mic, t }: { mic: Mic; t: Copy }) {
  const { attempt } = mic
  if (!attempt) return null
  if (attempt.error === 'not-allowed' || attempt.error === 'service-not-allowed') {
    return <p className="note warn">{t.micDenied}</p>
  }
  if (!attempt.audioUrl && attempt.heard == null) {
    return <p className="note warn">{t.noMic}</p>
  }
  return null
}

/* ------------------------------------------------------------ voice picker */

/**
 * Lives here, next to the playback the learner is reacting to, rather than in a
 * settings screen — the moment you want a different voice is the moment you hear a bad
 * one. The choice is saved per language, so setting it once covers every lesson in it.
 */
function VoicePicker({ lang, sample, t }: { lang: string; sample: string; t: Copy }) {
  const [open, setOpen] = useState(false)
  const { voices: chosen } = useStore()
  const ranked = useRankedVoices(lang)

  // Nothing to choose between: say what is being used and leave it at that.
  if (ranked.length < 2) return <p className="note">{t.voiceHint}</p>

  // A stored choice can outlive the voice itself — a different machine, or one
  // uninstalled since. Playback already falls back to the ranking, so the UI has to
  // agree with it rather than keep naming a voice that is not being used.
  const stored = chosen[lang] ?? ''
  const current = ranked.some((r) => r.voice.name === stored) ? stored : ''
  const activeName = current || ranked[0].voice.name

  const recommended = ranked.filter((r) => r.recommended)
  const others = ranked.filter((r) => !r.recommended)

  return (
    <div className="note voice-note">
      {!open ? (
        <p className="voice-summary">
          {t.voiceHint} — <b>{stripLocale(activeName)}</b>{' '}
          <button className="linkbtn" onClick={() => setOpen(true)}>
            {t.voiceChange}
          </button>
        </p>
      ) : (
        <>
          <label className="voice-row" htmlFor="voice">
            <span>{t.voiceLabel}</span>
            <select
              id="voice"
              className="select"
              value={current}
              onChange={(e) => setVoice(lang, e.target.value)}
            >
              <option value="">
                {t.voiceAuto} — {stripLocale(ranked[0].voice.name)}
              </option>
              {recommended.length > 0 && (
                <optgroup label={t.voiceRecommended}>
                  {recommended.map((r) => (
                    <option key={r.voice.name} value={r.voice.name}>
                      {voiceLabel(r.voice, lang)}
                    </option>
                  ))}
                </optgroup>
              )}
              {others.length > 0 && (
                <optgroup label={t.voiceOther}>
                  {others.map((r) => (
                    <option key={r.voice.name} value={r.voice.name}>
                      {voiceLabel(r.voice, lang)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <button
              className="btn"
              onClick={() => previewVoice(sample || 'Hello.', lang, activeName)}
            >
              ▶ {t.voicePreview}
            </button>
          </label>
          <p className="voice-tip">{t.voiceTip}</p>
        </>
      )}
    </div>
  )
}

/** "Kyoko (日文（日本）)" -> "Kyoko". The platform's localised suffix is noise. */
function stripLocale(name: string): string {
  return name.replace(/\s*\(.*$/, '').trim() || name
}

/**
 * The list covers the whole language, not just the lesson's region, so English offers
 * Samantha, Daniel, Karen, Moira, Rishi and Tessa — genuinely useful when you want to
 * train on a particular accent. Regions other than the lesson's are tagged, without
 * which the shared character voices appear as indistinguishable duplicates.
 */
function voiceLabel(voice: SpeechSynthesisVoice, lang: string): string {
  const bare = stripLocale(voice.name)
  const region = voice.lang.replace('_', '-')
  return region.toLowerCase() === lang.toLowerCase() ? bare : `${bare} · ${region}`
}

/* ---------------------------------------------------------------- reattach */

function ReattachNote({ lesson, t }: { lesson: Lesson; t: Copy }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <p className="note">
      {t.reattachNote}{' '}
      <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => input.current?.click()}>
        {t.reattach}
      </button>
      <input
        ref={input}
        type="file"
        accept="audio/*,video/*"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) reattachAudio(lesson.id, URL.createObjectURL(file))
        }}
      />
    </p>
  )
}
