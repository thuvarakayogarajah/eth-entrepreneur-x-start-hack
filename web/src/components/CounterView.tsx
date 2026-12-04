import { Check, PersonFields } from '@/components/PersonFields'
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

  function renderOne() {
    const history = toHistory(state.histUnknown ? '' : state.last, state.doses, state.histUnknown)
    const error =
      validate(p, history.last) ??
      (!state.histUnknown && history.doses === null && needsDoses ? 'err.doses' : null)
    if (error) return <p role="alert" className="py-8 text-status-due">{t(error)}</p>
    return <ResultCard vaccine={state.vaccine} result={evaluate(state.vaccine, p, history)} pharmacy={pharmacy(state.vaccine, p, history)} />
  }

  function renderAll() {
    const error = validate(p)
    if (error) return <p role="alert" className="py-8 text-status-due">{t(error)}</p>
    return (
      <>
        <h2 className="mb-2 text-xl font-semibold">{t('form.checkAll')}</h2>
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
    <div className="grid gap-5 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <Card>
        <CardContent>
          <h2 className="text-lg font-semibold">{t('form.situation')}</h2>
          <PersonFields idPrefix="c" value={person} onChange={setPerson}>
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
                  <Input id="c-last" type="date" max={REFERENCE_DATE} value={state.last} onChange={e => set({ last: e.target.value })} />
                </div>
                {needsDoses && (
                  <div className="mt-3 grid gap-1.5">
                    <Label htmlFor="c-doses">{t('form.doses')}</Label>
                    <Input id="c-doses" type="number" min={0} max={10} value={state.doses} onChange={e => set({ doses: e.target.value })} />
                  </div>
                )}
              </>
            )}
          </PersonFields>
          <Button className="mt-4 w-full" onClick={() => set({ view: 'one' })}>
            {t('form.show')}
          </Button>
          <Button variant="outline" className="mt-2 w-full" onClick={() => set({ view: 'all' })}>
            {t('form.checkAll')}
          </Button>
        </CardContent>
      </Card>
      <Card aria-live="polite">
        <CardContent>
          {state.view === 'empty' && <p className="py-8 text-muted-foreground">{t('card.empty')}</p>}
          {state.view === 'one' && renderOne()}
          {state.view === 'all' && renderAll()}
        </CardContent>
      </Card>
    </div>
  )
}
