import type { Cue } from '../types.ts'

/**
 * Turns a pasted or uploaded transcript into cues, ready to play.
 *
 * The whole module is one call. Callers do not need to know which format they were
 * handed, whether it carried timings, or whether those timings need rebuilding against
 * a real audio duration — pass the text and, if you have audio, its length.
 *
 * Formats handled, detected rather than declared:
 *   - SubRip (.srt)          1 / 00:00:01,000 --> 00:00:03,500 / text
 *   - WebVTT (.vtt)          same, dot decimals, optional cue ids and a WEBVTT header
 *   - Plain text             one sentence per line, `target | translation`
 *
 * Bilingual subtitle files stack the two languages inside one cue block. When a block
 * has more than one text line we read the first as the target language and the rest as
 * the translation, which is how nearly every bilingual .srt in the wild is laid out.
 *
 * @param duration Length of the accompanying audio in seconds, when there is any. Only
 *   consulted for transcripts that carry no timings of their own; a real SRT is trusted.
 */
export function buildCues(transcript: string, duration?: number): Cue[] {
  const src = transcript.replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim()
  if (!src) return []

  if (hasTimestamps(src)) return parseTimed(src)

  const cues = parsePlain(src)
  // Plain text carries no timings, so without a real duration to spread across, every
  // line would claim the same 3 seconds and playback would drift immediately.
  return duration && duration > 0 ? spreadAcross(cues, duration) : cues
}

const TIMESTAMP = /(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}/

function hasTimestamps(src: string): boolean {
  return TIMESTAMP.test(src)
}

function parseTimed(src: string): Cue[] {
  const cues: Cue[] = []
  for (const block of src.split(/\n{2,}/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean)
    if (!lines.length) continue

    const timeIdx = lines.findIndex((l) => TIMESTAMP.test(l))
    if (timeIdx === -1) continue // WEBVTT header, NOTE blocks, STYLE blocks

    const [rawStart, rawEnd] = lines[timeIdx].split('-->')
    // Drop everything before the timestamp line: a bare cue number or a VTT cue id.
    const body = lines.slice(timeIdx + 1)
    if (!body.length) continue

    cues.push({
      id: cues.length,
      start: parseTime(rawStart),
      end: parseTime(rawEnd),
      text: body[0],
      translation: body.slice(1).join(' '),
    })
  }
  return cues
}

/**
 * "00:01:02,500" / "01:02.5" / "62.5" -> seconds.
 *
 * An internal seam: nothing outside this module calls it, but the format zoo is worth
 * pinning down directly in the selfcheck rather than only through whole transcripts.
 */
export function parseTime(raw: string): number {
  const cleaned = raw.trim().replace(',', '.').replace(/\s.*$/, '') // strip VTT cue settings
  const parts = cleaned.split(':').map(Number)
  if (parts.some(Number.isNaN)) return 0
  // Fold [h,]m,s down to seconds, tolerating any of the three lengths.
  return parts.reduce((total, part) => total * 60 + part, 0)
}

function parsePlain(src: string): Cue[] {
  return src
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      const [text, ...rest] = line.split('|')
      return {
        id: i,
        start: i * 3,
        end: i * 3 + 3,
        text: text.trim(),
        translation: rest.join('|').trim(),
      }
    })
}

/**
 * Spreads cues evenly across a known duration, weighted by how long each line is. It is
 * a guess, but a guess proportional to text length beats equal slices by a wide margin.
 */
function spreadAcross(cues: Cue[], duration: number): Cue[] {
  const weights = cues.map((c) => Math.max(c.text.length, 1))
  const total = weights.reduce((a, b) => a + b, 0)
  let at = 0
  return cues.map((cue, i) => {
    const span = (weights[i] / total) * duration
    const start = at
    at += span
    return { ...cue, start, end: at }
  })
}
