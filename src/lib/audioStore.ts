/**
 * Keeps imported audio across reloads.
 *
 * The transcript lives in localStorage, but audio cannot: a `blob:` URL dies with the
 * tab and the files are far too big for a 5 MB quota. IndexedDB stores Blobs directly
 * and has room for them, so an imported lesson survives a refresh instead of quietly
 * dropping back to the device's synthetic voice.
 *
 * Every call fails soft. Private browsing, a denied quota and a corrupt database all
 * end the same way — no audio — and that is already a state the app handles, because a
 * lesson with no file simply reads itself aloud.
 */

const DB_NAME = 'echoloop'
const STORE = 'audio'

let handle: Promise<IDBDatabase> | undefined

function openDb(): Promise<IDBDatabase> {
  handle ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return handle
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
): Promise<T | undefined> {
  if (typeof indexedDB === 'undefined') return undefined
  try {
    const db = await openDb()
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode)
      const request = run(transaction.objectStore(STORE))
      request.onsuccess = () => resolve(request.result as T)
      request.onerror = () => reject(request.error)
    })
  } catch {
    handle = undefined // a failed open should not poison every later call
    return undefined
  }
}

export function saveAudio(id: string, blob: Blob): Promise<unknown> {
  return withStore('readwrite', (store) => store.put(blob, id))
}

export function loadAudio(id: string): Promise<Blob | undefined> {
  return withStore<Blob>('readonly', (store) => store.get(id))
}

export function dropAudio(id: string): Promise<unknown> {
  return withStore('readwrite', (store) => store.delete(id))
}
