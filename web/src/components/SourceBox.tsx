import { useTranslation } from 'react-i18next'

import type { CantonSource } from '@/demo/engine'

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 rounded-r-lg border-l-4 border-primary bg-muted px-4 py-3 text-sm">
      <div className="mb-1 font-semibold">{title}</div>
      {children}
    </div>
  )
}

/** Placeholder source for the demo vaccination rules. */
export function RuleSourceBox() {
  const { t } = useTranslation()
  return (
    <Box title={t('card.source')}>
      <div>
        {t('card.document')}: {t('card.ruleDoc')}
      </div>
      <div>
        {t('card.version')}: DEMO · {t('card.date')}: n/a
      </div>
      <div>
        {t('card.passage')}: {t('card.rulePassage')}
      </div>
    </Box>
  )
}

/** Real cantonal source from data/cantons.json. */
export function CantonSourceBox({ source }: { source: CantonSource }) {
  const { t } = useTranslation()
  return (
    <Box title={t('card.cantonSource')}>
      <div>
        {t('card.document')}:{' '}
        <a className="underline underline-offset-2" href={source.url} target="_blank" rel="noreferrer">
          {source.title}
        </a>
      </div>
      <div>
        {t('card.date')}: {source.date}
      </div>
      <div>
        {t('card.generalConditions')}: {source.generalConditions}
      </div>
      {source.note && (
        <div>
          {t('card.note')}: {source.note}
        </div>
      )}
      <div>
        {t('card.pharmaSuisse')}: {t(`perm.${source.pharmaSuisse}`)}
      </div>
    </Box>
  )
}
