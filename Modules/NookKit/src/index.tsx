// React components for NookKit's AppKit views: NSTextField/NSSecureTextField, NSTableView,
// NSCollectionView and NSVisualEffectView, and the system's semantic colours.
import { useCallback, useImperativeHandle, useLayoutEffect, useRef, type RefAttributes } from 'react'
import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NookEffectView as NativeEffectView } from './specs/NookEffectView.nitro'
import { NookGrid as NativeGrid } from './specs/NookGrid.nitro'
import { NookTable as NativeTable } from './specs/NookTable.nitro'
import { NookTextField as NativeTextField } from './specs/NookTextField.nitro'
import type { NookColors, NookDownloadRow, NookGridItem, NookTableColumn, NookTableRow } from './specs/NookTypes'

export { NookSystem } from './specs/NookSystem.nitro'
export type { NookColors, NookDownloadRow, NookGridItem, NookTableColumn, NookTableRow }

type NoChildren = Omit<SharedViewProps, 'children'>

interface TextFieldHostProps extends NoChildren {
  text: string
  placeholder: string | undefined
  secure: boolean
  disabled: boolean
  accessibilityLabel: string | undefined
}
interface TableHostProps extends NoChildren {
  columns: NookTableColumn[]
  rows: NookTableRow[]
  selectedId: string | undefined
  headerVisible: boolean
  rowHeight: number
  scrollable: boolean
  alternatingRows: boolean
  accessibilityLabel: string | undefined
}
interface GridHostProps extends NoChildren {
  items: NookGridItem[]
  itemWidth: number
  horizontal: boolean
  selectedId: string | undefined
  accessibilityLabel: string | undefined
}
interface EffectHostProps extends SharedViewProps {
  material: string
  behindWindow: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    NookTextField: { view: NativeTextField; props: TextFieldHostProps }
    NookTable: { view: NativeTable; props: TableHostProps }
    NookGrid: { view: NativeGrid; props: GridHostProps }
    NookEffectView: { view: NativeEffectView; props: EffectHostProps }
  }
}

const TextFieldHost = registerView('NookTextField', () => new NativeTextField(), {
  ...viewPropsSetters,
  text: (v, x) => { v.text = x },
  placeholder: (v, x) => { v.placeholder = x },
  secure: (v, x) => { v.secure = x },
  disabled: (v, x) => { v.disabled = x },
  accessibilityLabel: (v, x) => { v.accessibilityLabel = x },
})
const TableHost = registerView('NookTable', () => new NativeTable(), {
  ...viewPropsSetters,
  columns: (v, x) => { v.columns = x },
  rows: (v, x) => { v.rows = x },
  selectedId: (v, x) => { v.selectedId = x },
  headerVisible: (v, x) => { v.headerVisible = x },
  rowHeight: (v, x) => { v.rowHeight = x },
  scrollable: (v, x) => { v.scrollable = x },
  alternatingRows: (v, x) => { v.alternatingRows = x },
  accessibilityLabel: (v, x) => { v.accessibilityLabel = x },
})
const GridHost = registerView('NookGrid', () => new NativeGrid(), {
  ...viewPropsSetters,
  items: (v, x) => { v.items = x },
  itemWidth: (v, x) => { v.itemWidth = x },
  horizontal: (v, x) => { v.horizontal = x },
  selectedId: (v, x) => { v.selectedId = x },
  accessibilityLabel: (v, x) => { v.accessibilityLabel = x },
})
const EffectHost = registerView('NookEffectView', () => new NativeEffectView(), {
  ...viewPropsSetters,
  material: (v, x) => { v.material = x },
  behindWindow: (v, x) => { v.behindWindow = x },
})

/** Keeps the latest props for native callbacks registered once. */
function useLatest<T>(value: T) {
  const ref = useRef(value)
  useLayoutEffect(() => { ref.current = value })
  return ref
}

export interface TextFieldHandle { focus(): boolean }
export interface TextFieldProps extends NoChildren, RefAttributes<TextFieldHandle> {
  value: string
  placeholder?: string
  secure?: boolean
  disabled?: boolean
  accessibilityLabel?: string
  onChange?: (text: string) => void
  onSubmit?: () => void
  /** Escape while the field is editing; unset, Escape does what it does in a text field. */
  onCancel?: () => void
}

/** A standard text field (NSTextField), or a password field (NSSecureTextField) when `secure`. */
export function TextField(props: TextFieldProps) {
  const { value, placeholder, secure = false, disabled = false, accessibilityLabel, onChange, onSubmit, onCancel, ref, ...rest } = props
  const latest = useLatest(props)
  const native = useRef<NativeTextField | null>(null)
  useImperativeHandle(ref, () => ({ focus: () => native.current?.focus() ?? false }), [])
  const attach = useCallback((v: NativeTextField | null) => {
    native.current = v
    if (!v) return
    v.setOnChange((t) => latest.current.onChange?.(t))
    v.setOnSubmit(() => latest.current.onSubmit?.())
    // Only claim Escape when there is something to cancel; otherwise the field keeps it.
    if (latest.current.onCancel) v.setOnCancel(() => latest.current.onCancel?.())
    return () => { native.current = null; v.setOnChange(undefined); v.setOnSubmit(undefined); v.setOnCancel(undefined) }
  }, [latest])
  return <TextFieldHost {...rest} ref={attach} text={value} placeholder={placeholder} secure={secure} disabled={disabled} accessibilityLabel={accessibilityLabel} />
}

export interface TableProps extends NoChildren {
  columns: NookTableColumn[]
  rows: NookTableRow[]
  selectedId?: string
  headerVisible?: boolean
  rowHeight?: number
  /** false: as tall as its rows, inside a scrolling page. */
  scrollable?: boolean
  alternatingRows?: boolean
  accessibilityLabel?: string
  onSelect?: (id: string) => void
  onActivate?: (id: string) => void
  onContextMenu?: (id: string, at: { x: number; y: number; view: NativeTable }) => void
  /** Scrolling came within a screen of the end: load the next page. Give it from the first render. */
  onNearEnd?: () => void
}

/** A native table (NSTableView). */
export function Table(props: TableProps) {
  const { columns, rows, selectedId, headerVisible = true, rowHeight = 24, scrollable = true, alternatingRows = false, accessibilityLabel, onSelect, onActivate, onContextMenu, onNearEnd, ...rest } = props
  const latest = useLatest(props)
  const attach = useCallback((v: NativeTable | null) => {
    if (!v) return
    v.setOnSelect((id) => latest.current.onSelect?.(id))
    v.setOnActivate((id) => latest.current.onActivate?.(id))
    v.setOnContextMenu((id, x, y) => latest.current.onContextMenu?.(id, { x, y, view: v }))
    if (latest.current.onNearEnd) v.setOnNearEnd(() => latest.current.onNearEnd?.())
    return () => { v.setOnSelect(undefined); v.setOnActivate(undefined); v.setOnContextMenu(undefined); v.setOnNearEnd(undefined) }
  }, [latest])
  return (
    <TableHost {...rest} ref={attach} columns={columns} rows={rows} selectedId={selectedId} headerVisible={headerVisible}
      rowHeight={rowHeight} scrollable={scrollable} alternatingRows={alternatingRows} accessibilityLabel={accessibilityLabel} />
  )
}

export interface GridProps extends NoChildren {
  items: NookGridItem[]
  itemWidth?: number
  horizontal?: boolean
  selectedId?: string
  accessibilityLabel?: string
  onSelect?: (id: string) => void
  onActivate?: (id: string) => void
  onPlay?: (id: string) => void
  onContextMenu?: (id: string, at: { x: number; y: number; view: NativeGrid }) => void
  /** Scrolling came within a screen of the end: load the next page. Give it from the first render. */
  onNearEnd?: () => void
}

/** A native cover grid or shelf (NSCollectionView). */
export function Grid(props: GridProps) {
  const { items, itemWidth = 128, horizontal = false, selectedId, accessibilityLabel, onSelect, onActivate, onPlay, onContextMenu, onNearEnd, ...rest } = props
  const latest = useLatest(props)
  const attach = useCallback((v: NativeGrid | null) => {
    if (!v) return
    v.setOnSelect((id) => latest.current.onSelect?.(id))
    v.setOnActivate((id) => latest.current.onActivate?.(id))
    v.setOnPlay((id) => latest.current.onPlay?.(id))
    v.setOnContextMenu((id, x, y) => latest.current.onContextMenu?.(id, { x, y, view: v }))
    if (latest.current.onNearEnd) v.setOnNearEnd(() => latest.current.onNearEnd?.())
    return () => { v.setOnSelect(undefined); v.setOnActivate(undefined); v.setOnPlay(undefined); v.setOnContextMenu(undefined); v.setOnNearEnd(undefined) }
  }, [latest])
  return <GridHost {...rest} ref={attach} items={items} itemWidth={itemWidth} horizontal={horizontal} selectedId={selectedId} accessibilityLabel={accessibilityLabel} />
}

export interface EffectViewProps extends SharedViewProps {
  material?: 'sidebar' | 'headerView' | 'windowBackground' | 'contentBackground' | 'underPageBackground' | 'hudWindow' | 'popover' | 'titlebar'
  behindWindow?: boolean
}

/** A view on an NSVisualEffectView material, such as the sidebar's. */
export function EffectView({ material = 'sidebar', behindWindow = true, ...rest }: EffectViewProps) {
  return <EffectHost {...rest} material={material} behindWindow={behindWindow} />
}
