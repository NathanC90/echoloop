# Echoloop

A listening and shadowing trainer for any language, running entirely in the browser.
Inspired by [聽點點](https://apps.apple.com/mo/app/id6741526657)'s LS100 loop.

A lesson is audio plus a timed bilingual transcript. Every lesson is studied in the same
four stages:

| Stage | 中文 | What you see | What it trains |
| --- | --- | --- | --- |
| Blind listen | 盲聽 | Nothing — no text at all | Rhythm, prosody, sitting with not understanding |
| Close listen | 精聽 | Line by line, text on demand, translation last | Decoding, breaking the stream into words |
| Shadow | 跟讀 | Text and translation, record and A/B against the original | Imitation, mouth mechanics |
| Check | 驗收 | Translation only — say the line from memory | Recall, and whether you are actually intelligible |

Lines you don't say clearly land in a review queue pooled across every lesson,
weakest-first.

## Run it

```bash
npm install && npm run dev
```

```bash
npm run check   # self-checks for the pure logic
npm run build   # typecheck + production build
```

Node 22.14+ (see `.nvmrc`).

## How it works, and what it doesn't do

Everything runs client-side. There is no backend, no API key, and no account.

**Starter lessons carry no audio files.** They're read aloud by the browser's own speech
synthesis. That is what lets the app ship in seven languages at a zero-byte asset budget
and lets you add an eighth by typing sentences into the import screen. The honest
trade-off: a synthesised voice is clean and evenly paced, so it trains decoding and
rhythm but *not* the mess of real connected speech — elision, false starts, accents.
That's what importing your own audio is for, and it's the main reason the import screen
exists rather than being an afterthought.

**Pronunciation scoring has no acoustic model.** It uses the Web Speech API as the
judge: the browser transcribes your attempt, and Needleman-Wunsch alignment against the
target sentence marks exactly which words didn't come through. So the number measures
**intelligibility, not accent** — whether a listener would have caught the word. Two
known biases worth keeping in mind:

- The recogniser's language model is charitable. It will sometimes "hear" a word you
  mangled because that word was the likeliest thing in context.
- It is unavailable in Firefox, and in Chrome it sends audio to a Google server for
  processing. Where it's missing, shadowing still works as record-and-compare and the UI
  says scoring is off rather than showing a fake number.

**Imported audio isn't persisted.** A `blob:` URL cannot survive a page reload, so on
reload the store demotes an imported lesson to speech synthesis and offers to re-attach
the file. The transcript — the valuable half — is kept.

## Importing your own content

Pick an audio or video file, then paste its subtitles. Three formats are accepted:

- **SRT** and **WebVTT**, including bilingual files that stack two languages in one cue
  (first line read as the target, the rest as the translation — how nearly every
  bilingual `.srt` in the wild is laid out).
- **Plain text**, one sentence per line, `target | translation` for a translation.

Untimed plain text imported alongside audio gets its timings spread across the file's
real duration, weighted by line length. Audio is optional; without it the built-in voice
reads the lines.

Note that Echoloop does **not** pull from YouTube or podcast apps the way 聽點點 does —
extracting YouTube audio is against their Terms of Service. Bring a file you already
have the right to use.

## Design notes

- **No router dependency.** Hash routing is ~30 lines and a static host needs it anyway
  for deep links to survive a refresh.
- **`useSyncExternalStore`, not context**, for both progress and the speech-synthesis
  voice list. The voice list genuinely needs it: it loads asynchronously and is empty on
  first paint, so reading it during render once and never revisiting showed a false "no
  voice installed for this language" warning on perfectly capable devices.
- **Playback speed lives in `StudyLoop`**, not in each stage. `play()` closes over it,
  so a per-stage copy would move the buttons while leaving the audio at the old rate.
- **Self-checks over a test framework** — plain `node --experimental-strip-types` assert
  scripts, matching the working style in `CLAUDE.md`. They cover the two pure modules:
  transcript parsing and score alignment.
- **Review is a worst-first queue, not spaced repetition.** SRT scheduling over a handful
  of sentences would be ceremony rather than help.

## Where this goes next

This is the browser-only version. The pieces that need a backend, roughly in order of
value:

1. **Transcription** — drop in an audio file with no subtitles and get them generated
   (Whisper). Removes the biggest friction in the import flow.
2. **Translation** — bilingual subtitles for monolingual sources.
3. **Sync across devices** — currently everything is in `localStorage` on one browser.
4. **Better scoring** — a real forced-alignment or phoneme model would measure accent
   rather than intelligibility, and could point at *which sound* was wrong.

Steps 1 and 2 both mean per-minute API cost and a proxy to keep keys out of the bundle
(the pattern in the sibling `cinescope` repo — a Cloudflare Worker holding the key as a
secret — applies directly). The `Lesson` type already carries everything a generated
lesson would need, so a pipeline slots in beside the import screen rather than replacing
anything.
