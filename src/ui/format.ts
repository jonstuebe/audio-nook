// The words app.contract and library.contract show for times, sizes and progress.
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}
export function lengthText(seconds: number): string {
  const m = Math.round(seconds / 60)
  if (m < 60) return `${m}m`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}
export const percentText = (p: number) => `${Math.round(p * 100)}%`
export const progressText = (p: number) => (p >= 1 ? 'Finished' : p > 0 ? `${percentText(p)} listened` : 'Not started')
export const booksText = (n: number) => `${n} ${n === 1 ? 'book' : 'books'}`
export function sizeText(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`
  return `${bytes} B`
}
export const leftText = (duration: number, progress: number) => `${lengthText(duration * (1 - progress))} left`
