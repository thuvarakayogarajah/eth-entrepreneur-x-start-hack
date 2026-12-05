import { useEffect, useRef, useState } from 'react'
import { CircleAlertIcon, CircleCheckIcon, LoaderCircleIcon, SendIcon, SmartphoneIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { joinAsPhone, type PhoneSession } from '@/lib/pairing'
import { PROTOCOL, readPairFragment } from '@/lib/phoneProtocol'
import { samplePages } from './sample'

// Test stand-in for the mobile app: joins the room from the QR code and sends a fictional, already transcribed booklet
// over the same direct connection the real app will use (docs/phone-handoff.md). Not part of the counter app.

// Read once: the key is in the link's fragment only and is removed from the address bar right after.
const PAIR = readPairFragment(window.location.hash)

type Step = 'joining' | 'connecting' | 'connected' | 'sending' | 'sent' | 'error'

export function PhoneTest() {
  const pair = PAIR
  const [step, setStep] = useState<Step>(pair ? 'joining' : 'error')
  const [code, setCode] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(pair ? null : 'No pairing code in the link. Scan the QR code on the counter screen.')
  const [images, setImages] = useState(true)
  const [log, setLog] = useState<string[]>([])
  const session = useRef<PhoneSession | null>(null)
  const note = (s: string) => setLog(l => [...l, s])

  const started = useRef(false)

  useEffect(() => {
    // Join once (React runs effects twice in development; a second join would be refused).
    if (!PAIR || started.current) return
    started.current = true
    history.replaceState(null, '', window.location.pathname)
    joinAsPhone('', PAIR.room, PAIR.key, {
      onOpen: s => {
        session.current = s
        s.send({ type: 'hello', protocol: PROTOCOL, app: 'Helvaxtia phone test 1.0' })
        setStep('connected')
      },
      onMessage: m => {
        if (m.type === 'ack') note(`Page ${m.page} received by the counter`)
        if (m.type === 'received') {
          note(`Counter analysed ${m.pages} pages, ${m.entries} entries`)
          setStep('sent')
        }
        if (m.type === 'error') {
          setError(`Counter reported: ${m.code}`)
          setStep('error')
        }
      },
      onClosed: reason => {
        if (reason === 'no_direct_connection') {
          setError('No direct connection. Are phone and computer on the same Wi-Fi?')
          setStep('error')
        }
      },
    }).then(
      c => {
        setCode(c)
        setStep(s => (s === 'joining' ? 'connecting' : s))
      },
      (e: Error) => {
        setError(e.message === 'already_joined' ? 'This code is already in use by another phone.' : 'The code has expired or is not valid.')
        setStep('error')
      },
    )
  }, [])

  const send = () => {
    const s = session.current
    if (!s) return
    const pages = samplePages(images)
    setStep('sending')
    s.send({ type: 'progress', pages_scanned: 0, pages_total: pages.length })
    pages.forEach(p => s.send({ type: 'page', page: p }))
    s.send({ type: 'done', pages: pages.length })
  }

  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col gap-5 px-4 py-8">
      <header className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground">
          <SmartphoneIcon aria-hidden className="size-6" />
        </span>
        <div>
          <h1 className="text-xl font-bold">Helvaxtia phone test</h1>
          <p className="text-sm text-muted-foreground">Stand-in for the mobile app</p>
        </div>
      </header>

      <section className="rounded-2xl border bg-card p-5">
        {code && step !== 'error' && (
          <p className="text-sm text-muted-foreground">
            Code (must match the counter screen)
            <span className="mt-1 block font-mono text-4xl font-bold tracking-widest text-foreground">{`${code.slice(0, 3)} ${code.slice(3)}`}</span>
          </p>
        )}
        <p className="mt-3 flex items-center gap-2 font-bold">
          {step === 'error' ? (
            <CircleAlertIcon aria-hidden className="size-5 text-status-doc" />
          ) : step === 'sent' || step === 'connected' ? (
            <CircleCheckIcon aria-hidden className="size-5 text-status-ok" />
          ) : (
            <LoaderCircleIcon aria-hidden className="size-5 animate-spin" />
          )}
          {
            {
              joining: 'Joining …',
              connecting: 'Setting up the direct connection …',
              connected: 'Connected directly to the counter.',
              sending: 'Sending …',
              sent: 'Booklet sent. Check it on the counter screen.',
              error: error ?? 'Error',
            }[step]
          }
        </p>
      </section>

      {(step === 'connected' || step === 'sent') && (
        <section className="rounded-2xl border bg-card p-5">
          <p className="font-bold">Sample booklet (fictional)</p>
          <p className="mt-1 text-sm text-muted-foreground">
            4 pages: birth date, DTP, TBE, others. Includes a two-digit year, a partly unreadable date, an unknown product and an illegible row.
          </p>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={images} onChange={e => setImages(e.target.checked)} className="size-4" />
            Send row images (optional in the protocol)
          </label>
          <Button size="lg" className="mt-4 w-full" onClick={send}>
            <SendIcon aria-hidden />
            {step === 'sent' ? 'Send again' : 'Send sample booklet'}
          </Button>
        </section>
      )}

      {log.length > 0 && (
        <ul className="space-y-1 text-sm text-muted-foreground">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
    </main>
  )
}
