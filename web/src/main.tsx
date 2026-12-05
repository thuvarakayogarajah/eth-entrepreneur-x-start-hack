import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './i18n'
import App from './App.tsx'
import { loadEngine } from './lib/engine'
import { SoundProvider } from './lib/SoundProvider'
import { applyTheme, followSystem, readThemePref } from './lib/theme'

// Light / dark mode: the remembered choice, or the device setting ("system"). shadcn uses the .dark class.
applyTheme(readThemePref())
followSystem(() => readThemePref())

// Start the in-browser rules engine while the first screen renders (the first answer is then instant).
loadEngine().catch(err => console.error('Rules engine failed to start', err))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SoundProvider>
      <App />
    </SoundProvider>
  </StrictMode>,
)
