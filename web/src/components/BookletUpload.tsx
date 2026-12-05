import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CameraIcon, CircleAlertIcon, ImageUpIcon, LoaderCircleIcon, LockIcon, PlusIcon, ScanTextIcon, XIcon, ZoomInIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CameraCapture } from '@/components/CameraCapture'
import { Button, buttonVariants } from '@/components/ui/button'
import { BookletReadError, bookletStatus, readBooklet, type BookletResult, type ReadError, type ReadProgress } from '@/lib/bookletApi'
import { ACCEPT, MAX_PHOTOS, releasePhotos, toBookletPhotos, type BookletPhoto, type FileProblem } from '@/lib/bookletFiles'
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

/** Hidden file input inside a label, so the label works as a button (and keeps keyboard focus styles). */
function FilePick({ onFiles, className, children }: { onFiles: (f: File[]) => void; className: string; children: React.ReactNode }) {
  return (
    <label className={cn(className, 'cursor-pointer has-focus-visible:ring-3 has-focus-visible:ring-ring/50')}>
      <input
        type="file"
        accept={ACCEPT}
        multiple
        className="sr-only"
        onChange={e => {
          onFiles(Array.from(e.target.files ?? []))
          e.target.value = '' // picking the same file again must fire onChange again
        }}
      />
      {children}
    </label>
  )
}

type Reader = 'checking' | 'ready' | 'unavailable'

/**
 * Booklet pages in (camera, file picker or drag and drop; JPG, PNG, HEIC, PDF; several at once), reading result out.
 * Mounted once per patient (keyed by the parent), so "New patient" also clears messages and stops a running read.
 * Photos stay in this browser's memory and go only to the backend on this device when "Read booklet" is pressed.
 */
export function BookletUpload({ photos, onPhotos, result, onResult, children }: {
  photos: BookletPhoto[]
  onPhotos: (photos: BookletPhoto[]) => void
  result: BookletResult | null
  onResult: (r: BookletResult | null) => void
  /** What to show for the reading (the review list), once read. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const [camera, setCamera] = useState(false)
  const [zoom, setZoom] = useState<BookletPhoto | null>(null)
  const [dragging, setDragging] = useState(false)
  const [converting, setConverting] = useState(false)
  const [problems, setProblems] = useState<FileProblem[]>([])
  const [reading, setReading] = useState(false)
  const [progress, setProgress] = useState<ReadProgress | null>(null)
  const [readError, setReadError] = useState<ReadError | null>(null)
  const [reader, setReader] = useState<Reader>('checking')
  const nativeCamera = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  // The latest photos, for async handlers that finish after a render.
  const photosRef = useRef(photos)
  useEffect(() => {
    photosRef.current = photos
  })

  // Ask whether the local model is ready on mount, and again when pages are added (Ollama may have been started since).
  const probe = useRef<AbortController | null>(null)
  const checkReader = useCallback(() => {
    probe.current?.abort()
    const ac = new AbortController()
    probe.current = ac
    void bookletStatus(ac.signal).then(s => {
      if (!ac.signal.aborted) setReader(s?.running && s.modelInstalled ? 'ready' : 'unavailable')
    })
  }, [])
  useEffect(() => {
    checkReader()
    return () => probe.current?.abort()
  }, [checkReader])

  useEffect(() => () => abort.current?.abort(), [])

  async function addFiles(files: File[]) {
    if (files.length === 0) return
    setConverting(true)
    const { photos: added, problems } = await toBookletPhotos(files, MAX_PHOTOS - photosRef.current.length)
    setConverting(false)
    setProblems(problems)
    if (added.length > 0) {
      if (reader === 'unavailable') checkReader()
      onPhotos([...photosRef.current, ...added])
      onResult(null) // the pages changed: an earlier reading no longer matches
    }
  }

  function removePhoto(p: BookletPhoto) {
    releasePhotos([p])
    onPhotos(photos.filter(x => x.id !== p.id))
    onResult(null)
    setProblems([])
  }

  function openCamera() {
    if (navigator.mediaDevices?.getUserMedia) setCamera(true)
    else nativeCamera.current?.click()
  }

  async function read() {
    abort.current?.abort()
    const ac = new AbortController()
    abort.current = ac
    setReading(true)
    setReadError(null)
    setProgress(null)
    try {
      onResult(await readBooklet(photos, ac.signal, p => abort.current === ac && setProgress(p)))
    } catch (e) {
      if (ac.signal.aborted) return
      setReadError(e instanceof BookletReadError ? e.code : 'unknown')
      if (e instanceof BookletReadError && e.code === 'reader_unavailable') setReader('unavailable')
    } finally {
      if (abort.current === ac) setReading(false)
    }
  }

  const full = photos.length >= MAX_PHOTOS
  const busy = converting || reading
  const toReview = result ? result.reviewQueue.length : 0

  return (
    <div
      className={cn('rounded-lg border-2 border-dashed p-3 transition-colors', dragging && 'border-primary bg-primary/5')}
      onDragOver={e => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setDragging(true)
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={e => {
        e.preventDefault()
        setDragging(false)
        if (!busy) void addFiles(Array.from(e.dataTransfer.files))
      }}
    >
      {photos.length === 0 ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-auto flex-col gap-1.5 py-3" onClick={openCamera} disabled={busy}>
              <CameraIcon aria-hidden className="size-7" />
              {t('history.takePhoto')}
            </Button>
            <FilePick onFiles={f => void addFiles(f)} className={cn(buttonVariants({ variant: 'outline' }), 'h-auto flex-col gap-1.5 py-3')}>
              <ImageUpIcon aria-hidden className="size-7" />
              {t('booklet.chooseFiles')}
            </FilePick>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{t('booklet.formats', { n: MAX_PHOTOS })}</p>
        </>
      ) : (
        <>
          <ol className="grid grid-cols-3 gap-2" aria-label={t('booklet.pages')}>
            {photos.map((p, i) => (
              <li key={p.id} className="relative">
                <button
                  type="button"
                  onClick={() => setZoom(p)}
                  className="block aspect-[3/4] w-full overflow-hidden rounded-md border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  aria-label={`${t('history.zoom')}: ${t('booklet.photoN', { n: i + 1 })}`}
                >
                  <img src={p.url} alt="" className="size-full object-cover" />
                  <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1.5 text-sm font-bold">{i + 1}</span>
                  <ZoomInIcon aria-hidden className="absolute right-1 bottom-1 size-5 rounded bg-background/90 p-0.5" />
                </button>
                <Button
                  variant="secondary"
                  size="icon"
                  className="absolute top-1 right-1 size-7 shadow"
                  disabled={busy}
                  aria-label={`${t('booklet.removePage')}: ${t('booklet.photoN', { n: i + 1 })}`}
                  onClick={() => removePhoto(p)}
                >
                  <XIcon aria-hidden />
                </Button>
              </li>
            ))}
            {!full && (
              <li className="grid aspect-[3/4] grid-rows-2 gap-1">
                <Button variant="outline" className="h-full flex-col gap-1 text-sm" onClick={openCamera} disabled={busy}>
                  <CameraIcon aria-hidden />
                  {t('booklet.addPhoto')}
                </Button>
                <FilePick onFiles={f => void addFiles(f)} className={cn(buttonVariants({ variant: 'outline' }), 'h-full flex-col gap-1 text-sm')}>
                  <PlusIcon aria-hidden />
                  {t('booklet.addFile')}
                </FilePick>
              </li>
            )}
          </ol>

          <Button className="mt-3 w-full" size="lg" onClick={() => void read()} disabled={busy || reader !== 'ready'}>
            {reading ? <LoaderCircleIcon aria-hidden className="animate-spin" /> : <ScanTextIcon aria-hidden />}
            {reading ? t('booklet.reading', { count: photos.length }) : t('booklet.read', { count: photos.length })}
          </Button>
          {reading && <ReadingProgress progress={progress} />}
        </>
      )}

      <div aria-live="polite" className="empty:hidden">
        {converting && (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircleIcon aria-hidden className="size-4 animate-spin" />
            {t('booklet.converting')}
          </p>
        )}
        {reading && <p className="mt-2 text-sm text-muted-foreground">{t('booklet.readingHint')}</p>}
        {reader === 'unavailable' && photos.length > 0 && (
          <p className="mt-3 rounded-md bg-status-doc-bg px-3 py-2 text-sm text-status-doc">{t('booklet.unavailable')}</p>
        )}
        {problems.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {problems.map((p, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>
                  <span className="font-bold break-all">{p.name}</span>: {t(`booklet.problem.${p.reason}`, { n: MAX_PHOTOS })}
                </span>
              </li>
            ))}
          </ul>
        )}
        {readError && (
          <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t(`booklet.error.${readError}`, { n: MAX_PHOTOS })}
          </p>
        )}
        {result && !reading && (
          <p className="mt-3 rounded-md bg-muted px-3 py-2 text-sm">
            {t('booklet.summary', { count: result.entries.length, pages: result.pages.length })}{' '}
            {toReview > 0 ? t('booklet.toReview', { count: toReview }) : t('booklet.noReview')}
          </p>
        )}
      </div>

      {/* Outside the live region: the summary above is announced, the full list is not read out. */}
      {result && !reading && children}

      <p className="mt-3 flex items-center gap-1.5 text-sm text-muted-foreground">
        <LockIcon aria-hidden className="size-4 shrink-0" />
        {t('booklet.privacy')}
      </p>

      <input
        ref={nativeCamera}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={e => {
          void addFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      {camera && (
        <CameraCapture
          onCapture={file => {
            setCamera(false)
            void addFiles([file])
          }}
          onClose={() => setCamera(false)}
        />
      )}
      {zoom && <PhotoViewer url={zoom.url} alt={t('history.photoAlt')} onClose={() => setZoom(null)} />}
    </div>
  )
}

/**
 * R7.4: how far the reading is. Pages first (one reading each), then the uncertain rows read a second time; the bar
 * covers both. Before that, after a start or a long pause, the reading model may still be loading (not part of the
 * time limit). A progressbar for screen readers, outside the live region so it is not read out at every step.
 */
function ReadingProgress({ progress }: { progress: ReadProgress | null }) {
  const { t } = useTranslation()
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])

  const pages = Number(progress?.pages ?? 0)
  const pagesRead = Number(progress?.pagesRead ?? 0)
  const rows = Number(progress?.rows ?? 0)
  const rowsRead = Number(progress?.rowsRead ?? 0)
  const total = pages + rows
  const percent = total > 0 ? Math.round(((pagesRead + rowsRead) / total) * 100) : 0
  const text = progress?.modelLoading
    ? t('booklet.progress.loadingModel')
    : pages === 0
      ? t('booklet.progress.preparing')
      : pagesRead < pages
        ? t('booklet.progress.pages', { done: pagesRead, total: pages })
        : rows > rowsRead
          ? t('booklet.progress.rows', { done: rowsRead, total: rows })
          : t('booklet.progress.checking')

  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>{text}</span>
        <span className="text-muted-foreground tabular-nums">{t('booklet.progress.seconds', { s: seconds })}</span>
      </div>
      <div
        role="progressbar"
        aria-label={t('booklet.progress.label')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={text}
        className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
