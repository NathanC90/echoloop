import assert from 'node:assert/strict'
import { parseHash } from './useRoute.ts'

// `parseHash` is an internal seam: `useRoute` needs `window`, so this is where routing
// can actually be pinned down. Navigation failing silently is the worst kind of bug.

assert.deepEqual(parseHash(''), { name: 'library' }, 'no hash lands on the library')
assert.deepEqual(parseHash('#'), { name: 'library' })
assert.deepEqual(parseHash('#/'), { name: 'library' })
assert.deepEqual(parseHash('#/import'), { name: 'import' })
assert.deepEqual(parseHash('#/review'), { name: 'review' })

// Anything unrecognised falls back rather than rendering a blank screen.
assert.deepEqual(parseHash('#/nonsense'), { name: 'library' })
assert.deepEqual(parseHash('#/lesson'), { name: 'library' }, 'a lesson route with no id is not a lesson')
assert.deepEqual(parseHash('#/lesson/'), { name: 'library' }, 'trailing slash, still no id')

assert.deepEqual(parseHash('#/lesson/en-cafe'), { name: 'lesson', id: 'en-cafe' })
assert.deepEqual(parseHash('#lesson/en-cafe'), { name: 'lesson', id: 'en-cafe' }, 'leading slash optional')

// Imported ids are generated, but a hand-edited or shared URL can carry anything.
assert.deepEqual(parseHash('#/lesson/import-abc123'), { name: 'lesson', id: 'import-abc123' })
assert.deepEqual(
  parseHash('#/lesson/' + encodeURIComponent('日本語 A1')),
  { name: 'lesson', id: '日本語 A1' },
  'percent-encoded ids are decoded',
)
// encodeURIComponent escapes '/', so a slash in an id survives the round trip; an
// unescaped one is rejoined rather than truncating the id at the first segment.
assert.deepEqual(parseHash('#/lesson/a/b'), { name: 'lesson', id: 'a/b' })

// Query strings are not part of the route.
assert.deepEqual(parseHash('#/review?from=lesson'), { name: 'review' })
assert.deepEqual(parseHash('#/lesson/en-cafe?stage=score'), { name: 'lesson', id: 'en-cafe' })

console.log('useRoute selfcheck: all assertions passed')
