import assert from 'node:assert/strict'
import { scoreAttempt, tokenize, band, joinsWithSpaces } from './score.ts'

// --- tokenize --------------------------------------------------------------
assert.deepEqual(tokenize('Hello, world!', 'en-US'), ['hello', 'world'], 'punctuation and case dropped')
assert.deepEqual(tokenize("Don't stop", 'en-US'), ['don', 't', 'stop'], 'apostrophes split')
assert.deepEqual(tokenize('  spaced   out  ', 'en-US'), ['spaced', 'out'], 'runs of whitespace collapse')
assert.deepEqual(tokenize('', 'en-US'), [], 'empty string')
assert.deepEqual(tokenize('!?.', 'en-US'), [], 'punctuation only')

// Space-free scripts are compared character by character, so a partially correct
// sentence still scores partial credit instead of zero.
assert.deepEqual(tokenize('你好嗎？', 'zh-TW'), ['你', '好', '嗎'], 'chinese splits per character')
assert.deepEqual(tokenize('こん にちは', 'ja-JP'), ['こ', 'ん', 'に', 'ち', 'は'], 'japanese ignores spacing')
// Korean has spaces and is word-segmented, so it must NOT take the per-character path.
assert.deepEqual(tokenize('안녕 하세요', 'ko-KR'), ['안녕', '하세요'], 'korean stays word-based')

// --- exact and empty -------------------------------------------------------
const perfect = scoreAttempt('The train leaves at noon.', 'the train leaves at noon', 'en-US')
assert.equal(perfect.percent, 100, 'exact match scores 100')
assert.ok(perfect.tokens.every((t) => t.hit), 'every token marked hit')
assert.deepEqual(perfect.extras, [], 'no extras on an exact match')

const silence = scoreAttempt('The train leaves at noon.', '', 'en-US')
assert.equal(silence.percent, 0, 'saying nothing scores zero')
assert.equal(silence.tokens.length, 5, 'tokens still returned so the UI can render the sentence')
assert.ok(silence.tokens.every((t) => !t.hit), 'nothing marked hit')

assert.equal(scoreAttempt('', 'anything', 'en-US').percent, 0, 'empty target scores zero, does not divide by zero')

// --- partial credit --------------------------------------------------------
const dropped = scoreAttempt('the train leaves at noon', 'the train leaves noon', 'en-US')
assert.equal(dropped.percent, 80, '4 of 5 words heard')
assert.equal(dropped.tokens[3].hit, false, 'the dropped word is the one flagged')
assert.equal(dropped.tokens[3].token, 'at')
assert.ok(dropped.tokens[4].hit, 'the word after the gap still aligns')

// Alignment must survive a substitution without knocking the rest out of phase.
const swapped = scoreAttempt('i want a coffee', 'i want the coffee', 'en-US')
assert.equal(swapped.tokens[2].hit, false, 'substituted word missed')
assert.ok(swapped.tokens[3].hit, 'trailing word still aligns after a substitution')
assert.equal(swapped.percent, 75, '3 of 4, and the swap is charged once, not twice')
// A swap is a single edit, so it is not also counted as an extra. Only true
// insertions - words with no counterpart in the script - land in `extras`.
assert.deepEqual(swapped.extras, [], 'substitution is one edit, not a miss plus an extra')

// Extra words cost half a token each.
const rambling = scoreAttempt('good morning', 'good morning um yes', 'en-US')
assert.equal(rambling.percent, 50, '2 hits - 2 extras x 0.5, over 2 expected')
assert.deepEqual(rambling.extras, ['um', 'yes'])

// Penalties can never push a score below zero.
assert.equal(scoreAttempt('hi', 'a b c d e f g h', 'en-US').percent, 0, 'score floors at zero')

// --- word order ------------------------------------------------------------
const reordered = scoreAttempt('red blue green', 'green blue red', 'en-US')
assert.ok(reordered.percent < 100, 'wrong order is not a perfect score')
assert.ok(reordered.percent > 0, 'but shared words still earn credit')

// --- CJK end to end --------------------------------------------------------
const zh = scoreAttempt('我想要一杯咖啡', '我想要一杯茶', 'zh-TW')
assert.ok(zh.percent > 60 && zh.percent < 100, 'one wrong character is partial credit, not all-or-nothing')

// --- display joining -------------------------------------------------------
// Rejoining per-character tokens with spaces would render 我 想 要 一 杯 咖 啡.
assert.equal(joinsWithSpaces('en-US'), true)
assert.equal(joinsWithSpaces('ko-KR'), true, 'korean is word-segmented and keeps its spaces')
assert.equal(joinsWithSpaces('zh-TW'), false)
assert.equal(joinsWithSpaces('ja-JP'), false)
assert.equal(joinsWithSpaces('th-TH'), false)

// --- bands -----------------------------------------------------------------
assert.equal(band(100), 'strong')
assert.equal(band(85), 'strong', 'band boundaries are inclusive at the bottom')
assert.equal(band(84), 'fair')
assert.equal(band(60), 'fair')
assert.equal(band(59), 'weak')
assert.equal(band(0), 'weak')

console.log('score selfcheck: all assertions passed')
