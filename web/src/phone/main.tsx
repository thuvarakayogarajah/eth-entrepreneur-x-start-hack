import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import '../index.css'
import '../glass.css'
import { applyTheme, currentTheme } from '@/lib/theme'
import { PhoneTest } from './PhoneTest'

applyTheme(currentTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PhoneTest />
  </StrictMode>,
)
