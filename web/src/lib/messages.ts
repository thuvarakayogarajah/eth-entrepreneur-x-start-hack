import { useTranslation } from 'react-i18next'

import type { Msg } from '@/demo/engine'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function formatDate(iso: string, lang: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(lang === 'en' ? 'en-GB' : `${lang}-CH`, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/**
 * Translate engine messages: ISO dates are formatted for the language, `k.*` values are translated.
 * Pass `lng` to render in a fixed language (patient view), independent of the pharmacist's UI language.
 */
export function useMessages(lng?: string) {
  const { t: uiT, i18n } = useTranslation()
  const lang = lng ?? i18n.language
  const t = lng ? i18n.getFixedT(lng) : uiT
  const msg = (m: Msg) => {
    const params: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(m.params ?? {})) {
      params[k] =
        typeof v === 'string' && ISO_DATE.test(v) ? formatDate(v, lang) : typeof v === 'string' && v.startsWith('k.') ? t(v) : v
    }
    return t(m.key, params)
  }
  return { t, lang, msg, date: (iso: string) => formatDate(iso, lang) }
}
