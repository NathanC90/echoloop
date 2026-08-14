import assert from 'node:assert/strict'
import { pickVoice, rankVoices, type VoiceLike } from './voices.ts'

/**
 * The voice lists below are copied verbatim from a real macOS 15 machine
 * (`speechSynthesis.getVoices()`), not invented. That matters: the bug these guard
 * against came from assuming what the platform reports instead of looking.
 */
const v = (name: string, lang: string, extra: Partial<VoiceLike> = {}): VoiceLike => ({
  name,
  lang,
  default: false,
  localService: true,
  ...extra,
})

// Apple ships the same cast of character voices in every language, plus one narrator.
const APPLE_CAST = ['Eddy', 'Flo', 'Grandma', 'Grandpa', 'Reed', 'Rocko', 'Sandy', 'Shelley']
const cast = (lang: string) => APPLE_CAST.map((n) => v(n, lang))

// --- the reported bug ------------------------------------------------------
// en-US, exactly as the device reports it. Alphabetically first is "Albert", a 1990s
// novelty voice; picking it is what made the app sound broken.
const enUS: VoiceLike[] = [
  v('Albert', 'en-US'), v('Bad News', 'en-US'), v('Bahh', 'en-US'), v('Bells', 'en-US'),
  v('Boing', 'en-US'), v('Bubbles', 'en-US'), v('Cellos', 'en-US'), v('Eddy', 'en-US'),
  v('Flo', 'en-US'), v('Fred', 'en-US'), v('Good News', 'en-US'), v('Grandma', 'en-US'),
  v('Grandpa', 'en-US'), v('Jester', 'en-US'), v('Junior', 'en-US'), v('Kathy', 'en-US'),
  v('Organ', 'en-US'), v('Ralph', 'en-US'), v('Reed', 'en-US'), v('Rocko', 'en-US'),
  v('Samantha', 'en-US'), v('Sandy', 'en-US'), v('Shelley', 'en-US'), v('Superstar', 'en-US'),
  v('Trinoids', 'en-US'), v('Whisper', 'en-US'), v('Wobble', 'en-US'), v('Zarvox', 'en-US'),
]
assert.equal(pickVoice(enUS, 'en-US')?.name, 'Samantha', 'en-US must pick the narrator, not Albert')

// --- one denylist has to fix every language --------------------------------
assert.equal(pickVoice([...cast('ja-JP'), v('Kyoko', 'ja-JP')], 'ja-JP')?.name, 'Kyoko')
assert.equal(pickVoice([...cast('ko-KR'), v('Yuna', 'ko-KR')], 'ko-KR')?.name, 'Yuna')
assert.equal(pickVoice([...cast('es-ES'), v('Mónica', 'es-ES')], 'es-ES')?.name, 'Mónica')
assert.equal(pickVoice([...cast('de-DE'), v('Anna', 'de-DE')], 'de-DE')?.name, 'Anna')
assert.equal(pickVoice([...cast('it-IT'), v('Alice', 'it-IT')], 'it-IT')?.name, 'Alice')
assert.equal(pickVoice([...cast('pt-BR'), v('Luciana', 'pt-BR')], 'pt-BR')?.name, 'Luciana')
assert.equal(pickVoice([...cast('en-GB'), v('Daniel', 'en-GB')], 'en-GB')?.name, 'Daniel')
// Native-script narrator names must survive the denylist untouched.
assert.equal(pickVoice([...cast('zh-TW'), v('美佳', 'zh-TW', { default: true })], 'zh-TW')?.name, '美佳')
assert.equal(pickVoice([...cast('zh-CN'), v('婷婷', 'zh-CN')], 'zh-CN')?.name, '婷婷')

// Voice names arrive with a localised parenthetical: "Eddy (英文（美國）)" on a 繁中 Mac.
// The denylist has to see through it, or the whole fix silently does nothing.
const suffixed = [v('Eddy (日文（日本）)', 'ja-JP'), v('Kyoko (日文（日本）)', 'ja-JP')]
assert.equal(pickVoice(suffixed, 'ja-JP')?.name, 'Kyoko (日文（日本）)', 'parenthetical suffix ignored')

// --- never leave the learner in silence ------------------------------------
// A demoted voice is still better than no voice at all.
assert.equal(pickVoice(cast('ja-JP'), 'ja-JP')?.name, 'Eddy', 'falls back when only character voices exist')
assert.equal(pickVoice([v('Zarvox', 'en-US')], 'en-US')?.name, 'Zarvox', 'even a novelty voice beats silence')

// --- no voice for the language --------------------------------------------
assert.equal(pickVoice([], 'ar-SA'), undefined, 'empty list')
assert.equal(pickVoice(enUS, 'ar-SA'), undefined, 'no match for an absent language')

// --- locale matching -------------------------------------------------------
// Exact region wins over a same-language neighbour...
const mixed = [v('Daniel', 'en-GB'), v('Samantha', 'en-US')]
assert.equal(pickVoice(mixed, 'en-US')?.name, 'Samantha')
assert.equal(pickVoice(mixed, 'en-GB')?.name, 'Daniel')
// ...but a real narrator in the wrong region still beats a character voice in the right
// one. Region accuracy is worth less than not sounding like a cartoon.
assert.equal(pickVoice([v('Eddy', 'es-MX'), v('Mónica', 'es-ES')], 'es-MX')?.name, 'Mónica')
// Underscore locale tags (some Android builds report en_US) must still match.
assert.equal(pickVoice([v('Samantha', 'en_US')], 'en-US')?.name, 'Samantha')

// Regression, found on a real device and missed by the tests above: `default` marks the
// OS voice for the *system* language. On a Taiwanese Mac 美佳 carries it, and it was
// beating 婷婷 for Simplified Chinese — a zh-TW accent reading zh-CN content. Locale must
// outrank every quality signal, not sit alongside them.
const chinese = [v('美佳', 'zh-TW', { default: true }), v('婷婷', 'zh-CN')]
assert.equal(pickVoice(chinese, 'zh-CN')?.name, '婷婷', 'zh-CN must not borrow the zh-TW default voice')
assert.equal(pickVoice(chinese, 'zh-TW')?.name, '美佳', 'zh-TW still gets its own')
// Same rule, other direction: a premium voice from the wrong region loses to the right one.
assert.equal(
  pickVoice([v('Daniel (Premium)', 'en-GB'), v('Samantha', 'en-US')], 'en-US')?.name,
  'Samantha',
  'exact region beats a premium neighbour',
)

// --- quality signals, where a platform actually provides them ---------------
assert.equal(
  pickVoice([v('Karen', 'en-AU'), v('Karen (Premium)', 'en-AU')], 'en-AU')?.name,
  'Karen (Premium)',
  'explicitly premium variants win',
)
assert.equal(
  pickVoice([v('Alpha', 'nl-NL'), v('Beta', 'nl-NL', { default: true })], 'nl-NL')?.name,
  'Beta',
  'the OS default breaks a tie between equals',
)
// Chrome on Windows/Android exposes higher-quality network voices; macOS exposes none.
assert.equal(
  pickVoice([v('Local', 'hi-IN'), v('Google हिन्दी', 'hi-IN', { localService: false })], 'hi-IN')?.name,
  'Google हिन्दी',
  'network voices preferred where they exist',
)

// --- rankVoices, which drives the picker -----------------------------------
// The picker must not re-implement the denylist, so it reads the same ranking.
const ranked = rankVoices(enUS, 'en-US')
assert.equal(ranked.length, enUS.length, 'every en-US voice is offered, none hidden outright')
assert.equal(ranked[0].voice.name, 'Samantha', 'best first, and it agrees with pickVoice')
assert.equal(ranked[0].voice, pickVoice(enUS, 'en-US'), 'rankVoices[0] IS the auto choice')
assert.equal(ranked[0].recommended, true)
// Character and novelty voices are still selectable, just flagged and sunk.
assert.equal(ranked.at(-1)?.recommended, false, 'the worst entry is not recommended')
assert.equal(
  ranked.filter((r) => r.recommended).map((r) => r.voice.name).join(),
  'Samantha',
  'only the real narrator is recommended out of 28 en-US voices',
)
// Recommended entries all sort ahead of non-recommended ones.
const firstUnrecommended = ranked.findIndex((r) => !r.recommended)
assert.ok(
  ranked.slice(firstUnrecommended).every((r) => !r.recommended),
  'no recommended voice appears below an unrecommended one',
)

// Languages whose only options are character voices still offer them, none recommended.
const castOnly = rankVoices(cast('ja-JP'), 'ja-JP')
assert.equal(castOnly.length, APPLE_CAST.length)
assert.ok(castOnly.every((r) => !r.recommended), 'character voices are never recommended')

assert.deepEqual(rankVoices([], 'en-US'), [], 'no voices, no rows')
assert.deepEqual(rankVoices(enUS, 'ar-SA'), [], 'other languages are filtered out entirely')

// Ranking must not disturb the caller's array either.
const namesBefore = enUS.map((x) => x.name)
rankVoices(enUS, 'en-US')
assert.deepEqual(enUS.map((x) => x.name), namesBefore, 'rankVoices does not reorder its input')

// --- behaves itself --------------------------------------------------------
assert.equal(pickVoice(enUS, 'en-US'), pickVoice(enUS, 'en-US'), 'deterministic')
const before = enUS.map((x) => x.name)
pickVoice(enUS, 'en-US')
assert.deepEqual(enUS.map((x) => x.name), before, 'does not reorder the caller’s array')

console.log('voices selfcheck: all assertions passed')
