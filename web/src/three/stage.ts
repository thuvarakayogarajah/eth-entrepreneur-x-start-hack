// The 3D stage: one renderer, one scene, one animation loop. Lighting comes from a generated room environment
// (no HDR download), so it works offline.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

import { dockingTargets } from './docking'
import { disposePathogen, loadPathogen } from './load'
import { rig } from './motion'
import { DOCK_ON, type PathogenId } from './pathogens'
import type { PooledStage } from './pool'
import { ANTIBODY_COUNT, PROTECT_DURATION, protectFrame } from './protect'
import type { Dock } from './docking'

type Actor = {
  root: THREE.Object3D
  tick: (t: number) => void
  docks: Dock[]
  antibodies: THREE.Object3D[]
  /** Original colours, for dimming. */
  colors: { m: THREE.MeshStandardMaterial; c: THREE.Color }[]
}

export class Stage implements PooledStage {
  /** Set when the WebGL context is lost; the pool then throws this stage away. */
  lost = false
  onContextLost?: () => void
  /** Called whenever the protection story starts (first show and every replay). */
  onStoryStart?: () => void
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)
  private env: THREE.Texture
  private actors: Actor[] = []
  private story = false
  private playing = false
  private start = 0
  private last = 0
  private count = 1
  private disposed = false
  /** Bumped by clear(), so a show() still loading for a previous use does not add its models. */
  private gen = 0
  private resize: ResizeObserver
  readonly canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    this.scene.environment = this.env
    this.scene.environmentIntensity = 0.75
    const key = new THREE.DirectionalLight(0xffffff, 1.6)
    key.position.set(2, 3, 2.5)
    this.scene.add(key, new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.35))

    canvas.addEventListener('webglcontextlost', this.handleLost)
    document.addEventListener('visibilitychange', this.visibility)
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(canvas)
  }

  /** Load and show the germs; with `story`, play the antibody animation once. */
  async show(ids: PathogenId[], story: boolean) {
    const gen = this.gen
    const roots = await Promise.all(ids.map(loadPathogen))
    const template = story ? await loadPathogen('antibody') : null
    if (this.disposed || gen !== this.gen) {
      roots.forEach(disposePathogen)
      return
    }
    this.count = ids.length
    this.story = story
    this.actors = roots.map((root, i) => {
      root.position.x = (i - (ids.length - 1) / 2) * 2.3
      root.rotation.set(0.35, -0.6 + i * 0.9, 0.12)
      this.scene.add(root)
      const part = DOCK_ON[ids[i]]
      const docks = template && part ? dockingTargets(root, part, ANTIBODY_COUNT, i + 1) : []
      const tick = rig(ids[i], root)
      // Own every material of this copy, so fading and dimming never touch the cached original
      // (disposePathogen frees materials marked as owned).
      const colors: Actor['colors'] = []
      root.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return
        const m = own(o)
        if (m instanceof THREE.MeshStandardMaterial) colors.push({ m, c: m.color.clone() })
      })
      const antibodies = docks.map(() => {
        const a = template!.clone(true)
        a.scale.setScalar(0.22)
        a.visible = false
        a.traverse(o => {
          if (o instanceof THREE.Mesh) own(o).transparent = true
        })
        root.add(a)
        return a
      })
      return { root, tick, docks, antibodies, colors }
    })
    this.fit()
    this.replay()
  }

  replay() {
    this.playing = this.story
    this.start = this.last = performance.now()
    this.renderer.setAnimationLoop(this.frame)
    if (this.story) this.onStoryStart?.()
  }

  /** Empty the scene and stop the loop; the context, shaders and lighting stay ready for the next show(). */
  clear() {
    this.gen++
    this.renderer.setAnimationLoop(null)
    for (const a of this.actors) {
      this.scene.remove(a.root)
      disposePathogen(a.root)
    }
    this.actors = []
    this.story = this.playing = false
    this.onStoryStart = this.onContextLost = undefined
    this.renderer.clear()
  }

  detach() {
    this.canvas.remove()
  }

  dispose() {
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    this.canvas.removeEventListener('webglcontextlost', this.handleLost)
    document.removeEventListener('visibilitychange', this.visibility)
    this.resize.disconnect()
    this.actors.forEach(a => disposePathogen(a.root))
    this.env.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  private frame = (now: number) => {
    const t = (now - this.start) / 1000
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    for (const a of this.actors) {
      // While the story plays, protectFrame drives scale, antibodies and dimming; afterwards the last pose holds
      // and the germ keeps turning slowly.
      const p = this.playing ? protectFrame(t, a.docks) : null
      a.root.rotation.y += dt * 0.25 * (p ? p.spin : this.story ? 0.2 : 1)
      a.tick(t)
      if (p) {
        a.root.scale.setScalar(p.pathogenScale)
        p.antibodies.forEach((pose, i) => {
          const ab = a.antibodies[i]
          ab.position.copy(pose.position)
          ab.quaternion.copy(pose.quaternion)
          ab.visible = pose.opacity > 0
          ab.traverse(o => {
            if (o instanceof THREE.Mesh) (o.material as THREE.Material).opacity = pose.opacity
          })
        })
        for (const { m, c } of a.colors) {
          const grey = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
          m.color.setRGB(c.r + (grey - c.r) * p.dim, c.g + (grey - c.g) * p.dim, c.b + (grey - c.b) * p.dim)
        }
      }
    }
    this.renderer.render(this.scene, this.camera)
    if (this.playing && t > PROTECT_DURATION) this.playing = false
  }

  private fit() {
    const w = this.canvas.clientWidth || 1
    const h = this.canvas.clientHeight || 1
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    const dist = ((this.story ? 5.6 : 4.2) + 1.6 * (this.count - 1)) * Math.max(1, this.count > 1 ? 1.4 / this.camera.aspect : 1 / this.camera.aspect)
    this.camera.position.set(0, 0.3, dist)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateProjectionMatrix()
  }

  private handleLost = (e: Event) => {
    e.preventDefault()
    this.lost = true
    this.renderer.setAnimationLoop(null)
    this.onContextLost?.()
  }

  private visibility = () => {
    if (this.disposed) return
    if (document.hidden) this.renderer.setAnimationLoop(null)
    else if (this.actors.length) {
      this.last = performance.now()
      this.renderer.setAnimationLoop(this.frame)
    }
  }
}

function own(o: THREE.Mesh): THREE.Material {
  let m = o.material as THREE.Material
  if (!m.userData.owned) {
    m = m.clone()
    m.userData.owned = true
    o.material = m
  }
  return m
}
