import { createContext, useContext } from 'react'

import type { SoundId } from '@/lib/sound'

export type SoundApi = {
  enabled: boolean
  setEnabled(v: boolean): void
  play(id: SoundId, o?: { when?: number }): void
  stopAll(): void
}

/** Without a provider (tests, isolated components) every call is a silent no-op. */
export const SoundContext = createContext<SoundApi>({ enabled: false, setEnabled() {}, play() {}, stopAll() {} })

export const useSound = () => useContext(SoundContext)
