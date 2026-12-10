# Evaluating nitro-ui-macos for Audio Nook

Written 2026-12-08, against `nitro-ui-macos` 0.0.4 and `nitro-ui-desktop` 0.0.4
([imranbarbhuiya/nitro-ui-desktop](https://github.com/imranbarbhuiya/nitro-ui-desktop)), on NitroUI 0.3.0.

## Verdict

**It can carry Audio Nook, with one app-local native module.** The UI side is a good fit: the
sidebar, toolbar, controls, menus, keyboard shortcuts, context menus, extra windows and light/dark
all have real AppKit-backed APIs. What NitroUI lacks is *media and files*: there is no audio player
and no filesystem or download-to-file module anywhere in the NitroUI ecosystem. Both are covered by
a small macOS-only Nitro module in this app (`Modules/NookAudio`, AVPlayer and URLSession), which
the toolchain supports as a first-class pattern (local modules under `Modules/`, autolinked by
`prepare`).

**Maturity: very early.** nitro-ui-macos 0.0.0 was published 2026-12-03 and 0.0.4 on 2026-12-07;
NitroUI itself is 0.x (0.3.0 on 2026-12-02, 0.4.0 already out on 2026-12-06), and nitro-ui-macos
pins *exact* versions of NitroUI 0.3.0 and a `nitro-core` nightly, so upgrades are lock-step. The
code is careful and well documented (a parity matrix checked against every spec, per-control
guides, troubleshooting), and the empty app built and launched first time, but expect API churn
and few people having walked the same road. Treat it as a prototype platform, not yet a production
one.

## What nitro-ui-macos is

- **A renderer, not React Native.** NitroUI (Margelo) is a React renderer whose host components
  (`View`, `Text`, `Image`, `ScrollView`, `List`, `TextInput`, …) are Nitro `HybridObject`s
  implemented natively; layout is a Yoga-like engine (`layout={{ flex, gap, padding }}`), style is
  a separate `style` prop (`background`, `cornerRadius`, `boxShadow`, gradients). There are no
  React Native components or RN libraries; only *bare* Nitro modules work.
- **nitro-ui-macos** adds an out-of-tree AppKit implementation of every NitroUI host view, a
  bundler platform plugin (`Platform.OS === 'macos'`), and a CLI: `create`, `init`, `prepare`,
  `start` (dev server with Fast Refresh), `build` (SwiftPM, Hermes; Release uses Static Hermes
  bytecode), `run`, `package` (.dmg, signing, notarization).
- **nitro-ui-desktop** adds desktop APIs (windows, menus, tray, dialogs, clipboard, notifications,
  shell, global shortcuts, hover/cursor/right-click/key events/drag and drop on any view) and
  AppKit controls as React components (`Button`, `SegmentedControl`, `Switch`, `Checkbox`,
  `RadioGroup`, `Slider`, `Stepper`, `ProgressIndicator`, `PopUpButton`, `ComboBox`, `SearchField`,
  `DatePicker`, `ColorWell`, `SourceList`, `WindowToolbar`).
- **An app** is a NitroUI project (`src/index.tsx` calls `registerApp(App)`) plus a `macos/`
  SwiftPM project (`main.swift` with an `NitroUIAppDelegate`), generated wrappers in `.nitro/macos`.

### Install requirements (as met on this Mac)

| Need | Here |
| --- | --- |
| macOS + Xcode 27 / Swift 6.4 | Xcode 27.1, Swift 6.4, macOS 26.7 |
| Bun **≥ 1.4.4** (package `engines`) | The repo pins 1.4.2 for Exact, so `nitro/mise.toml` pins 1.4.5 for `nitro/` only |
| NitroUI 0.3.0 exactly, `nitro-core` nightly 137 | Installed by `create` |
| First build | 142 s (compiles the native renderer and Hermes glue); later builds are incremental |

No Rust, no vendoring: everything comes from npm.

## Feature map

✅ supported natively · 🟡 supported with work in JS or a compromise · 🔧 needs our native module · ❌ gap

| Audio Nook feature | nitro-ui-macos / NitroUI | Fit |
| --- | --- | --- |
| HTTP to the ABS server | `fetch` from `nitro-networking` (installed as a global by the runtime), `AbortController` | ✅ (no per-request timeout like Exact's `exactTimeout`) |
| Keychain sign-in | `nitro-keychain` 0.1.0 compiles, but forces the data-protection keychain, which needs a team-signed `keychain-access-groups` entitlement; every call fails with errSecMissingEntitlement in a locally signed build | 🔧 three keychain calls in `NookAudio` (login keychain, like the Exact app); `store.ts` keeps a synchronous cache over one item |
| Persisted UI state (sort, layout, volume, rate…) | `nitro-mmkv` (Application Support) | ✅ |
| Sign-in form | `ComboBox` for the server and `Button`s are native; `TextInput` is an `NSTextView` with no secure mode, so the fields are `NSTextField`/`NSSecureTextField` from `NookKit`. The form is its own fixed-size window (`createDesktopWindow`) | 🔧 two thin wrappers |
| Sidebar: sections, counts, icons, ↑/↓, type-to-select | `SourceList` (NSOutlineView source list: sections, SF Symbols, badges, nesting, context menus) | ✅ native, better than the drawn one in `app/sidebar.contract` |
| Sidebar search field | `SearchField` above the `SourceList` | ✅ |
| Folding sections | `SourceList` sections are always expanded; use parent rows with `expandedIds` | 🟡 |
| Sidebar fold (⌃⌘S) and drag width | `createSplitNavigator` (NSSplitViewController) + toolbar `sidebarToggle` | 🟡 split navigator is a *navigation* router; a hand-built row with a fixed-width sidebar is simpler |
| Now-playing card and account menu at the sidebar foot | Plain views under the `SourceList`; `PopUpButton` or `DesktopMenu.showContextMenu` | ✅ |
| Toolbar: back, Books/Series/Authors/Collections, grid/list, sort, filter | `WindowToolbar` with `navigational` buttons, `segmented`, `menu` items (checkmarks) | ✅ native |
| Cover grids, lists | No `NSCollectionView` or `NSTableView`. Wrapping flex rows draw a grid, but with no selection, keyboard or AX roles | 🔧 `NookKit` `Grid` (`NSCollectionView`) and `Table` (`NSTableView`) |
| Hover state, Play button on cover hover, pointer cursor | `useDesktopInteraction` (`onHoverChange`, `cursor`) for plain views; in the native grid, a tracking area in the cell | ✅ |
| Context menus on books | `onSecondaryClick` + `DesktopMenu.showContextMenu` | ✅ |
| Shelves (horizontal rows) | horizontal `ScrollView` | ✅ |
| Item detail: gradient hero, About/More, Information grid, chapters | `View` linear-gradient backgrounds, `Text numberOfLines`, flex wrap | ✅ |
| Now Playing backdrop from the cover colour | No image colour sampling API; `loadImage()` gives an `Image`, no pixel access shown | 🟡 use a blurred/dimmed cover or a fixed tint |
| Scrubber with chapter ticks, drag and arrow keys | `Slider` (NSSlider, tick marks) or a drawn bar with `PanGestureRecognizer` | ✅ |
| Volume, speed, ••• menu, chapters panel | `Slider`, `PopUpButton`, `DesktopMenu`; chapters in a `NookKit` table | ✅ |
| **Audio playback / streaming** | Nothing in NitroUI | 🔧 `NookAudio` (AVPlayer over the session's track URLs) |
| Progress sync, session sync/close | Plain `fetch` in `abs.ts` | ✅ |
| **Offline downloads** (bytes straight to disk, cancel) | No filesystem or download module | 🔧 `NookAudio` (URLSession download-to-file, cancel, remove); index and progress queue in MMKV |
| Playing downloaded files | AVPlayer with `file://` URLs | 🔧 same module |
| Keyboard shortcuts (space, ⌘←/→, ⌃⌘S, ⌘F…) | `DesktopMenu.setApplicationMenu` items with `shortcut` (menu accelerators), `onKeyDown` on focused views | ✅ |
| Media keys / Now Playing in Control Centre | No API | 🔧 in `NookAudio` (`setNowPlaying`, MPRemoteCommandCenter play/pause/±30 s) |
| Mini Player | `createDesktopWindow({ alwaysOnTop, width, height })` gives a second, small floating window with its own React tree | 🟡 the Exact app *shrinks the main window*; nitro-ui-desktop has no handle on the first window's frame, so the mini player is a separate window |
| Light/dark, accent colour | `useColorScheme()`, `Appearance`; native controls follow the system. Plain views need colours, and there is no API for AppKit's semantic colours | 🟡 `NookKit` reads `NSColor`'s semantic colours and reports accent and contrast changes |
| Liquid Glass (macOS 26) | `nitro-ui-glass` (`NSGlassEffectView`) | ✅ optional |
| Release build, .dmg, signing | `nitro-ui-macos package` | ✅ |
| Tests | No UI test runner like Exact's contract tests; Bun tests for the data layer; agent-desktop for the window | 🟡 |

## Gaps, in order of weight

1. **No audio and no file I/O in NitroUI** → an app-local native module (`Modules/NookAudio`) is
   required. It is small, macOS-only (`nitro-macos.json`), and fits the toolchain's documented path,
   but it is Swift the team owns. A second one, `Modules/NookKit`, supplies what a native-looking
   app needs and nitro-ui-desktop lacks: a table, a collection view, form text fields (plain and
   secure), the sidebar material and the system's semantic colours.
2. **Very young, lock-step versions.** Pinned to NitroUI 0.3.0 while 0.4.0 is out; an upgrade waits
   for a nitro-ui-macos release.
3. **No handle on the main window's frame** → Mini Player as a separate floating window.
4. **No image colour sampling** → the player's cover-coloured backdrop is approximated.
5. **No UI test harness** comparable to Exact's `*.test.contract` files.
6. Bun ≥ 1.4.4 vs the repo's 1.4.2 pin (solved per-directory with `nitro/mise.toml`).

## What building it taught (added after the port)

Found while building the app in `nitro/`, beyond the feature map above:

7. **Plain views have no accessibility props.** `View` takes no `accessibilityLabel` or role, so a
   drawn icon button (play, skip, speed) is invisible to VoiceOver and to UI automation. Text and
   AppKit controls are exposed, and a view with a tap recognizer shows up as a button named by its
   text, which is enough for the cards and rows. Icon-only buttons would need `Button` from
   nitro-ui-desktop or a native view.
8. **`ScrollView` ignores `style.background`.** Wrap it in a `View` that carries the background,
   or the window shows white behind dark-mode text.
9. **The React Compiler is on by default** and emits `Symbol.for(...)` in every component module,
   so a component named `Symbol` breaks with "undefined is not a function". Name it something else.
10. **Changing a local module's spec doesn't regenerate its bindings** through `prepare` or `build`
    here; run `bun run specs` in `Modules/NookAudio` first, then build.
11. **⌥⌘M is taken.** AppKit adds Minimize All as the alternate of a `minimize` role item, and it
    wins over a custom item with the same shortcut, so the Mini Player is ⇧⌘M.
12. **No secure text field.** `TextInput` has no secure mode. At first the password field masked
    its text in `onBeforeTextChange`; it is now an `NSSecureTextField` from `NookKit` (see below).

## The native pass

A second pass replaced every hand-drawn lookalike with an AppKit control. Where nitro-ui-desktop
had the control it is used as is (`SourceList`, `WindowToolbar` with segmented, menu and search
items, `Button` with SF Symbols, `PopUpButton`, `ComboBox`, `Slider`, `ProgressIndicator`,
`DesktopMenu`, `DesktopDialog` sheets, `createDesktopWindow`). Where it had none, `Modules/NookKit`
wraps AppKit thinly: `NSTextField`/`NSSecureTextField`, `NSTableView`, `NSCollectionView`,
`NSVisualEffectView` and `NSColor`'s semantic colours (the README lists each). In the accessibility
tree every screen now shows AppKit roles (`AXTextField`, `AXSecureTextField`, `AXComboBox`,
`AXButton`, `AXPopUpButton`, `AXMenuButton`, `AXSlider`, `AXProgressIndicator`, `AXTable`,
`AXOutline`, `AXRadioGroup` segments, `AXSearchField`, `AXToolbar`), where before most controls
were unnamed `AXButton`s or groups.

What that pass taught about nitro-ui-desktop 0.0.4:

13. **Nested submenus come out disabled.** A submenu's parent item has no action, and AppKit's
    auto-enabling then disables it, so Playback ▸ Speed and View ▸ Sort By did nothing.
    `NookSystem.enableSubmenus` gives each parent a target.
14. **A bare Space shortcut doesn't reach the menu** while an `NSOutlineView` (the sidebar) has
    focus; the outline takes it first. A local key monitor offers Space to the menu bar.
15. **Changing the toolbar's set of items replaces every item**, so the search field loses focus
    and the next keystrokes. Search opens on Return, and `focusToolbarSearch` refocuses the new
    field once it is on screen.
16. **`SourceList` can't show an empty selection** (`allowsEmptySelection = false`), so the Search
    page keeps the page it was opened from selected, as Mail keeps its mailbox.
17. **`PopUpButton` shrinks after a relayout**: measuring called `sizeToFit()` on the control.
    Patched locally (`patches/`), one line.
18. **AppKit adds Show Tab Bar and Show All Tabs** to the View menu unless automatic window
    tabbing is turned off.
19. **Ad hoc signing re-prompts the keychain** after each rebuild; `bun run macos:dev` signs Debug
    builds with an Apple Development certificate so the saved sign-in stays readable.
20. **The large titles, book facts and player labels stay NitroUI `Text`**, and the sidebar and
    content are a hand-built row rather than an `NSSplitView`: NitroUI's layout positions child
    views itself, which fights a split view, and its split navigator would mean rebuilding
    navigation around its router. Text is drawn with the system font and semantic colours, so it
    looks native, but it isn't an `NSTextField`.

## Downloads and paging

Download progress on the book page, a Safari-style Downloads popover, pause and resume, and
infinite scrolling in the library. nitro-ui-desktop had the `ProgressIndicator` (bar, spinner and
the small circular determinate style on the book page) and toolbar buttons; the rest went into the
app's own modules:

- **NookAudio**: pause with `cancel(byProducingResumeData:)`, resume with
  `downloadTask(withResumeData:)` (falling back to a fresh download when the data can't be
  honoured), and live byte progress from the task's `NSProgress`.
- **NookKit**: an `NSPopover` for the Downloads list (there is no popover in nitro-ui-desktop), a
  progress ring drawn onto the toolbar item's image, and an `onNearEnd` event on the grid and table,
  since NitroUI gives no scroll position to compute "near the bottom" from.

What it taught:

21. **No popover.** `NSPopover` is a few dozen lines, but rows that update in place, without
    flicker, need AppKit views kept by id rather than React re-rendering into them.
22. **Toolbar item images are reset whenever the toolbar's items change**, so the progress ring is
    put back on a short timer while it shows.
23. **Fast Refresh remounts providers**, so a loop that owns a long-running task (the download
    queue) runs twice after a reload in dev. Release builds aren't affected.
24. **A legacy (always shown) scroller narrows a scroll view**; rows pinned to a fixed width are
    clipped under it. Rows follow the clip view's width instead.
25. **The Debug and Release builds share one bundle ID** (`macos/config.json` has one), so a dev
    build replaced the installed app through the single-instance lock. `scripts/dev-identity.sh`
    renames the Debug build after it is built.

## Progress sync at quit

26. **No quit event in JavaScript.** nitro-ui-desktop has `onPowerEvent` but no `willTerminate`,
    and JS can't run once termination starts anyway. NookAudio keeps the last place in Swift and
    sends the session's close from `NSApplication.willTerminateNotification` with a 2 s semaphore
    wait; what it can't send is written to a file the next launch queues.
27. **AVPlayer's `currentTime` lags a seek** until the seek completes, so a position read straight
    after one (a quit, or the 250 ms tick) could report the old place. NookAudio answers the seek's
    target until its completion handler runs.

