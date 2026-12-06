import { useEffect, useRef, useState } from 'react'
import {
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  LightbulbIcon,
  PenLineIcon,
  PencilIcon,
  TagIcon,
  Undo2Icon,
  XIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/DateInput'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  bookletProducts,
  confirmBooklet,
  type BookletEntry,
  type BookletResult,
  type BookletReview,
  type CounterDose,
  type DatePrecision,
  type EntryDecision,
  type ProductChoice,
} from '@/lib/bookletApi'
import { REFERENCE_DATE } from '@/lib/rules'
import { cn } from '@/lib/utils'

type EntryDate = BookletEntry['date']

/** A booklet date as the pharmacist would write it (dd.mm.yyyy), only as precise as the booklet is. */
function formatBookletDate(iso: string, precision: DatePrecision | null) {
  const [y, m, d] = iso.split('-')
  if (precision === 'Year') return y
  if (precision === 'Month') return `${m}.${y}`
  return `${d}.${m}.${y}`
}

/** The entry as read, before any decision. */
function asRead(e: BookletEntry): EntryDecision {
  return { include: true, date: e.date.value, precision: e.date.precision, antigens: e.antigens, product: e.product, changed: false }
}

const SHOWN_ABOVE = ['BIRTHDATE_UNCERTAIN', 'PAGE_UNREADABLE', 'READ_TIMEOUT']

/** Can this be counted? Needs a date and at least one antigen. */
const usable = (d: EntryDecision) => !!d.date && d.antigens.length > 0

/** Must the pharmacist decide before the booklet counts? (R5.7) */
const blocks = (e: BookletEntry, review: BookletReview) => e.impact === 'ImpactsResult' && !review.decisions[e.id]

const antigenKey = (antigens: string[]) => [...antigens].sort().join(' ')

function DateCell({ date, decision }: { date: EntryDate; decision: EntryDecision }) {
  const { t } = useTranslation()
  if (decision.date) return <>{formatBookletDate(decision.date, decision.precision)}</>
  // Ambiguous ("19/1.16"): every candidate, never one picked silently.
  if (date.candidates.length > 0)
    return (
      <span title={t('booklet.list.ambiguous')}>
        {date.candidates.map(c => formatBookletDate(c.date, c.precision)).join(` ${t('booklet.list.or')} `)}
      </span>
    )
  return <span className="text-muted-foreground">{t('booklet.list.noDate')}</span>
}

function StateBadge({ e, decision }: { e: BookletEntry; decision?: EntryDecision }) {
  const { t } = useTranslation()
  const [tone, Icon, text] = decision
    ? decision.include
      ? (['ok', CircleCheckIcon, t(decision.changed ? 'booklet.review.changed' : 'booklet.review.confirmed')] as const)
      : (['muted', XIcon, t('booklet.review.left')] as const)
    : e.confidence === 'NeedsReview'
      ? (['doc', CircleAlertIcon, t('booklet.list.check')] as const)
      : (['ok', CircleCheckIcon, t('booklet.list.sure')] as const)
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-sm font-bold',
        tone === 'ok' && 'bg-status-ok-bg text-status-ok',
        tone === 'doc' && 'bg-status-doc-bg text-status-doc',
        tone === 'muted' && 'bg-muted text-muted-foreground',
      )}
    >
      <Icon aria-hidden className="size-4" />
      {text}
    </span>
  )
}

/** "Change": date as a field (or one of the read candidates), vaccine as a choice from the product table. */
function EntryEditor({ e, decision, preset, onSave, onCancel }: {
  e: BookletEntry
  decision: EntryDecision
  /** Vaccine already chosen (a suggestion the pharmacist clicked). */
  preset: ProductChoice | null
  onSave: (d: EntryDecision) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [date, setDate] = useState(decision.date ?? '')
  // Precision of a date typed or picked here (a booklet may give only "2015" or "06.2013"); null = untouched.
  const [typedPrecision, setTypedPrecision] = useState<DatePrecision | null>(null)
  const [antigens, setAntigens] = useState(preset?.antigens ?? decision.antigens)
  const [product, setProduct] = useState(preset?.product ?? decision.product)
  const [choices, setChoices] = useState<ProductChoice[] | null>(null)
  const [failed, setFailed] = useState(false)
  const dateRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    bookletProducts().then(
      c => live && setChoices(c),
      () => live && setFailed(true),
    )
    dateRef.current?.focus()
    return () => {
      live = false
    }
  }, [])

  // Suggestions first, then the whole table; the current vaccine is kept even if it is not in the table.
  const options = new Map<string, ProductChoice>()
  for (const s of e.suggestions) options.set(antigenKey(s.antigens), s)
  if (antigens.length > 0 && product) options.set(antigenKey(antigens), { product, antigens })
  for (const c of choices ?? []) if (!options.has(antigenKey(c.antigens))) options.set(antigenKey(c.antigens), c)
  const label = (c: ProductChoice) => `${c.antigens.map(a => t(`antigen.${a}`, { defaultValue: a })).join(', ')} · ${c.product}`

  const future = date > REFERENCE_DATE
  const ok = !!date && !future && antigens.length > 0
  // An untouched partial date ("06.2013") stays as precise as the booklet; a typed date is as precise as typed.
  const precision: DatePrecision | null = typedPrecision ?? (date === decision.date ? decision.precision : 'Day')

  return (
    <div className="mt-2 grid gap-2 rounded-md bg-muted/60 p-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <div>
        <label className="text-sm text-muted-foreground" htmlFor={`rev-date-${e.id}`}>
          {t('booklet.review.date')}
        </label>
        <DateInput
          ref={dateRef}
          id={`rev-date-${e.id}`}
          max={REFERENCE_DATE}
          value={date}
          partial
          precision={precision}
          aria-invalid={future}
          onChange={(iso, p) => {
            setDate(iso)
            setTypedPrecision(p)
          }}
        />
        {precision && precision !== 'Day' && date && (
          <p className="mt-1 text-sm text-muted-foreground">{t('booklet.review.partialDate', { d: formatBookletDate(date, precision) })}</p>
        )}
        {e.date.candidates.length > 1 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {e.date.candidates.map(c => (
              <Button key={c.date} size="sm" variant={date === c.date ? 'default' : 'outline'} onClick={() => {
                setDate(c.date)
                setTypedPrecision(c.precision)
              }}>
                {formatBookletDate(c.date, c.precision)}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="min-w-0">
        <span className="text-sm text-muted-foreground" id={`rev-vaccine-${e.id}`}>
          {t('booklet.review.vaccine')}
        </span>
        <Select
          value={antigens.length > 0 ? antigenKey(antigens) : ''}
          onValueChange={k => {
            const c = options.get(k)
            if (c) {
              setAntigens(c.antigens)
              setProduct(c.product)
            }
          }}
        >
          <SelectTrigger aria-labelledby={`rev-vaccine-${e.id}`} className="w-full">
            <SelectValue placeholder={t('booklet.review.chooseVaccine')} />
          </SelectTrigger>
          <SelectContent>
            {[...options.entries()].map(([k, c]) => (
              <SelectItem key={k} value={k}>
                {label(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {failed && <p className="mt-1 text-sm text-status-doc">{t('booklet.review.productsFailed')}</p>}
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button
          disabled={!ok}
          onClick={() => onSave({ include: true, date, precision, antigens, product, changed: true })}
        >
          <CheckIcon aria-hidden />
          {t('booklet.review.save')}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t('booklet.review.cancel')}
        </Button>
      </div>
    </div>
  )
}

/** Flags that are information only (they never make an entry uncertain; Flags.InfoOnly in the backend). */
const INFO_FLAGS = ['SAME_LOT_DIFFERENT_DATES', 'COPIED', 'DATE_AFTER_LABEL_EXP', 'PRODUCT_FUZZY', 'SINGLE_PASS', 'DATE_CORRECTED', 'DATE_REGROUPED', 'PRODUCT_PARTIAL', 'LABEL_SUBTITLE_MISMATCH', 'PAGE_HEADER_MISMATCH', 'PARTLY_ILLEGIBLE']

/** R4.6: why the entry is flagged, one sentence per flag, in the order of the list. */
function FlagReasons({ e, header }: { e: BookletEntry; header: string | null }) {
  const { t } = useTranslation()
  if (e.flags.length === 0) return null
  const params = { exp: e.label?.exp ?? '', header: header ?? '', product: e.product ?? '' }
  return (
    <ul className="mt-1.5 space-y-0.5 text-sm">
      {[...e.flags]
        .sort((a, b) => Number(INFO_FLAGS.includes(a)) - Number(INFO_FLAGS.includes(b)))
        .map(f => (
          <li key={f} className={cn('flex items-start gap-1.5', INFO_FLAGS.includes(f) ? 'text-muted-foreground' : 'text-status-doc')}>
            <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t(`booklet.flag.${f}`, { ...params, defaultValue: t('booklet.flag.other') })}
          </li>
        ))}
    </ul>
  )
}

function EntryRow({ e, header, decision, problem, editing, onDecide, onEdit }: {
  e: BookletEntry
  /** Printed header of the entry's page, for the page-header hint. */
  header: string | null
  decision: EntryDecision | undefined
  /** Why the confirmed entry could not be used (from the backend's checks). */
  problem: string | undefined
  editing: boolean
  onDecide: (d: EntryDecision | null) => void
  onEdit: (on: boolean) => void
}) {
  const { t } = useTranslation()
  const current = decision ?? asRead(e)
  const review = e.confidence === 'NeedsReview'
  const open = review && !decision
  const label = e.label?.brand ? [e.label.brand, e.label.subtitle].filter(Boolean).join(' ') : null
  const dose = Number(e.doseNumber) || null
  const total = Number(e.doseTotal) || null
  const left = decision && !decision.include
  const [preset, setPreset] = useState<ProductChoice | null>(null)

  function takeSuggestion(s: ProductChoice) {
    // One click when the date is clear; otherwise the editor opens with the vaccine already chosen.
    if (current.date) onDecide({ ...current, include: true, antigens: s.antigens, product: s.product, changed: true })
    else {
      setPreset(s)
      onEdit(true)
    }
  }

  function edit(on: boolean) {
    if (!on) setPreset(null)
    onEdit(on)
  }

  return (
    <li
      className={cn(
        'rounded-lg border p-2.5',
        open && e.impact === 'ImpactsResult' && 'border-status-doc/60 bg-status-doc-bg/40',
        left && 'opacity-70',
      )}
    >
      <div className="flex items-start gap-2">
        <span className={cn('min-w-0 flex-1 font-bold tabular-nums', left && 'line-through')}>
          <DateCell date={e.date} decision={current} />
        </span>
        <StateBadge e={e} decision={decision} />
      </div>

      {/* The area of the page around the row, next to what was read: the pharmacist compares without looking for the
          page. It shows a few rows (the model's row position can be off), so the right one is surely in it. */}
      {e.crop && (open || editing) && (
        <img
          src={e.crop}
          alt={t('booklet.review.cropAlt', { page: e.page, row: e.row })}
          className="mt-2 max-h-96 w-full rounded border object-contain object-left"
        />
      )}

      {/* What is written, verbatim. */}
      <p className="mt-1 text-sm break-words">
        <span className="text-muted-foreground">{t('booklet.list.read')}: </span>
        {label ?? e.productRaw ?? <span className="text-muted-foreground">{t('booklet.list.nothing')}</span>}
        {label && e.productRaw && e.productRaw !== label && <span className="text-muted-foreground"> · {e.productRaw}</span>}
        {e.date.raw && <span className="text-muted-foreground"> · „{e.date.raw}“</span>}
      </p>

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm">
        <span className="text-muted-foreground">{t('booklet.list.countsFor')}:</span>
        {current.antigens.length > 0 ? (
          current.antigens.map(a => (
            <span key={a} className="rounded bg-muted px-1.5 py-0.5">
              {t(`antigen.${a}`, { defaultValue: a })}
            </span>
          ))
        ) : (
          <span className="rounded bg-status-doc-bg px-1.5 py-0.5 font-bold text-status-doc">{t('booklet.list.unmapped')}</span>
        )}
        {!decision?.changed && (e.match === 'Partial' || e.match === 'Fuzzy') && (
          <span className="text-muted-foreground">({t(`booklet.list.match.${e.match}`)})</span>
        )}
        {decision?.changed && current.product && <span className="text-muted-foreground">({current.product})</span>}
      </div>

      {/* R4.6: the reason for every flag, while the entry is still to be checked. */}
      {(open || editing) && <FlagReasons e={e} header={header} />}

      {/* Really unsure date: the closest readings as one-tap choices (no typing). */}
      {open && !editing && e.date.candidates.length > 1 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">{t('booklet.review.pickDate')}:</span>
          {e.date.candidates.map(c => (
            <Button
              key={c.date}
              size="sm"
              variant="outline"
              onClick={() =>
                current.antigens.length > 0
                  ? onDecide({ ...current, include: true, date: c.date, precision: c.precision, changed: true })
                  : edit(true)
              }
            >
              {formatBookletDate(c.date, c.precision)}
            </Button>
          ))}
        </div>
      )}
      {/* R4.1: the other reading, as read, to take over with one click. */}
      {open && !editing &&
        e.alternatives.map(alt => (
          <div key={alt.pass} className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-muted-foreground">{t('booklet.review.otherReading')}:</span>
            <span className="font-bold">
              <DateCell date={alt.date} decision={{ ...asRead(e), date: alt.date.value, precision: alt.date.precision }} />
            </span>
            <span>
              · {alt.product ?? t('booklet.list.unmapped')}
              {alt.antigens.length > 0 && ` (${alt.antigens.map(a => t(`antigen.${a}`, { defaultValue: a })).join(', ')})`}
            </span>
            {alt.date.value && alt.antigens.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onDecide({
                    include: true,
                    date: alt.date.value,
                    precision: alt.date.precision,
                    antigens: alt.antigens,
                    product: alt.product,
                    changed: true,
                  })
                }
              >
                {t('booklet.review.takeThis')}
              </Button>
            )}
          </div>
        ))}

      {/* Unknown product: what it might be, by the written name only. Nothing counts until the pharmacist picks it. */}
      {open && !editing && e.suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm" title={t('booklet.review.suggestHint')}>
          <LightbulbIcon aria-hidden className="size-4 text-status-doc" />
          <span>{t('booklet.review.suggest')}</span>
          {e.suggestions.map(s => (
            <Button key={s.product} size="sm" variant="outline" onClick={() => takeSuggestion(s)}>
              {s.product} ({s.antigens.map(a => t(`antigen.${a}`, { defaultValue: a })).join(', ')})
            </Button>
          ))}
        </div>
      )}

      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          {e.source === 'Label' ? <TagIcon aria-hidden className="size-4" /> : <PenLineIcon aria-hidden className="size-4" />}
          {t(`booklet.list.source.${e.source}`)}
        </span>
        {dose && <span>{total ? t('booklet.list.doseOf', { n: dose, total }) : t('booklet.list.dose', { n: dose })}</span>}
        {e.booster && <span>{t('booklet.list.booster')}</span>}
        {e.provenance !== 'Original' && <span>{t(`booklet.list.provenance.${e.provenance}`)}</span>}
        {open && <span className="font-bold text-status-doc">{t(`booklet.review.impact.${e.impact}`)}</span>}
        <span className="ml-auto">{t('booklet.list.where', { page: e.page, row: e.row })}</span>
      </p>

      {problem && decision?.include !== false && (
        <p className="mt-1.5 flex items-start gap-1.5 text-sm font-bold text-status-doc">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t(`booklet.review.problem.${problem}`, { defaultValue: t('booklet.review.problem.other') })}
        </p>
      )}

      {editing ? (
        <EntryEditor
          e={e}
          decision={current}
          preset={preset}
          onSave={d => {
            onDecide(d)
            edit(false)
          }}
          onCancel={() => edit(false)}
        />
      ) : decision ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => onDecide(null)}>
            <Undo2Icon aria-hidden />
            {t('booklet.review.undo')}
          </Button>
          {decision.include && (
            <Button size="sm" variant="ghost" onClick={() => edit(true)}>
              <PencilIcon aria-hidden />
              {t('booklet.review.change')}
            </Button>
          )}
        </div>
      ) : (
        // R5.3: confirm, change, leave out. Certain entries get the same actions, smaller (R5.4: everything editable).
        <div className="mt-2 flex flex-wrap gap-2">
          {review && (
            <Button
              size="sm"
              disabled={!usable(current)}
              title={usable(current) ? undefined : t('booklet.review.cannotConfirm')}
              onClick={() => onDecide({ ...current, changed: false })}
            >
              <CheckIcon aria-hidden />
              {t('booklet.review.confirm')}
            </Button>
          )}
          <Button size="sm" variant={review ? 'outline' : 'ghost'} onClick={() => edit(true)}>
            <PencilIcon aria-hidden />
            {t('booklet.review.change')}
          </Button>
          <Button size="sm" variant={review ? 'outline' : 'ghost'} onClick={() => onDecide({ ...current, include: false, changed: false })}>
            <XIcon aria-hidden />
            {t('booklet.review.leaveOut')}
          </Button>
          {review && !usable(current) && (
            <span className="self-center text-sm text-muted-foreground">{t('booklet.review.cannotConfirm')}</span>
          )}
        </div>
      )}
    </li>
  )
}

/** The birth date the booklet gives once checked: the pharmacist's, else a certain reading, else none. */
function birthdateOf(result: BookletResult, review: BookletReview) {
  if (review.birthdate !== undefined) return review.birthdate
  return result.birthdate.confidence === 'high' ? result.birthdate.value : null
}

/**
 * The birth date gives the exact age at every dose (dT interval: 24 or 25 at the last dose changes 10 vs 20 years).
 * A certain reading is used as is; an uncertain one only once the pharmacist confirms or corrects it.
 */
function BirthdateRow({ result, review, onChange }: {
  result: BookletResult
  review: BookletReview
  onChange: (birthdate: string | null | undefined) => void
}) {
  const { t } = useTranslation()
  const birth = result.birthdate
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(review.birthdate ?? birth.value ?? '')
  const sure = birth.confidence === 'high'
  const decided = review.birthdate !== undefined
  const shown = birthdateOf(result, review) ?? (decided ? null : birth.value)

  return (
    <>
      <dt className="text-muted-foreground">{t('booklet.list.birthdate')}</dt>
      <dd>
        <span className="font-bold">
          {shown ? formatBookletDate(shown, 'Day') : birth.raw && !decided ? `„${birth.raw}“` : t('booklet.list.birthdateMissing')}
        </span>
        {decided ? (
          <span className="ml-1.5 text-status-ok">({t(review.birthdate ? 'booklet.review.confirmed' : 'booklet.review.left')})</span>
        ) : (
          !sure && (birth.value || birth.raw) && <span className="ml-1.5 text-status-doc">({t('booklet.list.check')})</span>
        )}
        {(!sure || decided) && !editing && (
          <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
            {!decided && birth.value && (
              <Button size="sm" variant="outline" onClick={() => onChange(birth.value)}>
                <CheckIcon aria-hidden />
                {t('booklet.review.confirm')}
              </Button>
            )}
            {decided ? (
              <Button size="sm" variant="ghost" onClick={() => onChange(undefined)}>
                <Undo2Icon aria-hidden />
                {t('booklet.review.undo')}
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                <PencilIcon aria-hidden />
                {t('booklet.review.change')}
              </Button>
            )}
          </span>
        )}
        {editing && (
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <DateInput
              className="w-44"
              max={REFERENCE_DATE}
              aria-label={t('booklet.list.birthdate')}
              value={value}
              onChange={setValue}
            />
            <Button
              size="sm"
              disabled={!value || value > REFERENCE_DATE}
              onClick={() => {
                onChange(value)
                setEditing(false)
              }}
            >
              {t('booklet.review.save')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onChange(null)
                setEditing(false)
              }}
            >
              {t('booklet.review.birthUnknown')}
            </Button>
          </span>
        )}
        {!sure && !decided && <span className="block text-sm text-muted-foreground">{t('booklet.review.birthHint')}</span>}
      </dd>
    </>
  )
}

type BookletPage = BookletResult['pages'][number]

/** Pages not read: what is on them is unknown, so the booklet counts only once the pharmacist accepts the gap. */
const notRead = (result: BookletResult) => result.pages.filter(p => p.status !== 'Read')
const pagesBlock = (result: BookletResult, review: BookletReview) => notRead(result).length > 0 && !review.pagesAccepted

function PagesNotRead({ pages, accepted, onAccept }: { pages: BookletPage[]; accepted: boolean; onAccept: () => void }) {
  const { t } = useTranslation()
  return (
    <div className={cn('mt-2 rounded-lg border p-2.5 text-sm', accepted ? 'bg-muted' : 'border-status-doc/60 bg-status-doc-bg/40')}>
      <ul className="space-y-1">
        {pages.map(p => (
          <li key={p.page} className="flex items-start gap-1.5 font-bold text-status-doc">
            <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t(`booklet.pages.${p.status}`, {
              page: p.page,
              photo: p.photo,
              side: p.side === 'single' ? '' : t(`booklet.pages.side.${p.side}`, { defaultValue: '' }),
            })}
          </li>
        ))}
      </ul>
      <p className="mt-1">{t('booklet.pages.hint')}</p>
      {accepted ? (
        <p className="mt-1 text-muted-foreground">{t('booklet.pages.accepted', { count: pages.length })}</p>
      ) : (
        <Button size="sm" variant="outline" className="mt-2" onClick={onAccept}>
          {t('booklet.pages.accept', { count: pages.length })}
        </Button>
      )}
    </div>
  )
}

/** Entries that block first (booklet order), then the other uncertain ones, then the certain ones. */
function reviewOrder(entries: BookletEntry[]) {
  const rank = (e: BookletEntry) => (e.impact === 'ImpactsResult' ? 0 : e.confidence === 'NeedsReview' ? 1 : 2)
  return [...entries].sort(
    (a, b) => rank(a) - rank(b) || Number(a.page) - Number(b.page) || Number(a.row) - Number(b.row),
  )
}

/**
 * R5: everything the reader found, checked and corrected by the pharmacist. Entries that change the result come
 * first and must be decided (confirm, change, leave out) before the booklet is taken into the assessment; after that,
 * every further correction is taken over at once, so the result on the right recalculates immediately.
 */
export function BookletEntries({ result, review, onReview, onApply }: {
  result: BookletResult
  review: BookletReview
  onReview: (r: BookletReview) => void
  /** Doses per core vaccine, ready for the counter history, and the checked birth date (null: none). */
  onApply: (doses: CounterDose[], birthdate: string | null) => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const seq = useRef(0)

  const entries = reviewOrder(result.entries)
  const open = entries.filter(e => blocks(e, review))
  const missingPages = notRead(result)
  const blocked = open.length > 0 || pagesBlock(result, review)
  const noImpact = entries.filter(e => e.confidence === 'NeedsReview' && e.impact !== 'ImpactsResult' && !review.decisions[e.id] && usable(asRead(e)))
  const problems = new Map(review.applied?.problems.map(p => [p.entryId, p.code]) ?? [])

  async function apply(next: BookletReview) {
    const mine = ++seq.current
    setBusy(true)
    setFailed(false)
    try {
      const res = await confirmBooklet({
        birthdate: birthdateOf(result, next),
        entries: result.entries.map(e => {
          const d = next.decisions[e.id] ?? asRead(e)
          return {
            id: e.id,
            include: d.include,
            date: d.date,
            precision: d.precision,
            antigens: d.antigens,
            product: d.product,
            doseNumber: Number(e.doseNumber) || null,
            booster: e.booster,
            provenance: e.provenance,
          }
        }),
      })
      if (mine !== seq.current) return
      onApply(res.counter, birthdateOf(result, next))
      onReview({ ...next, applied: { doses: res.counter.length, problems: res.problems } })
    } catch {
      if (mine === seq.current) setFailed(true)
    } finally {
      if (mine === seq.current) setBusy(false)
    }
  }

  function decide(next: Record<string, EntryDecision>) {
    update({ ...review, decisions: next })
  }

  function update(r: BookletReview) {
    if (!review.applied) return onReview(r)
    // Once taken over, every correction recalculates at once (R5.5). If a blocking entry is open again (undo), the
    // booklet stops counting until it is decided (R5.7).
    if (result.entries.some(e => blocks(e, r)) || pagesBlock(result, r)) {
      seq.current++
      onApply([], null)
      onReview({ ...r, applied: null })
    } else {
      onReview(r)
      void apply(r)
    }
  }

  function setDecision(id: string, d: EntryDecision | null) {
    const next = { ...review.decisions }
    if (d) next[id] = d
    else delete next[id]
    decide(next)
  }

  return (
    <section className="mt-4" aria-labelledby="booklet-list-title">
      <h3 id="booklet-list-title" className="font-bold">
        {t('booklet.list.title')}
      </h3>

      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <BirthdateRow result={result} review={review} onChange={b => update({ ...review, birthdate: b })} />
        {result.missingVaccines.length > 0 && (
          <>
            <dt className="text-muted-foreground">{t('booklet.list.noEntry')}</dt>
            <dd>{result.missingVaccines.map(v => t(`vaccine.${v}`)).join(', ')}</dd>
          </>
        )}
      </dl>

      {missingPages.length > 0 && (
        <PagesNotRead pages={missingPages} accepted={!!review.pagesAccepted} onAccept={() => update({ ...review, pagesAccepted: true })} />
      )}

      {/* Birth date and pages not read are shown above. */}
      {result.warnings.some(w => !SHOWN_ABOVE.includes(w)) && (
        <ul className="mt-2 space-y-1 text-sm text-status-doc">
          {result.warnings.filter(w => !SHOWN_ABOVE.includes(w)).map((w, i) => (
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
        <>
          {noImpact.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => {
                const next = { ...review.decisions }
                for (const e of noImpact) next[e.id] = asRead(e)
                decide(next)
              }}
            >
              <CheckIcon aria-hidden />
              {t('booklet.review.confirmNoImpact', { count: noImpact.length })}
            </Button>
          )}
          {entries.some(e => e.confidence === 'NeedsReview') && (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground">
              <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {t('booklet.review.whereToCheck')}
            </p>
          )}
          <ul className="mt-2 space-y-2">
            {entries.map(e => (
              <EntryRow
                key={e.id}
                e={e}
                header={result.pages.find(p => p.page === e.page)?.header ?? null}
                decision={review.decisions[e.id]}
                problem={problems.get(e.id)}
                editing={editing === e.id}
                onDecide={d => setDecision(e.id, d)}
                onEdit={on => setEditing(on ? e.id : null)}
              />
            ))}
          </ul>
        </>
      )}

      {/* R5.7: the booklet counts only when every entry that changes the result has been decided. */}
      <div className="mt-3 rounded-lg border bg-card p-3" aria-live="polite">
        {blocked ? (
          <p className="flex items-start gap-1.5 text-sm font-bold text-status-doc">
            <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            {open.length > 0 ? t('booklet.review.open', { count: open.length }) : t('booklet.pages.open')}
          </p>
        ) : review.applied ? (
          <p className="flex items-start gap-1.5 text-sm">
            <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-status-ok" />
            {t('booklet.review.applied', { count: review.applied.doses })}
            {review.applied.problems.length > 0 && ` ${t('booklet.review.notUsed', { count: review.applied.problems.length })}`}
          </p>
        ) : null}
        {!review.applied && entries.length > 0 && (
          <Button className="mt-2 w-full" disabled={blocked || busy} onClick={() => void apply(review)}>
            {busy ? t('booklet.review.applying') : t('booklet.review.apply')}
          </Button>
        )}
        {failed && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {t('booklet.review.error')}
          </p>
        )}
      </div>
    </section>
  )
}
