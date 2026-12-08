// Formatting helpers. All times are shown in Indian time (IST), because
// every theatre is in India, whatever time zone the visitor's computer uses.

const TIME_ZONE = 'Asia/Kolkata'

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
// en-CA formats dates as YYYY-MM-DD, handy as a key for "which day".
const dayKeyFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
})
const dayPartsFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short',
})

/** "2026-12-08T16:30:00Z" -> "22:00" */
export function formatTime(iso) {
  return timeFormat.format(new Date(iso))
}

export function formatTimeRange(startIso, endIso) {
  return `${formatTime(startIso)} – ${formatTime(endIso)}`
}

/** The IST calendar day of a moment, as "2026-12-08". */
export function dayKey(iso) {
  return dayKeyFormat.format(new Date(iso))
}

/** { dow: "Tue", num: "8", mon: "Dec" } */
export function dayParts(iso) {
  const parts = {}
  for (const part of dayPartsFormat.formatToParts(new Date(iso))) {
    parts[part.type] = part.value
  }
  return { dow: parts.weekday, num: parts.day, mon: parts.month }
}

/** "Tue 8 Dec" */
export function formatDay(iso) {
  const { dow, num, mon } = dayParts(iso)
  return `${dow} ${num} ${mon}`
}

/** Booking ids as the user sees them: 42 -> "#0042" */
export function bookingRef(id) {
  return `#${String(id).padStart(4, '0')}`
}

export function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

/**
 * The same rule as the backend's NormalizePhone, so the form can warn
 * before sending. Returns the 10-digit number, or '' if it is not valid.
 * The backend checks again: this is only for a faster message.
 */
export function normalizePhone(raw) {
  if (!/^[\d\s\-+()]*$/.test(raw)) return ''
  let digits = raw.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  return digits.length === 10 ? digits : ''
}

/** Sorts seat labels row first, then number: A2 before A10. */
export function compareSeatLabels(a, b) {
  const row = a.match(/^[A-Z]+/)[0].localeCompare(b.match(/^[A-Z]+/)[0])
  return row !== 0 ? row : parseInt(a.replace(/^[A-Z]+/, ''), 10) - parseInt(b.replace(/^[A-Z]+/, ''), 10)
}
