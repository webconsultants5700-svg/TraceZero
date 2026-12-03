/**
 * Small formatting helpers.
 *
 * `Intl` is used rather than a date library: the dashboard needs one relative
 * timestamp and one absolute date, and a dependency for that would be silly.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Human-readable past timestamp. Falls back to an absolute date past a week. */
export function formatRelativeTime(iso: string, now: number = Date.now()): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return 'unknown time'

  const diff = now - parsed
  // Clock skew can put a stored record slightly in the future; don't print "-3m ago".
  if (diff < MINUTE) return 'just now'
  if (diff < HOUR) {
    const minutes = Math.floor(diff / MINUTE)
    return `${minutes} min ago`
  }
  if (diff < DAY) {
    const hours = Math.floor(diff / HOUR)
    return `${hours} hr${hours === 1 ? '' : 's'} ago`
  }
  if (diff < 7 * DAY) {
    const days = Math.floor(diff / DAY)
    return `${days} day${days === 1 ? '' : 's'} ago`
  }
  return formatDate(iso)
}

export function formatDate(iso: string): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return 'unknown date'
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parsed)
}

export function formatDateTime(iso: string): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return 'unknown date'
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed)
}

/** "1 finding" / "4 findings" — avoids the `s` typo class of bug. */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`
}
