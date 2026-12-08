// The customer's city and (optionally) their position.
// The city is kept in localStorage, so the next visit opens the same city.
// The position is kept only for this tab (sessionStorage): it is more
// private, and people move around.

const CITY_KEY = 'city'
const POSITION_KEY = 'position'

export function loadCity() {
  return localStorage.getItem(CITY_KEY) || ''
}
export function saveCity(city) {
  localStorage.setItem(CITY_KEY, city)
}

export function loadPosition() {
  try {
    return JSON.parse(sessionStorage.getItem(POSITION_KEY))
  } catch {
    return null
  }
}
export function savePosition(position) {
  sessionStorage.setItem(POSITION_KEY, JSON.stringify(position))
}

/**
 * Asks the browser where the user is. Resolves to { lat, lng }.
 * The browser shows its own "Allow location?" prompt; nothing is sent
 * anywhere unless the user allows it. Rejects with a readable message.
 */
export function detectPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This browser cannot share your location. Please pick a city.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        const messages = {
          1: 'Location permission was denied. Please pick a city instead.', // PERMISSION_DENIED
          2: 'Your location is not available right now. Please pick a city.', // POSITION_UNAVAILABLE
          3: 'Finding your location took too long. Please pick a city.', // TIMEOUT
        }
        reject(new Error(messages[err.code] ?? messages[2]))
      },
      { timeout: 10_000, maximumAge: 10 * 60_000 },
    )
  })
}

/** 3.24 -> "3.2 km", 0.4 -> "400 m", 120.6 -> "121 km" */
export function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`
  if (km < 10) return `${km.toFixed(1)} km`
  return `${Math.round(km)} km`
}
