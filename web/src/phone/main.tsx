import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { SmartphoneIcon } from 'lucide-react'

import '../index.css'
import '../glass.css'
import { applyTheme, currentTheme } from '@/lib/theme'

applyTheme(currentTheme())

// The QR code links here. A phone camera that opens the link only learns to use the app; the test stand-in for the
// mobile app (PhoneTest, fictional booklet) exists in development only and is left out of the production build.
const HINT: Record<string, [string, string]> = {
  de: ['Bitte mit der App scannen', 'Öffnen Sie die App Helvaxtia Scan und scannen Sie den Code am Bildschirm der Apotheke.'],
  fr: ["Veuillez scanner avec l'app", "Ouvrez l'app Helvaxtia Scan et scannez le code affiché à l'écran de la pharmacie."],
  it: ["Scansionare con l'app", "Aprite l'app Helvaxtia Scan e scansionate il codice sullo schermo della farmacia."],
  en: ['Please scan with the app', "Open the Helvaxtia Scan app and scan the code on the pharmacy's screen."],
}

function AppHint() {
  const [title, text] = HINT[navigator.language.slice(0, 2)] ?? HINT.de
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-4 px-4 py-8 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground">
        <SmartphoneIcon aria-hidden className="size-7" />
      </span>
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
    </main>
  )
}

async function page(): Promise<ReactNode> {
  if (!import.meta.env.DEV) return <AppHint />
  const { PhoneTest } = await import('./PhoneTest')
  return <PhoneTest />
}

createRoot(document.getElementById('root')!).render(<StrictMode>{await page()}</StrictMode>)
