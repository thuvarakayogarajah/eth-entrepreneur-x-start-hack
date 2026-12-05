// Loads the germ models (glTF binary from public/models). Parsed once per id, then cloned per use.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

import { modelUrl, type PathogenId } from './pathogens'

/** Parse a .glb. Transparent shells must not write depth (glTF cannot store that), or what is inside disappears. */
export async function parsePathogen(data: ArrayBuffer): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().parseAsync(data, '')
  gltf.scene.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return
    const m = o.material as THREE.Material
    if (m.transparent) {
      m.depthWrite = false
      o.renderOrder = 1
    }
  })
  return gltf.scene
}

const cache = new Map<PathogenId, Promise<THREE.Group>>()

/** A fresh copy of the model (geometry and materials are shared with the cached original). */
export async function loadPathogen(id: PathogenId): Promise<THREE.Group> {
  let p = cache.get(id)
  if (!p) {
    p = fetch(modelUrl(id))
      .then(r => {
        if (!r.ok) throw new Error(`model ${id}: HTTP ${r.status}`)
        return r.arrayBuffer()
      })
      .then(parsePathogen)
    p.catch(() => cache.delete(id))
    cache.set(id, p)
  }
  return (await p).clone(true)
}

/**
 * Free what a clone owns. Geometries and the original materials stay with the cache (they are shared);
 * materials cloned by the motion rig (marked with userData.owned) are disposed.
 */
export function disposePathogen(root: THREE.Object3D) {
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return
    const m = o.material as THREE.Material
    if (m.userData.owned) m.dispose()
  })
}
