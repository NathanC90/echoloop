/**
 * Pronunciation scoring.
 *
 * There is no acoustic model here. The trick is to let the browser's speech recogniser
 * be the judge: it transcribes what the learner actually said, and we align that
 * against the sentence they were meant to say. A word the recogniser heard correctly
 * is a word pronounced clearly enough to be understood — which is the thing a learner
 * cares about, and a more honest signal than a waveform-similarity number would be.
 *
 * The limits are worth being explicit about: the recogniser is biased toward real words
 * in its language model, so it will sometimes charitably "hear" a word that was
 * mangled. It measures intelligibility, not accent.
 */

type TokenResult = { token: string; hit: boolean }

export type Score = {
  /** 0-100. */
  percent: number
  /** One entry per expected token, in order, for highlighting the sentence. */
  tokens: TokenResult[]
  /** Tokens the recogniser heard that were not in the target sentence. */
  extras: string[]
}

/** Scripts written without spaces between words, where per-character is the right unit. */
const NO_WORD_SPACES = /^(zh|ja|th|lo|km|my|yue)/i

/**
 * An internal seam: no production caller tokenises directly, but the split between
 * space-delimited and per-character scripts is where the scorer is most likely to go
 * quietly wrong, so the selfcheck pins it down here rather than only through whole
 * sentences.
 */
export function tokenize(text: string, lang: string): string[] {
  const cleaned = text
    .normalize('NFC')
    .toLowerCase()
    // Strip punctuation in both the ASCII and CJK ranges, keep letters/digits/marks.
    .replace(/[.,!?;:"'`´‘’“”()[\]{}—–\-…。、，！？；：「」『』（）《》〈〉·]/g, ' ')
    .trim()
  if (!cleaned) return []
  return NO_WORD_SPACES.test(lang)
    ? [...cleaned.replace(/\s+/g, '')]
    : cleaned.split(/\s+/)
}

/**
 * Needleman-Wunsch alignment over tokens. Levenshtein alone gives a distance; we need
 * the backtrace so the UI can colour the exact words that were missed.
 */
export function scoreAttempt(expected: string, heard: string, lang: string): Score {
  const exp = tokenize(expected, lang)
  const got = tokenize(heard, lang)

  if (!exp.length) return { percent: 0, tokens: [], extras: got }
  if (!got.length) {
    return { percent: 0, tokens: exp.map((token) => ({ token, hit: false })), extras: [] }
  }

  // d[i][j] = edit distance between exp[0..i) and got[0..j)
  const d: number[][] = Array.from({ length: exp.length + 1 }, (_, i) =>
    Array.from({ length: got.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  )
  for (let i = 1; i <= exp.length; i++) {
    for (let j = 1; j <= got.length; j++) {
      const sub = d[i - 1][j - 1] + (exp[i - 1] === got[j - 1] ? 0 : 1)
      d[i][j] = Math.min(sub, d[i - 1][j] + 1, d[i][j - 1] + 1)
    }
  }

  const tokens: TokenResult[] = exp.map((token) => ({ token, hit: false }))
  const extras: string[] = []
  let i = exp.length
  let j = got.length
  while (i > 0 || j > 0) {
    const matched = i > 0 && j > 0 && exp[i - 1] === got[j - 1]
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (matched ? 0 : 1)) {
      tokens[i - 1].hit = matched
      i--
      j--
    } else if (j > 0 && d[i][j] === d[i][j - 1] + 1) {
      extras.push(got[j - 1]) // heard something that was not in the script
      j--
    } else {
      i-- // expected token never showed up
    }
  }
  extras.reverse()

  const hits = tokens.filter((t) => t.hit).length
  // Extra words are penalised, but at half weight: a stray filler is a smaller sin than
  // a missing word, and recognisers hallucinate the odd article.
  const penalty = extras.length * 0.5
  const percent = Math.max(0, Math.round(((hits - penalty) / exp.length) * 100))

  return { percent, tokens, extras }
}

/**
 * Whether tokens should be re-joined with spaces when the scored sentence is rendered
 * back. Chinese and Japanese tokenise per character, so joining those with spaces would
 * display 我 想 要 一 杯 咖 啡 instead of a sentence.
 */
export function joinsWithSpaces(lang: string): boolean {
  return !NO_WORD_SPACES.test(lang)
}

/** Bands used for colour and copy. 100% is not the goal; being understood is. */
export function band(percent: number): 'strong' | 'fair' | 'weak' {
  if (percent >= 85) return 'strong'
  if (percent >= 60) return 'fair'
  return 'weak'
}
