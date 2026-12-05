import { useEffect, useRef, useState } from 'react'
import { BanIcon, CameraIcon, CircleAlertIcon, CircleHelpIcon, ImageUpIcon, Trash2Icon, Undo2Icon, XIcon, ZoomInIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CameraCapture } from '@/components/CameraCapture'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { needsFirstDate, type VaccineHistory } from '@/lib/history'
import { historyRows } from '@/lib/historyRows'
import { REFERENCE_DATE, type Vaccine } from '@/lib/rules'
import type { PatientState } from '@/lib/patient'
import { useSound } from '@/lib/useSound'
import { useScrollLock } from '@/lib/useScrollLock'
import { cn } from '@/lib/utils'

function PhotoViewer({ url, alt, onClose }: { url: string; alt: string; onClose: () => void }) {
  const { t } = useTranslation()
  const close = useRef<HTMLButtonElement>(null)
  useScrollLock()
  // Keep the latest callback without re-running the effect (which would steal focus on every render).
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })
  useEffect(() => {
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div role="dialog" aria-modal="true" aria-label={alt} className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4">
      <div className="flex justify-end">
        <Button ref={close} variant="secondary" onClick={onClose}>
          <XIcon aria-hidden />
          {t('history.close')}
        </Button>
      </div>
      <img src={url} alt={alt} className="mx-auto mt-3 min-h-0 flex-1 object-contain" />
    </div>
  )
}

export function HistoryCard({ value, onChange, focus, missing }: {
  value: PatientState
  onChange: (patch: Partial<PatientState>) => void
  /** Vaccine whose last-dose date to focus (from "add dose" on a result card). */
  focus: { v: Vaccine; k: number } | null
  /** Vaccines whose recommendation says "information missing": the rows to fill in. */
  missing: readonly Vaccine[]
}) {
  const { t } = useTranslation()
  const [zoom, setZoom] = useState(false)
  const [camera, setCamera] = useState(false)
  const nativeCamera = useRef<HTMLInputElement>(null)

  function openCamera() {
    if (navigator.mediaDevices?.getUserMedia) setCamera(true)
    else nativeCamera.current?.click()
  }
  const { history, photo } = value
  const { play } = useSound()

  useEffect(() => {
    if (!focus) return
    const el = document.getElementById(`last-${focus.v}`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el?.focus()
  }, [focus])

  const setRecord = (v: Vaccine, rec: VaccineHistory | null) => {
    const next = { ...history }
    if (rec) next[v] = rec
    else delete next[v]
    onChange({ history: next })
  }

  function setPhoto(file: File | undefined) {
    if (photo) URL.revokeObjectURL(photo.url)
    if (file) play('attach')
    onChange({ photo: file ? { url: URL.createObjectURL(file), name: file.name } : null })
  }

  return (
    <Card>
      <CardContent>
        <h2 className="text-lg font-bold">{t('history.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('history.hint')}</p>

        {/* Booklet photo: shown next to the list so the pharmacist can transcribe it. */}
        <div className="mt-4">
          {photo ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setZoom(true)}
                className="group relative block w-full overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                aria-label={t('history.zoom')}
              >
                <img src={photo.url} alt={t('history.photoAlt')} className="mx-auto max-h-60 object-contain" />
                <span className="absolute right-2 bottom-2 flex items-center gap-1 rounded-md bg-background/90 px-2 py-1 text-sm font-bold">
                  <ZoomInIcon aria-hidden className="size-4" />
                  {t('history.zoom')}
                </span>
              </button>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={openCamera}>
                  <CameraIcon aria-hidden />
                  {t('history.retake')}
                </Button>
                <label className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'has-focus-visible:ring-3 has-focus-visible:ring-ring/50')}>
                  <input type="file" accept="image/*" className="sr-only" onChange={e => setPhoto(e.target.files?.[0])} />
                  <ImageUpIcon aria-hidden />
                  {t('history.photoChange')}
                </label>
                <Button variant="ghost" size="sm" onClick={() => setPhoto(undefined)}>
                  <Trash2Icon aria-hidden />
                  {t('history.remove')}
                </Button>
                <span className="ml-auto truncate text-sm text-muted-foreground">{photo.name}</span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border-2 border-dashed p-4">
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" className="h-auto flex-col gap-1.5 py-3" onClick={openCamera}>
                  <CameraIcon aria-hidden className="size-7" />
                  {t('history.takePhoto')}
                </Button>
                <label className={cn(buttonVariants({ variant: 'outline' }), 'h-auto flex-col gap-1.5 py-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50')}>
                  <input type="file" accept="image/*" className="sr-only" onChange={e => setPhoto(e.target.files?.[0])} />
                  <ImageUpIcon aria-hidden className="size-7" />
                  {t('history.choosePhoto')}
                </label>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">{t('history.photoHint')}</p>
            </div>
          )}
        </div>

        {/* One block per vaccine: only the last dose and how many doses; the engine needs nothing else
            (except the first TBE dose when there are exactly two). */}
        <ul className="mt-5 space-y-2">
          {historyRows(history, missing).map(({ v, rec, none, needed }) => {
            const name = t(`vaccine.${v}`)
            const future = (d: string) => !!d && d > REFERENCE_DATE
            const set = (patch: Partial<VaccineHistory>) => setRecord(v, { ...rec, ...patch })
            const filled = !!rec.last || rec.count !== null
            return (
              <li key={v} className={cn('rounded-lg border p-3', needed && 'border-l-4 border-l-status-unk bg-status-unk-bg/40')}>
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">{name}</span>
                    {needed && (
                      <span className="flex items-center gap-1 text-sm font-bold text-status-unk">
                        <CircleHelpIcon aria-hidden className="size-4" />
                        {t('label.missing')}
                      </span>
                    )}
                  </span>
                  {!none && !filled && (
                    <Button variant="ghost" size="sm" className="shrink-0" onClick={() => set({ last: '', count: 0, first: '' })}>
                      <BanIcon aria-hidden />
                      {t('history.none')}
                    </Button>
                  )}
                  {filled && !none && (
                    <Button variant="ghost" size="icon" className="shrink-0" aria-label={`${t('history.remove')}: ${name}`} onClick={() => setRecord(v, null)}>
                      <XIcon aria-hidden />
                    </Button>
                  )}
                </div>

                {none ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <BanIcon aria-hidden className="size-4 text-muted-foreground" />
                    <span className="font-bold">{t('history.noneConfirmed')}</span>
                    <Button variant="ghost" size="sm" onClick={() => setRecord(v, null)}>
                      <Undo2Icon aria-hidden />
                      {t('app.undo')}
                    </Button>
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-[minmax(0,1fr)_7rem] gap-x-2 gap-y-1">
                    <label htmlFor={`last-${v}`} className="text-xs font-bold text-muted-foreground">{t('history.lastDose')}</label>
                    <label htmlFor={`count-${v}`} className="text-xs font-bold text-muted-foreground">{t('history.count')}</label>
                    <Input
                      id={`last-${v}`}
                      type="date"
                      max={REFERENCE_DATE}
                      aria-invalid={future(rec.last)}
                      value={rec.last}
                      onChange={ev => set({ last: ev.target.value })}
                    />
                    <Input
                      id={`count-${v}`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={10}
                      placeholder={t('history.optional')}
                      value={rec.count ?? ''}
                      onChange={ev => set({ count: ev.target.value === '' ? null : Math.max(0, Math.round(Number(ev.target.value))) })}
                    />
                    {needsFirstDate(v, rec) && (
                      <div className="col-span-2 mt-2">
                        <label htmlFor={`first-${v}`} className="text-xs font-bold text-muted-foreground">{t('history.firstDose')}</label>
                        <Input
                          id={`first-${v}`}
                          type="date"
                          max={REFERENCE_DATE}
                          aria-invalid={future(rec.first)}
                          aria-describedby={`first-${v}-hint`}
                          value={rec.first}
                          onChange={ev => set({ first: ev.target.value })}
                        />
                        <p id={`first-${v}-hint`} className="mt-1 text-xs text-muted-foreground">{t('history.firstDoseHint')}</p>
                      </div>
                    )}
                    {(future(rec.last) || future(rec.first)) && (
                      <p className="col-span-2 mt-1 flex items-center gap-1.5 text-sm font-bold text-destructive">
                        <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
                        {t('err.date')}
                      </p>
                    )}
                    {!rec.last && (rec.count ?? 0) > 0 && (
                      <p className="col-span-2 mt-1 text-sm font-bold text-status-unk">{t('history.needDate')}</p>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </CardContent>
      <input
        ref={nativeCamera}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={e => setPhoto(e.target.files?.[0])}
      />
      {camera && (
        <CameraCapture
          onCapture={file => {
            setPhoto(file)
            setCamera(false)
          }}
          onClose={() => setCamera(false)}
        />
      )}
      {zoom && photo && <PhotoViewer url={photo.url} alt={t('history.photoAlt')} onClose={() => setZoom(false)} />}
    </Card>
  )
}
