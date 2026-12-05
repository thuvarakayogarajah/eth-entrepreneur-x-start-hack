import * as THREE from 'three'
import { expect, test } from 'vitest'

import { parsePathogen } from './load'
import { rig } from './motion'
import { buf } from './testing'

test('tetanus: 14 flagella rotate around their own axis, base position fixed', async () => {
  const root = await parsePathogen(buf('clostridium-tetani'))
  const f = root.getObjectByName('flagellum_0')!
  const pos = f.position.clone()
  const q0 = f.quaternion.clone()
  rig('clostridium-tetani', root)(0.5)
  expect(f.position.equals(pos)).toBe(true)
  expect(f.quaternion.angleTo(q0)).toBeGreaterThan(0.1)
  let n = 0
  root.traverse(o => {
    if (/^flagellum_\d+$/.test(o.name)) n++
  })
  expect(n).toBe(14)
})

test('influenza: spike instances wobble but stay on the surface', async () => {
  const root = await parsePathogen(buf('influenza'))
  const ha = root.getObjectByName('spikes_HA') as THREE.InstancedMesh
  const before = new THREE.Matrix4()
  ha.getMatrixAt(0, before)
  rig('influenza', root)(0.7)
  const after = new THREE.Matrix4()
  ha.getMatrixAt(0, after)
  expect(after.equals(before)).toBe(false)
  const p0 = new THREE.Vector3().setFromMatrixPosition(before)
  const p1 = new THREE.Vector3().setFromMatrixPosition(after)
  expect(p1.distanceTo(p0)).toBeLessThan(1e-6)
})

test('meningococcus: pili get their own material with the sway patch', async () => {
  const root = await parsePathogen(buf('meningococcus'))
  const pili = root.getObjectByName('pili') as THREE.Mesh
  const original = pili.material
  rig('meningococcus', root)
  expect(pili.material).not.toBe(original)
  expect((pili.material as THREE.Material).customProgramCacheKey()).toContain('sway')
})

test('antibody: rig is a no-op', async () => {
  const root = await parsePathogen(buf('antibody'))
  root.updateMatrixWorld(true)
  const before: number[] = []
  root.traverse(o => before.push(...o.matrixWorld.elements))
  rig('antibody', root)(3)
  root.updateMatrixWorld(true)
  const after: number[] = []
  root.traverse(o => after.push(...o.matrixWorld.elements))
  expect(after).toEqual(before)
})

test('transparent shells do not write depth', async () => {
  const root = await parsePathogen(buf('varicella-zoster'))
  const env = root.getObjectByName('envelope') as THREE.Mesh
  expect((env.material as THREE.Material).depthWrite).toBe(false)
  expect(env.renderOrder).toBe(1)
})
