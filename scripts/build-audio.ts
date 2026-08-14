/**
 * Renders the starter lessons to real audio files.
 *
 *   npm run audio
 *
 * Why this exists: browser speech synthesis cannot be made consistent across devices —
 * quality depends on which voices the visitor happens to have installed. Baking the
 * audio means everyone hears the same thing, at whatever quality the *generating*
 * machine can manage. Download the Enhanced macOS voices before running and every
 * visitor inherits them, even though only you downloaded anything.
 *
 * Timings are measured, not estimated. Each line is rendered on its own so its exact
 * sample count is known, then the lines are concatenated with a fixed gap, so cue
 * boundaries are correct to the sample and can never drift out of sync.
 *
 * macOS only (`say` and `afconvert`). Nothing here runs in the app or ships in the
 * bundle; it is a one-off authoring tool whose output is committed.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LESSONS } from '../src/lib/lessons.ts'
import { pickVoice, type VoiceLike } from '../src/lib/voices.ts'

/** Silence inserted between lines. Long enough to feel like a turn in a conversation. */
const GAP_SECONDS = 0.6
const OUT_DIR = 'public/audio'
const GENERATED = 'src/lib/lesson-audio.ts'

/* ------------------------------------------------------------------- wav */

type Wav = { sampleRate: number; channels: number; bits: number; data: Buffer }

/**
 * `say` emits an FLLR padding chunk between `fmt ` and `data`, so the 44-byte header
 * every WAV tutorial assumes is wrong here. Walk the chunk list instead.
 */
function parseWav(buf: Buffer): Wav {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('not a RIFF/WAVE file')
  }
  let fmt: Buffer | undefined
  let data: Buffer | undefined
  let off = 12
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4)
    const size = buf.readUInt32LE(off + 4)
    const body = buf.subarray(off + 8, off + 8 + size)
    if (id === 'fmt ') fmt = body
    else if (id === 'data') data = body
    off += 8 + size + (size % 2) // chunks are word-aligned
  }
  if (!fmt || !data) throw new Error('missing fmt or data chunk')
  return {
    channels: fmt.readUInt16LE(2),
    sampleRate: fmt.readUInt32LE(4),
    bits: fmt.readUInt16LE(14),
    data,
  }
}

function writeWav(path: string, pcm: Buffer, { sampleRate, channels, bits }: Omit<Wav, 'data'>) {
  const header = Buffer.alloc(44)
  const byteRate = (sampleRate * channels * bits) / 8
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16) // PCM fmt chunk size
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE((channels * bits) / 8, 32)
  header.writeUInt16LE(bits, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(pcm.length, 40)
  writeFileSync(path, Buffer.concat([header, pcm]))
}

/* ----------------------------------------------------------------- voices */

/**
 * Reuses the app's own ranking so the rendered audio uses the very voice the app would
 * have chosen live — and so an installed Enhanced variant is picked up automatically,
 * since the ranking already rewards it.
 */
function installedVoices(): VoiceLike[] {
  const listing = execFileSync('say', ['-v', '?'], { encoding: 'utf8' })
  return listing
    .split('\n')
    .map((line) => /^(.+?)\s{2,}([A-Za-z]{2,3}[-_][A-Za-z]{2,})/.exec(line))
    .filter((m): m is RegExpExecArray => Boolean(m))
    .map((m) => ({ name: m[1].trim(), lang: m[2].replace('_', '-') }))
}

/* ------------------------------------------------------------------- main */

const temp = join(tmpdir(), `echoloop-audio-${process.pid}`)
mkdirSync(temp, { recursive: true })
mkdirSync(OUT_DIR, { recursive: true })

const voices = installedVoices()
const manifest: Record<string, { voice: string; cues: { start: number; end: number }[] }> = {}

try {
  for (const lesson of LESSONS) {
    const voice = pickVoice(voices, lesson.lang)
    if (!voice) {
      console.warn(`⚠ ${lesson.id}: no voice for ${lesson.lang}, skipping`)
      continue
    }

    const chunks: Buffer[] = []
    const cues: { start: number; end: number }[] = []
    let format: Omit<Wav, 'data'> | undefined
    let samples = 0

    for (const [i, cue] of lesson.cues.entries()) {
      const clipPath = join(temp, `${lesson.id}-${i}.wav`)
      execFileSync('say', [
        '-v', voice.name,
        '-o', clipPath,
        '--file-format=WAVE',
        '--data-format=LEI16@22050',
        cue.text,
      ])
      const wav = parseWav(readFileSync(clipPath))
      format ??= { sampleRate: wav.sampleRate, channels: wav.channels, bits: wav.bits }

      const bytesPerSample = (wav.channels * wav.bits) / 8
      const start = samples / wav.sampleRate
      samples += wav.data.length / bytesPerSample
      // The cue ends where the speech ends. The gap that follows belongs to no cue, so
      // single-line playback stops cleanly instead of trailing into silence.
      cues.push({ start: round(start), end: round(samples / wav.sampleRate) })
      chunks.push(wav.data)

      if (i < lesson.cues.length - 1) {
        const gap = Buffer.alloc(Math.round(GAP_SECONDS * wav.sampleRate) * bytesPerSample)
        chunks.push(gap)
        samples += gap.length / bytesPerSample
      }
    }

    if (!format) continue
    const combined = join(temp, `${lesson.id}.wav`)
    writeWav(combined, Buffer.concat(chunks), format)
    execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '64000', combined, `${OUT_DIR}/${lesson.id}.m4a`])

    manifest[lesson.id] = { voice: voice.name, cues }
    const secs = (samples / format.sampleRate).toFixed(1)
    console.log(`✓ ${lesson.id.padEnd(16)} ${voice.name.padEnd(28)} ${cues.length} lines, ${secs}s`)
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}

writeFileSync(
  GENERATED,
  `/**
 * GENERATED — do not edit. Run \`npm run audio\` to rebuild.
 *
 * Real timings, measured from the rendered audio rather than estimated, so cue
 * boundaries are exact to the sample.
 */
export type LessonAudio = {
  /** Voice the file was rendered with, for the record. */
  voice: string
  /** Seconds. One entry per cue, in order. */
  cues: { start: number; end: number }[]
}

export const LESSON_AUDIO: Record<string, LessonAudio> = ${JSON.stringify(manifest, null, 2)}
`,
)

console.log(`\nWrote ${Object.keys(manifest).length} lessons to ${OUT_DIR}/ and ${GENERATED}`)

function round(n: number): number {
  return Math.round(n * 1000) / 1000
}
