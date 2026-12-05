import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './i18n'
import App from './App.tsx'
import { loadEngine } from './lib/engine'
import { SoundProvider } from './lib/SoundProvider'

// Follow the system light/dark setting (shadcn uses the .dark class).
const dark = window.matchMedia('(prefers-color-scheme: dark)')
const applyTheme = () => document.documentElement.classList.toggle('dark', dark.matches)
applyTheme()
dark.addEventListener('change', applyTheme)

// Start the in-browser rules engine while the first screen renders (the first answer is then instant).
loadEngine().catch(err => console.error('Rules engine failed to start', err))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SoundProvider>
      <App />
    </SoundProvider>
  </StrictMode>,
)
