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

# 3. Build the app, sign it, and launch it (the first build takes about 2.5 minutes)
cd nitro && bun run macos:dev
```

Sign in with server `http://127.0.0.1:13378`, username `reader`, password `listen`. The sign-in is
kept in the login keychain, so a relaunch opens straight into the library. Sign out from the menu
beside your name at the foot of the sidebar.

If port 8081 is taken, start the dev server with `bunx nitro-ui-macos start --port 8097` and launch
with `bun run macos:dev http://localhost:8097`.

### Why `macos:dev` and not `macos`

`nitro-ui-macos run` signs the Debug app ad hoc, so every rebuild has a new signature. The saved
sign-in's keychain item trusts only the build that wrote it, so macOS then stops the app at launch
with a prompt for the login keychain password. `scripts/run-dev.sh` (`bun run macos:dev`) builds
with `nitro-ui-macos build`, re-signs the app with your Apple Development certificate (the first
one `security find-identity -p codesigning` lists, or `NOOK_SIGN_IDENTITY`), and launches it
against the dev server. That signature's designated requirement stays the same across rebuilds, so
the keychain keeps trusting the app. Without a certificate the build stays ad hoc and the prompt
comes back after each rebuild. `bun run macos` still works; it just signs ad hoc.

`keychainSet` replaces the item instead of updating it, so the first sign-in from a newly signed
build makes an item that trusts it. If a prompt appears once after switching, choose Deny and sign
in again. Release builds and `macos:package` are unchanged and keep the sign-in in the Keychain.

## Build

```sh
cd nitro
bun run macos:build              # Debug: macos/build/debug/Audio Nook.app
bun run macos:build -- --release # Release: Hermes bytecode, no dev server
bun run macos:package            # .dmg (signing and notarization are options of `package`)
```

After changing a spec in `Modules/NookAudio/src` or `Modules/NookKit/src/specs`, regenerate that
module's bindings before building, since `prepare` doesn't pick spec changes up here:

```sh
cd nitro/Modules/NookAudio && bun run specs
cd nitro/Modules/NookKit && bun run specs
```

`patches/nitro-ui-desktop@0.0.4.patch` is applied by `bun install` (see
[Patched dependency](#patched-dependency)).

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
| `src/ui/SignIn.tsx` | The sign-in window: its own small, fixed-size `NSWindow` |
| `src/ui/Main.tsx` | The window: sidebar (`SourceList` on an `NSVisualEffectView`), toolbar (`WindowToolbar`), routing |
| `src/ui/screens.tsx`, `Library.tsx` | Listen Now, library grid and list, series, authors, collections, playlists, search, downloads |
| `src/ui/Detail.tsx` | A book's page |
| `src/ui/player.tsx`, `NowPlaying.tsx` | The player state, session sync, and Now Playing |
| `src/ui/MiniPlayer.tsx` | The floating Mini Player window |
| `src/ui/downloads.tsx` | The download loop and the progress queue |
| `src/ui/shortcuts.ts` | The menu bar and its shortcuts |
| `src/ui/theme.ts` | macOS's semantic colours, read from AppKit for light or dark |
| `Modules/NookAudio` | Audio, downloads and the keychain (Swift, macOS only) |
| `Modules/NookKit` | Thin AppKit wrappers nitro-ui-desktop lacks (Swift, macOS only) |
| `patches/` | A local fix to nitro-ui-desktop, applied by `bun install` |
| `docs/screenshots/` | The app in light and dark, before and after the native rework |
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
| `download(job, url, headerNames, headerValues, to)` | URLSession download straight to a file; answers `{ status, bytes }` |
| `cancelDownload(job)`, `removePath(path)` | Cancel a download; delete a file or folder |
| `keychainGet/keychainSet/keychainDelete(service, account, …)` | A generic password in the login keychain |

## NookKit, the AppKit wrappers

nitro-ui-desktop covers most of AppKit, but not every control a native Mac app needs here.
`Modules/NookKit` adds those as thin wrappers: each is the AppKit class with its standard look,
keyboard handling and accessibility, configured from React.

| Component or call | AppKit | Why nitro-ui-desktop's own didn't fit |
| --- | --- | --- |
| `TextField` (`secure`, `placeholder`, `onSubmit`) | `NSTextField`, `NSSecureTextField` | `TextInput` is an `NSTextView`: no secure mode, no bezel or placeholder of a form field, and AX role `AXTextArea` |
| `Table` (text, cover image and progress columns; sorting headers off; alternating rows; double-click and Return; context menus; sizes to its rows when not scrolling) | `NSTableView` in an `NSScrollView` | There is no table view |
| `Grid` (wrapping grid or one-row shelf; square or circular images; hover Play button; native selection; double-click and Return; context menus; covers loaded and cached natively) | `NSCollectionView` with a flow layout | There is no collection view; a drawn grid has no selection, keyboard focus or AX roles |
| `EffectView` | `NSVisualEffectView` (sidebar material) | Only `nitro-ui-glass`, which is Liquid Glass, not the sidebar material |
| `NookSystem.colors(dark)`, `setOnColorsChange` | `NSColor` semantic colours (`labelColor`, `controlAccentColor`, `windowBackgroundColor`…) | No way to read system colours or hear accent and contrast changes |
| `NookSystem.setMainWindowVisible` | `NSWindow.orderOut`/`makeKeyAndOrderFront` on the host's main window | Signed out, only the sign-in window shows |
| `NookSystem.enableSubmenus` | Gives submenu parents a target; turns off automatic window tabbing | nitro-ui-desktop's nested submenus come out disabled; AppKit adds Show Tab Bar to View |
| `NookSystem.routeBareKeyEquivalents` | A local key monitor that offers Space to the menu bar | A focused `NSOutlineView` takes Space before the Play item sees it |
| `NookSystem.focusToolbarSearch` | `NSSearchToolbarItem.beginSearchInteraction` | ⌘F, and keeping focus when the toolbar's items change |

Every grid cell and table row is an accessibility element with a name, Press (open) and Show Menu
(the context menu), so VoiceOver and agent-desktop can use them like the mouse.

## Patched dependency

`patches/nitro-ui-desktop@0.0.4.patch` changes one line in `PopUpButton`'s measuring: it measured
by calling `sizeToFit()` on the control, which resized the control itself, and when its host's
frame then stayed the same the control kept the shrunken width. The account pop-up at the foot of
the sidebar shrank to fit "reader" each time the sidebar laid out again. The patch measures the cell
instead. Drop it when nitro-ui-desktop fixes this upstream.

## Screenshots

`docs/screenshots/` has every screen in light and dark (`<screen>-light.png`, `<screen>-dark.png`),
and `before/` has the same screens from the previous, hand-drawn version (commit 7e9675c).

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
| ⇧⌘M | Mini Player (⌥⌘M, the Exact app's key, is AppKit's Minimize All here) |
