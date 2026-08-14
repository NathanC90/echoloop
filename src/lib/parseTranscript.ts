import type { Cue } from '../types.ts'

/**
 * Turns a pasted or uploaded transcript into cues.
 *
 * Handles the three things people actually have on hand:
 *   - SubRip (.srt)          1 / 00:00:01,000 --> 00:00:03,500 / text
 *   - WebVTT (.vtt)          same, dot decimals, optional cue ids and a WEBVTT header
 *   - Plain text             one sentence per line
 *
 * Bilingual subtitle files stack the two languages inside one cue block. When a block
 * has more than one text line we read the first as the target language and the rest as
 * the translation, which is how nearly every bilingual .srt in the wild is laid out.
 * Plain text uses `target | translation` on one line instead, since it has no blocks.
 */
export function parseTranscript(input: string): Cue[] {
  const src = input.replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim()
  if (!src) return []
  return hasTimestamps(src) ? parseTimed(src) : parsePlain(src)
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

/** "00:01:02,500" / "01:02.5" / "62.5" -> seconds. */
export function parseTime(raw: string): number {
  const cleaned = raw.trim().replace(',', '.').replace(/\s.*$/, '') // strip VTT cue settings
  const parts = cleaned.split(':').map(Number)
  if (parts.some(Number.isNaN)) return 0
  // Fold [h,]m,s down to seconds, tolerating any of the three lengths.
  return parts.reduce((total, part) => total * 60 + part, 0)
}

/**
 * Plain text: one sentence per line, `target | translation` if a translation is given.
 * Timings are invented — 3s a line — because there is no audio to line up with yet. A
 * TTS lesson never reads them, and an imported audio file gets them corrected by
 * `redistributeTimings` once its real duration is known.
 */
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
 * Spreads cues evenly across a known duration, weighted by how long each line is.
 * Only used when someone imports audio alongside an untimed transcript — it is a
 * guess, but a guess proportional to text length beats equal slices by a wide margin.
 */
export function redistributeTimings(cues: Cue[], duration: number): Cue[] {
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

/** Are these timings real, or the 3-seconds-a-line placeholder from plain text? */
export function hasRealTimings(text: string): boolean {
  return hasTimestamps(text)
}
