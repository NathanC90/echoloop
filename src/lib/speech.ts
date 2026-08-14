/**
 * Microphone side of the loop: record what the learner said so they can hear it back,
 * and transcribe it so it can be scored.
 *
 * Both are optional. Recording needs MediaRecorder, recognition needs the Web Speech
 * API (Chrome, Edge, Safari - not Firefox, and Chrome's implementation sends audio to
 * a Google server). Every caller has to cope with either being absent, so shadowing
 * still works as listen-and-compare when scoring is unavailable.
 */

type SpeechRecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}

function recognitionCtor(): (new () => SpeechRecognitionLike) | undefined {
  const w = window as unknown as Record<string, new () => SpeechRecognitionLike>
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const recognitionSupported = typeof window !== 'undefined' && Boolean(recognitionCtor())
export const recordingSupported =
  typeof window !== 'undefined' &&
  typeof MediaRecorder !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia)

export type Attempt = {
  /** Object URL of the recording, or null if MediaRecorder was unavailable. */
  audioUrl: string | null
  /** What the recogniser heard, or null if recognition was unavailable or failed. */
  heard: string | null
  error?: string
}

export type Session = { stop: () => Promise<Attempt> }

/**
 * Starts recording and recognition together off a single microphone grant, and returns
 * a handle whose `stop()` resolves once both have finished.
 */
export async function startAttempt(lang: string): Promise<Session> {
  let stream: MediaStream | null = null
  let recorder: MediaRecorder | null = null
  const chunks: Blob[] = []

  if (recordingSupported) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      recorder = new MediaRecorder(stream)
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.start()
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      stream = null
      recorder = null
    }
  }

  const Recognition = recognitionCtor()
  let recognition: SpeechRecognitionLike | null = null
  let heard: string | null = null
  let recognitionError: string | undefined
  let recognitionDone: Promise<void> = Promise.resolve()

  if (Recognition) {
    recognition = new Recognition()
    recognition.lang = lang
    recognition.continuous = true
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognitionDone = new Promise<void>((resolve) => {
      recognition!.onresult = (event) => {
        const parts: string[] = []
        for (let i = 0; i < event.results.length; i++) {
          const alt = event.results[i][0]
          if (alt) parts.push(alt.transcript)
        }
        heard = parts.join(' ').trim()
      }
      recognition!.onerror = (event) => {
        // `no-speech` is the ordinary "they stayed quiet" case, not a fault worth
        // showing; anything else is worth surfacing so the UI can explain itself.
        if (event.error !== 'no-speech' && event.error !== 'aborted') {
          recognitionError = event.error
        }
      }
      recognition!.onend = () => resolve()
    })
    try {
      recognition.start()
    } catch {
      recognition = null
      recognitionDone = Promise.resolve()
    }
  }

  let stopped = false
  return {
    async stop() {
      if (stopped) return { audioUrl: null, heard, error: recognitionError }
      stopped = true

      const recorded = new Promise<Blob | null>((resolve) => {
        if (!recorder || recorder.state === 'inactive') return resolve(null)
        recorder.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: chunks[0].type }) : null)
        recorder.stop()
      })

      recognition?.stop()
      const [blob] = await Promise.all([recorded, recognitionDone])
      stream?.getTracks().forEach((t) => t.stop()) // releases the mic indicator

      return {
        audioUrl: blob ? URL.createObjectURL(blob) : null,
        heard,
        error: recognitionError,
      }
    },
  }
}
