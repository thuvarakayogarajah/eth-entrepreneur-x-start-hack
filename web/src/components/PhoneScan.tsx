import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleAlertIcon, CircleCheckIcon, LockIcon, QrCodeIcon, RotateCcwIcon, SmartphoneIcon, WifiIcon, XIcon } from 'lucide-react'
import QRCode from 'qrcode'
import { useTranslation } from 'react-i18next'

import { BrandMark } from '@/components/BrandLogo'
import { Button } from '@/components/ui/button'
import { analyzeBooklet, type BookletResult } from '@/lib/bookletApi'
import { startHostSession, type HostState } from '@/lib/pairing'
import { useSound } from '@/lib/useSound'
import { cn } from '@/lib/utils'

const groupCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`

/**
 * "Scan with the phone": shows a QR code (and a code to check on both screens); the mobile app scans the booklet and
 * sends it straight to this browser over a direct connection. Here it is analysed and goes to the review below.
 */
export function PhoneScan({ result, onResult, children }: {
  result: BookletResult | null
  onResult: (r: BookletResult) => void
  /** The review of the received booklet. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const { play } = useSound()
  const [state, setState] = useState<HostState | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const session = useRef<{ cancel: () => void } | null>(null)

  const start = () => {
    session.current?.cancel()
    setQr(null)
    session.current = startHostSession(setState, async booklet => {
      const analysed = await analyzeBooklet(booklet)
      play('attach')
      onResult(analysed)
      return analysed.entries.length
    })
  }
  const stop = () => {
    session.current?.cancel()
    session.current = null
    setState(null)
  }

  // Leaving the step closes the room (and any connection).
  useEffect(() => () => session.current?.cancel(), [])

  useEffect(() => {
    if (!state?.url) return
    let alive = true
    void QRCode.toDataURL(state.url, { margin: 1, width: 320, errorCorrectionLevel: 'M' }).then(d => alive && setQr(d))
    return () => {
      alive = false
    }
  }, [state?.url])

  const status = state?.status
  const active = status && !['done', 'expired', 'failed'].includes(status)

  return (
    <div className="rounded-xl border-2 border-dashed p-4">
      {!state && (
        <div className="flex flex-wrap items-center gap-4">
          <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground">
            <SmartphoneIcon className="size-7" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold">{t('phone.title')}</p>
            <p className="text-sm text-muted-foreground">{t('phone.intro')}</p>
          </div>
          <Button size="lg" onClick={start}>
            <QrCodeIcon aria-hidden />
            {result ? t('phone.scanAgain') : t('phone.show')}
          </Button>
        </div>
      )}

      {state && (
        <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
          {/* QR code (or why there is none) */}
          <div className="grid size-48 place-items-center justify-self-center rounded-2xl border bg-white p-2 sm:size-56">
            {status === 'waiting' && state.url && qr ? (
              <img src={qr} alt={t('phone.qrAlt')} data-url={state.url} className="size-full [image-rendering:pixelated]" />
            ) : status === 'done' ? (
              <CircleCheckIcon aria-hidden className="size-20 text-status-ok" />
            ) : status === 'failed' || status === 'expired' || (status === 'waiting' && !state.url) ? (
              <CircleAlertIcon aria-hidden className="size-20 text-status-doc" />
            ) : (
              // Connecting and receiving the photos: our animated emblem (idle loop) instead of a generic spinner.
              <BrandMark playing className="size-full rounded-xl" />
            )}
          </div>

          <div className="min-w-0" aria-live="polite">
            {state.code && status !== 'done' && (
              <p className="text-sm text-muted-foreground">
                {t('phone.code')}
                <span className="ml-2 font-mono text-3xl font-bold tracking-widest text-foreground">{groupCode(state.code)}</span>
              </p>
            )}
            <Status state={state} />
            <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
              <LockIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {t('phone.privacy')}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {active ? (
                <Button variant="outline" onClick={stop}>
                  <XIcon aria-hidden />
                  {t('phone.cancel')}
                </Button>
              ) : (
                <Button variant="outline" onClick={start}>
                  <RotateCcwIcon aria-hidden />
                  {status === 'done' ? t('phone.scanAgain') : t('phone.newCode')}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {children && <div className="mt-4">{children}</div>}
    </div>
  )
}

function Status({ state }: { state: HostState }) {
  const { t } = useTranslation()
  const line = (text: string, tone: 'muted' | 'ok' | 'warn' = 'muted') => (
    <p className={cn('mt-2 font-bold', tone === 'ok' && 'text-status-ok', tone === 'warn' && 'text-status-doc')}>{text}</p>
  )
  switch (state.status) {
    case 'creating':
      return line(t('phone.creating'))
    case 'waiting':
      return state.url ? (
        <>
          {line(t('phone.waiting'))}
          <p className="text-sm text-muted-foreground">{t('phone.waitingHint')}</p>
        </>
      ) : (
        <>
          {line(t('phone.unreachable'), 'warn')}
          <p className="text-sm text-muted-foreground">{t('phone.unreachableHint')}</p>
        </>
      )
    case 'connecting':
      return line(t('phone.connecting'))
    case 'connected':
      return (
        <>
          {line(t('phone.connected'), 'ok')}
          <p className="text-sm text-muted-foreground">{t('phone.checkCode')}</p>
        </>
      )
    case 'receiving':
      return line(
        state.pagesTotal ? t('phone.receivingOf', { n: state.pagesReceived, total: state.pagesTotal }) : t('phone.receiving', { count: state.pagesReceived }),
      )
    case 'done':
      return line(t('phone.done', { count: state.pagesReceived }), 'ok')
    case 'expired':
      return line(t('phone.expired'), 'warn')
    case 'failed':
      return (
        <>
          {line(t(`phone.error.${state.error ?? 'server'}`), 'warn')}
          {state.error === 'no_direct_connection' && (
            <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
              <WifiIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {t('phone.sameWifi')}
            </p>
          )}
        </>
      )
  }
}
