// UI sounds (Web Audio). Typed port of sound-design/preview/player.js.
// Silent until enabled and unlocked by a user gesture; buffers are decoded once; the same sound is not
// retriggered within minGapMs; at most maxVoices (8: the 3D story stacks 6 short notes) play at once, the oldest is stopped.
// Results never make a sound: see sound-design/README.md.

export const SOUND_IDS = [
  'tap',
  'tap-off',
  'expand',
  'collapse',
  'confirm',
  'shutter',
  'attach',
  'scan-start',
  'scan-done',
  'attention',
  'error',
  'print',
  'present',
  'dismiss',
  'clear',
  'undo',
  'dock-0',
  'dock-1',
  'dock-2',
  'dock-3',
  'dock-4',
  'dock-5',
  'resolve',
] as const
export type SoundId = (typeof SOUND_IDS)[number]

export type SoundPlayer = {
  unlock(): Promise<void>
  load(ids: readonly SoundId[]): Promise<void>
  play(id: SoundId, o?: { when?: number; gain?: number }): void
  stopAll(): void
  setEnabled(v: boolean): void
  readonly enabled: boolean
}

export function createSoundPlayer({
  baseUrl,
  volume = 0.6,
  minGapMs = 70,
  maxVoices = 8,
  audio = () => new AudioContext({ latencyHint: 'interactive' }),
  fetcher = (input, init) => fetch(input, init),
  now = () => performance.now(),
}: {
  baseUrl: string
  volume?: number
  minGapMs?: number
  maxVoices?: number
  audio?: () => AudioContext
  fetcher?: typeof fetch
  now?: () => number
}): SoundPlayer {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let enabled = false
  const buffers = new Map<SoundId, AudioBuffer>()
  const lastPlayed = new Map<SoundId, number>()
  const voices: AudioBufferSourceNode[] = []

  async function unlock() {
    if (!ctx) {
      ctx = audio()
      master = ctx.createGain()
      master.gain.value = volume
      master.connect(ctx.destination)
    }
    if (ctx.state === 'suspended') await ctx.resume()
  }

  async function load(ids: readonly SoundId[]) {
    await unlock()
    await Promise.all(
      ids
        .filter(id => !buffers.has(id))
        .map(async id => {
          const res = await fetcher(`${baseUrl}${id}.wav`)
          if (!res.ok) return
          buffers.set(id, await ctx!.decodeAudioData(await res.arrayBuffer()))
        }),
    )
  }

  function play(id: SoundId, { when = 0, gain = 1 }: { when?: number; gain?: number } = {}) {
    if (!enabled || !ctx || !master || ctx.state !== 'running') return
    const b = buffers.get(id)
    if (!b) return
    const t = now()
    if (!when && t - (lastPlayed.get(id) ?? -Infinity) < minGapMs) return
    lastPlayed.set(id, t)
    const src = ctx.createBufferSource()
    src.buffer = b
    const g = ctx.createGain()
    g.gain.value = gain
    src.connect(g).connect(master)
    src.start(ctx.currentTime + when)
    voices.push(src)
    src.onended = () => {
      const i = voices.indexOf(src)
      if (i >= 0) voices.splice(i, 1)
    }
    while (voices.length > maxVoices) voices.shift()!.stop()
  }

  return {
    unlock,
    load,
    play,
    stopAll: () => voices.splice(0).forEach(v => v.stop()),
    setEnabled: v => {
      enabled = v
    },
    get enabled() {
      return enabled
    },
  }
}
