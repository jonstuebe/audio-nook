# Audio Nook

A native macOS client for [Audiobookshelf](https://www.audiobookshelf.org): your libraries, series,
authors, collections and playlists in a Mac window, streaming or downloaded books, and your place
kept in sync with the server.

![Audio Nook's library in light mode](docs/screenshots/library-grid-light.png)

It is built with React on [nitro-ui-macos](https://github.com/imranbarbhuiya/nitro-ui-desktop/tree/main/packages/nitro-ui-macos),
so its sidebar, toolbar, tables, grids, sliders, menus and fields are real AppKit controls, with
two small Swift modules for audio, downloads and the controls NitroUI lacks.
[docs/architecture.md](docs/architecture.md) explains how it fits together, and
[docs/nitro-ui-macos.md](docs/nitro-ui-macos.md) what building on nitro-ui-macos was like.

## Install

1. Download `AudioNook-<version>-macos.dmg` from the
   [Releases](https://github.com/jonstuebe/audio-nook/releases) page and open it.
2. Drag **Audio Nook** onto **Applications**.
3. A build without a Developer ID isn't notarized, so the first time you open it macOS says it
   can't check it. Open **System Settings > Privacy & Security**, scroll to *Audio Nook was
   blocked*, click **Open Anyway** and confirm, or run
   `xattr -dr com.apple.quarantine "/Applications/Audio Nook.app"` and open it again.

Sign in with your server's address, username and password. Audio Nook keeps the sign-in in your
login keychain.

Apple silicon, macOS 13 or later.

### Updating from 0.5 or earlier

Version 0.6.0 is a rebuild of the app, and it replaces the earlier version in place (same bundle
ID, `com.audionook.app`). Nothing is carried over from it: sign in again, and download again any
books you want offline. Your listening progress lives on the server, so nothing is lost there.

## Develop

### Requirements

- macOS 13 or newer, and Xcode 27 (Swift 6.4).
- Bun 1.4.5, pinned in `mise.toml`: `mise install`, or install that version yourself. nitro-ui-macos
  needs Bun 1.4.4 or newer.

```sh
bun install          # also generates the native modules' bindings and runs `nitro-ui prepare`
```

### Run against the mock server

Three terminals:

```sh
bun run mock         # 1. the mock Audiobookshelf server on http://127.0.0.1:13378
bun run macos:start  # 2. the dev server (Fast Refresh)
bun run macos:dev    # 3. build the Debug app, sign it, and launch it (first build: about 2.5 min)
```

Sign in with server `http://127.0.0.1:13378`, username `reader`, password `listen`. A relaunch
opens straight into the library; sign out from the menu beside your name at the foot of the
sidebar. If port 8081 is taken, run `bunx nitro-ui-macos start --port 8097` and
`bun run macos:dev http://localhost:8097`.

### The mock server

`mock/server.ts` is a small Audiobookshelf: four books with chapters and a generated tone, series,
authors, collections, playlists, sessions, progress and ABS 3.x's token sign-in, all in memory.
`bun run mock` starts it (`PORT` changes the port).

`test/mock.ts` is the same server with additions for testing, set by environment variables:

```sh
MOCK_EXTRA_BOOKS=120 MOCK_THROTTLE_KBPS=256 bun test/mock.ts
```

- `MOCK_EXTRA_BOOKS` adds generated books to Audiobooks (10 minutes each), so the library pages.
- `MOCK_THROTTLE_KBPS` sends track audio at that rate, with an ETag and Range support, so a
  download takes a while and can be paused and resumed.
- `GET /__mock/ranges` lists the Range headers asked for so far.
- `GET /__mock/down?seconds=30` stops the server listening for that long, then brings it back with
  what it knew (tokens, sessions, progress), to watch queued progress reach it afterwards.

### The Dev build runs beside the installed app

Debug builds are renamed to `com.audionook.app.dev`, shown as **Audio Nook Dev**
(`scripts/dev-identity.sh`). The single-instance lock, sign-in, settings and downloads are all
keyed by the bundle ID (`src/identity.ts`), so a Dev build never quits or shares state with the
installed app. Signed out, it fills in the mock server's address. `NOOK_BACKGROUND=1 bun run
macos:dev` opens it behind the front app without taking focus.

`bun run macos:dev` (`scripts/run-dev.sh`) signs the Debug build with your Apple Development
certificate (the first `security find-identity -p codesigning` lists, or `NOOK_SIGN_IDENTITY`), so
its signature stays the same across rebuilds and the keychain keeps trusting the saved sign-in.
`bun run macos` signs ad hoc, and macOS then asks for the login keychain password after each
rebuild.

### Native modules

After changing a spec in `Modules/NookAudio/src` or `Modules/NookKit/src/specs`, regenerate the
modules' bindings (Nitrogen, into each module's gitignored `nitrogen/generated/`) before building:

```sh
bun run specs
```

`patches/nitro-ui-desktop@0.0.4.patch` is a one-line fix to nitro-ui-desktop, applied by
`bun install` (see [docs/architecture.md](docs/architecture.md#patched-dependency)).

## Test

```sh
bun run typecheck
bun test test        # the data layer against test/mock.ts on port 13399
```

The tests cover sign-in, browsing and paging, sessions and progress sync (including a server that
goes away and comes back, and the place kept at quit), and downloads with queueing, pause, resume
and cancel. There is no UI test runner: the window is checked by hand and with
[agent-desktop](https://github.com/vercel-labs/agent-desktop), which reads the app's accessibility
tree. [docs/screenshots](docs/screenshots/README.md) has every screen in light and dark.

## Build

```sh
bun run macos:build               # Debug: macos/build/debug/Audio Nook.app (Audio Nook Dev)
bun run macos:build -- --release  # Release: macos/build/release/Audio Nook.app (com.audionook.app)
```

A Release build compiles the JavaScript to Hermes bytecode and loads it from the bundle, with no
dev server. The version is `macos/config.json`'s (`0.6.0`).

## Release

`.github/workflows/release.yml` builds on GitHub's Xcode 27 runner: Bun from `mise.toml`,
`bun install`, typecheck, the tests, the Release build, then a DMG.

- **Manual runs and pushes to `main`** upload the DMG as a workflow artifact, versioned
  `<version>-<commit>`.
- **A pushed tag `vX.Y.Z`** builds that version and publishes a GitHub Release with the DMG.

The app is signed ad hoc unless the repository has a Developer ID certificate and notary
credentials (`MACOS_CERT_P12`, `MACOS_CERT_PASSWORD`, `APPLE_ID`, `APPLE_TEAM_ID`,
`APPLE_APP_PASSWORD`); with them it is signed with the Developer ID, notarized and stapled.

To release: bump `version` in `macos/config.json` (and `CFBundleShortVersionString` in
`macos/Info.plist`), merge to `main`, then push a tag such as `v0.6.0`.

## Keyboard

| Keys | Does |
| --- | --- |
| Space | Play/Pause (not on the Search page) |
| ⌘← / ⌘→ | Skip back / forward 30 s |
| ⌥⌘← / ⌥⌘→ | Previous / next chapter |
| ⌥⌘↑ / ⌥⌘↓ | Faster / slower |
| ⌘↑ / ⌘↓ | Volume up / down |
| ⌘P | Show Now Playing |
| ⌘[ | Back |
| ⌘1… | Listen Now, Downloads, then each library |
| ⌘F | Search (the toolbar field). Return opens the results; typing then refines them |
| ⌃⌘1…4 | Books, Series, Authors, Collections (View menu) |
| ⌥⌘1 / ⌥⌘2 | Library as Grid / as List |
| ⇧⌘M | Mini Player (⌥⌘M is AppKit's Minimize All) |
