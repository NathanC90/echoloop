/** One subtitle line: a chunk of target-language speech plus its translation. */
export type Cue = {
  id: number
  /** Seconds into the audio. For TTS lessons these are estimates, not ground truth. */
  start: number
  end: number
  text: string
  translation: string
}

/**
 * Where the sound comes from. `tts` is spoken by the browser's own voices, which is
 * what lets a lesson exist in any language without hosting an audio file. `audio`
 * points at a real file — a bundled asset or an object URL from an imported file.
 * `youtube` drives an embedded player through YouTube's own IFrame API: nothing is
 * downloaded or extracted, and it is the one source that requires the network.
 */
export type LessonSource =
  | { kind: 'tts' }
  | { kind: 'audio'; url: string }
  | { kind: 'youtube'; videoId: string }

export type Lesson = {
  id: string
  title: string
  /** One line of context shown under the title in the library. */
  blurb: string
  /** BCP-47 tag of the language being learned, e.g. "ja-JP". Drives TTS voice
   *  selection, speech recognition, and how the scorer tokenises text. */
  lang: string
  /** BCP-47 tag the `translation` fields are written in. */
  translationLang: string
  level: 'A1' | 'A2' | 'B1' | 'B2'
  source: LessonSource
  cues: Cue[]
  /** True for lessons the user imported, which live in localStorage. */
  imported?: boolean
  /** Set when a reload dropped the imported audio and playback fell back to TTS. */
  needsAudio?: boolean
}

/** The LS100 loop: listen cold, decode, imitate, measure. */
export type Stage = 'blind' | 'close' | 'shadow' | 'score'

export const STAGES: Stage[] = ['blind', 'close', 'shadow', 'score']
