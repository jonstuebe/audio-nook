import { iOS, type HybridObject } from 'nitro-core'
import type { NookColors } from './NookTypes'

export * from '#nitro/NookSystem'

/** macOS's semantic colours, and word when the user changes them (accent, contrast). */
@iOS({ language: 'swift', implementation: { className: 'HybridNookSystem' } })
export declare class NookSystem extends HybridObject {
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
}
