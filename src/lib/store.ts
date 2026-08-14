import { useSyncExternalStore } from 'react'
import type { Lesson, Stage } from '../types.ts'
import { dropAudio, loadAudio } from './audioStore.ts'

/**
 * Progress and imported lessons, persisted to localStorage.
 *
 * Imported audio is deliberately NOT persisted. An object URL dies with the tab, and
 * stashing blobs in IndexedDB buys little: the transcript is the valuable half, and a
 * lesson whose audio has gone falls back to browser speech, so it stays usable and the
 * UI just offers to re-attach the file.
 */

const KEY = 'echoloop:v1'

type CueScore = { best: number; attempts: number; at: number }

type LessonProgress = {
  stage: Stage
  /** Cue the learner left off on. */
  cue: number
  scores: Record<number, CueScore>
}

export type State = {
  progress: Record<string, LessonProgress>
  imported: Lesson[]
  uiLang: 'zh-TW' | 'en'
  /**
   * Chosen voice name per language tag, e.g. `{ 'ja-JP': 'Kyoko' }`. Keyed by language
   * rather than by lesson: a preference for how Japanese should sound holds across
   * every Japanese lesson. Absent means "let the ranking decide".
   */
  voices: Record<string, string>
}

const EMPTY: State = { progress: {}, imported: [], uiLang: 'zh-TW', voices: {} }

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<State>
    return {
      progress: parsed.progress ?? {},
      // A blob: URL never survives a reload, so any persisted audio source is dead on
      // arrival. Demote it to TTS up front rather than letting playback fail silently.
      imported: (parsed.imported ?? []).map((lesson) =>
        lesson.source?.kind === 'audio'
          ? { ...lesson, source: { kind: 'tts' as const }, needsAudio: true }
          : lesson,
      ),
      uiLang: parsed.uiLang === 'en' ? 'en' : 'zh-TW',
      voices: parsed.voices ?? {},
    }
  } catch {
    return EMPTY // corrupt or unavailable storage must not brick the app
  }
}

let state: State = typeof localStorage === 'undefined' ? EMPTY : load()
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Private mode or a full quota: keep running against in-memory state.
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

const snapshot = () => state

/** The whole state object; its identity changes on every write, so this is stable. */
export function useStore(): State {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

export function progressFor(lessonId: string): LessonProgress {
  return state.progress[lessonId] ?? { stage: 'blind', cue: 0, scores: {} }
}

export function setStage(lessonId: string, stage: Stage) {
  const current = progressFor(lessonId)
  set({ ...state, progress: { ...state.progress, [lessonId]: { ...current, stage, cue: 0 } } })
}

export function setCue(lessonId: string, cue: number) {
  const current = progressFor(lessonId)
  if (current.cue === cue) return
  set({ ...state, progress: { ...state.progress, [lessonId]: { ...current, cue } } })
}

export function recordScore(lessonId: string, cueId: number, percent: number) {
  const current = progressFor(lessonId)
  const prev = current.scores[cueId]
  const scores = {
    ...current.scores,
    [cueId]: {
      // Keep the best attempt: practice should ratchet forward, and one bad take with
      // background noise should not erase a sentence the learner has actually got.
      best: Math.max(prev?.best ?? 0, percent),
      attempts: (prev?.attempts ?? 0) + 1,
      at: Date.now(),
    },
  }
  set({ ...state, progress: { ...state.progress, [lessonId]: { ...current, scores } } })
}

export function saveImported(lesson: Lesson) {
  const imported = [lesson, ...state.imported.filter((l) => l.id !== lesson.id)]
  set({ ...state, imported })
}

export function deleteImported(id: string) {
  const { [id]: _dropped, ...progress } = state.progress
  set({ ...state, imported: state.imported.filter((l) => l.id !== id), progress })
  void dropAudio(id) // otherwise the blob outlives the lesson and squats on the quota
}

/**
 * Re-points reloaded imports at their stored audio.
 *
 * `load()` demotes every persisted import to speech synthesis, because a `blob:` URL
 * cannot survive a reload. This puts the real audio back for any lesson whose file was
 * kept. Anything missing — imported before this existed, or evicted — keeps the
 * synthetic voice and the offer to re-attach the file by hand.
 */
export async function restoreImportedAudio() {
  for (const lesson of state.imported) {
    if (!lesson.needsAudio) continue
    const blob = await loadAudio(lesson.id)
    if (blob) reattachAudio(lesson.id, URL.createObjectURL(blob))
  }
}

/** Re-points a reloaded import at a freshly chosen audio file. */
export function reattachAudio(id: string, url: string) {
  set({
    ...state,
    imported: state.imported.map((l) =>
      l.id === id ? { ...l, source: { kind: 'audio', url }, needsAudio: false } : l,
    ),
  })
}

export function setUiLang(uiLang: State['uiLang']) {
  set({ ...state, uiLang })
}

/** Pass an empty name to clear the choice and go back to automatic ranking. */
export function setVoice(lang: string, voiceName: string) {
  const voices = { ...state.voices }
  if (voiceName) voices[lang] = voiceName
  else delete voices[lang]
  set({ ...state, voices })
}

/** Read outside React: playback needs this at speak time, not at render time. */
export function chosenVoice(lang: string): string | undefined {
  return state.voices[lang]
}

/** Percentage of a lesson's cues with a passing best score, for the library cards. */
export function lessonCompletion(lessonId: string, cueCount: number): number {
  if (!cueCount) return 0
  const scores = progressFor(lessonId).scores
  const passed = Object.values(scores).filter((s) => s.best >= 60).length
  return Math.round((passed / cueCount) * 100)
}
