// Kahoot-style pairing between this web app (host) and the mobile app (phone), then a direct WebRTC data channel.
// The server only introduces the two: it relays the connection set-up (offer, answer) and nothing else. The booklet
// travels phone -> browser over the encrypted channel (docs/phone-handoff.md).

import {
  PROTOCOL,
  Reassembler,
  encodeMessage,
  parseHostMessage,
  phoneUrl,
  type HostMessage,
  type PhoneBooklet,
  type PhoneMessage,
  type PhonePage,
} from '@/lib/phoneProtocol'

type Created = { room: string; code: string; hostKey: string; phoneKey: string; phoneBaseUrl: string | null; expiresAt: string; iceServers: string[] }
type Joined = { code: string; expiresAt: string; iceServers: string[] }
type Signal = { type: 'offer' | 'answer'; sdp: string }

export type HostStatus =
  | 'creating'
  | 'waiting' // QR shown, no phone yet
  | 'connecting' // the phone joined; setting up the direct connection
  | 'connected' // direct connection open, nothing received yet
  | 'receiving'
  | 'done'
  | 'expired'
  | 'failed'

export type HostError = 'server' | 'too_many' | 'no_direct_connection' | 'protocol' | 'cancelled_on_phone' | 'lost'

export type HostState = {
  status: HostStatus
  code: string | null
  /** The QR content; null when the phone could not reach this address (the app is open as "localhost"). */
  url: string | null
  expiresAt: string | null
  app: string | null
  pagesReceived: number
  pagesTotal: number | null
  error: HostError | null
}

const INITIAL: HostState = { status: 'creating', code: null, url: null, expiresAt: null, app: null, pagesReceived: 0, pagesTotal: null, error: null }

const isLocalhost = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost')

const rtcConfig = (iceServers: string[]): RTCConfiguration => ({ iceServers: iceServers.map(urls => ({ urls })) })

/** Non-trickle ICE: wait until the network candidates are in the description (fast on a local network, capped). */
function gathered(pc: RTCPeerConnection, ms = 3000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise(resolve => {
    const done = () => {
      if (pc.iceGatheringState === 'complete') finish()
    }
    const timer = window.setTimeout(() => finish(), ms)
    function finish() {
      window.clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange', done)
      resolve()
    }
    pc.addEventListener('icegatheringstatechange', done)
  })
}

async function postSignal(base: string, room: string, key: string, signal: Signal) {
  await fetch(`${base}/api/pair/${encodeURIComponent(room)}/signal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Pair-Key': key },
    body: JSON.stringify(signal),
  })
}

const closeRoom = (base: string, room: string, key: string) =>
  fetch(`${base}/api/pair/${encodeURIComponent(room)}`, { method: 'DELETE', headers: { 'X-Pair-Key': key } }).catch(() => undefined)

/**
 * The web app's side: opens a room, shows its QR code, and when the phone joins, offers the direct connection.
 * Receives the booklet page by page and hands the whole booklet to `onBooklet` once the phone says it is done.
 */
export function startHostSession(
  onState: (s: HostState) => void,
  onBooklet: (b: PhoneBooklet) => Promise<number>,
): { cancel: () => void } {
  let state = INITIAL
  let stopped = false
  let pc: RTCPeerConnection | null = null
  let events: EventSource | null = null
  let room: Created | null = null
  const pages = new Map<number, PhonePage>()
  const set = (patch: Partial<HostState>) => {
    if (stopped) return
    state = { ...state, ...patch }
    onState(state)
  }
  const stop = () => {
    if (stopped) return
    events?.close()
    if (room) void closeRoom('', room.room, room.hostKey)
    // Leave the channel open a moment so the last message ("received") reaches the phone.
    window.setTimeout(() => pc?.close(), 1500)
    stopped = true
  }
  const fail = (error: HostError) => {
    set({ status: 'failed', error })
    stop()
  }

  void (async () => {
    let res: Response
    try {
      res = await fetch('/api/pair', { method: 'POST' })
    } catch {
      return fail('server')
    }
    if (!res.ok) return fail(res.status === 503 ? 'too_many' : 'server')
    const created = (room = (await res.json()) as Created)
    if (stopped) return void closeRoom('', created.room, created.hostKey)
    const base = created.phoneBaseUrl ?? (isLocalhost(window.location.hostname) ? null : window.location.origin)
    set({
      status: 'waiting',
      code: created.code,
      url: base ? phoneUrl(base, created.room, created.phoneKey) : null,
      expiresAt: created.expiresAt,
    })

    events = new EventSource(`/api/pair/${encodeURIComponent(created.room)}/events?key=${encodeURIComponent(created.hostKey)}`)
    events.addEventListener('expired', () => {
      if (state.status === 'waiting' || state.status === 'connecting') set({ status: 'expired' })
      events?.close()
    })
    events.addEventListener('joined', () => void offer(created))
    events.addEventListener('signal', e => {
      const signal = JSON.parse((e as MessageEvent<string>).data) as Signal
      if (signal.type === 'answer' && pc && pc.signalingState === 'have-local-offer') {
        pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp }).catch(() => fail('no_direct_connection'))
      }
    })
  })()

  async function offer(created: Created) {
    set({ status: 'connecting' })
    pc = new RTCPeerConnection(rtcConfig(created.iceServers))
    const channel = pc.createDataChannel('booklet', { ordered: true })
    const send = (m: HostMessage) => encodeMessage(m).forEach(f => channel.readyState === 'open' && channel.send(f))
    const frames = new Reassembler<PhoneMessage>()
    pc.addEventListener('connectionstatechange', () => {
      if (pc?.connectionState === 'failed') fail('no_direct_connection')
      if (pc?.connectionState === 'disconnected' && state.status === 'receiving') fail('lost')
    })
    // No direct path within 20 s (e.g. a guest network that keeps devices apart): say so instead of waiting forever.
    const timeout = window.setTimeout(() => state.status === 'connecting' && fail('no_direct_connection'), 20_000)
    channel.addEventListener('open', () => {
      window.clearTimeout(timeout)
      set({ status: 'connected' })
      send({ type: 'hello', protocol: PROTOCOL, code: created.code })
      // Connected: the server is no longer needed; close the room so nobody else can join it.
      events?.close()
      void closeRoom('', created.room, created.hostKey)
      room = null
    })
    channel.addEventListener('message', e => {
      const msg = frames.push(String(e.data))
      if (!msg) return
      switch (msg.type) {
        case 'hello':
          if (msg.protocol !== PROTOCOL) {
            send({ type: 'error', code: 'protocol' })
            return fail('protocol')
          }
          set({ app: msg.app ?? null })
          break
        case 'progress':
          set({ status: 'receiving', pagesTotal: msg.pages_total ?? state.pagesTotal })
          break
        case 'page':
          pages.set(msg.page.page, msg.page)
          set({ status: 'receiving', pagesReceived: pages.size })
          send({ type: 'ack', page: msg.page.page })
          break
        case 'done': {
          const booklet: PhoneBooklet = { app: state.app, pages: [...pages.values()].sort((a, b) => a.page - b.page) }
          onBooklet(booklet).then(
            entries => {
              send({ type: 'received', pages: booklet.pages.length, entries })
              set({ status: 'done' })
              stop()
            },
            () => {
              send({ type: 'error', code: 'analysis' })
              fail('protocol')
            },
          )
          break
        }
        case 'cancel':
          fail('cancelled_on_phone')
          break
      }
    })
    const desc = await pc.createOffer()
    await pc.setLocalDescription(desc)
    await gathered(pc)
    if (stopped || !pc.localDescription) return
    await postSignal('', created.room, created.hostKey, { type: 'offer', sdp: pc.localDescription.sdp })
  }

  return {
    cancel: () => {
      stop()
    },
  }
}

export type PhoneSession = {
  code: string
  /** Sends one message (split into chunks when large). */
  send: (m: PhoneMessage) => void
  close: () => void
}

/**
 * The phone's side, as the mobile app has to implement it (used by the test page phone.html): join with the key from
 * the QR code, answer the offer, then send the booklet over the data channel.
 */
export async function joinAsPhone(
  base: string,
  room: string,
  key: string,
  handlers: { onOpen: (s: PhoneSession) => void; onMessage: (m: HostMessage) => void; onClosed: (reason: string) => void },
): Promise<string> {
  const res = await fetch(`${base}/api/pair/${encodeURIComponent(room)}/join`, { method: 'POST', headers: { 'X-Pair-Key': key } })
  if (!res.ok) throw new Error(res.status === 409 ? 'already_joined' : res.status === 404 ? 'expired' : 'join_failed')
  const joined = (await res.json()) as Joined
  const events = new EventSource(`${base}/api/pair/${encodeURIComponent(room)}/events?key=${encodeURIComponent(key)}`)
  const pc = new RTCPeerConnection(rtcConfig(joined.iceServers))
  const frames = new Reassembler<HostMessage>(parseHostMessage)
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed') handlers.onClosed('no_direct_connection')
  })
  pc.addEventListener('datachannel', e => {
    const channel = e.channel
    const session: PhoneSession = {
      code: joined.code,
      send: m => encodeMessage(m).forEach(f => channel.send(f)),
      close: () => pc.close(),
    }
    channel.addEventListener('open', () => {
      events.close()
      handlers.onOpen(session)
    })
    channel.addEventListener('message', m => {
      const msg = frames.push(String(m.data))
      if (msg) handlers.onMessage(msg)
    })
    channel.addEventListener('close', () => handlers.onClosed('closed'))
  })
  events.addEventListener('signal', async e => {
    const signal = JSON.parse((e as MessageEvent<string>).data) as Signal
    if (signal.type !== 'offer') return
    await pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp })
    await pc.setLocalDescription(await pc.createAnswer())
    await gathered(pc)
    if (pc.localDescription) await postSignal(base, room, key, { type: 'answer', sdp: pc.localDescription.sdp })
  })
  events.addEventListener('expired', () => handlers.onClosed('expired'))
  return joined.code
}
