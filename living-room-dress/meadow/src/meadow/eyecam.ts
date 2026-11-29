import * as THREE from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export type CameraMode = 'iso' | 'fly'

/**
 * Dual-camera controller modeled after littlecity.io (camera.ts + eyecam.ts):
 * - 'iso': Orthographic floating sketchbook diorama (supports full 360° rotation in free-roam mode!)
 * - 'fly': Low-altitude perspective walk/fly-through camera trailing or orbiting right next to the 3D pet
 */
export class EyeCamController {
  public readonly ortho: THREE.OrthographicCamera
  public readonly persp: THREE.PerspectiveCamera
  public mode: CameraMode = 'iso'

  private controls: OrbitControls
  private homePos: THREE.Vector3
  private homeLook: THREE.Vector3
  private homePolar: number
  private homeAzimuth: number

  // Fly/roam orbit state around pet
  private flyYaw = 0.55
  private flyPitch = 0.26
  private flyDist = 6.2
  private targetPos = new THREE.Vector3()
  private targetLook = new THREE.Vector3()
  private curPos = new THREE.Vector3()
  private curLook = new THREE.Vector3()
  private draggingFly = false
  private lastX = 0
  private lastY = 0
  private idleOrbitDelay = 0

  constructor(
    ortho: THREE.OrthographicCamera,
    controls: OrbitControls,
    canvas: HTMLCanvasElement,
    homePos: THREE.Vector3,
    homeLook: THREE.Vector3,
    homePolar: number,
    homeAzimuth: number,
  ) {
    this.ortho = ortho
    this.controls = controls
    this.homePos = homePos.clone()
    this.homeLook = homeLook.clone()
    this.homePolar = homePolar
    this.homeAzimuth = homeAzimuth

    this.persp = new THREE.PerspectiveCamera(48, Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight), 0.12, 110)
    this.curPos.copy(homePos)
    this.curLook.copy(homeLook)
    this.persp.position.copy(homePos)
    this.persp.lookAt(homeLook)

    const isUiElement = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false
      return Boolean(
        target.closest(
          '.roam-dock, .controls-dock, .fab-rail, .eb-topbar, .eb-modal, #hud, .landmark-prompt, button, a',
        ),
      )
    }

    // Pointer drag in fly-through mode lets player orbit 360° around the pet at ground level
    canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'fly') return
      if (isUiElement(e.target)) return
      this.draggingFly = true
      this.lastX = e.clientX
      this.lastY = e.clientY
      this.idleOrbitDelay = 4.5
    })
    window.addEventListener('pointermove', (e) => {
      if (!this.draggingFly || this.mode !== 'fly') return
      const dx = e.clientX - this.lastX
      const dy = e.clientY - this.lastY
      this.lastX = e.clientX
      this.lastY = e.clientY
      this.flyYaw -= dx * 0.0075
      this.flyPitch = Math.max(0.12, Math.min(0.86, this.flyPitch + dy * 0.0055))
      this.idleOrbitDelay = 4.5
    })
    window.addEventListener('pointerup', () => {
      this.draggingFly = false
    })
    window.addEventListener('pointercancel', () => {
      this.draggingFly = false
    })
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'fly') return
        this.flyDist = Math.max(3.4, Math.min(11.8, this.flyDist + e.deltaY * 0.006))
        this.idleOrbitDelay = 3.5
      },
      { passive: true },
    )
  }

  public get activeCamera(): THREE.Camera {
    return this.mode === 'fly' ? this.persp : this.ortho
  }

  /** Unlocks full 360° rotation in Free Roam; keeps gentle camera angle in timed herding mode */
  public configureOrbitLimits(freeRoam: boolean) {
    if (this.mode === 'fly') {
      this.controls.enabled = false
      return
    }
    this.controls.enabled = true
    this.controls.enableRotate = true
    if (freeRoam) {
      this.controls.minAzimuthAngle = -Infinity
      this.controls.maxAzimuthAngle = Infinity
      this.controls.minPolarAngle = 0.25
      this.controls.maxPolarAngle = 1.28
      this.controls.minZoom = 0.72
      this.controls.maxZoom = 2.4
    } else {
      this.controls.minAzimuthAngle = -Infinity
      this.controls.maxAzimuthAngle = Infinity
      this.controls.minPolarAngle = this.homePolar - 0.14
      this.controls.maxPolarAngle = this.homePolar + 0.34
      this.controls.minZoom = 0.82
      this.controls.maxZoom = 1.65
    }
  }

  public setMode(mode: CameraMode, freeRoam: boolean, petPos: THREE.Vector3) {
    if (this.mode === mode) {
      this.configureOrbitLimits(freeRoam)
      return
    }
    this.mode = mode
    if (mode === 'fly') {
      this.controls.enabled = false
      // Start smoothly from current ortho direction so swoop-in feels cinematic
      this.curPos.copy(this.ortho.position).multiplyScalar(0.65)
      this.curLook.copy(petPos).add(new THREE.Vector3(0, 1.0, 0))
      this.flyYaw = Math.atan2(this.ortho.position.x - petPos.x, this.ortho.position.z - petPos.z)
      this.flyPitch = 0.26
      this.flyDist = 6.2
      this.idleOrbitDelay = 1.6
    } else {
      this.ortho.position.copy(this.homePos)
      this.controls.target.copy(this.homeLook)
      this.configureOrbitLimits(freeRoam)
      this.controls.update()
    }
  }

  public resetHome(freeRoam: boolean) {
    this.ortho.position.copy(this.homePos)
    this.controls.target.copy(this.homeLook)
    this.ortho.zoom = 1
    this.ortho.updateProjectionMatrix()
    this.configureOrbitLimits(freeRoam)
    this.controls.update()
    this.flyYaw = this.homeAzimuth
    this.flyPitch = 0.26
    this.flyDist = 6.2
  }

  public resize(width: number, height: number) {
    this.persp.aspect = Math.max(1, width) / Math.max(1, height)
    this.persp.updateProjectionMatrix()
  }

  public update(
    dt: number,
    petPos: THREE.Vector3,
    petHeadingYaw: number,
    isMoving: boolean,
    shake: number,
  ) {
    if (this.mode === 'fly') {
      if (this.idleOrbitDelay > 0) {
        this.idleOrbitDelay = Math.max(0, this.idleOrbitDelay - dt)
      } else if (!this.draggingFly) {
        if (isMoving) {
          // Gently trail behind walking pet
          const behindYaw = petHeadingYaw + Math.PI
          let diff = behindYaw - this.flyYaw
          while (diff > Math.PI) diff -= Math.PI * 2
          while (diff < -Math.PI) diff += Math.PI * 2
          this.flyYaw += diff * Math.min(1, dt * 1.6)
        } else {
          // Gentle scenic Little City showcase drift
          this.flyYaw += dt * 0.22
        }
      }

      this.targetLook.set(petPos.x, petPos.y + 1.05, petPos.z)
      const horiz = Math.cos(this.flyPitch) * this.flyDist
      let tx = petPos.x + Math.sin(this.flyYaw) * horiz
      let tz = petPos.z + Math.cos(this.flyYaw) * horiz
      // Prevent fly camera from drifting out into empty void
      const distFromOrigin = Math.hypot(tx, tz)
      if (distFromOrigin > 14.5) {
        const s = 14.5 / distFromOrigin
        tx *= s
        tz *= s
      }
      const ty = Math.max(
        petPos.y + 1.15,
        petPos.y + 1.05 + Math.sin(this.flyPitch) * this.flyDist,
      )
      this.targetPos.set(tx, ty, tz)

      const k = Math.min(1, dt * 6.5)
      this.curPos.lerp(this.targetPos, k)
      this.curLook.lerp(this.targetLook, k)
      this.persp.position.copy(this.curPos)
      if (shake > 0.002) {
        this.persp.position.x += (Math.random() - 0.5) * shake
        this.persp.position.y += (Math.random() - 0.5) * shake * 0.5
      }
      this.persp.lookAt(this.curLook)
    } else {
      if (shake > 0.002) {
        this.controls.target.set(
          this.homeLook.x + (Math.random() - 0.5) * shake,
          this.homeLook.y + (Math.random() - 0.5) * shake * 0.5,
          this.homeLook.z + (Math.random() - 0.5) * shake,
        )
      } else {
        this.controls.target.copy(this.homeLook)
      }
      this.controls.update()
    }
  }
}
