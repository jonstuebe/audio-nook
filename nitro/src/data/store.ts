// The sign-in, kept in the Keychain (nitro-keychain), with a synchronous face.
//
// The Exact app's `Store` answered `get` synchronously from the Keychain. nitro-keychain is
// promise-based, so every secret lives in one Keychain item (a JSON object under the service
// below), read once at launch by `loadStore()` and written back after each change. Between those
// the in-memory copy is the truth, which keeps app.ts's logic (refresh, sign-out) unchanged.
import Keychain from 'nitro-keychain'

import type { Store } from './types'

const SERVICE = 'com.example.audionook.signin'

let values: Record<string, string> = {}
let writing: Promise<unknown> = Promise.resolve()

function persist() {
  const snapshot = JSON.stringify(values)
  // One write at a time, in order, so the last change always lands last.
  writing = writing.then(
    () => Keychain.setGenericPassword('audio-nook', snapshot, { service: SERVICE }),
    () => Keychain.setGenericPassword('audio-nook', snapshot, { service: SERVICE }),
  ).catch((e) => console.warn('[store] could not save the sign-in to the Keychain', e))
}

export const store: Store = {
  get: (key) => values[key],
  set(key, value) {
    if (values[key] === value) return
    values = { ...values, [key]: value }
    persist()
  },
  forget(key) {
    if (!(key in values)) return
    const { [key]: _, ...rest } = values
    values = rest
    persist()
  },
}

/** Reads the saved sign-in from the Keychain once, before the first screen asks for it. */
export async function loadStore(): Promise<void> {
  try {
    const saved = await Keychain.getGenericPassword({ service: SERVICE })
    if (saved && saved.password) values = JSON.parse(saved.password) as Record<string, string>
  } catch (e) {
    console.warn('[store] could not read the sign-in from the Keychain', e)
  }
}

