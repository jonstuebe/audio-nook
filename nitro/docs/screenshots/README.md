# Screenshots

Audio Nook on nitro-ui-macos, driven with agent-desktop against the mock server
(`cd app && bun mock/server.ts`), on macOS 26. Each screen is here in light and dark
(`<screen>-light.png`, `<screen>-dark.png`). `before/` has the same screens from the previous,
hand-drawn version (commit 7e9675c), run from the same app binary.

| Screen | After | Before |
| --- | --- | --- |
| Sign-in window | `signin-*.png`, `signin-error-*.png` (wrong password) | `before/signin-dark.png` |
| Listen Now | `listen-now-*.png` | `before/listen-now-*.png` |
| Library grid | `library-grid-*.png` | `before/library-grid-*.png` |
| Library list | `library-list-*.png` | `before/library-list-*.png` |
| Sorted by title, showing Not Started | `library-sorted-filtered-*.png` | none |
| Series, Authors, Collections | `series-*.png`, `authors-*.png`, `collections-*.png` | `before/` same names |
| Playlist | `playlist-*.png` | `before/playlist-*.png` |
| Search | `search-dark.png` (no light shot: see below) | none (the old field ignored accessibility input) |
| Book page and its chapters | `detail-*.png` | `before/detail-*.png` |
| Now Playing, chapters panel | `player-*.png` | `before/player-*.png` |
| Speed pop-up open | `speed-menu-*.png` | none |
| Mini Player | `mini-player-*.png` | `before/mini-player-*.png` |
| Downloads | `downloads-*.png` | `before/downloads-*.png` |
| A cover's context menu | `context-menu-*.png` | none |
| Sign Out sheet | `signout-alert-*.png` | none |
| A book downloading: circular progress, Pause and Cancel on its page | `detail-downloading-*.png` | none |
| Downloads popover: paused, downloading and finished rows | `downloads-popover-*.png` | none |
| Audiobooks after scrolling through every page of the 124-book test mock | `library-paged-*.png` | none |
| Playback and View menus | `menu-playback-*.png` (taken with no book loaded, so the playback items are disabled), `menu-view-*.png` | none |

## Not captured

- **The paging spinner.** Locally each page arrives in well under a second, so the spinner under
  the grid was gone before a screenshot. Paging itself was checked: the list held 48, then 96, then
  124 rows as it scrolled.

- **Search in light mode.** In the final pass, letters typed into the focused toolbar search field
  didn't arrive, though ⌘F focused it. Typing there worked in earlier runs the same day, and the
  dark shot comes from one of those. The likely difference is the test script re-activating the app
  before each keystroke batch, but that is unconfirmed.

## Accessibility roles

The AppKit roles in each window's accessibility tree, read with the `AXUIElement` API. Text,
images, groups, scroll areas, the sidebar outline, the toolbar and its search field, and window
buttons are left out, since both versions have them. Each cover in a collection view is an
`AXGroup` with a name, Press and Show Menu.

| Screen | Before (7e9675c) | After |
| --- | --- | --- |
| signin | not captured | AXButton ×3, AXComboBox ×1, AXTextField ×1, AXSecureTextField ×1 |
| listen-now | AXButton ×15 | AXButton ×1, AXList (collection view) ×4, AXMenuButton ×1 |
| library-grid | AXButton ×7, AXCheckBox ×1, AXMenuButton ×2, AXRadioButton (segment) ×4, AXRadioGroup ×1 | AXButton ×1, AXList (collection view) ×1, AXMenuButton ×3, AXRadioButton (segment) ×6, AXRadioGroup ×2 |
| library-list | AXButton ×7, AXCheckBox ×1, AXMenuButton ×2, AXRadioButton (segment) ×4, AXRadioGroup ×1 | AXButton ×1, AXSortButton (column header) ×7, AXMenuButton ×3, AXProgressIndicator ×4, AXRadioButton (segment) ×6, AXRadioGroup ×2, AXRow ×4, AXTable ×1 |
| library-sorted-filtered | not captured | AXButton ×1, AXList (collection view) ×1, AXMenuButton ×3, AXRadioButton (segment) ×6, AXRadioGroup ×2 |
| series | AXButton ×5, AXRadioButton (segment) ×4, AXRadioGroup ×1 | AXButton ×1, AXList (collection view) ×1, AXMenuButton ×1, AXRadioButton (segment) ×4, AXRadioGroup ×1 |
| authors | AXButton ×6, AXRadioButton (segment) ×4, AXRadioGroup ×1 | AXButton ×1, AXList (collection view) ×1, AXMenuButton ×1, AXRadioButton (segment) ×4, AXRadioGroup ×1 |
| collections | AXButton ×4, AXRadioButton (segment) ×4, AXRadioGroup ×1 | AXButton ×1, AXList (collection view) ×1, AXMenuButton ×1, AXRadioButton (segment) ×4, AXRadioGroup ×1 |
| playlist | AXButton ×7 | AXButton ×1, AXSortButton (column header) ×7, AXMenuButton ×1, AXProgressIndicator ×3, AXRow ×3, AXTable ×1 |
| search | not captured | AXButton ×3, AXList (collection view) ×1, AXMenuButton ×1 |
| detail | AXButton ×12 | AXButton ×11, AXSortButton (column header) ×4, AXList (collection view) ×1, AXMenuButton ×1, AXProgressIndicator ×2, AXRow ×3, AXTable ×1 |
| player | AXButton ×14, AXSlider ×2 | AXButton ×11, AXSortButton (column header) ×2, AXCheckBox (toggle) ×1, AXMenuButton ×1, AXPopUpButton ×1, AXProgressIndicator ×1, AXRow ×3, AXSlider ×2, AXTable ×1 |
| mini-player | AXButton ×6, AXSlider ×1 | AXButton ×6, AXPopUpButton ×1, AXSlider ×1 |
| downloads | AXButton ×5 | AXButton ×4, AXSortButton (column header) ×6, AXMenuButton ×1, AXProgressIndicator ×1, AXRow ×1, AXTable ×1 |
