import { CircleAlertIcon, CircleCheckIcon, PenLineIcon, TagIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { components } from '@/api/schema'
import type { BookletResult } from '@/lib/bookletApi'
import { cn } from '@/lib/utils'

type Entry = BookletResult['entries'][number]
type EntryDate = components['schemas']['EntryDate']
type Precision = components['schemas']['DatePrecision']

/** A booklet date as the pharmacist would write it (dd.mm.yyyy), only as precise as the booklet is. */
function formatBookletDate(iso: string, precision: Precision) {
  const [y, m, d] = iso.split('-')
  if (precision === 'Year') return y
  if (precision === 'Month') return `${m}.${y}`
  return `${d}.${m}.${y}`
}

function DateCell({ date }: { date: EntryDate }) {
  const { t } = useTranslation()
  if (date.value) return <>{formatBookletDate(date.value, date.precision)}</>
  // Ambiguous ("19/1.16"): every candidate, never one picked silently.
  if (date.candidates.length > 0)
    return (
      <span title={t('booklet.list.ambiguous')}>
        {date.candidates.map(c => formatBookletDate(c.date, c.precision)).join(` ${t('booklet.list.or')} `)}
      </span>
    )
  return <span className="text-muted-foreground">{t('booklet.list.noDate')}</span>
}

function EntryRow({ e }: { e: Entry }) {
  const { t } = useTranslation()
  const review = e.confidence === 'NeedsReview'
  const label = e.label?.brand ? [e.label.brand, e.label.subtitle].filter(Boolean).join(' ') : null
  const dose = Number(e.doseNumber) || null
  const total = Number(e.doseTotal) || null
  return (
    <li className={cn('rounded-lg border p-2.5', review && 'border-status-doc/60 bg-status-doc-bg/40')}>
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 font-bold tabular-nums">
          <DateCell date={e.date} />
        </span>
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-sm font-bold',
            review ? 'bg-status-doc-bg text-status-doc' : 'bg-status-ok-bg text-status-ok',
          )}
        >
          {review ? <CircleAlertIcon aria-hidden className="size-4" /> : <CircleCheckIcon aria-hidden className="size-4" />}
          {review ? t('booklet.list.check') : t('booklet.list.sure')}
        </span>
      </div>

      {/* What is written, verbatim: the pharmacist compares it with the booklet. */}
      <p className="mt-1 text-sm break-words">
        <span className="text-muted-foreground">{t('booklet.list.read')}: </span>
        {label ?? e.productRaw ?? <span className="text-muted-foreground">{t('booklet.list.nothing')}</span>}
        {label && e.productRaw && e.productRaw !== label && <span className="text-muted-foreground"> · {e.productRaw}</span>}
        {e.date.raw && <span className="text-muted-foreground"> · „{e.date.raw}“</span>}
      </p>

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm">
        <span className="text-muted-foreground">{t('booklet.list.countsFor')}:</span>
        {e.antigens.length > 0 ? (
          e.antigens.map(a => (
            <span key={a} className="rounded bg-muted px-1.5 py-0.5">
              {t(`antigen.${a}`, { defaultValue: a })}
            </span>
          ))
        ) : (
          <span className="rounded bg-status-doc-bg px-1.5 py-0.5 font-bold text-status-doc">{t('booklet.list.unmapped')}</span>
        )}
        {(e.match === 'Partial' || e.match === 'Fuzzy') && (
          <span className="text-status-doc">({t(`booklet.list.match.${e.match}`)})</span>
        )}
      </div>

      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          {e.source === 'Label' ? <TagIcon aria-hidden className="size-4" /> : <PenLineIcon aria-hidden className="size-4" />}
          {t(`booklet.list.source.${e.source}`)}
        </span>
        {dose && <span>{total ? t('booklet.list.doseOf', { n: dose, total }) : t('booklet.list.dose', { n: dose })}</span>}
        {e.booster && <span>{t('booklet.list.booster')}</span>}
        {e.provenance !== 'Original' && <span>{t(`booklet.list.provenance.${e.provenance}`)}</span>}
        <span className="ml-auto">{t('booklet.list.where', { page: e.page, row: e.row })}</span>
      </p>
    </li>
  )
}

/**
 * Everything the reader found, in booklet order (page, row): date, the text as written, what it counts for, where the
 * information came from (printed label or handwriting) and whether it is certain. Read-only; checking and correcting
 * comes in the review step.
 */
export function BookletEntries({ result }: { result: BookletResult }) {
  const { t } = useTranslation()
  const entries = [...result.entries].sort((a, b) => Number(a.page) - Number(b.page) || Number(a.row) - Number(b.row))
  const birth = result.birthdate
  return (
    <section className="mt-4" aria-labelledby="booklet-list-title">
      <h3 id="booklet-list-title" className="font-bold">
        {t('booklet.list.title')}
      </h3>

      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">{t('booklet.list.birthdate')}</dt>
        <dd className="font-bold">
          {birth.value
            ? formatBookletDate(birth.value, 'Day')
            : birth.raw
              ? `„${birth.raw}“`
              : t('booklet.list.birthdateMissing')}
          {(birth.value || birth.raw) && birth.confidence !== 'high' && (
            <span className="ml-1.5 font-normal text-status-doc">({t('booklet.list.check')})</span>
          )}
        </dd>
        {result.missingVaccines.length > 0 && (
          <>
            <dt className="text-muted-foreground">{t('booklet.list.noEntry')}</dt>
            <dd>{result.missingVaccines.map(v => t(`vaccine.${v}`)).join(', ')}</dd>
          </>
        )}
      </dl>

      {/* The birthdate warning is already shown next to the birthdate. */}
      {result.warnings.some(w => w !== 'BIRTHDATE_UNCERTAIN') && (
        <ul className="mt-2 space-y-1 text-sm text-status-doc">
          {result.warnings.filter(w => w !== 'BIRTHDATE_UNCERTAIN').map((w, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}

      {entries.length === 0 ? (
        <p className="mt-2 rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">{t('booklet.list.empty')}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {entries.map(e => (
            <EntryRow key={e.id} e={e} />
          ))}
        </ul>
      )}
    </section>
  )
}
