import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { NookTableColumn, NookTableRow } from './NookTypes'

export * from '#nitro/NookTable'

/** NSTableView in an NSScrollView. */
@iOS({ language: 'swift', implementation: { className: 'HybridNookTable' } })
export declare class NookTable extends View {
  public constructor()
  columns: NookTableColumn[]
  rows: NookTableRow[]
  selectedId?: string
  headerVisible: boolean
  rowHeight: number
  /** false: the table is as tall as its rows, and scrolling passes to the page around it. */
  scrollable: boolean
  alternatingRows: boolean
  accessibilityLabel?: string
  setOnSelect(listener?: (id: string) => void): void
  /** Double-click or Return. */
  setOnActivate(listener?: (id: string) => void): void
  /** Right-click on a row, at x, y in the table's coordinates. */
  /** Called when scrolling comes within a screen of the end (or the rows don't fill the view), once
   * per content height: for loading the next page. */
  setOnNearEnd(listener?: () => void): void
  setOnContextMenu(listener?: (id: string, x: number, y: number) => void): void
}
