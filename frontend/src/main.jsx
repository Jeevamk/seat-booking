import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
// Shared styles first (colors, buttons, forms, animations). Each page
// imports its own stylesheet from src/styles, which loads after this one.
import './index.css'
import App from './App.jsx'

// Find <div id="root"> in index.html and let React draw the app inside it.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
