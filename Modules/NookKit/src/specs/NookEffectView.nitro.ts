import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NookEffectView'

/** NSVisualEffectView behind its children. */
@iOS({ language: 'swift', implementation: { className: 'HybridNookEffectView' } })
export declare class NookEffectView extends View {
  public constructor()
  /** 'sidebar', 'headerView', 'windowBackground', 'contentBackground', 'underPageBackground', 'hudWindow' or 'popover'. */
  material: string
  /** Blends with what is behind the window rather than inside it. */
  behindWindow: boolean
}
