// Every call to the Go API goes through this file, so the rest of the
// app never deals with URLs, JSON or status codes directly.

// ApiError carries what the backend sent in {"error": {code, message, details}}.
// Components show `message` to the user and use `code` to decide what to do,
// for example code === 'seats_unavailable' -> reload the seat map.
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let response
  try {
    response = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    // fetch only throws when the server could not be reached at all.
    throw new ApiError(0, 'network_error', 'Cannot reach the server. Please check your connection and try again.')
  }

  if (response.status === 204) {
    return null // No Content: nothing to read
  }

  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const error = data?.error
    throw new ApiError(
      response.status,
      error?.code ?? 'unknown_error',
      error?.message ?? 'Something went wrong. Please try again.',
      error?.details,
    )
  }
  return data
}

export const api = {
  getTheatres: () => request('/api/theatres'),
  getShows: (theatreId) => request(`/api/theatres/${theatreId}/shows`),
  getSeatMap: (showId) => request(`/api/shows/${showId}/seats`),

  holdSeats: (showId, seatIds) =>
    request(`/api/shows/${showId}/holds`, { method: 'POST', body: { seat_ids: seatIds } }),
  confirmBooking: (bookingId, holdToken, name, phone) =>
    request(`/api/bookings/${bookingId}/confirm`, {
      method: 'POST',
      body: { hold_token: holdToken, name, phone },
    }),
  releaseHold: (bookingId, holdToken) =>
    request(`/api/bookings/${bookingId}/release`, { method: 'POST', body: { hold_token: holdToken } }),

  findBookings: (phone) => request(`/api/bookings?phone=${encodeURIComponent(phone)}`),
  cancelBooking: (bookingId, phone) =>
    request(`/api/bookings/${bookingId}/cancel`, { method: 'POST', body: { phone } }),

  createShow: (show) => request('/api/admin/shows', { method: 'POST', body: show }),
}
