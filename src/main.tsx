import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope/wght.css'
import './index.css'
import App from './App.tsx'
import { initPrivacy } from './lib/privacy'
import { initTheme } from './lib/theme'
import { initUpdates } from './lib/update'

initPrivacy()
initTheme()
initUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
