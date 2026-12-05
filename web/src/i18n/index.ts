import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import de from './locales/de.json'
import en from './locales/en.json'
import fr from './locales/fr.json'
import it from './locales/it.json'

// Order shown in the language menu.
export const languages = ['de', 'fr', 'it', 'en'] as const
export type Language = (typeof languages)[number]

// All strings are bundled; no runtime fetching or machine translation.
void i18n.use(initReactI18next).init({
  resources: {
    de: { translation: de },
    fr: { translation: fr },
    en: { translation: en },
    it: { translation: it },
  },
  lng: 'de',
  fallbackLng: false,
  interpolation: { escapeValue: false },
})

export default i18n
