import { CircleAlertIcon, ListChecksIcon, SearchIcon } from 'lucide-react'

import { Check, FieldError, PersonFields } from '@/components/PersonFields'
import { ResultCard } from '@/components/ResultCard'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  LABEL_TONE,
  NEEDS_DOSES,
  REFERENCE_DATE,
  VACCINES,
  bookletLabel,
  evaluate,
  pharmacy,
  validate,
  type History,
  type Vaccine,
} from '@/demo/engine'
import { pharmacyText, useMessages } from '@/lib/messages'
import { toPerson, type PersonForm } from '@/lib/person'

export type CounterState = {
  vaccine: Vaccine
  histUnknown: boolean
  last: string
  doses: string
  view: 'empty' | 'one' | 'all'
  all: Partial<Record<Vaccine, { last: string; doses: string }>>
}

const NO_EARLY_STOP = ['r.young', 'r.preg', 'r.imm', 'r.norule', 'r.nogrp']

function toHistory(last: string, doses: string, unknown = false): History {
  return { unknown, last, doses: doses === '' ? null : Number(doses) }
}

export function CounterView({ person, setPerson, state, setState }: {
  person: PersonForm
  setPerson: (p: PersonForm) => void
  state: CounterState
  setState: (s: CounterState) => void
}) {
  const { t } = useMessages()
  const set = (patch: Partial<CounterState>) => setState({ ...state, ...patch })
  const p = toPerson(person)
  const needsDoses = NEEDS_DOSES.includes(state.vaccine)

  const history = toHistory(state.histUnknown ? '' : state.last, state.doses, state.histUnknown)
  const error =
    state.view === 'empty'
      ? null
      : state.view === 'all'
        ? validate(p)
        : (validate(p, history.last) ?? (!state.histUnknown && history.doses === null && needsDoses ? 'err.doses' : null))
  const fieldError = (key: string) => (error === key ? t(key) : undefined)

  function renderError() {
    return (
      <div role="alert" className="flex items-center gap-3 py-8 font-bold text-status-due">
        <CircleAlertIcon aria-hidden className="size-6 shrink-0" />
        {t(error!)}
      </div>
    )
  }

  function renderOne() {
    if (error) return renderError()
    return (
      <ResultCard
        vaccine={state.vaccine}
        canton={p.canton}
        result={evaluate(state.vaccine, p, history)}
        pharmacy={pharmacy(state.vaccine, p, history)}
      />
    )
  }

  function renderAll() {
    if (error) return renderError()
    return (
      <>
        <h2 className="mb-2 text-xl font-bold">{t('form.checkAll')}</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('booklet.vaccine')}</TableHead>
              <TableHead>{t('form.last')}</TableHead>
              <TableHead>{t('form.doses')}</TableHead>
              <TableHead>{t('card.status')}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {VACCINES.map(v => {
              const row = state.all[v] ?? { last: '', doses: '' }
              const nd = NEEDS_DOSES.includes(v)
              const history = toHistory(row.last, row.doses)
              const r = evaluate(v, p, history)
              const have = nd ? history.doses !== null : !!row.last
              const early = NO_EARLY_STOP.includes(r.reasons[0]?.key ?? '')
              const label = early || have ? bookletLabel(v, r) : 'needhist'
              const tone = label === 'needhist' ? 'UNKNOWN' : LABEL_TONE[label]
              const act = label === 'booster' || label === 'catchup' || label === 'seasonal'
              const setRow = (patch: Partial<typeof row>) => set({ all: { ...state.all, [v]: { ...row, ...patch } } })
              return (
                <TableRow key={v}>
                  <TableCell className="whitespace-normal">{t(`vaccine.${v}`)}</TableCell>
                  <TableCell>
                    <Input type="date" max={REFERENCE_DATE} aria-label={t('form.last')} value={row.last} onChange={e => setRow({ last: e.target.value })} />
                  </TableCell>
                  <TableCell>
                    {nd && (
                      <Input type="number" min={0} max={10} className="w-20" aria-label={t('form.doses')} value={row.doses} onChange={e => setRow({ doses: e.target.value })} />
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <StatusBadge tone={tone}>{t(`label.${label}`)}</StatusBadge>
                    {act && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {t('card.pharmacy')}: {pharmacyText(t, r, pharmacy(v, p, history))}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button variant="outline" size="sm" onClick={() => set({ view: 'one', vaccine: v, histUnknown: false, last: row.last, doses: row.doses })}>
                      {t('card.select')}
                    </Button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </>
    )
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
      {/* Sticky on wide screens so a fact can be changed while the answer stays in view. */}
      <Card className="md:sticky md:top-4">
        <CardContent>
          <h2 className="text-lg font-bold">{t('form.situation')}</h2>
          <PersonFields idPrefix="c" value={person} onChange={setPerson} errors={{ age: fieldError('err.age'), canton: fieldError('err.canton') }}>
            <div className="mt-3 grid gap-1.5">
              <Label htmlFor="c-vac">{t('form.vaccine')}</Label>
              <Select value={state.vaccine} onValueChange={v => set({ vaccine: v as Vaccine })}>
                <SelectTrigger id="c-vac" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VACCINES.map(v => (
                    <SelectItem key={v} value={v}>
                      {t(`vaccine.${v}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Check id="c-hu" label={t('form.histUnknown')} checked={state.histUnknown} onChange={v => set({ histUnknown: v })} />
            {!state.histUnknown && (
              <>
                <div className="mt-3 grid gap-1.5">
                  <Label htmlFor="c-last">{t('form.last')}</Label>
                  <Input
                    id="c-last"
                    type="date"
                    max={REFERENCE_DATE}
                    value={state.last}
                    aria-invalid={!!fieldError('err.date')}
                    aria-describedby={fieldError('err.date') ? 'c-last-error' : undefined}
                    onChange={e => set({ last: e.target.value })}
                  />
                  <FieldError id="c-last-error" message={fieldError('err.date')} />
                </div>
                {needsDoses && (
                  <div className="mt-3 grid gap-1.5">
                    <Label htmlFor="c-doses">{t('form.doses')}</Label>
                    <Input
                      id="c-doses"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={10}
                      className="w-28"
                      value={state.doses}
                      aria-invalid={!!fieldError('err.doses')}
                      aria-describedby={fieldError('err.doses') ? 'c-doses-error' : undefined}
                      onChange={e => set({ doses: e.target.value })}
                    />
                    <FieldError id="c-doses-error" message={fieldError('err.doses')} />
                  </div>
                )}
              </>
            )}
          </PersonFields>
          <Button size="lg" className="mt-5 w-full" onClick={() => set({ view: 'one' })}>
            <SearchIcon aria-hidden />
            {t('form.show')}
          </Button>
          <Button variant="outline" className="mt-2 w-full" onClick={() => set({ view: 'all' })}>
            <ListChecksIcon aria-hidden />
            {t('form.checkAll')}
          </Button>
        </CardContent>
      </Card>
      <Card aria-live="polite" className="min-h-64">
        <CardContent>
          {state.view === 'empty' && (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center text-muted-foreground">
              <SearchIcon aria-hidden className="size-10" />
              <p className="max-w-xs">{t('card.empty')}</p>
            </div>
          )}
          {state.view === 'one' && renderOne()}
          {state.view === 'all' && renderAll()}
        </CardContent>
      </Card>
    </div>
  )
}
