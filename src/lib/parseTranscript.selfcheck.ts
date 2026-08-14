import assert from 'node:assert/strict'
import { buildCues, parseTime } from './parseTranscript.ts'

// --- parseTime -------------------------------------------------------------
assert.equal(parseTime('00:00:01,500'), 1.5, 'srt comma decimals')
assert.equal(parseTime('00:01:02.250'), 62.25, 'vtt dot decimals')
assert.equal(parseTime('01:02.250'), 62.25, 'mm:ss form')
assert.equal(parseTime(' 00:00:03,000 '), 3, 'surrounding whitespace')
assert.equal(parseTime('00:00:05.000 line:0%'), 5, 'vtt cue settings ignored')

// --- SRT -------------------------------------------------------------------
const srt = `1
00:00:00,000 --> 00:00:02,000
Could I get a flat white?
可以給我一杯小白咖啡嗎？

2
00:00:02,000 --> 00:00:04,500
For here or to go?
內用還是外帶？`

const fromSrt = buildCues(srt)
assert.equal(fromSrt.length, 2, 'two srt blocks')
assert.equal(fromSrt[0].text, 'Could I get a flat white?')
assert.equal(fromSrt[0].translation, '可以給我一杯小白咖啡嗎？', 'second line is the translation')
assert.equal(fromSrt[1].start, 2)
assert.equal(fromSrt[1].end, 4.5)
assert.deepEqual(fromSrt.map((c) => c.id), [0, 1], 'ids are sequential from zero')

// A monolingual srt leaves translation empty rather than inventing one.
assert.equal(buildCues('1\n00:00:00,000 --> 00:00:01,000\nJust one line')[0].translation, '')

// Multi-line translations are joined, not dropped.
assert.equal(buildCues('1\n00:00:00,000 --> 00:00:01,000\nTarget\n譯文一\n譯文二')[0].translation, '譯文一 譯文二')

// --- WebVTT ----------------------------------------------------------------
const vtt = `WEBVTT

NOTE this header block must be skipped

intro
00:00:01.000 --> 00:00:03.000
Welcome back.
歡迎回來。`

const fromVtt = buildCues(vtt)
assert.equal(fromVtt.length, 1, 'WEBVTT and NOTE blocks are not cues')
assert.equal(fromVtt[0].text, 'Welcome back.', 'cue id line is not mistaken for text')
assert.equal(fromVtt[0].start, 1)

// --- plain text ------------------------------------------------------------
const plain = buildCues(`Where is the station? | 車站在哪裡？

It is next to the bank. | 在銀行旁邊。`)
assert.equal(plain.length, 2, 'blank lines are skipped')
assert.equal(plain[0].text, 'Where is the station?', 'pipe delimiter is trimmed off')
assert.equal(plain[0].translation, '車站在哪裡？')
assert.equal(plain[1].start, 3, 'placeholder timings advance 3s a line when no duration is known')

assert.equal(buildCues('a | b | c')[0].translation, 'b | c', 'a pipe inside the translation survives')
assert.equal(buildCues('Just a sentence.')[0].translation, '', 'untranslated plain text is still usable')

// --- edge cases ------------------------------------------------------------
assert.deepEqual(buildCues(''), [], 'empty input')
assert.deepEqual(buildCues('   \n  \n'), [], 'whitespace only')
assert.equal(buildCues('﻿1\n00:00:00,000 --> 00:00:01,000\nBOM').length, 1, 'BOM stripped')
assert.equal(buildCues('1\r\n00:00:00,000 --> 00:00:01,000\r\nCRLF').length, 1, 'CRLF input')
// A timestamp line with no body below it is not a cue.
assert.deepEqual(buildCues('1\n00:00:00,000 --> 00:00:01,000'), [])
assert.deepEqual(buildCues('', 120), [], 'a duration does not conjure cues from nothing')

// --- timings against a real audio duration ---------------------------------
const spread = buildCues('short\na much longer line here', 10)
assert.equal(spread[0].start, 0, 'first cue starts at zero')
assert.equal(Math.round(spread[spread.length - 1].end), 10, 'last cue ends at the duration')
assert.ok(spread[1].end - spread[1].start > spread[0].end - spread[0].start, 'longer line gets more time')
assert.ok(Math.abs(spread[0].end - spread[1].start) < 1e-9, 'no gap between cues')

// A duration must never override timings the transcript actually stated.
const timedWithDuration = buildCues(srt, 600)
assert.equal(timedWithDuration[1].end, 4.5, 'real SRT timings are trusted over the audio duration')

// A zero or missing duration falls back to placeholder spacing rather than dividing by it.
assert.equal(buildCues('one\ntwo', 0)[1].start, 3, 'zero duration is ignored, not used as a divisor')

console.log('parseTranscript selfcheck: all assertions passed')
