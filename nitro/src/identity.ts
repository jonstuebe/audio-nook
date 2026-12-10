// Which copy of the app this is. Release builds are com.example.audionook; Debug builds are
// renamed to com.example.audionook.dev ("Audio Nook Dev") by scripts/build.sh, so a dev copy can
// run beside the installed one without sharing its single-instance lock, sign-in, settings or
// downloads: each of those is keyed by the bundle ID below.
import { NookSystem } from 'app-nookkit'

const RELEASE_ID = 'com.example.audionook'

function read(): string {
  try { return NookSystem.bundleIdentifier() || RELEASE_ID } catch { return RELEASE_ID }
}

export const BUNDLE_ID = read()
export const IS_DEV = BUNDLE_ID !== RELEASE_ID
/** A name for stores that predate this file, kept as they were for release builds. */
export const scoped = (releaseName: string) => (IS_DEV ? `${releaseName}-dev` : releaseName)
