import { useMemo, useSyncExternalStore } from 'react'
import type { Lesson } from '../types.ts'
import { pickVoice, rankVoices, type RankedVoice } from './voices.ts'
import { chosenVoice } from './store.ts'
import { createEmbed, nearestRate } from './youtube.ts'

type PlayOptions = {
  rate?: number
  /** Fires as playback crosses into each cue, for highlighting the transcript. */
  onCue?: (index: number) => void
}

export type Player = {
  /** Plays cues [from, to] inclusive. Resolves when finished or interrupted. */
  play(from: number, to: number, opts?: PlayOptions): Promise<void>
  stop(): void
  /**
   * Real audio can scrub; synthesised speech can only be restarted. When false, `seek`
   * does nothing and `position` stays at zero — a caller can render a scrubber
   * unconditionally and let this decide whether it appears.
   */
  readonly canSeek: boolean
  /** Seconds into the lesson, and its total length. Both zero for synthesised speech. */
  position(): { at: number; total: number }
  seek(seconds: number): void
  /**
   * A surface the source needs on screen, for the one source that has a picture.
   * Callers mount it if present; the other two sources leave it undefined.
   */
  readonly element?: HTMLElement
  dispose(): void
}

export function createPlayer(lesson: Lesson): Player {
  switch (lesson.source.kind) {
    case 'audio':
      return audioPlayer(lesson.source.url, lesson)
    case 'youtube':
      return youtubePlayer(lesson.source.videoId, lesson)
    default:
      return ttsPlayer(lesson)
  }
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
    position() {
      // `duration` is NaN until metadata lands; report 0 so callers can just check it.
      return { at: el.currentTime, total: Number.isFinite(el.duration) ? el.duration : 0 }
    },
    seek(seconds) {
      el.currentTime = Math.max(0, seconds)
    },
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
        let current = -1
        let frame = 0
        let guard: ReturnType<typeof setTimeout> | undefined
        let done = false

        const finish = () => {
          if (done) return
          done = true
          cancelAnimationFrame(frame)
          clearTimeout(guard)
          el.removeEventListener('timeupdate', check)
          el.removeEventListener('ended', check)
          resolve()
        }

        function check() {
          if (done) return
          if (mine !== token) return finish()
          const t = el.currentTime
          if (el.ended || t >= cues[to].end - 0.02) {
            el.pause()
            return finish()
          }
          // Recomputed from the start of the range each time rather than nudged
          // forward, so scrubbing backwards moves the highlight back with it.
          let idx = from
          while (idx < to && t >= cues[idx].end) idx++
          if (idx !== current) {
            current = idx
            onCue?.(idx)
          }
        }

        /*
         * Three things drive the boundary check, because no one of them is enough.
         *
         * `timeupdate` and `ended` are the correctness layer: media events keep firing
         * in a backgrounded tab. requestAnimationFrame does not — browsers suspend it
         * for hidden pages — and it used to be the only thing here, so switching tabs
         * mid-line meant the cue end was never noticed and playback ran on into the
         * following lines. It now only smooths the highlight while the page is visible.
         *
         * `timeupdate` throttles to roughly once a second when hidden, so a one-shot
         * timer sized to the range bounds how far playback can overshoot.
         */
        el.addEventListener('timeupdate', check)
        el.addEventListener('ended', check)

        const smooth = () => {
          if (done) return
          check()
          if (!done) frame = requestAnimationFrame(smooth)
        }
        frame = requestAnimationFrame(smooth)

        guard = setTimeout(check, ((cues[to].end - cues[from].start) / rate) * 1000 + 60)

        // One seek for the whole range rather than one per cue - re-seeking between
        // adjacent lines makes continuous listening stutter audibly.
        void el.play().catch(finish)
      })
    },
  }
}

/* ---------------------------------------------------------------- youtube */

/**
 * The same contract as the other two, over an embedded YouTube player.
 *
 * The differences that matter are all consequences of not owning the media element.
 * There is no `timeupdate` to listen for, so position is polled; the API only accepts
 * playback rates from a fixed menu, so requested rates are snapped; and the player is
 * not usable until it reports ready, so every method waits on that first.
 */
function youtubePlayer(videoId: string, lesson: Lesson): Player {
  const embed = createEmbed(videoId)
  let token = 0

  const control = async () => {
    await embed.ready
    return embed.player()
  }

  return {
    canSeek: true,
    element: embed.element,
    position() {
      const yt = embed.player()
      if (!yt) return { at: 0, total: 0 }
      // Both throw if called on a player mid-teardown; a zero reads as "not ready".
      try {
        return { at: yt.getCurrentTime(), total: yt.getDuration() }
      } catch {
        return { at: 0, total: 0 }
      }
    },
    seek(seconds) {
      embed.player()?.seekTo(seconds, true)
    },
    stop() {
      token++
      embed.player()?.pauseVideo()
    },
    dispose() {
      token++
      embed.destroy()
    },
    async play(from, to, { rate = 1, onCue } = {}) {
      const mine = ++token
      const cues = lesson.cues
      if (!cues[from] || !cues[to]) return

      const yt = await control()
      // Awaiting the API gives a newer play() time to supersede this one.
      if (!yt || mine !== token) return

      yt.setPlaybackRate(nearestRate(rate, yt.getAvailablePlaybackRates()))
      yt.seekTo(cues[from].start, true)
      yt.playVideo()

      await new Promise<void>((resolve) => {
        let current = -1
        // Polled, because an iframe player exposes no time events. 100ms is well inside
        // the tolerance the boundary check already allows for.
        const timer = setInterval(() => {
          if (mine !== token) {
            clearInterval(timer)
            return resolve()
          }
          const at = embed.player()?.getCurrentTime() ?? 0
          if (at >= cues[to].end - 0.02) {
            clearInterval(timer)
            embed.player()?.pauseVideo()
            return resolve()
          }
          let idx = from
          while (idx < to && at >= cues[idx].end) idx++
          if (idx !== current) {
            current = idx
            onCue?.(idx)
          }
        }, 100)
      })
    },
  }
}

/* -------------------------------------------------------------------- tts */

function ttsPlayer(lesson: Lesson): Player {
  let token = 0
  return {
    canSeek: false,
    // Synthesised speech has no timeline to report or scrub: it is generated line by
    // line as it plays, so there is no position until it has already been spoken.
    position: () => ({ at: 0, total: 0 }),
    seek: () => {},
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
    const voice = voiceFor(lang)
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
 * Voice availability, behind one call.
 *
 * This was three exports the caller had to combine in the right order — subscribe for
 * the re-render, ask whether the list had loaded, then ask whether the language was in
 * it. That ordering requirement was part of the interface whether or not it was written
 * down, and getting it wrong is exactly what produced a false "no voice installed"
 * warning on a machine with 180 voices. One hook, one answer, no protocol.
 */
const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window

let voices: SpeechSynthesisVoice[] = []
const voiceListeners = new Set<() => void>()

if (ttsSupported) {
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

function subscribeVoices(fn: () => void) {
  voiceListeners.add(fn)
  return () => voiceListeners.delete(fn)
}

/** Stable reference between changes, as useSyncExternalStore requires. */
function voicesSnapshot(): SpeechSynthesisVoice[] {
  return voices
}

/**
 * `unknown` while the list is still loading — the caller should stay quiet rather than
 * accuse the device of missing a voice it may well have.
 */
export type VoiceStatus = 'ready' | 'missing' | 'unknown'

/** Can this device speak `lang`? Re-renders on its own once the answer is known. */
export function useVoiceStatus(lang: string): VoiceStatus {
  const loaded = useSyncExternalStore(subscribeVoices, voicesSnapshot, voicesSnapshot)
  if (!ttsSupported) return 'missing'
  if (!loaded.length) return 'unknown'
  return voiceFor(lang) ? 'ready' : 'missing'
}

/**
 * Ranking policy lives in `voices.ts`, where it is pure and checked against real device
 * data. This module supplies the list and honours the learner's override.
 *
 * Read at speak time, not at player construction, so changing the voice mid-lesson
 * takes effect on the very next line. A saved name that is no longer installed — a
 * different machine, an uninstalled voice — quietly falls back to the ranking instead
 * of failing to speak.
 */
function voiceFor(lang: string): SpeechSynthesisVoice | undefined {
  const chosen = chosenVoice(lang)
  return (chosen && voices.find((v) => v.name === chosen)) || pickVoice(voices, lang)
}

/** Speaks a sample in one specific voice, for the picker's preview button. */
export function previewVoice(text: string, lang: string, voiceName: string) {
  speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang
  const voice = voices.find((v) => v.name === voiceName) ?? pickVoice(voices, lang)
  if (voice) utterance.voice = voice
  speechSynthesis.speak(utterance)
}

/** Every voice available for `lang`, best first, re-rendering once the list loads. */
export function useRankedVoices(lang: string): RankedVoice<SpeechSynthesisVoice>[] {
  const loaded = useSyncExternalStore(subscribeVoices, voicesSnapshot, voicesSnapshot)
  return useMemo(() => rankVoices(loaded, lang), [loaded, lang])
}
