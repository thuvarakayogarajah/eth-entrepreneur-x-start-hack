import { useEffect, useRef, useState } from 'react'
import { BanIcon, CameraIcon, CircleAlertIcon, CircleHelpIcon, ImageUpIcon, PlusIcon, Trash2Icon, Undo2Icon, XIcon, ZoomInIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CameraCapture } from '@/components/CameraCapture'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { historyRows, type HistoryRow } from '@/lib/historyRows'
import { REFERENCE_DATE, type HistoryEntry, type Vaccine } from '@/lib/rules'
import { newEntryId, type PatientState } from '@/lib/patient'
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

export function HistoryCard({ value, onChange, focusId, missing }: {
  value: PatientState
  onChange: (patch: Partial<PatientState>) => void
  /** Vaccines whose recommendation says "information missing": the rows to fill in. */
  missing: readonly Vaccine[]
  /** Entry to focus after it was added (from here or from a result row). */
  focusId: number | null
}) {
  const { t } = useTranslation()
  const [zoom, setZoom] = useState(false)
  const [camera, setCamera] = useState(false)
  const nativeCamera = useRef<HTMLInputElement>(null)

  function openCamera() {
    if (navigator.mediaDevices?.getUserMedia) setCamera(true)
    else nativeCamera.current?.click()
  }
  const { entries, photo, none } = value
  const { play } = useSound()

  useEffect(() => {
    if (focusId === null) return
    const el = document.getElementById(`entry-date-${focusId}`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el?.focus()
  }, [focusId])

  const setEntry = (id: number, patch: Partial<HistoryEntry>) =>
    onChange({ entries: entries.map(e => (e.id === id ? { ...e, ...patch } : e)) })

  function addEntry(v: Vaccine) {
    const id = newEntryId()
    onChange({ entries: [...entries, { id, v, d: '', n: null }], none: none.filter(x => x !== v) })
    return id
  }

  const addDoseButton = (row: HistoryRow, more = false) => (
    <Button
      variant={row.needed ? 'default' : more ? 'ghost' : 'outline'}
      size="sm"
      aria-label={`${t(more ? 'history.addMore' : 'history.add')}: ${t(`vaccine.${row.v}`)}`}
      onClick={() => {
        const id = addEntry(row.v)
        requestAnimationFrame(() => document.getElementById(`entry-date-${id}`)?.focus())
      }}
    >
      <PlusIcon aria-hidden />
      {t(more ? 'history.addMore' : 'history.addShort')}
    </Button>
  )

  const setNone = (v: Vaccine, on: boolean) => onChange({ none: on ? [...none, v] : none.filter(x => x !== v) })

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

        {/* One block per vaccine: it is clear where a dose goes, and which vaccines the results still need. */}
        <ul className="mt-5 space-y-2">
          {historyRows(entries, none, missing).map(row => {
            const name = t(`vaccine.${row.v}`)
            return (
              <li
                key={row.v}
                className={cn('rounded-lg border p-3', row.needed && 'border-l-4 border-l-status-unk bg-status-unk-bg/40')}
              >
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">{name}</span>
                    {row.needed ? (
                      <span className="flex items-center gap-1 text-sm font-bold text-status-unk">
                        <CircleHelpIcon aria-hidden className="size-4" />
                        {t('label.missing')}
                      </span>
                    ) : (
                      row.doses.length === 0 &&
                      !row.none && <span className="block text-sm text-muted-foreground">{t('history.noEntry')}</span>
                    )}
                  </span>
                  {row.doses.length === 0 && !row.none && (
                    <span className="flex shrink-0 items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setNone(row.v, true)}>
                        <BanIcon aria-hidden />
                        {t('history.none')}
                      </Button>
                      {addDoseButton(row)}
                    </span>
                  )}
                </div>

                {row.doses.length > 0 && (
                  <div className="mt-2 space-y-2">
                    <div aria-hidden className="grid grid-cols-[minmax(0,1fr)_6.5rem_2.5rem] gap-2 text-xs font-bold text-muted-foreground">
                      <span>{t('history.date')}</span>
                      <span>{t('history.dose')}</span>
                    </div>
                    {row.doses.map(e => {
                      const future = !!e.d && e.d > REFERENCE_DATE
                      return (
                        <div key={e.id}>
                          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_2.5rem] gap-2">
                            <Input
                              id={`entry-date-${e.id}`}
                              type="date"
                              max={REFERENCE_DATE}
                              aria-label={`${name}: ${t('history.date')}`}
                              aria-invalid={future}
                              aria-describedby={future ? `entry-error-${e.id}` : undefined}
                              value={e.d}
                              onChange={ev => setEntry(e.id, { d: ev.target.value })}
                            />
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={10}
                              aria-label={`${name}: ${t('history.dose')}`}
                              placeholder={t('history.optional')}
                              value={e.n ?? ''}
                              onChange={ev => setEntry(e.id, { n: ev.target.value === '' ? null : Number(ev.target.value) })}
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`${t('history.remove')}: ${name} ${e.d}`}
                              onClick={() => onChange({ entries: entries.filter(x => x.id !== e.id) })}
                            >
                              <XIcon aria-hidden />
                            </Button>
                          </div>
                          {future && (
                            <p id={`entry-error-${e.id}`} className="mt-1 flex items-center gap-1.5 text-sm font-bold text-destructive">
                              <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
                              {t('err.date')}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {row.none ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <BanIcon aria-hidden className="size-4 text-muted-foreground" />
                    <span className="font-bold">{t('history.noneConfirmed')}</span>
                    <Button variant="ghost" size="sm" onClick={() => setNone(row.v, false)}>
                      <Undo2Icon aria-hidden />
                      {t('app.undo')}
                    </Button>
                  </div>
                ) : (
                  row.doses.length > 0 && (
                    <div className="mt-2">
                      {addDoseButton(row, true)}
                    </div>
                  )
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
