import assert from 'node:assert/strict'
import { parseVideoId, nearestRate } from './youtube.ts'

// --- the shapes people actually paste ---------------------------------------
const ID = 'dQw4w9WgXcQ'
assert.equal(parseVideoId(`https://www.youtube.com/watch?v=${ID}`), ID, 'standard watch url')
assert.equal(parseVideoId(`https://youtube.com/watch?v=${ID}`), ID, 'no www')
assert.equal(parseVideoId(`http://www.youtube.com/watch?v=${ID}`), ID, 'http')
assert.equal(parseVideoId(`https://m.youtube.com/watch?v=${ID}`), ID, 'mobile host')
assert.equal(parseVideoId(`https://music.youtube.com/watch?v=${ID}`), ID, 'youtube music')
assert.equal(parseVideoId(`https://youtu.be/${ID}`), ID, 'short link')
assert.equal(parseVideoId(`https://www.youtube.com/embed/${ID}`), ID, 'embed url')
assert.equal(parseVideoId(`https://www.youtube.com/shorts/${ID}`), ID, 'shorts')
assert.equal(parseVideoId(`https://www.youtube.com/live/${ID}`), ID, 'live url')
assert.equal(parseVideoId(`www.youtube.com/watch?v=${ID}`), ID, 'no protocol')
assert.equal(parseVideoId(`  https://youtu.be/${ID}  `), ID, 'surrounding whitespace')

// A bare id is accepted: people copy it out of a url as often as they copy the url.
assert.equal(parseVideoId(ID), ID, 'bare video id')

// --- the noise that rides along ---------------------------------------------
// Sharing from the app appends tracking and start-time parameters; none of it is ours.
assert.equal(parseVideoId(`https://youtu.be/${ID}?t=42`), ID, 'start time on a short link')
assert.equal(parseVideoId(`https://youtu.be/${ID}?si=AbC_123-xyz`), ID, 'share tracking param')
assert.equal(parseVideoId(`https://www.youtube.com/watch?v=${ID}&t=1m30s`), ID, 'timestamp')
assert.equal(parseVideoId(`https://www.youtube.com/watch?v=${ID}&list=PLabc&index=3`), ID, 'playlist context')
assert.equal(parseVideoId(`https://www.youtube.com/watch?app=desktop&v=${ID}`), ID, 'v is not the first param')
assert.equal(parseVideoId(`https://www.youtube.com/shorts/${ID}?feature=share`), ID, 'shorts with a param')
assert.equal(parseVideoId(`https://www.youtube.com/embed/${ID}?start=10&rel=0`), ID, 'embed with params')

// --- ids that look unusual but are valid ------------------------------------
// Ids are 11 chars of [A-Za-z0-9_-]; hyphens and underscores are common and a leading
// hyphen must not be mistaken for anything else.
assert.equal(parseVideoId('https://youtu.be/-wtIMTCHWuI'), '-wtIMTCHWuI', 'leading hyphen')
assert.equal(parseVideoId('https://youtu.be/_A-b1_c2-D3'), '_A-b1_c2-D3', 'underscores and hyphens')

// --- what must be rejected ---------------------------------------------------
assert.equal(parseVideoId(''), null, 'empty')
assert.equal(parseVideoId('   '), null, 'whitespace only')
assert.equal(parseVideoId('not a url at all'), null, 'free text')
assert.equal(parseVideoId('https://vimeo.com/123456789'), null, 'another video host')
assert.equal(parseVideoId('https://example.com/watch?v=dQw4w9WgXcQ'), null, 'v param on a foreign host')
assert.equal(parseVideoId(`https://youtu.be/${ID}extra`), null, 'id longer than 11 chars')
assert.equal(parseVideoId('https://youtu.be/tooshort'), null, 'id shorter than 11 chars')
assert.equal(parseVideoId('https://www.youtube.com/watch?v=has spaces'), null, 'illegal characters')
assert.equal(parseVideoId('https://www.youtube.com/'), null, 'no video in the url')
assert.equal(parseVideoId('https://www.youtube.com/@someChannel'), null, 'a channel is not a video')
// A playlist link with no `v` names a list, not a video.
assert.equal(parseVideoId('https://www.youtube.com/playlist?list=PLabcdefghij'), null, 'playlist only')

// --- playback rates ----------------------------------------------------------
// YouTube only accepts rates from a fixed menu, so the app's 0.6x and 0.8x have to be
// snapped or they are silently ignored and the learner hears full speed.
const AVAILABLE = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
assert.equal(nearestRate(0.6, AVAILABLE), 0.5, '0.6 snaps down to 0.5')
assert.equal(nearestRate(0.8, AVAILABLE), 0.75, '0.8 snaps to 0.75')
assert.equal(nearestRate(1, AVAILABLE), 1, 'full speed is exact')
assert.equal(nearestRate(0.7, AVAILABLE), 0.75, 'ties go to the closer of the two')
assert.equal(nearestRate(3, AVAILABLE), 2, 'clamped to the fastest offered')
assert.equal(nearestRate(0.1, AVAILABLE), 0.25, 'clamped to the slowest offered')
// An empty menu means the player has not reported yet; pass the rate through untouched.
assert.equal(nearestRate(0.6, []), 0.6, 'no menu yet, no snapping')

console.log('youtube selfcheck: all assertions passed')
