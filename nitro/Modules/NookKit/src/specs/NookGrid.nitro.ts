import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { NookGridItem } from './NookTypes'

export * from '#nitro/NookGrid'

/** NSCollectionView of covers with titles, as a wrapping grid or a sideways shelf. */
@iOS({ language: 'swift', implementation: { className: 'HybridNookGrid' } })
export declare class NookGrid extends View {
  public constructor()
  items: NookGridItem[]
  itemWidth: number
  /** One row that scrolls sideways. */
  horizontal: boolean
  selectedId?: string
  accessibilityLabel?: string
  setOnSelect(listener?: (id: string) => void): void
  /** Double-click or Return. */
  setOnActivate(listener?: (id: string) => void): void
  setOnPlay(listener?: (id: string) => void): void
  /** Called when scrolling comes within a screen of the end (or the rows don't fill the view), once
   * per content height: for loading the next page. */
  setOnNearEnd(listener?: () => void): void
  setOnContextMenu(listener?: (id: string, x: number, y: number) => void): void
}
