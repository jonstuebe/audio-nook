// Where the data layer meets the host: the Keychain store, MMKV, and NookAudio's file calls.
import { NookAudio } from 'app-nookaudio'
import { MMKV } from 'nitro-mmkv'
import { createAbs } from './data/abs'
import { store } from './data/store'
import type { Files, Storage } from './data/types'

const kv = new MMKV({ id: 'audio-nook' })

const files: Files = {
  get root() { return NookAudio.dataDirectory() },
  download: (job, url, headers, to) => NookAudio.download(job, url, Object.keys(headers), Object.values(headers), to),
  cancel: (job) => NookAudio.cancelDownload(job),
  remove: (path) => NookAudio.removePath(path),
}

export const storage: Storage = { kv: { getString: (k) => kv.getString(k), set: (k, v) => kv.set(k, v) }, files }
export const abs = createAbs(store, storage)

/** View settings that outlive a relaunch (sort, layout, volume, speed…), as Exact's `persist` state. */
export const prefs = {
  get<T>(key: string, fallback: T): T {
    const raw = kv.getString(`pref.${key}`)
    if (raw === undefined) return fallback
    try { return JSON.parse(raw) as T } catch { return fallback }
  },
  set(key: string, value: unknown) { kv.set(`pref.${key}`, JSON.stringify(value)) },
}
