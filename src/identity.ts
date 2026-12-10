// Which copy of the app this is. Release builds are com.audionook.app ("Audio Nook"); Debug builds
// are renamed to com.audionook.app.dev ("Audio Nook Dev") by scripts/build.sh, so a dev copy can
// run beside the installed one without sharing its single-instance lock, sign-in, settings or
// downloads: each of those is keyed by the bundle ID below.
import { NookSystem } from 'app-nookkit'

const RELEASE_ID = 'com.audionook.app'

function read(): string {
  try { return NookSystem.bundleIdentifier() || RELEASE_ID } catch { return RELEASE_ID }
}

export const BUNDLE_ID = read()
export const IS_DEV = BUNDLE_ID !== RELEASE_ID
