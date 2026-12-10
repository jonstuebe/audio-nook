/** One column of a `NookTable`. */
export interface NookTableColumn {
  id: string
  title: string
  /** Starting width in points. */
  width: number
  minWidth?: number
  /** 'text' (the default), 'image' (the cell is an image URL or file path) or 'progress' (0…1). */
  kind?: string
  /** 'left' (the default), 'right' or 'center'. */
  align?: string
  /** The column grows with the table. */
  grows?: boolean
  /** Secondary (grey) text. */
  secondary?: boolean
  /** Monospaced digits, for times and sizes. */
  numeric?: boolean
}

/** One row of a `NookTable`; `cells` follows the columns. */
export interface NookTableRow {
  id: string
  cells: string[]
  /** Draws the row's text in bold, such as the chapter playing. */
  bold?: boolean
}

/** One cell of a `NookGrid`. */
export interface NookGridItem {
  id: string
  title: string
  subtitle: string
  /** A label above the image, such as "BOOK 2". */
  caption?: string
  /** Cover URL or file path; empty shows the title on a placeholder. */
  image: string
  /** 0…1 shows a progress bar under the subtitle; below 0 shows none. */
  progress: number
  /** Text after the progress bar, such as "45%" or "Finished". */
  progressText?: string
  /** 'square' (the default) or 'circle' (an author's photo). */
  shape?: string
  /** Shows a Play button on hover. */
  playable?: boolean
}

/** macOS's semantic colours resolved for one appearance, as #rrggbbaa. */
export interface NookColors {
  label: string
  secondaryLabel: string
  tertiaryLabel: string
  quaternaryLabel: string
  accent: string
  windowBackground: string
  controlBackground: string
  underPageBackground: string
  separator: string
  grid: string
  red: string
  fill: string
  secondaryFill: string
  selectedContentBackground: string
  unemphasizedSelectedContentBackground: string
  shadow: string
}

/** One row of the Downloads popover. */
export interface NookDownloadRow {
  id: string
  title: string
  /** The line under the bar: "12.4 MB of 30 MB · 2 min left", "Paused · 41%", "18.2 MB". */
  status: string
  /** Cover URL or file path. */
  cover: string
  /** 0…1 for a bar; -1 for an indeterminate (queued) bar; -2 for none (finished, failed). */
  progress: number
  /** 'downloading' | 'queued' | 'paused' | 'done' | 'failed': which buttons the row offers. */
  state: string
}
