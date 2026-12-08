import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Where the Go API runs. The browser only ever talks to Vite (port 5173);
// Vite forwards every /api request to the API. Because the browser sees a
// single origin, no CORS setup is needed in the backend.
const apiUrl = process.env.API_URL || 'http://localhost:8081'

export default defineConfig({
  // tailwindcss() scans the JSX for class names like "bg-accent" and
  // generates only the CSS that is actually used.
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': apiUrl,
    },
  },
})
