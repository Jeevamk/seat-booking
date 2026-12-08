// Remembers an active seat hold in sessionStorage, so the checkout page
// still works after a page refresh. sessionStorage belongs to one browser
// tab and is cleared when the tab closes.

const key = (bookingId) => `hold:${bookingId}`

/**
 * Saves the hold returned by POST /api/shows/{id}/holds.
 *
 * The countdown must not trust this computer's clock, which can be wrong.
 * Both times in the response come from the server, so their difference is
 * exactly how long the hold lasts. We start that many milliseconds from
 * "now" on this computer.
 */
export function saveHold({ booking, hold_token }) {
  const durationMs = new Date(booking.hold_expires_at) - new Date(booking.created_at)
  const hold = { booking, token: hold_token, durationMs, deadline: Date.now() + durationMs }
  sessionStorage.setItem(key(booking.id), JSON.stringify(hold))
  return hold
}

/** Returns the saved hold for this booking, or null. */
export function loadHold(bookingId) {
  try {
    return JSON.parse(sessionStorage.getItem(key(bookingId)))
  } catch {
    return null
  }
}

export function clearHold(bookingId) {
  sessionStorage.removeItem(key(bookingId))
}
