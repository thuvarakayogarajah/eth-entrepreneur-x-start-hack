// The protection story as a pure function of time: the germ settles in, antibodies fly in one by one and dock,
// then the germ slows down and dims. The stage renders whatever protectFrame(t) returns.
import * as THREE from 'three'

import type { SoundId } from '@/lib/sound'

import type { Dock } from './docking'

export const PROTECT_DURATION = 3
export const ANTIBODY_COUNT = 6

// Short enough to read at a glance while hovering a card.
const APPEAR = 0.3
const STAGGER = 0.12
const FLIGHT = 0.9
const SETTLE: [number, number] = [1.6, 2.4]

export type AntibodyPose = { position: THREE.Vector3; quaternion: THREE.Quaternion; opacity: number }
export type ProtectFrame = { pathogenScale: number; spin: number; dim: number; antibodies: AntibodyPose[] }

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const easeOut = (x: number) => 1 - (1 - x) ** 3
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
const Y = new THREE.Vector3(0, 1, 0)

/** Seconds at which antibody i reaches its docking point. */
export const dockedAt = (i: number) => APPEAR + STAGGER * i + FLIGHT
export const SETTLED_AT = SETTLE[1]

function antibody(t: number, i: number, d: Dock): AntibodyPose {
  const n = d.normal.clone().normalize()
  const side = new THREE.Vector3()
    .crossVectors(n, Math.abs(n.y) < 0.9 ? Y : new THREE.Vector3(1, 0, 0))
    .normalize()
    .applyAxisAngle(n, i * 2.1)
  const start = n.clone().multiplyScalar(3.2).add(side.multiplyScalar(0.6))
  const control = n.clone().multiplyScalar(2)
  const end = d.position.clone().add(n.clone().multiplyScalar(0.12))
  const begin = APPEAR + STAGGER * i
  const p = easeInOut(clamp01((t - begin) / FLIGHT))
  const position = start
    .multiplyScalar((1 - p) ** 2)
    .add(control.multiplyScalar(2 * (1 - p) * p))
    .add(end.multiplyScalar(p * p))
  return {
    position,
    quaternion: new THREE.Quaternion().setFromUnitVectors(Y, n.clone().negate()),
    opacity: clamp01((t - begin) / 0.3),
  }
}

/** Sounds of the story: a rising note as each antibody docks, then a closing chord when the germ has settled. */
export function storyCues(): { at: number; sound: SoundId }[] {
  return [
    ...Array.from({ length: ANTIBODY_COUNT }, (_, i) => ({ at: dockedAt(i), sound: `dock-${i}` as SoundId })),
    { at: SETTLED_AT, sound: 'resolve' as SoundId },
  ]
}

export function protectFrame(time: number, docks: Dock[]): ProtectFrame {
  const t = Math.min(PROTECT_DURATION, Math.max(0, time))
  const settle = easeInOut(clamp01((t - SETTLE[0]) / (SETTLE[1] - SETTLE[0])))
  return {
    pathogenScale: t < APPEAR ? 0.85 + 0.15 * easeOut(t / APPEAR) : 1,
    spin: 1 - 0.8 * settle,
    dim: 0.35 * settle,
    antibodies: docks.map((d, i) => antibody(t, i, d)),
  }
}
