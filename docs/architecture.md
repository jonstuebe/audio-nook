# How Audio Nook is built

Audio Nook is a React app on [nitro-ui-macos](https://github.com/imranbarbhuiya/nitro-ui-desktop/tree/main/packages/nitro-ui-macos)
(NitroUI, a native React renderer for AppKit), with two app-local Swift modules for what NitroUI
doesn't have. [nitro-ui-macos.md](nitro-ui-macos.md) says what the library is, how each feature maps
onto it, and what building on it taught.

## Layout

| Path | What |
| --- | --- |
| `src/data/abs.ts` | Every Audiobookshelf call and the sign-in |
| `src/data/offline.ts` | Downloads and the queued progress |
| `src/data/text.ts` | HTML descriptions to text and paragraphs |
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
| `test/` | Bun tests for the data layer, and `test/mock.ts` (the mock server with test additions) |
| `mock/` | The mock Audiobookshelf server |
| `macos/` | The native host project (`config.json`, `Package.swift`, `Sources/`, `Info.plist`, the icon) |
| `scripts/` | `build.sh`, `run-dev.sh` and `dev-identity.sh` |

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

`macos/AppIcon.icns` is the app's icon (the bookshelf on dark green), with all ten sizes;
`art/app-icon-1024.png` and `art/app-icon.svg` are its sources. `macos/config.json` points `icon` at the `.icns`, and `nitro-ui-macos build` copies it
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
