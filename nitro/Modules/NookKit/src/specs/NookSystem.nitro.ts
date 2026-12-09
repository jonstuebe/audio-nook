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
}
