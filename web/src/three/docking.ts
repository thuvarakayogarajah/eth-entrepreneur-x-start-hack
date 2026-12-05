// Where antibodies dock in the protection story: spike tips (instanced parts) or points on a surface.
import * as THREE from 'three'
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js'

/** A docking point in the model root's local space; `normal` points away from the germ. */
export type Dock = { position: THREE.Vector3; normal: THREE.Vector3 }

function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Greedy farthest-point selection, so the antibodies spread around the germ. */
function spread(candidates: Dock[], count: number, rand: () => number): Dock[] {
  if (!candidates.length) return []
  const out = [candidates[Math.floor(rand() * candidates.length)]]
  const dist = candidates.map(c => c.position.distanceTo(out[0].position))
  while (out.length < Math.min(count, candidates.length)) {
    let best = 0
    for (let i = 1; i < candidates.length; i++) if (dist[i] > dist[best]) best = i
    out.push(candidates[best])
    candidates.forEach((c, i) => (dist[i] = Math.min(dist[i], c.position.distanceTo(candidates[best].position))))
  }
  return out
}

export function dockingTargets(root: THREE.Object3D, part: string, count: number, seed = 1): Dock[] {
  root.updateMatrixWorld(true)
  const toRoot = root.matrixWorld.clone().invert()
  const mesh = root.getObjectByName(part)
  if (!(mesh instanceof THREE.Mesh)) return []
  const rand = seeded(seed)
  const candidates: Dock[] = []
  const local = (p: THREE.Vector3, n: THREE.Vector3, m: THREE.Matrix4): Dock => ({
    position: p.applyMatrix4(m).applyMatrix4(toRoot),
    normal: n.transformDirection(m).transformDirection(toRoot),
  })

  if (mesh instanceof THREE.InstancedMesh) {
    mesh.geometry.computeBoundingBox()
    const tip = mesh.geometry.boundingBox!.max.y
    const m = new THREE.Matrix4()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m)
      m.premultiply(mesh.matrixWorld)
      candidates.push(local(new THREE.Vector3(0, tip, 0), new THREE.Vector3(0, 1, 0), m))
    }
  } else {
    const sampler = new MeshSurfaceSampler(mesh)
    // setRandomGenerator exists in three r187 but is missing from @types/three.
    ;(sampler as unknown as { setRandomGenerator(f: () => number): void }).setRandomGenerator(rand)
    sampler.build()
    for (let i = 0; i < Math.max(200, count * 4); i++) {
      const p = new THREE.Vector3()
      const n = new THREE.Vector3()
      sampler.sample(p, n)
      candidates.push(local(p, n, mesh.matrixWorld))
    }
  }
  return spread(candidates, count, rand)
}
