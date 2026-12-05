import { FileTextIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { CantonSource, SourceRef } from '@/lib/rules'

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-2 rounded-r-lg border-l-4 border-primary bg-muted px-4 py-3 text-sm leading-relaxed">
      <div className="mb-1 flex items-center gap-1.5 font-bold">
        <FileTextIcon aria-hidden className="size-4 shrink-0" />
        {title}
      </div>
      {children}
    </div>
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

/** Source with an exact quoted passage from an official document of the data pack. */
export function PassageSourceBox({ title, source }: { title: string; source: SourceRef }) {
  const { t } = useTranslation()
  return (
    <Box title={title}>
      <div>
        {t('card.document')}:{' '}
        {source.url ? (
          <a className="underline underline-offset-2" href={source.url} target="_blank" rel="noreferrer">
            {source.title}
          </a>
        ) : (
          source.title
        )}{' '}
        ({source.doc})
      </div>
      <div>
        {t('card.version')}: {source.version}
        {source.page > 0 && <> · {t('card.page', { p: source.page })}</>}
      </div>
      {source.passage && (
        <blockquote lang="de" className="mt-1 border-l-2 pl-3 italic">
          «{source.passage}»
        </blockquote>
      )}
    </Box>
  )
}
