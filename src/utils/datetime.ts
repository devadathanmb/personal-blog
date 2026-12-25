import { SITE } from '../config'

/**
 * Formats a given date into a human-readable string, as the day it was for the
 * author: builds run in UTC, where a late evening is still the day before.
 */
export function formatDate(d: Date | string, showYear = true) {
  const date = typeof d === 'string' ? new Date(d) : d
  if (isNaN(date.getTime())) throw new Error('Invalid Date')

  const options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    timeZone: SITE.timezone,
    ...(showYear && { year: 'numeric' }),
  }

  return date.toLocaleDateString(SITE.lang, options)
}

/**
 * Gets the year of a given date, for the author.
 */
export function getYear(date: Date): string {
  return date.toLocaleDateString('en', {
    year: 'numeric',
    timeZone: SITE.timezone,
  })
}

/**
 * Retrieves the current time formatted as a string in 'HH:MM:SS' format.
 * Used by plugins/remark-generate-og-image.ts
 */
export function getCurrentFormattedTime() {
  const now = new Date()
  const hours = now.getHours().toString().padStart(2, '0')
  const minutes = now.getMinutes().toString().padStart(2, '0')
  const seconds = now.getSeconds().toString().padStart(2, '0')

  return `${hours}:${minutes}:${seconds}`
}

/**
 * Returns a human-readable relative time string from a Unix timestamp (seconds).
 */
export function getRelativeTime(uts: number): string {
  // A visitor's clock can run behind the server's.
  const diffSeconds = Math.max(0, Math.floor(Date.now() / 1000 - uts))
  if (diffSeconds < 60) return `${diffSeconds}s ago`
  const diffMinutes = Math.floor(diffSeconds / 60)
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays}d ago`
}
