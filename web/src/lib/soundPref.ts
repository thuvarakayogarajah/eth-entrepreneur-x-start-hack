// The sound on/off choice, remembered on this device. A UI preference, not patient data. Off by default.
const KEY = 'vaccnav.sound'

export function readSoundPref(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return storage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

export function writeSoundPref(on: boolean, storage: Pick<Storage, 'setItem'> = localStorage) {
  try {
    storage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Storage unavailable: the choice simply is not remembered.
  }
}
