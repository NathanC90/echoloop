import { useSyncExternalStore } from 'react'
import type { Lesson } from '../types.ts'

export type PlayOptions = {
  rate?: number
  /** Fires as playback crosses into each cue, for highlighting the transcript. */
  onCue?: (index: number) => void
}

export type Player = {
  /** Plays cues [from, to] inclusive. Resolves when finished or interrupted. */
  play(from: number, to: number, opts?: PlayOptions): Promise<void>
  stop(): void
  /** Real audio can scrub; synthesised speech can only be restarted. */
  readonly canSeek: boolean
  dispose(): void
}

export function createPlayer(lesson: Lesson): Player {
  return lesson.source.kind === 'audio'
    ? audioPlayer(lesson.source.url, lesson)
    : ttsPlayer(lesson)
}

/* ------------------------------------------------------------------ audio */

function audioPlayer(url: string, lesson: Lesson): Player {
  const el = new Audio(url)
  el.preload = 'auto'
  // Every play() bumps the token. Anything still running sees a stale token and bails,
  // which is what stops an old loop from fighting a new one for the same element.
  let token = 0

  return {
    canSeek: true,
    stop() {
      token++
      el.pause()
    },
    dispose() {
      token++
      el.pause()
      el.src = ''
    },
    play(from, to, { rate = 1, onCue } = {}) {
      const mine = ++token
      const cues = lesson.cues
      if (!cues[from] || !cues[to]) return Promise.resolve()

      el.playbackRate = rate
      el.currentTime = cues[from].start

      return new Promise<void>((resolve) => {
        // One seek for the whole range rather than one per cue - re-seeking between
        // adjacent lines makes continuous listening stutter audibly.
        void el.play().catch(() => resolve())
        let current = -1
        const tick = () => {
          if (mine !== token) return resolve()
          const t = el.currentTime
          if (el.ended || t >= cues[to].end - 0.02) {
            el.pause()
            return resolve()
          }
          let idx = current === -1 ? from : current
          while (idx < to && t >= cues[idx].end) idx++
          if (idx !== current) {
            current = idx
            onCue?.(idx)
          }
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
    },
  }
}

/* -------------------------------------------------------------------- tts */

function ttsPlayer(lesson: Lesson): Player {
  let token = 0
  return {
    canSeek: false,
    stop() {
      token++
      speechSynthesis.cancel()
    },
    dispose() {
      token++
      speechSynthesis.cancel()
    },
    async play(from, to, { rate = 1, onCue } = {}) {
      const mine = ++token
      speechSynthesis.cancel()
      for (let i = from; i <= to; i++) {
        if (mine !== token || !lesson.cues[i]) return
        onCue?.(i)
        await speak(lesson.cues[i].text, lesson.lang, rate)
        if (mine !== token) return
      }
    },
  }
}

function speak(text: string, lang: string, rate: number): Promise<void> {
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = lang
    utterance.rate = rate
    const voice = pickVoice(lang)
    if (voice) utterance.voice = voice

    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      clearInterval(keepAlive)
      resolve()
    }
    utterance.onend = done
    // A missing voice fires onerror rather than onend. Resolving on both keeps a
    // sequence moving instead of hanging forever on one bad line.
    utterance.onerror = done

    // Chrome silently suspends synthesis after ~15s. The documented workaround is to
    // pump pause/resume; harmless in browsers that do not need it.
    const keepAlive = setInterval(() => {
      if (!speechSynthesis.speaking) return done()
      speechSynthesis.pause()
      speechSynthesis.resume()
    }, 10_000)

    speechSynthesis.speak(utterance)
  })
}

/* ----------------------------------------------------------------- voices */

/**
 * The voice list is empty on first paint and fills in asynchronously, so it has to be
 * something React can subscribe to. Reading it directly during render meant the very
 * first render decided there was no voice for the language and nothing ever revisited
 * that, showing a false "no voice installed" warning on a perfectly capable device.
 */
let voices: SpeechSynthesisVoice[] = []
const voiceListeners = new Set<() => void>()

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  const sync = () => {
    const next = speechSynthesis.getVoices()
    if (next.length === voices.length) return
    voices = next
    voiceListeners.forEach((fn) => fn())
  }
  speechSynthesis.addEventListener('voiceschanged', sync)
  sync()
  // Safari populates the list without ever firing the event.
  setTimeout(sync, 300)
  setTimeout(sync, 1500)
}

export function subscribeVoices(fn: () => void) {
  voiceListeners.add(fn)
  return () => voiceListeners.delete(fn)
}

/** Stable reference between changes, as useSyncExternalStore requires. */
export function voicesSnapshot(): SpeechSynthesisVoice[] {
  return voices
}

export function useVoices(): SpeechSynthesisVoice[] {
  return useSyncExternalStore(subscribeVoices, voicesSnapshot, voicesSnapshot)
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const base = lang.split('-')[0].toLowerCase()
  return (
    voices.find((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(base))
  )
}

/**
 * Whether this device can speak a language at all - drives the "no voice" warning.
 * Call `useVoices()` in the same component so the answer is re-checked once the voice
 * list has actually loaded.
 */
export function hasVoiceFor(lang: string): boolean {
  return Boolean(pickVoice(lang))
}

/** True until the voice list has loaded; suppresses the warning while we do not know. */
export function voicesPending(): boolean {
  return voices.length === 0
}

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window
