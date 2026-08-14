import { useMemo, useRef, useState } from 'react'
import type { Lesson, LessonSource } from '../types.ts'
import { buildCues } from '../lib/parseTranscript.ts'
import { parseVideoId } from '../lib/youtube.ts'
import { IMPORT_LANGS } from '../lib/lessons.ts'
import { saveImported, useStore } from '../lib/store.ts'
import { saveAudio } from '../lib/audioStore.ts'
import { useCopy } from '../lib/i18n.ts'
import { navigate } from '../lib/useRoute.ts'

export default function Import() {
  const t = useCopy()
  const { uiLang } = useStore()
  const [title, setTitle] = useState('')
  const [lang, setLang] = useState('en-US')
  const [transcript, setTranscript] = useState('')
  const [audio, setAudio] = useState<File | null>(null)
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const videoId = useMemo(() => parseVideoId(youtubeUrl), [youtubeUrl])
  const badLink = youtubeUrl.trim().length > 0 && !videoId

  const audioInput = useRef<HTMLInputElement>(null)
  const subInput = useRef<HTMLInputElement>(null)

  // Preview only - no audio yet, so no duration to lay the lines out against.
  const cues = useMemo(() => buildCues(transcript), [transcript])

  const create = async () => {
    if (!title.trim()) return setError(t.noTitle)
    if (!cues.length) return setError(t.noTranscript)
    setError(null)
    setBusy(true)

    let finalCues = cues
    let source: LessonSource = { kind: 'tts' }

    const id = `import-${Date.now().toString(36)}`

    // A YouTube link wins over a file: the learner picked a specific video, and there
    // is no sensible way to study both at once.
    if (videoId) {
      source = { kind: 'youtube', videoId }
      // The video's length is only known once its player reports ready, so untimed
      // text keeps placeholder spacing. Timed subtitles - which is what you would have
      // for a YouTube video anyway - are exact.
      finalCues = cues
    } else if (audio) {
      const url = URL.createObjectURL(audio)
      source = { kind: 'audio', url }
      // Kept so the lesson still has its audio after a reload; failure is survivable,
      // the lesson just falls back to the device voice.
      void saveAudio(id, audio)
      // buildCues decides for itself whether the duration is needed: a real SRT already
      // has timings and keeps them, plain text gets spread across the file.
      finalCues = buildCues(transcript, await probeDuration(url))
    }

    const lesson: Lesson = {
      id,
      title: title.trim(),
      blurb: `${finalCues.length} ${uiLang === 'en' ? 'lines' : '句'}${
        videoId ? ' · YouTube' : audio ? ` · ${audio.name}` : ''
      }`,
      lang,
      translationLang: uiLang,
      level: 'B1',
      source,
      cues: finalCues,
      imported: true,
    }
    saveImported(lesson)
    navigate(`/lesson/${lesson.id}`)
  }

  return (
    <>
      <div className="hero">
        <h1>{t.importTitle}</h1>
        <p>{t.importIntro}</p>
      </div>

      <div className="panel">
        <div className="field">
          <label htmlFor="title">{t.titleLabel}</label>
          <input
            id="title"
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="BBC 6 Minute English — Sleep"
          />
        </div>

        <div className="field">
          <label htmlFor="lang">{t.langLabel}</label>
          <select id="lang" className="select" value={lang} onChange={(e) => setLang(e.target.value)}>
            {IMPORT_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label} — {l.code}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="yt">{t.youtubeLabel}</label>
          <input
            id="yt"
            className="input"
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=…"
            spellCheck={false}
            aria-invalid={badLink}
          />
          {badLink ?
            <p className="error">{t.youtubeBad}</p>
          : videoId ?
            <p className="note">{t.youtubeOk(videoId)}</p>
          : <p className="note">{t.youtubeNote}</p>}
        </div>

        <div className="field" hidden={Boolean(videoId)}>
          <label>{t.importAudio}</label>
          <div className="filepick">
            <button className="btn" onClick={() => audioInput.current?.click()}>
              {t.importAudio}
            </button>
            {audio && <span className="filename">{t.audioSelected(audio.name)}</span>}
            <input
              ref={audioInput}
              type="file"
              accept="audio/*,video/*"
              className="sr-only"
              onChange={(e) => setAudio(e.target.files?.[0] ?? null)}
            />
          </div>
          <p className="note">{t.noAudioNote}</p>
        </div>

        <div className="field">
          <label htmlFor="transcript">{t.transcriptLabel}</label>
          <textarea
            id="transcript"
            className="textarea"
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder={t.transcriptPlaceholder}
            spellCheck={false}
          />
          {videoId && <p className="note">{t.youtubeTimingNote}</p>}
          <div className="filepick" style={{ marginTop: 10 }}>
            <button className="btn ghost" onClick={() => subInput.current?.click()}>
              {t.importTranscriptFile}
            </button>
            {cues.length > 0 && <span className="filename">{t.parsedCues(cues.length)}</span>}
            <input
              ref={subInput}
              type="file"
              accept=".srt,.vtt,.txt,text/plain"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                setTranscript(await file.text())
                if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ''))
              }}
            />
          </div>
        </div>

        {error && <p className="error">{error}</p>}

        <button className="btn primary wide" onClick={() => void create()} disabled={busy}>
          {t.createLesson}
        </button>
      </div>
    </>
  )
}

/** Reads a media file's real length so untimed transcripts can be spread across it. */
function probeDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const el = new Audio(url)
    el.preload = 'metadata'
    const done = (value: number) => resolve(Number.isFinite(value) && value > 0 ? value : 0)
    el.onloadedmetadata = () => done(el.duration)
    el.onerror = () => done(0)
    setTimeout(() => done(0), 4000) // never let a bad file hang the import
  })
}
