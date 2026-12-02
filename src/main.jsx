import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import './index.css'
import App from './App.jsx'
import { captureUtmsFromUrl } from './lib/utmAttribution'

// Persist UTMs / fbclid / gclid the very first thing we do, so any later
// registration (even after refresh) carries the campaign that brought the
// user in.
captureUtmsFromUrl()

// Bingo cards page: installed as its own app ("Bingo Jackpoints") that opens this member's personal
// link. Done before React so the browser reads this manifest, and the install prompt is kept for the page.
if (window.location.pathname.startsWith('/mis-cartones/')) {
  const origen = window.location.origin
  const manifest = {
    name: 'Bingo Jackpoints', short_name: 'Bingo', lang: 'es-AR', display: 'standalone',
    id: `${origen}/mis-cartones/`, start_url: window.location.href.split('#')[0], scope: `${origen}/mis-cartones/`,
    theme_color: '#2a0810', background_color: '#1a0508',
    icons: [
      { src: `${origen}/bingo/icono-192.png`, sizes: '192x192', type: 'image/png' },
      { src: `${origen}/bingo/icono-512.png`, sizes: '512x512', type: 'image/png' },
    ],
  }
  const link = document.querySelector('link[rel="manifest"]')
  if (link) link.href = `data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest))}`
  const icono = document.querySelector('link[rel="apple-touch-icon"]')
  if (icono) icono.href = '/bingo/icono-192.png'
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__bingoInstalar = e; window.dispatchEvent(new Event('bingo-instalable')) })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HelmetProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </HelmetProvider>
  </StrictMode>,
)
