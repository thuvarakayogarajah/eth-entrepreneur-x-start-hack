// Idle motion per model: subtle and slow. rig(id, root) returns tick(seconds since start).
// Port of pathogen-models/viewer/motion.js.
import * as THREE from 'three'

import type { PathogenId } from './pathogens'

type Tick = (t: number) => void
const Y = new THREE.Vector3(0, 1, 0)
const X = new THREE.Vector3(1, 0, 0)

function named<T extends THREE.Object3D>(root: THREE.Object3D, test: (o: THREE.Object3D) => o is T): T[] {
  const out: T[] = []
  root.traverse(o => {
    if (test(o)) out.push(o)
  })
  return out
}

/** Spin each flagellum around its own helix axis (local +Y): the helical wave appears to travel outward. */
function flagella(root: THREE.Object3D): Tick {
  const nodes = named(root, (o): o is THREE.Object3D => /^flagellum_\d+$/.test(o.name)).map((o, i) => ({
    o,
    base: o.quaternion.clone(),
    speed: 9 + (i % 4) * 0.8,
  }))
  const q = new THREE.Quaternion()
  return t => nodes.forEach(n => n.o.quaternion.copy(n.base).multiply(q.setFromAxisAngle(Y, -t * n.speed)))
}

/** Bend hair-like tubes (pili, fimbriae) in the vertex shader; uv.x is 0 at the base and 1 at the tip. */
function sway(root: THREE.Object3D, names: string[], amp: number): Tick {
  const time = { value: 0 }
  for (const o of named(root, (x): x is THREE.Mesh => x instanceof THREE.Mesh && names.includes(x.name))) {
    const m = (o.material as THREE.Material).clone()
    m.userData.owned = true
    m.customProgramCacheKey = () => `sway-${amp}`
    m.onBeforeCompile = s => {
      s.uniforms.uTime = time
      s.vertexShader =
        'uniform float uTime;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float k = uv.x * uv.x;
          transformed += k * ${amp.toFixed(3)} * vec3(
            sin(uTime * 1.9 + position.y * 7.0 + position.z * 3.0),
            sin(uTime * 1.6 + position.z * 7.0 + position.x * 3.0),
            sin(uTime * 1.3 + position.x * 7.0 + position.y * 3.0));`,
        )
    }
    o.material = m
  }
  return t => {
    time.value = t
  }
}

/** Small per-instance wobble of spikes around a tangent axis. */
function shimmer(root: THREE.Object3D, prefix: string, amp = 0.07): Tick {
  const sets = named(root, (o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && o.name.startsWith(prefix)).map(o => ({
    o,
    base: Array.from({ length: o.count }, (_, i) => o.getMatrixAt(i, new THREE.Matrix4())),
  }))
  const r = new THREE.Matrix4()
  const m = new THREE.Matrix4()
  return t =>
    sets.forEach(({ o, base }) => {
      base.forEach((b, i) => o.setMatrixAt(i, m.copy(b).multiply(r.makeRotationAxis(X, amp * Math.sin(t * 2.1 + i * 1.7)))))
      o.instanceMatrix.needsUpdate = true
    })
}

/** Scale a shell up and down a little (envelopes, capsules). */
function breathe(root: THREE.Object3D, names: string[], amp = 0.012, speed = 1.4): Tick {
  const nodes = named(root, (o): o is THREE.Object3D => names.includes(o.name))
  return t => nodes.forEach(o => o.scale.setScalar(1 + amp * Math.sin(t * speed)))
}

function spin(root: THREE.Object3D, names: string[], speed: number): Tick {
  const nodes = named(root, (o): o is THREE.Object3D => names.includes(o.name)).map(o => ({ o, y: o.rotation.y }))
  return t =>
    nodes.forEach(n => {
      n.o.rotation.y = n.y + t * speed
    })
}

const RIGS: Partial<Record<PathogenId, (r: THREE.Object3D) => Tick[]>> = {
  influenza: r => [shimmer(r, 'spikes_'), breathe(r, ['envelope'], 0.006)],
  'sars-cov-2': r => [shimmer(r, 'spikes_', 0.1), breathe(r, ['envelope'], 0.006)],
  'varicella-zoster': r => [breathe(r, ['envelope'], 0.02, 1), spin(r, ['capsid_shell', 'capsomers_hexon', 'capsomers_penton'], -0.2)],
  rsv: r => [shimmer(r, 'spikes_', 0.05)],
  pneumococcus: r => [breathe(r, ['capsule'], 0.025, 1.2)],
  meningococcus: r => [sway(r, ['pili'], 0.035), breathe(r, ['capsule'], 0.02, 1.2)],
  'bordetella-pertussis': r => [sway(r, ['fimbriae'], 0.012)],
  'clostridium-tetani': r => [flagella(r)],
}

export function rig(id: PathogenId, root: THREE.Object3D): Tick {
  const parts = RIGS[id]?.(root) ?? []
  return t => parts.forEach(f => f(t))
}
