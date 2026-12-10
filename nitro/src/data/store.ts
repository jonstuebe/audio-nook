// The sign-in, kept in the login keychain through NookAudio's keychain calls.
//
// Every secret lives in one generic password (a JSON object under the service below), read once
// at launch by `loadStore()` and written back after each change, so `get` stays synchronous as
// app.ts's logic (refresh, sign-out) expects. nitro-keychain was tried first: it asks for the
// data-protection keychain, which needs a team-signed entitlement a local build can't have.
import { NookAudio } from 'app-nookaudio'

import { BUNDLE_ID } from '../identity'
import type { Store } from './types'

const SERVICE = `${BUNDLE_ID}.signin`
const ACCOUNT = 'audio-nook'

let values: Record<string, string> = {}

function persist() {
  try {
    if (Object.keys(values).length) NookAudio.keychainSet(SERVICE, ACCOUNT, JSON.stringify(values))
    else NookAudio.keychainDelete(SERVICE, ACCOUNT)
  } catch (e) {
    console.warn('[store] could not save the sign-in to the Keychain', e)
  }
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
    const saved = NookAudio.keychainGet(SERVICE, ACCOUNT)
    if (saved) values = JSON.parse(saved) as Record<string, string>
  } catch (e) {
    console.warn('[store] could not read the sign-in from the Keychain', e)
  }
}
