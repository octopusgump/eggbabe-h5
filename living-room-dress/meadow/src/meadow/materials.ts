import * as THREE from 'three'
import { createFlatSurfaceMaterial, type FlatSurfaceMaterial } from './look/flatSurfaceMaterial'
import { INK_ID } from './look/lookConfig'

const flatCache = new Map<string, FlatSurfaceMaterial>()

export function flatMat(
  color: number | string,
  inkId: number = INK_ID.islandIce,
  opts?: {
    unlit?: boolean
    emissive?: number | string
    emissiveIntensity?: number
    opacity?: number
    transparent?: boolean
    side?: THREE.Side
    depthWrite?: boolean
  },
): FlatSurfaceMaterial {
  // Don't cache emissive-animated or transparent unique materials if caller mutates them
  const mutable = opts?.emissive !== undefined || opts?.emissiveIntensity !== undefined
  const key = `flat:${color}:${inkId}:${opts?.unlit ? 1 : 0}:${opts?.opacity ?? 1}:${opts?.side ?? 0}`
  if (!mutable) {
    const hit = flatCache.get(key)
    if (hit) return hit
  }
  const mat = createFlatSurfaceMaterial({
    color,
    inkId,
    unlit: opts?.unlit,
    emissive: opts?.emissive,
    emissiveIntensity: opts?.emissiveIntensity,
    opacity: opts?.opacity,
    transparent: opts?.transparent,
    side: opts?.side,
    depthWrite: opts?.depthWrite,
  })
  if (!mutable) flatCache.set(key, mat)
  return mat
}

/** Matte Sokpop pastel clay surface (zero specular hotspots, crisp 2-tone bands) */
export function clay(color: number, _roughness = 0.88, inkId: number = INK_ID.sheepFace) {
  return flatMat(color, inkId)
}

/** Clean un-textured Sokpop matte surface replacing noisy procedural wool-felt PBR */
export function felt(
  color: number,
  _accent = color,
  _repeat = 2,
  _bumpScale = 0.05,
  inkId: number = INK_ID.sheepWool,
) {
  return flatMat(color, inkId)
}

/** Clean warm oat-caramel matte wood (no noisy realistic wood grain) */
export function oakWood(color = 0xc8996c, _repeat = 2, inkId: number = INK_ID.penWood) {
  return flatMat(color, inkId)
}

/** Warm sand-straw matte pad inside the sheep pen */
export function strawPad(color = 0xebdcc4, _repeat = 2, inkId: number = INK_ID.boostPad) {
  return flatMat(color, inkId)
}

/** Clean matte pastel accent material */
export function ceramic(color: number, _roughness = 0.34, inkId: number = INK_ID.water) {
  return flatMat(color, inkId)
}

/**
 * Restrained Sokpop / Capy-Hoky dusty-ice-blue rink surface
 * (replaces glossy specular ice PBR so characters & sheep pop cleanly with zero glare)
 */
export function iceRink(color = 0xc3dae0, _tint = 0xb4cfd8, _repeat = 2) {
  return flatMat(color, INK_ID.islandIce)
}

/** Crisp cream-ivory snowbank trim */
export function snowTrim(color = 0xfaf5eb, _accent = 0xf0e9dc, _repeat = 2) {
  return flatMat(color, INK_ID.snowWall)
}

let shadowTex: THREE.CanvasTexture | null = null

/** Crisp flat-tinted Sokpop slate-blue oval grounding shadow (soft feathered edge, zero harsh black) */
export function softShadowTexture() {
  if (shadowTex) return shadowTex
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')
  if (!g) throw new Error('canvas')
  const grd = g.createRadialGradient(64, 64, 18, 64, 64, 60)
  grd.addColorStop(0, 'rgba(118, 146, 160, 0.56)')
  grd.addColorStop(0.74, 'rgba(118, 146, 160, 0.44)')
  grd.addColorStop(0.92, 'rgba(118, 146, 160, 0.12)')
  grd.addColorStop(1, 'rgba(118, 146, 160, 0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 128)
  shadowTex = new THREE.CanvasTexture(c)
  shadowTex.colorSpace = THREE.SRGBColorSpace
  return shadowTex
}

export function blobShadow(rx: number, rz: number, opacity = 1) {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(1, 28),
    new THREE.MeshBasicMaterial({
      map: softShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.scale.set(rx, rz, 1)
  mesh.position.y = 0.028
  mesh.userData.noInk = true
  return mesh
}