import { useEffect, useState } from 'react'
import { api } from './api.js'

// Temporary page: proves the frontend can talk to the backend.
// It will be replaced by the real screens once the design is ready.
export default function App() {
  const [theatres, setTheatres] = useState([])
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.getTheatres()
      .then(setTheatres)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <p>Loading theatres...</p>
  if (error) return <p style={{ color: 'crimson' }}>{error}</p>

  return (
    <main style={{ fontFamily: 'system-ui', padding: 24 }}>
      <h1>Theatres</h1>
      <ul>
        {theatres.map((theatre) => (
          <li key={theatre.id}>
            {theatre.name}, {theatre.city} ({theatre.total_seats} seats)
          </li>
        ))}
      </ul>
    </main>
  )
}
