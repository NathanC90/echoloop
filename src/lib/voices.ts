/**
 * Choosing which installed voice reads a lesson.
 *
 * This is a policy decision, kept pure and separate from the speech plumbing in
 * `player.ts` so it can be checked against real device data without a browser.
 *
 * The naive version — take the first voice whose language matches — shipped, and it was
 * bad. Browsers hand back the list alphabetically, so English got **Albert**, a 1990s
 * macOS novelty voice, from a list that also contains Bad News, Boing, Trinoids and
 * Zarvox. Samantha was present the whole time and never picked.
 *
 * The platform gives almost nothing to rank on: of 180 voices on a real macOS machine,
 * exactly one carried `default: true` (the system UI language), none reported
 * `localService: false`, and none had "Enhanced" or "Premium" in the name. Those signals
 * are still used where a platform does provide them — Chrome on Windows and Android does
 * — but they cannot carry the decision on their own.
 *
 * What does work is a denylist. Apple ships one cast of character voices across every
 * language (Eddy, Flo, Grandma, Grandpa, Reed, Rocko, Sandy, Shelley) alongside exactly
 * one narrator per language. Demote the cast and the right voice falls out for all
 * twenty-odd languages at once, with no per-language table to maintain.
 */

export type VoiceLike = {
  name: string
  lang: string
  default?: boolean
  localService?: boolean
}

/**
 * Apple's multilingual character voices. They appear under every language, so leaving
 * them in contention is what made Japanese, Korean, Spanish and French all read by
 * "Eddy". Technically fine voices; stylised and wrong for language study.
 */
const CHARACTER_VOICES = new Set(
  ['eddy', 'flo', 'grandma', 'grandpa', 'reed', 'rocko', 'sandy', 'shelley', 'jester', 'superstar'],
)

/** Legacy macOS novelty and low-fidelity voices. English only, and uniformly unusable. */
const NOVELTY_VOICES = new Set([
  'albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'deranged',
  'good news', 'hysterical', 'organ', 'trinoids', 'whisper', 'wobble', 'zarvox',
  'agnes', 'bruce', 'fred', 'junior', 'kathy', 'princess', 'ralph', 'victoria',
])

const PREMIUM = /\b(enhanced|premium|neural|siri)\b/i

/**
 * Strips the localised parenthetical the platform appends — "Eddy (英文（美國）)" on a
 * 繁中 Mac, "Kyoko (Japanese (Japan))" on an English one. Without this the denylist
 * matches nothing and the whole policy silently does nothing.
 */
function bareName(name: string): string {
  return name.replace(/\s*\(.*$/, '').trim().toLowerCase()
}

function normaliseLang(lang: string): string {
  return lang.replace('_', '-').toLowerCase()
}

/**
 * Higher is better. Magnitudes are deliberately far apart so the tiers cannot cross:
 * no accumulation of small bonuses lets a novelty voice beat a real one.
 */
function scoreVoice(voice: VoiceLike, lang: string): number {
  const want = normaliseLang(lang)
  const have = normaliseLang(voice.lang)
  const bare = bareName(voice.name)

  let score = 0
  if (NOVELTY_VOICES.has(bare)) score -= 1000
  else if (CHARACTER_VOICES.has(bare)) score -= 200

  // Locale is the primary key and outranks every quality bonus below it. It has to:
  // `default` marks the OS's voice for the *system* language, not for the one being
  // asked for, so on a Taiwanese Mac it was dragging 美佳 (zh-TW) in to read Simplified
  // Chinese lessons. Quality signals only break ties *within* a locale.
  if (have === want) score += 100

  if (PREMIUM.test(voice.name)) score += 40
  if (voice.default) score += 20
  if (voice.localService === false) score += 5 // network voices, where a platform has them

  return score
}

export type RankedVoice<T> = {
  voice: T
  /** Fit to read a lesson: neither a novelty nor a character voice. */
  recommended: boolean
}

/**
 * Every voice that can speak `lang`, best first.
 *
 * Nothing is hidden — a learner may well prefer a voice this policy ranks low, and on
 * some languages the character voices are all there is. They are sunk and flagged, not
 * removed. The picker reads this so it never has to know the denylist itself.
 */
export function rankVoices<T extends VoiceLike>(
  voices: readonly T[],
  lang: string,
): RankedVoice<T>[] {
  const base = normaliseLang(lang).split('-')[0]
  return voices
    .filter((voice) => normaliseLang(voice.lang).split('-')[0] === base)
    .map((voice, index) => ({ voice, index, score: scoreVoice(voice, lang) }))
    // Copy first, then sort: the caller's array must survive untouched. Ties fall back
    // to the original index so the ordering is stable across reloads.
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ voice, score }) => ({ voice, recommended: score >= 0 }))
}

/**
 * Best available voice for `lang`, or undefined if the device has none for it.
 *
 * Never returns undefined just because every candidate is poor — a character voice
 * still beats silence. Only a genuine absence of the language yields undefined, which
 * is what drives the "no voice installed" warning.
 */
export function pickVoice<T extends VoiceLike>(voices: readonly T[], lang: string): T | undefined {
  return rankVoices(voices, lang)[0]?.voice
}
