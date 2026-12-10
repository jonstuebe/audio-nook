import { iOS, type HybridObject } from 'nitro-core'
import type { NookColors, NookDownloadRow } from './NookTypes'

export * from '#nitro/NookSystem'

/** macOS's semantic colours, and word when the user changes them (accent, contrast). */
@iOS({ language: 'swift', implementation: { className: 'HybridNookSystem' } })
export declare class NookSystem extends HybridObject {
  /** The running app's bundle identifier (Bundle.main), to tell a dev build from release. */
  static bundleIdentifier(): string
  static colors(dark: boolean): NookColors
  static setOnColorsChange(listener?: () => void): void
  /** Hides or shows the app's main window (the one the NitroUI host opens), e.g. while signed out. */
  static setMainWindowVisible(visible: boolean): void
  /**
   * Enables every submenu in the menu bar (Playback ▸ Speed, View ▸ Sort By). nitro-ui-desktop leaves
   * a submenu's parent item without an action, and AppKit's auto-enabling then disables it.
   * Also turns off automatic window tabbing, which would add Show Tab Bar to the View menu.
   */
  static enableSubmenus(): void
  /**
   * Lets the menu bar answer key equivalents that have no modifier (Playback ▸ Play on Space) before
   * the focused control does. Without it the sidebar's outline swallows Space. Text editing keeps
   * the key.
   */
  static routeBareKeyEquivalents(): void
  /** Focuses the key window's toolbar search field (Edit ▸ Find, ⌘F). nitro-ui-desktop has no focus call for it. */
  static focusToolbarSearch(): void

  /**
   * Opens (or, when open, closes) an NSPopover of downloads under the toolbar item `toolbarItemId`
   * (a WindowToolbar item's id), as Safari's downloads button does. Each row offers Pause or
   * Resume, Cancel, and Show in Finder once finished; the header has Clear for finished rows.
   * `onAction` gets a row's id and 'pause' | 'resume' | 'cancel' | 'show' | 'open', or ('', 'clear').
   * nitro-ui-desktop has no popover.
   */
  static toggleDownloadsPopover(toolbarItemId: string, rows: NookDownloadRow[], onAction: (id: string, action: string) => void): void
  /** New rows for the popover while it is open; nothing when it is closed. */
  static updateDownloadsPopover(rows: NookDownloadRow[]): void
  static closeDownloadsPopover(): void
  /**
   * Draws overall progress on a toolbar button: a ring around a down arrow in the accent colour,
   * for 0…1; below 0 puts back the item's plain symbol. Survives the toolbar's rebuilds.
   */
  static setToolbarItemProgress(toolbarItemId: string, progress: number): void
}
