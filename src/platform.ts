// Where the data layer meets the host: the Keychain store, MMKV, NookAudio's file calls, and
// nitro-ui-desktop's system paths.
import { NookAudio } from 'app-nookaudio'
import { DesktopApp } from 'nitro-ui-desktop'
import { MMKV } from 'nitro-mmkv'
import { createAbs } from './data/abs'
import { store } from './data/store'
import { BUNDLE_ID } from './identity'
import type { Files, Storage } from './data/types'

// Settings, the download index and the progress queue, in a store named for this copy's bundle ID.
const kv = new MMKV({ id: BUNDLE_ID })

/** ~/Library/Application Support/<bundle id>/downloads, the folder NookAudio used before. */
const DOWNLOADS_ROOT = `${DesktopApp.getPath('appData')}/${BUNDLE_ID}/downloads`

/** The folder that holds a downloaded book's files (for Show in Finder). */
export const downloadFolder = (id: string) => `${DOWNLOADS_ROOT}/${encodeURIComponent(id)}`

const files: Files = {
  root: DOWNLOADS_ROOT,
  download: (job, url, headers, to, resumeFrom) => NookAudio.download(job, url, Object.keys(headers), Object.values(headers), to, resumeFrom),
  cancel: (job) => NookAudio.cancelDownload(job),
  pause: (job, resumeTo) => NookAudio.pauseDownload(job, resumeTo),
  progress: (job) => NookAudio.downloadProgress(job),
  remove: (path) => NookAudio.removePath(path),
  quitFile: `${DesktopApp.getPath('appData')}/${BUNDLE_ID}/progress-at-quit.json`,
  takeText: (path) => NookAudio.takeText(path),
}

export const storage: Storage = { kv: { getString: (k) => kv.getString(k), set: (k, v) => kv.set(k, v) }, files }
export const abs = createAbs(store, storage)

/** View settings that outlive a relaunch (sort, layout, volume, speed…). */
export const prefs = {
  get<T>(key: string, fallback: T): T {
    const raw = kv.getString(`pref.${key}`)
    if (raw === undefined) return fallback
    try { return JSON.parse(raw) as T } catch { return fallback }
  },
  set(key: string, value: unknown) { kv.set(`pref.${key}`, JSON.stringify(value)) },
}
