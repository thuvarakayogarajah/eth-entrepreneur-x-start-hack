import { Fragment, useEffect, useState } from 'react'
import { ChevronDownIcon, CircleAlertIcon, ImageUpIcon, PlusIcon, ScanSearchIcon, XIcon } from 'lucide-react'

import { PersonFields } from '@/components/PersonFields'
import { CantonSourceBox, RuleSourceBox } from '@/components/SourceBox'
import { StatusBadge } from '@/components/StatusBadge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  LABEL_TONE,
  REFERENCE_DATE,
  VACCINES,
  bookletLabel,
  evaluate,
  pharmacy,
  validate,
  type BookletLabel,
  type Evaluation,
  type Msg,
  type PharmacyDecision,
  type Vaccine,
} from '@/demo/engine'
import { pharmacyText, useMessages } from '@/lib/messages'
import { toPerson, type PersonForm } from '@/lib/person'

export type BookletRow = { id: number; v: Vaccine; d: string; n: number }

type Line = {
  v: Vaccine
  label: BookletLabel
  where: string
  reasons: Msg[]
  result?: Evaluation
  pharmacy?: PharmacyDecision
  act: boolean
}

export function BookletView({ person, setPerson, rows, setRows }: {
  person: PersonForm
  setPerson: (p: PersonForm) => void
  rows: BookletRow[]
  setRows: (r: BookletRow[]) => void
}) {
  const { t, msg } = useMessages()
  const [photo, setPhoto] = useState<string | null>(null)
  const [photoName, setPhotoName] = useState('')
  const [checked, setChecked] = useState(false)
  const [expanded, setExpanded] = useState<Vaccine | null>(null)

  // The photo only lives in memory as an object URL; release it when replaced or when leaving.
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo)
  }, [photo])

  const p = toPerson(person)
  const setRow = (id: number, patch: Partial<BookletRow>) => setRows(rows.map(r => (r.id === id ? { ...r, ...patch } : r)))

  function lines(): Line[] {
    return VACCINES.map((v): Line => {
      const rs = rows.filter(r => r.v === v).sort((a, b) => (a.d < b.d ? 1 : -1))
      if (!rs.length) {
        const age = p.age ?? 0
        if (age < 16 || p.pregnant || p.immunodeficient) {
          const key = age < 16 ? 'r.young' : p.pregnant ? 'r.preg' : 'r.imm'
          return { v, label: 'DOCTOR', where: t('card.doctor'), reasons: [{ key }], act: false }
        }
        const group = age >= 65 || p.chronic
        const notApplicable =
          v === 'herpes_zoster' || v === 'pneumococcal' ? age < 65 : v === 'influenza' || v === 'covid19' ? !group : false
        return notApplicable
          ? { v, label: 'notapp', where: t('card.na'), reasons: [{ key: 'r.nogrp' }], act: false }
          : { v, label: 'missing', where: t('card.na'), reasons: [{ key: 'booklet.notFound' }], act: false }
      }
      const history = { unknown: false, last: rs[0].d, doses: Math.max(rs.length, ...rs.map(r => r.n || 1)) }
      const result = evaluate(v, p, history)
      const ph = pharmacy(v, p, history)
      if (rs[0].d && rs[0].d > REFERENCE_DATE) {
        return { v, label: 'missing', where: t('card.na'), reasons: [{ key: 'err.date' }], act: false }
      }
      const label = bookletLabel(v, result)
      const act = label === 'booster' || label === 'catchup' || label === 'seasonal'
      const where = act ? pharmacyText(t, { ...result, status: 'DUE' }, ph) : label === 'DOCTOR' ? t('card.doctor') : t('card.na')
      return { v, label, where, reasons: result.reasons, result, pharmacy: ph, act }
    })
  }

  const error = validate(p)

  return (
    <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
      <Card className="md:sticky md:top-4">
        <CardContent>
          <h2 className="text-lg font-bold">{t('booklet.title')}</h2>
          <p className="my-2 text-sm text-muted-foreground">{t('booklet.intro')}</p>
          <label className="mt-3 flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-5 text-center transition-colors hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={e => {
                const f = e.target.files?.[0]
                setPhoto(f ? URL.createObjectURL(f) : null)
                setPhotoName(f?.name ?? '')
              }}
            />
            <ImageUpIcon aria-hidden className="size-8 text-muted-foreground" />
            <span className={buttonVariants({ variant: 'outline' })}>{t('booklet.upload')}</span>
            <span className="max-w-full truncate text-sm text-muted-foreground">{photoName || t('booklet.noPhoto')}</span>
          </label>
          {photo && <img src={photo} alt={t('booklet.photoAlt')} className="mt-3 max-h-64 rounded-lg border" />}
          <PersonFields
            idPrefix="b"
            value={person}
            onChange={setPerson}
            errors={{
              age: checked && error === 'err.age' ? t(error) : undefined,
              canton: checked && error === 'err.canton' ? t(error) : undefined,
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <h2 className="mb-2 text-lg font-bold">{t('booklet.found')}</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('booklet.vaccine')}</TableHead>
                <TableHead>{t('booklet.date')}</TableHead>
                <TableHead>{t('booklet.dose')}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(r => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Select value={r.v} onValueChange={v => setRow(r.id, { v: v as Vaccine })}>
                      <SelectTrigger aria-label={t('booklet.vaccine')} className="w-full min-w-40">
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
                  </TableCell>
                  <TableCell>
                    <Input type="date" aria-label={t('booklet.date')} value={r.d} onChange={e => setRow(r.id, { d: e.target.value })} />
                  </TableCell>
                  <TableCell>
                    <Input type="number" min={1} max={10} className="w-20" aria-label={t('booklet.dose')} value={r.n} onChange={e => setRow(r.id, { n: Number(e.target.value) })} />
                  </TableCell>
                  <TableCell>
                    <Button variant="outline" size="icon" aria-label={t('booklet.remove')} onClick={() => setRows(rows.filter(x => x.id !== r.id))}>
                      <XIcon />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setRows([...rows, { id: Date.now(), v: 'dtp_booster', d: '', n: 1 }])}>
              <PlusIcon aria-hidden />
              {t('booklet.addRow')}
            </Button>
            <Button onClick={() => setChecked(true)}>
              <ScanSearchIcon aria-hidden />
              {t('booklet.check')}
            </Button>
          </div>

          {checked && error && (
            <div role="alert" className="mt-4 flex items-center gap-2 font-bold text-status-due">
              <CircleAlertIcon aria-hidden className="size-5 shrink-0" />
              {t(error)}
            </div>
          )}
          {checked && !error && (
            <Table className="mt-4">
              <TableHeader>
                <TableRow>
                  <TableHead>{t('booklet.vaccine')}</TableHead>
                  <TableHead>{t('card.status')}</TableHead>
                  <TableHead>{t('card.pharmacy')}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines().map(l => {
                  const open = expanded === l.v
                  return (
                    <Fragment key={l.v}>
                      <TableRow>
                        <TableCell className="whitespace-normal">{t(`vaccine.${l.v}`)}</TableCell>
                        <TableCell>
                          <StatusBadge tone={LABEL_TONE[l.label]}>{t(`label.${l.label}`)}</StatusBadge>
                        </TableCell>
                        <TableCell className="whitespace-normal">{l.where}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setExpanded(open ? null : l.v)}>
                            {t('card.details')}
                            <ChevronDownIcon className={open ? 'rotate-180' : ''} />
                          </Button>
                        </TableCell>
                      </TableRow>
                      {open && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={4} className="whitespace-normal pb-4">
                            <ul className="my-1 list-disc pl-5">
                              {l.reasons.map((m, i) => (
                                <li key={i}>{msg(m)}</li>
                              ))}
                              {l.act && l.pharmacy?.msgs.map((m, i) => <li key={`c${i}`}>{msg(m)}</li>)}
                            </ul>
                            {l.result && l.result.calc.length > 0 && (
                              <ul className="mt-2 list-disc rounded-lg border border-dashed bg-muted px-8 py-3 text-sm">
                                {l.result.calc.map((m, i) => (
                                  <li key={i}>{msg(m)}</li>
                                ))}
                              </ul>
                            )}
                            {l.result && <RuleSourceBox />}
                            {l.act && l.pharmacy?.sources.map((s, i) => <CantonSourceBox key={i} source={s} />)}
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
