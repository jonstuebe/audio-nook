import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/NookAudio'

/** Where the player is, read by the app a few times a second. */
export interface NookPlayerState {
  /** Seconds into the whole book (the track's start offset plus the time in the track). */
  position: number
  /** The track playing, an index into the urls given to `load`. */
  track: number
  playing: boolean
  /** Waiting for audio to arrive while asked to play. */
  buffering: boolean
  /** The last track played to its end. */
  ended: boolean
  /** Why the current track can't play (a failed load), or ''. */
  error: string
}

export interface NookDownloadProgress {
  /** Bytes of this file on disk so far, counting what a resumed download already had. */
  received: number
  /** The file's full size when the server said it, else 0. */
  expected: number
}

export interface NookDownloadResult {
  /** The HTTP status the server answered. */
  status: number
  /** Bytes written to the file. */
  bytes: number
}

// macOS only: this module ships `nitro-macos.json`, so `nitro-ui prepare` never links it on iOS or
// Android. Nitrogen's Apple platform is spelled `iOS` in specs.
@iOS({ language: 'swift', implementation: { className: 'HybridNookAudio' } })
export declare class NookAudio extends HybridObject {
  /** Loads a book as consecutive tracks (`offsets[i]` is where track i starts in the book), paused at `startAt`. */
  static load(urls: string[], offsets: number[], startAt: number): void
  static play(): void
  static pause(): void
  /** Seeks to seconds into the whole book, switching track when needed. */
  static seek(position: number): void
  static setRate(rate: number): void
  /** 0 to 1. */
  static setVolume(volume: number): void
  static unload(): void
  static getState(): NookPlayerState
  /** Fills Control Center's Now Playing and answers the media keys (play, pause, skip ±30 s). */
  static setNowPlaying(title: string, artist: string, duration: number): void

  /** Fetches `url` into the file `to` (parent directories created, an old file replaced).
   * `resumeFrom` names a file of URLSession resume data a pause left (or ''): the download carries
   * on from there, and starts over when the data can't be used. The file is used up either way. */
  static download(job: string, url: string, headerNames: string[], headerValues: string[], to: string, resumeFrom: string): Promise<NookDownloadResult>
  /** Cancels a download started with this `job`; its promise rejects. */
  static cancelDownload(job: string): void
  /** Stops a download keeping what it has: the resume data goes to the file `resumeTo`. Answers
   * false when the server gave nothing to resume from (no ranges, no validator); the promise of
   * the download rejects either way. */
  static pauseDownload(job: string, resumeTo: string): Promise<boolean>
  /** How far a running download has got; zeros when no download has this job. */
  static downloadProgress(job: string): NookDownloadProgress
  /** Deletes a file or a directory and what is in it; nothing when it is missing. */
  static removePath(path: string): Promise<void>

  /** The place to keep if the app quits now (JSON, or '' for nothing playing), updated as the
   * book plays, pauses and seeks. On quit NookAudio takes the player's own position, closes a
   * streamed book's session with a 2 s limit, and writes what it couldn't send (and a downloaded
   * book's place) to the file the JSON names, for the next launch to queue. */
  static setQuitPlace(json: string): void
  /** A file's text, deleting the file; '' when there is none. */
  static takeText(path: string): string

  /** A generic password in the login keychain, or undefined when there is none. */
  static keychainGet(service: string, account: string): string | undefined
  static keychainSet(service: string, account: string, value: string): void
  static keychainDelete(service: string, account: string): void
}
