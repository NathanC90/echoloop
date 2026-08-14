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

Keyboard: **Space** play/stop, **←→** change line, **T** show text, **R** record.
File-backed lessons get a scrub bar; seeking while stopped resumes from that line.

## Run it

```bash
npm install && npm run dev
```

```bash
npm run check   # self-checks for the pure logic
npm run build   # typecheck + production build
```

```bash
npm run audio   # re-render the starter lessons (macOS only; output is committed)
```

`npm run audio` renders each lesson with `say` and `afconvert`, choosing the voice with
the app's own ranking so an installed **Enhanced** variant is picked up automatically.
Timings are *measured*, not estimated: each line is rendered alone so its exact sample
count is known, then lines are concatenated with a fixed 0.6 s gap, so cue boundaries
cannot drift. Downloading the Enhanced macOS voices before running bakes that quality in
for every visitor, even though only the person running it downloaded anything.

Node 22.14+ (see `.nvmrc`).

## How it works, and what it doesn't do

Everything runs client-side. There is no backend, no API key, and no account.

**Starter lessons ship as rendered audio** (`public/audio/*.m4a`, ~1.1 MB for eight
lessons), built by `npm run audio`. Everyone therefore hears the same thing, which
browser speech synthesis cannot guarantee. Lessons are still *authored* as plain text;
audio is attached at load, and any lesson without a rendered file falls back to the
device's voice — which is what still lets you add a language by typing sentences.

The honest trade-off remains: a synthesised voice is clean and evenly paced, so it
trains decoding and rhythm but *not* the mess of real connected speech — elision, false
starts, accents. That's what importing your own audio is for, and it's the main reason
the import screen exists rather than being an afterthought.

**Voice quality varies by device, and the app is opinionated about it.** Browsers hand
back their voice list alphabetically and with almost no quality metadata — on a real
macOS machine, 1 of 180 voices carried `default`, none were network voices, none were
named "Enhanced". Picking the first match therefore gets you *Albert*, a 1990s novelty
voice, for English. `voices.ts` ranks instead: Apple ships one cast of character voices
(Eddy, Flo, Grandma, Grandpa, Reed, Rocko, Sandy, Shelley) across every language beside
exactly one narrator, so demoting the cast resolves 20+ languages with no per-language
table. You can override the choice per language, with a preview, and the list doubles as
an accent menu — English offers Samantha, Daniel, Karen, Moira, Rishi and Tessa.

Even so, **client-side speech synthesis cannot be made consistent across devices.** The
only real fix is shipping audio files, which is why that's on the list below.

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

**YouTube lessons drive an embed, they do not download anything.** Paste a link on the
import screen and the four stages work over the video through YouTube's official IFrame
Player API — seek, play, rate and position are driven programmatically. No audio is
extracted, so the creator keeps the view and nothing breaches YouTube's terms. The costs
are honest ones: these lessons need a connection, the player must be genuinely on screen
(it is blurred rather than hidden during blind listen, so burned-in subtitles cannot spoil
the stage), and YouTube only accepts playback rates from a fixed menu, so 0.6× and 0.8×
snap to 0.5× and 0.75×. Bring your own transcript; timed SRT/VTT gives exact line
boundaries, plain text can only be estimated.

**Imported audio is kept in IndexedDB.** A `blob:` URL cannot survive a reload, so the
file itself is stored and re-attached on startup — localStorage is the wrong home for
it, both because Blobs don't belong in it and because a podcast blows past a 5 MB quota.
Storage failures are survivable: an import whose file is missing falls back to the
device's voice and offers to re-attach by hand, which is also what happens to lessons
imported before this existed.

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

Modules here are meant to be **deep**: a lot of behaviour behind a small interface,
where "interface" means everything a caller has to know — not just the type signature
but the ordering constraints, error modes and invariants too. Domain vocabulary lives in
[CONTEXT.md](./CONTEXT.md).

- **`buildCues(transcript, duration?)` is the whole transcript module.** It detects SRT
  vs VTT vs plain text, and decides for itself whether the audio duration is needed —
  a real SRT keeps its own timings, plain text gets spread across the file. Callers used
  to have to sequence four calls in the right order to get this right.
- **`startAttempt(lang)` hides the entire microphone story** — `getUserMedia`,
  `MediaRecorder`, `SpeechRecognition`, awaiting both, and releasing the mic. One call,
  one `stop()`, one result.
- **`createPlayer(lesson)` is a real seam, because it has two adapters**: a file-backed
  player and a speech-synthesis one. Everything above it is written once against the
  same small interface, unaware of which is in play.
- **`useVoiceStatus(lang)` returns `ready | missing | unknown`.** This was three exports
  the caller had to combine in the right order, and that unwritten ordering requirement
  is exactly what produced a false "no voice installed" warning on a machine with 180
  voices installed. `unknown` exists so the UI can stay quiet while it doesn't yet know.
- **No router dependency.** Hash routing is ~30 lines and a static host needs it anyway
  for deep links to survive a refresh.
- **`useSyncExternalStore`, not context**, for progress and for the voice list.
- **Playback speed lives in `StudyLoop`**, not in each stage. `play()` closes over it,
  so a per-stage copy would move the buttons while leaving the audio at the old rate.
- **Self-checks over a test framework** — plain `node --experimental-strip-types` assert
  scripts, matching the working style in `CLAUDE.md`. They test *through* each module's
  interface. `parseTime`, `tokenize` and `parseHash` are exported as internal seams: no
  production code calls them, but they are where these modules go quietly wrong.
- **Review is a worst-first queue, not spaced repetition.** Scheduling over a handful of
  sentences would be ceremony rather than help.

`store.ts` is the one broad interface left, at eleven exports. That's deliberate: each
is a distinct command or query with real behaviour behind it (persistence, the
best-score ratchet, demoting reloaded imports). Collapsing them into a single
`dispatch(action)` would make the interface *larger*, since the action union and its
semantics would become things every caller has to learn.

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
