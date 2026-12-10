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

### A library big enough to page, and downloads slow enough to watch

`app/mock/server.ts` has four books, and its downloads finish at once. `test/mock.ts` is the same
server with two additions, set by environment variables (app/ is unchanged):

```sh
cd nitro && MOCK_EXTRA_BOOKS=120 MOCK_THROTTLE_KBPS=256 bun test/mock.ts
```

`MOCK_EXTRA_BOOKS` adds generated books to Audiobooks (each 10 minutes, about 9.6 MB), so the
library pages. `MOCK_THROTTLE_KBPS` sends track audio at that rate with an ETag and honours Range
requests, so a download takes about 40 seconds and can be paused and resumed.
`GET /__mock/ranges` lists the Range headers asked for so far. `GET /__mock/down?seconds=30`
stops the server listening for that long and brings it back with what it knew (tokens, sessions,
progress), to check that progress queued while it was away is sent once it answers.

### The dev build runs beside the installed app

`bun run macos:build` (and `macos:dev`) renames the Debug build to `com.example.audionook.dev`,
shown as **Audio Nook Dev** (`scripts/dev-identity.sh`). Its single-instance lock, sign-in,
settings and downloads are keyed by that bundle ID (`src/identity.ts`), so it never quits or
shares state with an installed release copy. Signed out, the dev build fills in
`http://127.0.0.1:13378` as the server. `NOOK_BACKGROUND=1 bun run macos:dev` opens it behind the
front app without taking focus; the app no longer activates itself at launch.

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
| `download(job, url, headerNames, headerValues, to, resumeFrom)` | URLSession download straight to a file; answers `{ status, bytes }`. With `resumeFrom` (a resume-data file) it continues with `downloadTask(withResumeData:)`; if the server or system can't honour that data, it starts the track over |
| `pauseDownload(job, resumeTo)` | `cancel(byProducingResumeData:)`, writing the data to `resumeTo`; answers false when the server gave none (no ETag or Range support), and the track then restarts on resume |
| `downloadProgress(job)` | `{ received, expected }` from the task's `NSProgress`, read twice a second |
| `cancelDownload(job)`, `removePath(path)` | Cancel a download; delete a file or folder |
| `setQuitPlace(json)` | The place to keep if the app quits now, updated by the player on every tick, pause and seek. On `NSApplication.willTerminateNotification` it takes the player's own position and closes a streamed book's session (2 s limit, so quitting can't hang); what it couldn't send, and a downloaded book's place, goes to `progress-at-quit.json` for the next launch |
| `takeText(path)` | Reads a file and deletes it (the next launch reads the quit file with it) |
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
| `NookSystem.toggleDownloadsPopover`, `updateDownloadsPopover`, `closeDownloadsPopover` | `NSPopover` (transient) anchored to the Downloads toolbar item; rows with cover, `NSProgressIndicator` bar, status, and Pause/Resume, Cancel or Show in Finder buttons; Clear | nitro-ui-desktop has no popover |
| `NookSystem.setToolbarItemProgress` | Draws a ring around the toolbar item's arrow, filled in the accent colour | Toolbar items take only an SF Symbol name |
| `Grid`/`Table` `onNearEnd` | Fires when the scroll view's visible rect comes within one screen of the document's end | For infinite scrolling; there is no scroll position event to compute it from |
| `NookSystem.bundleIdentifier` | `Bundle.main.bundleIdentifier` | Tells the dev build from release |

Every grid cell and table row is an accessibility element with a name, Press (open) and Show Menu
(the context menu), so VoiceOver and agent-desktop can use them like the mouse.

## Patched dependency

`patches/nitro-ui-desktop@0.0.4.patch` changes one line in `PopUpButton`'s measuring: it measured
by calling `sizeToFit()` on the control, which resized the control itself, and when its host's
frame then stayed the same the control kept the shrunken width. The account pop-up at the foot of
the sidebar shrank to fit "reader" each time the sidebar laid out again. The patch measures the cell
instead. Drop it when nitro-ui-desktop fixes this upstream.

## App icon

`macos/AppIcon.icns` is the Exact app's icon (the bookshelf on dark green), copied from the shipped
app with all ten sizes; `art/app-icon-1024.png` and `art/app-icon.svg` are its sources, copied from
`app/art/`. `macos/config.json` points `icon` at the `.icns`, and `nitro-ui-macos build` copies it
into `Contents/Resources` (`CFBundleIconFile`), so Finder, the Dock and the About panel show it in
both Debug and Release builds. The sign-in window shows the same icon, loaded from the bundle
(`ImageFactory.loadFromResources('AppIcon')`), as macOS sign-in panels do.

## Listening progress

Where you are in a book reaches Audiobookshelf in these cases:

- **While playing**, every 15 s, and **on pause**, through the session's sync.
- **Seeking while paused** (the scrubber, skip, chapters) is synced a second after the last seek,
  so a drag sends one update (`src/data/seekSync.ts`).
- **On quit**, NookAudio closes the session itself with the player's exact position, waiting at
  most 2 s. If the server can't be reached, or the book is a downloaded one, the place is written
  to `progress-at-quit.json` beside the downloads, and the next launch queues and sends it.
- **Before the Mac sleeps**, the place is synced.
- **When the server can't take it** (unreachable, or a session it forgot after a restart), the place
  is queued as plain progress. The queue's count is updated at once, so it is retried every 30 s
  until the server answers, and also at launch and when the Mac wakes. Each place is read back to
  confirm the server kept it, and one another device has moved past since is dropped.

## Downloads

- **Book page.** Download turns into a small determinate circular `NSProgressIndicator` with
  "66% · 6.4 MB of 9.6 MB" and Pause and Cancel buttons in the same place. Queued downloads say
  Queued; paused ones say "Paused · 77%" with Resume. When it finishes the button becomes Remove
  Download.
- **Toolbar and popover.** A Downloads toolbar item sits left of the search field. Like Safari's, it
  appears once there is something to show (a download running, queued, paused, failed or finished
  and not yet cleared) and goes away after Clear empties the list. While anything downloads, its icon
  shows a ring of overall progress, and the Dock icon shows how many books are still to download.
  The popover's rows sit on an opaque window-background surface, since the popover's own material
  blurred the covers behind it into the list.
- **One at a time.** Books download in the order asked; the others wait as Queued.
- **Pause and resume** use URLSession resume data, so a resumed download sends a Range request and
  continues where it stopped. Paused downloads and their resume data are kept on disk, so they stay
  paused across a relaunch and resume from the same byte. A download still running when the app
  quits starts that track over on the next launch (there is no resume data for it).

## Library paging

Books, Series and Collections load 48 at a time from the server (`limit` and `page`). Scrolling
within about one screen of the end of the grid or list loads the next page, with a small spinner
under it, until the server's total is reached. Changing sort or filter starts again from the first
page. Authors isn't paged: Audiobookshelf answers it in one response.

## Screenshots

`docs/screenshots/` has every screen in light and dark (`<screen>-light.png`, `<screen>-dark.png`),
and `before/` has the same screens from the previous, hand-drawn version (commit 7e9675c).
`detail-downloading-*`, `downloads-popover-*` and `library-paged-*` show a download in progress,
the Downloads popover with paused, running and finished rows, and the library after scrolling
through every page of the 124-book test mock.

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
