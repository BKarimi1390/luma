// IndexedDB persistence for Luma's local library.
// Stores: audio blobs, cover-art blobs, directory handles, track + folder
// metadata and .lrc sidecars. Zero-dependency promise wrapper.

const DB_NAME = 'luma-audio'
const DB_VERSION = 3

export const STORE_FILES = 'files'
export const STORE_ART = 'art'
export const STORE_HANDLES = 'handles'
export const STORE_TRACKS = 'tracks'
export const STORE_FOLDERS = 'folders'
export const STORE_MISC = 'misc'
export const STORE_HISTORY = 'history'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'))
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = (event) => {
        const d = req.result
        const tx = req.transaction!
        if (!d.objectStoreNames.contains(STORE_FILES)) d.createObjectStore(STORE_FILES)
        if (!d.objectStoreNames.contains(STORE_ART)) d.createObjectStore(STORE_ART)
        if (!d.objectStoreNames.contains(STORE_HANDLES)) d.createObjectStore(STORE_HANDLES)
        if (!d.objectStoreNames.contains(STORE_TRACKS)) {
          d.createObjectStore(STORE_TRACKS, { keyPath: 'id' })
        }
        if (!d.objectStoreNames.contains(STORE_FOLDERS)) {
          d.createObjectStore(STORE_FOLDERS, { keyPath: 'id' })
        }
        if (!d.objectStoreNames.contains(STORE_MISC)) d.createObjectStore(STORE_MISC)
        // v3: indexes for faster library queries + a play-history log.
        // Upgrades are strictly additive — user data survives (§43).
        if (!d.objectStoreNames.contains(STORE_HISTORY)) {
          d.createObjectStore(STORE_HISTORY, { autoIncrement: true })
        }
        const tracks = tx.objectStore(STORE_TRACKS)
        if (!tracks.indexNames.contains('byFolder')) tracks.createIndex('byFolder', 'folderId')
        if (!tracks.indexNames.contains('byAlbum')) tracks.createIndex('byAlbum', 'albumKey')
        if (!tracks.indexNames.contains('byArtist')) tracks.createIndex('byArtist', 'artist')
        void event
      }
      req.onsuccess = () => {
        const db = req.result
        // keep the connection open for the whole session; reset the cache if
        // the browser closes it on us (e.g. version change / eviction)
        db.onclose = () => {
          dbPromise = null
        }
        db.onversionchange = () => {
          try {
            db.close()
          } catch {
            /* ignore */
          }
          dbPromise = null
        }
        resolve(db)
      }
      req.onerror = () => {
        // A failed open must NOT stay cached — otherwise every later call
        // rejects until a full page reload (audit finding #1).
        dbPromise = null
        reject(req.error)
      }
      req.onblocked = () => {
        dbPromise = null
        reject(new Error('IndexedDB blocked'))
      }
    })
  }
  return dbPromise
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
  retry = true
): Promise<T> {
  const db = await openDb()
  return new Promise<T>((resolve, reject) => {
    let req: IDBRequest<T>
    try {
      const tx = db.transaction(storeName, mode)
      req = fn(tx.objectStore(storeName))
      tx.oncomplete = () => resolve(req.result)
      tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'))
    } catch (e) {
      // stale/closed connection — retry once with a fresh one
      dbPromise = null
      if (retry) {
        withStore(storeName, mode, fn, false).then(resolve, reject)
        return
      }
      reject(e instanceof Error ? e : new Error(String(e)))
      return
    }
    req.onerror = () => reject(req.error)
  })
}

/** Generic put/get/delete helpers (values may be any structured-cloneable). */

export function idbPut<T>(store: string, key: IDBValidKey, value: T): Promise<void> {
  return withStore<void>(store, 'readwrite', (s) => s.put(value as unknown as never, key) as unknown as IDBRequest<void>)
}

export function idbPutRecord<T extends { id: string | number }>(store: string, value: T): Promise<void> {
  return withStore<void>(store, 'readwrite', (s) => s.put(value as unknown as never) as unknown as IDBRequest<void>)
}

export async function idbGet<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  return withStore<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>)
}

export async function idbDelete(store: string, key: IDBValidKey): Promise<void> {
  return withStore<void>(store, 'readwrite', (s) => s.delete(key) as unknown as IDBRequest<void>)
}

export function idbGetAll<T>(store: string): Promise<T[]> {
  return withStore<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>)
}

export function idbGetAllKeys(store: string): Promise<IDBValidKey[]> {
  return withStore<IDBValidKey[]>(store, 'readonly', (s) => s.getAllKeys())
}

export function idbClear(store: string): Promise<void> {
  return withStore<void>(store, 'readwrite', (s) => s.clear() as unknown as IDBRequest<void>)
}

/** Append a value to an auto-increment store (play history log). */
export function idbAdd<T>(store: string, value: T): Promise<void> {
  return withStore<void>(store, 'readwrite', (s) => s.add(value as unknown as never) as unknown as IDBRequest<void>)
}

/** Fetch records via an index (e.g. all tracks of one folder). */
export async function idbGetAllByIndex<T>(
  store: string,
  indexName: string,
  key: IDBValidKey,
  retry = true
): Promise<T[]> {
  const db = await openDb()
  return new Promise<T[]>((resolve, reject) => {
    let req: IDBRequest<T[]>
    try {
      const tx = db.transaction(store, 'readonly')
      req = tx.objectStore(store).index(indexName).getAll(key) as IDBRequest<T[]>
    } catch (e) {
      // stale/closed connection — same recovery path as withStore
      dbPromise = null
      if (retry) {
        idbGetAllByIndex<T>(store, indexName, key, false).then(resolve, reject)
        return
      }
      reject(e instanceof Error ? e : new Error(String(e)))
      return
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      dbPromise = null
      reject(req.error)
    }
  })
}

// ------- convenience typed helpers -------

export async function filePut(key: string, file: Blob): Promise<void> {
  return idbPut(STORE_FILES, key, file)
}
export async function fileGet(key: string): Promise<Blob | undefined> {
  return idbGet<Blob>(STORE_FILES, key)
}
export async function fileDelete(key: string): Promise<void> {
  return idbDelete(STORE_FILES, key)
}
