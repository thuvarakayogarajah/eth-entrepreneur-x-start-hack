import { useEffect, useMemo, useState, type ReactNode } from 'react'

import { createSoundPlayer, SOUND_IDS } from '@/lib/sound'
import { readSoundPref, writeSoundPref } from '@/lib/soundPref'
import { SoundContext, type SoundApi } from '@/lib/useSound'

/** One shared player. No AudioContext exists until sound is on and the user has interacted with the page. */
export function SoundProvider({ children }: { children: ReactNode }) {
  const player = useMemo(() => createSoundPlayer({ baseUrl: `${import.meta.env.BASE_URL}sounds/` }), [])
  const [enabled, setEnabledState] = useState(() => readSoundPref())

  useEffect(() => {
    player.setEnabled(enabled)
    if (!enabled) return
    // Sound was left on last time: browsers only allow audio after a gesture, so start on the first one.
    const start = () => void player.load(SOUND_IDS).catch(() => {})
    window.addEventListener('pointerdown', start, { once: true })
    window.addEventListener('keydown', start, { once: true })
    return () => {
      window.removeEventListener('pointerdown', start)
      window.removeEventListener('keydown', start)
    }
  }, [enabled, player])

  const api = useMemo<SoundApi>(
    () => ({
      enabled,
      setEnabled(v) {
        writeSoundPref(v)
        setEnabledState(v)
        player.setEnabled(v)
        if (!v) return player.stopAll()
        // Called from the click: creates and resumes the AudioContext inside the user gesture.
        player
          .load(SOUND_IDS)
          .then(() => player.play('confirm'))
          .catch(() => {})
      },
      play: (id, o) => player.play(id, o),
      stopAll: () => player.stopAll(),
    }),
    [enabled, player],
  )

  return <SoundContext value={api}>{children}</SoundContext>
}
