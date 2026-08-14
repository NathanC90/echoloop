# Echoloop

A listening and shadowing trainer. A learner takes a piece of foreign-language audio
through four fixed stages, ending with a spoken attempt that gets measured.

## Language

### Material

**Lesson**:
A piece of audio paired with its transcript, studied as one unit.
_Avoid_: track, episode, exercise, course

**Cue**:
One line of a transcript — a span of time, the target-language text, and its
translation. The unit everything else counts in: progress, scores, navigation.
_Avoid_: subtitle, line, sentence, segment

**Source**:
Where a Lesson's sound comes from — a real audio file, the device's own speech
synthesis, or an embedded YouTube video. A Lesson always has exactly one. Each is an
adapter behind the same Player interface, which is why adding YouTube changed no
existing playback code.
_Avoid_: media, track, provider

**Target language**:
The language being learned, and the language a Cue's `text` is written in.
_Avoid_: foreign language, L2

**Translation language**:
The language a Cue's `translation` is written in — the one the learner already knows.
A Lesson names both, so the interface language can change without touching content.
_Avoid_: native language, L1, UI language

### Practice

**Stage**:
One of the four fixed steps every Lesson is taken through: **blind**, **close**,
**shadow**, **check**. Ordered, and the learner's position in them is saved.
_Avoid_: step, phase, level, mode

**Blind**:
The stage with no text on screen at all. Trains rhythm before meaning.
_Avoid_: preview, first listen

**Close**:
The stage where Cues are worked one at a time, text and translation revealed on
demand. Trains decoding.
_Avoid_: study, detail, intensive

**Shadow**:
The stage where the learner speaks along with a Cue and compares their recording
against the original. Not scored.
_Avoid_: repeat, imitate, practice

**Check**:
The final stage: say the Cue from the translation alone and be scored on it.
_Avoid_: test, quiz, exam, assessment

**Attempt**:
One recording of a learner speaking, plus whatever the recogniser heard in it. Produced
by Shadow and by Check; only Check scores it.
_Avoid_: recording, take, submission

**Score**:
How much of a Cue survived being said aloud, 0–100, with the specific tokens that did
not come through. Measures **intelligibility, not accent** — see below.
_Avoid_: accuracy, rating, grade, pronunciation score

**Best score**:
The highest Score a learner has ever reached on a Cue. Progress ratchets forward; a
bad take never lowers it.
_Avoid_: latest score, current score

**Review queue**:
Every Cue whose Best score is still below the passing mark, pooled across all Lessons,
weakest first. Not scheduled — there is no spacing algorithm.
_Avoid_: SRS, deck, flashcards, revision list

### Deliberate non-terms

**Intelligibility, not accent**:
What a Score measures. The speech recogniser transcribes the attempt and the transcript
is aligned against the Cue, so a Score answers "would a listener have caught this word",
not "did this sound native". Say so plainly rather than implying the app judges accent.

**Import**:
A Lesson the learner created from their own file or pasted transcript. Lives in the
browser, never on a server.
_Avoid_: upload, sync (nothing is sent anywhere)
