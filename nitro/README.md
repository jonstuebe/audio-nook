# Audio Nook on nitro-ui-macos

A second build of Audio Nook, the macOS Audiobookshelf client, on
[nitro-ui-macos](https://github.com/imranbarbhuiya/nitro-ui-desktop/tree/main/packages/nitro-ui-macos)
(NitroUI, a native React renderer) instead of Exact. The Exact app in `../app` is untouched, so the
two can be compared side by side. [EVALUATION.md](EVALUATION.md) says what nitro-ui-macos is, how
each feature maps onto it, and the gaps.

## Requirements

- macOS 13 or newer, Xcode with Swift 6.4 or newer (Xcode 27 here).
- Bun 1.4.4 or newer. nitro-ui-macos requires it, so `nitro/mise.toml` pins Bun 1.4.5 for this
  directory only; the rest of the repo stays on 1.4.2. With mise, `cd nitro && mise install`.

## Install

```sh
cd nitro
bun install          # also runs `nitro-ui prepare`
```

## Run against the mock server

Three terminals, from the repo root:

```sh
# 1. The mock Audiobookshelf server (fixtures and a generated tone), on 127.0.0.1:13378
cd app && bun mock/server.ts

# 2. The dev server (Fast Refresh)
cd nitro && bun run macos:start

# 3. Build the app and launch it (the first build takes about 2.5 minutes)
cd nitro && bun run macos
```

Sign in with server `http://127.0.0.1:13378`, username `reader`, password `listen`. The sign-in is
kept in the login keychain, so a relaunch opens straight into the library. Sign out from the menu
beside your name at the foot of the sidebar.

If port 8081 is taken, start the dev server with `bunx nitro-ui-macos start --port 8097` and launch
with `bunx nitro-ui-macos run --server http://localhost:8097`.

## Build

```sh
cd nitro
bun run macos:build              # Debug: macos/build/debug/Audio Nook.app
bun run macos:build -- --release # Release: Hermes bytecode, no dev server
bun run macos:package            # .dmg (signing and notarization are options of `package`)
```

After changing `Modules/NookAudio/src/NookAudio.nitro.ts`, regenerate its bindings before
building, since `prepare` doesn't pick spec changes up here:

```sh
cd nitro/Modules/NookAudio && bun run specs
```

## Test

```sh
cd nitro
bun run typecheck
bun test test        # the data layer against its own copy of the mock server (port 13399)
```

There is no UI test runner like Exact's contract tests. The window was checked by hand and with
`agent-desktop`, which reads the app's accessibility tree.

## Layout

| Path | What |
| --- | --- |
| `src/data/abs.ts` | Every Audiobookshelf call and the sign-in, ported from `app/app.ts` |
| `src/data/offline.ts` | Downloads and the queued progress, ported from `app/offline.ts` |
| `src/data/text.ts` | HTML descriptions to text and paragraphs, from `app/text.ts` |
| `src/data/store.ts` | The sign-in in the login keychain, with a synchronous face |
| `src/platform.ts` | Where the data layer meets MMKV and NookAudio |
| `src/ui/Main.tsx` | The window: sidebar (`SourceList`), toolbar (`WindowToolbar`), routing |
| `src/ui/screens.tsx`, `Library.tsx` | Listen Now, library grid and list, series, authors, collections, playlists, search, downloads |
| `src/ui/Detail.tsx` | A book's page |
| `src/ui/player.tsx`, `NowPlaying.tsx` | The player state, session sync, and Now Playing |
| `src/ui/MiniPlayer.tsx` | The floating Mini Player window |
| `src/ui/downloads.tsx` | The download loop and the progress queue |
| `src/ui/shortcuts.ts` | The menu bar and its shortcuts |
| `Modules/NookAudio` | The app's native module (Swift, macOS only) |
| `test/` | Bun tests for the data layer |

## NookAudio, the native module

NitroUI has no audio player, file system, download-to-file or usable keychain, so
`Modules/NookAudio` (Swift, macOS only) provides them. What it exposes to JavaScript:

| Call | Does |
| --- | --- |
| `load(urls, offsets, startAt)` | Loads a book as consecutive tracks (streamed `http` or downloaded `file` URLs), paused at a place in the whole book |
| `play()`, `pause()`, `seek(position)` | Plays, pauses, seeks in book time (switching track as needed) |
| `setRate(rate)`, `setVolume(volume)` | Speed and volume |
| `unload()` | Stops and forgets the book |
| `getState()` | `{ position, track, playing, buffering, ended, error }`, read four times a second |
| `setNowPlaying(title, artist, duration)` | Control Center's Now Playing and the media keys (play/pause, ±30 s) |
| `dataDirectory()` | The downloads folder under Application Support |
| `download(job, url, headerNames, headerValues, to)` | URLSession download straight to a file; answers `{ status, bytes }` |
| `cancelDownload(job)`, `removePath(path)` | Cancel a download; delete a file or folder |
| `keychainGet/keychainSet/keychainDelete(service, account, …)` | A generic password in the login keychain |

## Keyboard

| Keys | Does |
| --- | --- |
| Space | Play/Pause (not on the Search page) |
| ⌘← / ⌘→ | Skip back / forward 30 s |
| ⌥⌘← / ⌥⌘→ | Previous / next chapter |
| ⌘P | Show Now Playing |
| ⌘[ | Back |
| ⌘1… | Listen Now, Downloads, then each library |
| ⌘F | Search |
| ⇧⌘M | Mini Player (⌥⌘M, the Exact app's key, is AppKit's Minimize All here) |
