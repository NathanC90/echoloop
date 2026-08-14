import { useSyncExternalStore } from 'react'

/**
 * Hash routing in a dozen lines. A dependency is not worth it here: the app has four
 * screens, and a static host needs hash URLs anyway so a deep link survives a refresh
 * without server-side rewrites.
 *
 *   #/            library
 *   #/lesson/:id  study loop
 *   #/import      bring your own audio
 *   #/review      weak sentences across every lesson
 */
export type Route =
  | { name: 'library' }
  | { name: 'lesson'; id: string }
  | { name: 'import' }
  | { name: 'review' }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').split('?')[0]
  const [head, ...rest] = path.split('/')
  if (head === 'lesson' && rest[0]) return { name: 'lesson', id: decodeURIComponent(rest.join('/')) }
  if (head === 'import') return { name: 'import' }
  if (head === 'review') return { name: 'review' }
  return { name: 'library' }
}

function subscribe(fn: () => void) {
  window.addEventListener('hashchange', fn)
  return () => window.removeEventListener('hashchange', fn)
}

const snapshot = () => window.location.hash

export function useRoute(): Route {
  return parseHash(useSyncExternalStore(subscribe, snapshot, () => ''))
}

export function navigate(to: string) {
  window.location.hash = to
}
