import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

import { createSoundPlayer, SOUND_IDS, type SoundId } from './sound'

/** Fake Web Audio: records starts and stops of buffer sources. */
function fakePlayer(state: AudioContextState = 'running') {
  let time = 0
  const started: string[] = []
  const stopped: string[] = []
  const node = () => ({ connect: (n: unknown) => n, gain: { value: 1, setTargetAtTime() {} } })
  const ctx = {
    state,
    currentTime: 0,
    destination: {},
    resume: async () => {},
    createGain: node,
    decodeAudioData: async (b: ArrayBuffer) => ({ id: new TextDecoder().decode(b) }),
    createBufferSource() {
      const src = {
        ...node(),
        buffer: null as null | { id: string },
        onended: null as null | (() => void),
        start: () => started.push(src.buffer!.id),
        stop: () => stopped.push(src.buffer!.id),
      }
      return src
    },
  }
  const player = createSoundPlayer({
    baseUrl: '/sounds/',
    audio: () => ctx as unknown as AudioContext,
    fetcher: (async (url: string) => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(String(url).slice(8, -4)).buffer })) as unknown as typeof fetch,
    now: () => time,
  })
  return { player, started, stopped, at: (t: number) => (time = t) }
}

test('silent while disabled, plays once enabled', async () => {
  const f = fakePlayer()
  await f.player.load(['tap'])
  f.player.play('tap')
  expect(f.started).toEqual([])
  f.player.setEnabled(true)
  f.player.play('tap')
  expect(f.started).toEqual(['tap'])
})

test('same sound within 70 ms plays once; different sounds both play', async () => {
  const f = fakePlayer()
  await f.player.load(['tap', 'confirm'])
  f.player.setEnabled(true)
  f.player.play('tap')
  f.at(30)
  f.player.play('tap')
  f.player.play('confirm')
  f.at(120)
  f.player.play('tap')
  expect(f.started).toEqual(['tap', 'confirm', 'tap'])
})

test('the quick story (6 notes in 0.6 s plus a moment sound) is never cut; the 9th voice stops the oldest', async () => {
  const f = fakePlayer()
  const ids: SoundId[] = ['present', 'dock-0', 'dock-1', 'dock-2', 'dock-3', 'dock-4', 'dock-5', 'resolve', 'dismiss']
  await f.player.load(ids)
  f.player.setEnabled(true)
  ids.slice(0, 8).forEach(id => f.player.play(id))
  expect(f.stopped).toEqual([])
  f.player.play('dismiss')
  expect(f.stopped).toEqual(['present'])
})

test('unknown or unloaded id and suspended context are no-ops, never throw', async () => {
  const f = fakePlayer()
  await f.player.load(['tap'])
  f.player.setEnabled(true)
  expect(() => f.player.play('resolve')).not.toThrow()
  expect(f.started).toEqual([])
  const s = fakePlayer('suspended')
  await s.player.load(['tap'])
  s.player.setEnabled(true)
  s.player.play('tap')
  expect(s.started).toEqual([])
})

test('stopAll stops every playing voice', async () => {
  const f = fakePlayer()
  await f.player.load(['tap', 'confirm', 'print'])
  f.player.setEnabled(true)
  ;(['tap', 'confirm', 'print'] as SoundId[]).forEach(id => f.player.play(id))
  f.player.stopAll()
  expect(f.stopped).toEqual(['tap', 'confirm', 'print'])
})

test('every SoundId has a file in public/sounds', () => {
  const { sounds } = JSON.parse(readFileSync('public/sounds/manifest.json', 'utf8'))
  expect(sounds.map((s: { id: string }) => s.id).sort()).toEqual([...SOUND_IDS].sort())
})
