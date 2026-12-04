import { useTranslation } from 'react-i18next'

import type { Evaluation, Msg, PharmacyDecision } from '@/demo/engine'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function formatDate(iso: string, lang: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(lang === 'en' ? 'en-GB' : `${lang}-CH`, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/** Translate engine messages: ISO dates are formatted for the current language, `k.*` values are translated. */
export function useMessages() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const msg = (m: Msg) => {
    const params: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(m.params ?? {})) {
      params[k] = typeof v === 'string' && ISO_DATE.test(v) ? formatDate(v, lang) : typeof v === 'string' && v.startsWith('k.') ? t(v) : v
    }
    return t(m.key, params)
  }
  return { t, lang, msg, date: (iso: string) => formatDate(iso, lang) }
}

/** Text for the "given in this pharmacy" column. */
export function pharmacyText(
  t: (k: string) => string,
  r: Evaluation,
  c: PharmacyDecision,
): string {
  if (r.status === 'DOCTOR') return t('card.doctor')
  if (r.status === 'UNKNOWN') return t('status.UNKNOWN')
  if (r.status !== 'DUE') return t('card.na')
  return c.ok === true ? t('card.allowed') : c.ok === false ? t('card.doctor') : t('status.UNKNOWN')
}
