import * as THREE from 'three'
import { expect, test } from 'vitest'

import { dockingTargets } from './docking'
import { parsePathogen } from './load'
import { PROTECT_DURATION, protectFrame, storyCues } from './protect'
import { buf } from './testing'

test('docking targets on influenza HA spikes sit outside the envelope and are deterministic', async () => {
  const root = await parsePathogen(buf('influenza'))
  const a = dockingTargets(root, 'spikes_HA', 6, 7)
  const b = dockingTargets(root, 'spikes_HA', 6, 7)
  expect(a).toHaveLength(6)
  a.forEach((d, i) => {
    expect(d.position.length()).toBeGreaterThan(0.8)
    expect(d.position.equals(b[i].position)).toBe(true)
    expect(d.normal.length()).toBeCloseTo(1)
  })
})

test('docking on a plain mesh works; instanced count is capped', async () => {
  expect(dockingTargets(await parsePathogen(buf('pneumococcus')), 'capsule', 6)).toHaveLength(6)
  expect(dockingTargets(await parsePathogen(buf('sars-cov-2')), 'spikes_S', 1000)).toHaveLength(38)
})

test('docking targets are spread out, not clustered', async () => {
  const d = dockingTargets(await parsePathogen(buf('influenza')), 'spikes_HA', 6, 3)
  let min = Infinity
  for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) min = Math.min(min, d[i].position.distanceTo(d[j].position))
  expect(min).toBeGreaterThan(0.5)
})

test('protectFrame: start, docking, end', () => {
  const docks = [{ position: new THREE.Vector3(0, 1, 0), normal: new THREE.Vector3(0, 1, 0) }]
  expect(protectFrame(0, docks).antibodies[0].opacity).toBe(0)
  expect(protectFrame(0, docks).pathogenScale).toBeCloseTo(0.85)
  const end = protectFrame(PROTECT_DURATION, docks)
  expect(end.antibodies[0].position.distanceTo(new THREE.Vector3(0, 1.12, 0))).toBeLessThan(1e-6)
  expect(end.antibodies[0].opacity).toBe(1)
  expect(end.dim).toBeCloseTo(0.35)
  expect(end.spin).toBeCloseTo(0.2)
  expect(end.pathogenScale).toBe(1)
  expect(protectFrame(99, docks)).toEqual(end) // clamped
})

test('protectFrame: arm tips face the germ when docked', () => {
  const n = new THREE.Vector3(1, 0, 0)
  const end = protectFrame(PROTECT_DURATION, [{ position: n.clone(), normal: n.clone() }])
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(end.antibodies[0].quaternion)
  expect(up.dot(n)).toBeCloseTo(-1)
})

test('story cues: 6 rising docks then resolve', () => {
  const c = storyCues()
  expect(c.map(x => x.sound)).toEqual(['dock-0', 'dock-1', 'dock-2', 'dock-3', 'dock-4', 'dock-5', 'resolve'])
  // Quick enough for a hover: first antibody docks at 1.2 s, the last at 1.8 s, settled by 2.4 s.
  expect(c[0].at).toBeCloseTo(1.2)
  expect(c[5].at).toBeCloseTo(1.8)
  expect(c[6].at).toBeCloseTo(2.4)
  expect(PROTECT_DURATION).toBeLessThanOrEqual(3)
})
