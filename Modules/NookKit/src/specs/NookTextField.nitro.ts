import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NookTextField'

/** NSTextField, or NSSecureTextField when `secure`. */
@iOS({ language: 'swift', implementation: { className: 'HybridNookTextField' } })
export declare class NookTextField extends View {
  public constructor()
  text: string
  placeholder?: string
  secure: boolean
  disabled: boolean
  accessibilityLabel?: string
  setOnChange(listener?: (text: string) => void): void
  setOnSubmit(listener?: () => void): void
  /** Escape (cancelOperation:) while the field is editing. */
  setOnCancel(listener?: () => void): void
  focus(): boolean
}
