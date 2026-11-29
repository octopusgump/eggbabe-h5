import * as THREE from 'three'
import { INK_ID } from './look/lookConfig'
import { blobShadow } from './materials'
import type { FlatOutfitEntry, PetId } from './storeBridge'

export type StandeeStyle = 'flat' | 'outfit'

/**
 * Pure 2D Plane Standee Partner (Paper Mario / Little City Hybrid):
 * - ZERO 3D character models, ZERO .glb, ZERO Blender!
 * - Renders Yutu / Koi as crisp alpha-tested 2D PNG planes inside the 100% procedural 3D world
 * - M2 Living Paper Character features:
 *   1) 3-frame expression playback (base / auto-blink closed / joyful happy on dash, cheer & landmark)
 *   2) Crisp Paper Mario flip-squash hop when turning left <-> right
 *   3) 1-tap toggle between hand-drawn 2D flat outfits (base + 3 outfits per pet) & indoor plush outfits
 */
export type HerderState = {
  group: THREE.Group
  billboard: THREE.Group
  card: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  shadow: THREE.Mesh
  petId: PetId
  standeeStyle: StandeeStyle
  flatEntry: FlatOutfitEntry
  outfitUrl: string
  fallbackUrl: string
  baseTex: THREE.Texture | null
  closedTex: THREE.Texture | null
  happyTex: THREE.Texture | null
  activeExpr: 'base' | 'closed' | 'happy'
  blinkTimer: number
  blinkHold: number
  happyTimer: number
  flipBounce: number
  facing: number
  facingCurrent: number
  headingYaw: number
  phase: number
  baseHeight: number
  leanCurrent: number
  loadToken: number
}

const TARGET_HEIGHT_BY_PET: Record<PetId, number> = {
  yutu: 2.38,
  koi: 2.0,
}

type CropBox = { sx: number; sy: number; sw: number; sh: number; outW: number; outH: number }

function computeTightCropBox(img: HTMLImageElement): CropBox {
  const w = img.naturalWidth || img.width
  const h = img.naturalHeight || img.height
  const probe = document.createElement('canvas')
  probe.width = w
  probe.height = h
  const pctx = probe.getContext('2d')
  let minX = w
  let minY = h
  let maxX = 0
  let maxY = 0
  if (pctx) {
    pctx.drawImage(img, 0, 0)
    try {
      const data = pctx.getImageData(0, 0, w, h).data
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          if (data[(y * w + x) * 4 + 3] > 20) {
            if (x < minX) minX = x
            if (y < minY) minY = y
            if (x > maxX) maxX = x
            if (y > maxY) maxY = y
          }
        }
      }
    } catch {
      minX = 0
      minY = 0
      maxX = w - 1
      maxY = h - 1
    }
  }
  if (maxX <= minX || maxY <= minY) {
    minX = 0
    minY = 0
    maxX = w - 1
    maxY = h - 1
  }
  const pad = 4
  const sx = Math.max(0, minX - pad)
  const sy = Math.max(0, minY - pad)
  const sw = Math.min(w - sx, maxX - minX + pad * 2)
  const sh = Math.min(h - sy, maxY - minY + pad * 2)
  const maxDim = 512
  const scale = Math.min(1, maxDim / Math.max(sw, sh))
  return {
    sx,
    sy,
    sw,
    sh,
    outW: Math.max(2, Math.round(sw * scale)),
    outH: Math.max(2, Math.round(sh * scale)),
  }
}

function buildTextureFromBox(img: HTMLImageElement, box: CropBox): THREE.CanvasTexture {
  const out = document.createElement('canvas')
  out.width = box.outW
  out.height = box.outH
  const octx = out.getContext('2d')!
  octx.imageSmoothingEnabled = true
  octx.imageSmoothingQuality = 'high'
  octx.drawImage(img, box.sx, box.sy, box.sw, box.sh, 0, 0, box.outW, box.outH)
  const tex = new THREE.CanvasTexture(out)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

function disposeExpressionTextures(state: HerderState) {
  const current = state.card.material.map
  for (const tex of [state.baseTex, state.closedTex, state.happyTex]) {
    if (tex && tex !== current) {
      tex.dispose()
    }
  }
  if (current) current.dispose()
  state.card.material.map = null
  state.baseTex = null
  state.closedTex = null
  state.happyTex = null
  state.activeExpr = 'base'
}

function loadStandeeTextures(state: HerderState) {
  const token = ++state.loadToken
  const useFlat = state.standeeStyle === 'flat'
  const primaryUrl = useFlat ? state.flatEntry.url : state.outfitUrl
  const closedUrl = useFlat ? state.flatEntry.closedUrl : undefined
  const happyUrl = useFlat ? state.flatEntry.happyUrl : undefined

  const tryLoadBase = (src: string, isFallback: boolean) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (token !== state.loadToken) return
      const box = computeTightCropBox(img)
      const baseTex = buildTextureFromBox(img, box)
      disposeExpressionTextures(state)
      state.baseTex = baseTex
      state.activeExpr = 'base'
      state.card.material.map = baseTex
      state.card.material.needsUpdate = true

      const aspect = box.outW / Math.max(1, box.outH)
      const h = TARGET_HEIGHT_BY_PET[state.petId]
      state.baseHeight = h
      const nextGeo = new THREE.PlaneGeometry(h * aspect, h)
      nextGeo.translate(0, h * 0.5, 0)
      state.card.geometry.dispose()
      state.card.geometry = nextGeo
      state.card.visible = true

      // Preload pixel-locked expression frames using the EXACT same crop box (0.00px jitter!)
      if (!isFallback && closedUrl) {
        const cImg = new Image()
        cImg.crossOrigin = 'anonymous'
        cImg.onload = () => {
          if (token !== state.loadToken) return
          state.closedTex = buildTextureFromBox(cImg, box)
        }
        cImg.src = closedUrl
      }
      if (!isFallback && happyUrl) {
        const hImg = new Image()
        hImg.crossOrigin = 'anonymous'
        hImg.onload = () => {
          if (token !== state.loadToken) return
          state.happyTex = buildTextureFromBox(hImg, box)
        }
        hImg.src = happyUrl
      }
    }
    img.onerror = () => {
      if (token !== state.loadToken) return
      if (!isFallback && state.fallbackUrl && state.fallbackUrl !== src) {
        tryLoadBase(state.fallbackUrl, true)
      }
    }
    img.src = src
  }

  tryLoadBase(primaryUrl || state.fallbackUrl, false)
}

export function createHerder(
  petId: PetId = 'yutu',
  flatEntry: FlatOutfitEntry,
  outfitUrl = '',
  fallbackUrl = '',
  initialStyle: StandeeStyle = 'flat',
): HerderState {
  const group = new THREE.Group()
  group.name = `herder_2d_${petId}`

  const billboard = new THREE.Group()
  group.add(billboard)

  const baseHeight = TARGET_HEIGHT_BY_PET[petId]
  const geo = new THREE.PlaneGeometry(baseHeight * 0.72, baseHeight)
  geo.translate(0, baseHeight * 0.5, 0)

  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: false,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    depthWrite: true,
  })
  mat.userData.isSprite2D = true
  mat.userData.inkId = INK_ID.sprite2D

  const card = new THREE.Mesh(geo, mat)
  card.userData.isSprite2D = true
  card.userData.inkId = INK_ID.sprite2D
  card.visible = false
  billboard.add(card)

  const shadow = blobShadow(0.76, 0.58, 0.88)
  shadow.position.set(0.04, 0.032, 0.05)
  group.add(shadow)

  const state: HerderState = {
    group,
    billboard,
    card,
    shadow,
    petId,
    standeeStyle: initialStyle,
    flatEntry,
    outfitUrl,
    fallbackUrl,
    baseTex: null,
    closedTex: null,
    happyTex: null,
    activeExpr: 'base',
    blinkTimer: 2.4 + Math.random() * 1.8,
    blinkHold: 0,
    happyTimer: 0,
    flipBounce: 0,
    facing: 1,
    facingCurrent: 1,
    headingYaw: 0.25,
    phase: 0,
    baseHeight,
    leanCurrent: 0,
    loadToken: 0,
  }

  loadStandeeTextures(state)
  return state
}

export function triggerHerderHappy(state: HerderState, duration = 1.15) {
  state.happyTimer = Math.max(state.happyTimer, duration)
  state.flipBounce = Math.max(state.flipBounce, 0.85)
}

export function setHerderStandeeStyle(state: HerderState, style: StandeeStyle) {
  if (state.standeeStyle === style) return
  state.standeeStyle = style
  state.flipBounce = 0.75
  loadStandeeTextures(state)
}

export function setHerderFlatOutfit(state: HerderState, flatEntry: FlatOutfitEntry) {
  state.flatEntry = flatEntry
  state.standeeStyle = 'flat'
  state.flipBounce = 0.9
  loadStandeeTextures(state)
}

export function switchHerderPet(
  state: HerderState,
  petId: PetId,
  flatEntry: FlatOutfitEntry,
  outfitUrl: string,
  fallbackUrl: string,
) {
  state.petId = petId
  state.flatEntry = flatEntry
  state.outfitUrl = outfitUrl
  state.fallbackUrl = fallbackUrl
  state.flipBounce = 0.9
  loadStandeeTextures(state)
}

/** Keeps the 2D paper standee upright while smoothly facing the 360° or fly-through camera */
export function orientHerderToCamera(state: HerderState, camera: THREE.Camera) {
  const camPos = camera.position
  const petPos = state.group.position
  const yaw = Math.atan2(camPos.x - petPos.x, camPos.z - petPos.z)
  state.billboard.rotation.set(0, yaw, 0)
}

export type HerderMotionVisual = {
  speedRatio: number
  velX: number
  velZ: number
  screenVelX: number
  skidIntensity: number
  dashing: boolean
  time: number
}

function updateHerderExpression(state: HerderState, dt: number, dashing: boolean) {
  if (state.happyTimer > 0) {
    state.happyTimer = Math.max(0, state.happyTimer - dt)
  }
  if (state.blinkHold > 0) {
    state.blinkHold = Math.max(0, state.blinkHold - dt)
  } else {
    state.blinkTimer -= dt
    if (state.blinkTimer <= 0) {
      state.blinkHold = 0.145
      state.blinkTimer = 2.6 + Math.random() * 2.4
    }
  }

  let desired: 'base' | 'closed' | 'happy' = 'base'
  if ((dashing || state.happyTimer > 0) && state.happyTex) {
    desired = 'happy'
  } else if (state.blinkHold > 0 && state.closedTex) {
    desired = 'closed'
  }

  if (desired !== state.activeExpr) {
    const nextTex =
      desired === 'happy'
        ? state.happyTex
        : desired === 'closed'
          ? state.closedTex
          : state.baseTex
    if (nextTex) {
      state.activeExpr = desired
      state.card.material.map = nextTex
      state.card.material.needsUpdate = true
    }
  }
}

export function stepHerder(
  state: HerderState,
  dt: number,
  motion: HerderMotionVisual,
) {
  const { speedRatio, velX, velZ, screenVelX, skidIntensity, dashing, time } = motion

  updateHerderExpression(state, dt, dashing)

  if (velX * velX + velZ * velZ > 0.04) {
    const targetYaw = Math.atan2(velX, velZ)
    let diff = targetYaw - state.headingYaw
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    state.headingYaw += diff * Math.min(1, dt * 10)
  }

  if (Math.abs(screenVelX) > 0.16 && skidIntensity < 0.25) {
    const nextFacing = screenVelX >= 0 ? 1 : -1
    if (nextFacing !== state.facing) {
      state.facing = nextFacing
      // Paper Mario snappy turn-around hop & squash!
      state.flipBounce = Math.max(state.flipBounce, 0.72)
    }
  }
  state.facingCurrent += (state.facing - state.facingCurrent) * Math.min(1, dt * 18)
  const flipX =
    Math.abs(state.facingCurrent) < 0.08
      ? state.facing >= 0
        ? 0.08
        : -0.08
      : state.facingCurrent

  if (state.flipBounce > 0) {
    state.flipBounce = Math.max(0, state.flipBounce - dt * 3.8)
  }
  const bounceHop = Math.sin(state.flipBounce * Math.PI) * 0.18
  const bounceSquash = Math.sin(state.flipBounce * Math.PI) * 0.07

  const slideSign = screenVelX >= 0 ? 1 : -1
  let targetLean = 0
  if (skidIntensity > 0.08) {
    targetLean = slideSign * (0.26 + skidIntensity * 0.14)
  } else if (dashing) {
    targetLean = -slideSign * 0.22
  } else if (speedRatio > 0.12) {
    targetLean = -slideSign * 0.08 * speedRatio + Math.cos(state.phase) * 0.065 * speedRatio
  }
  state.leanCurrent += (targetLean - state.leanCurrent) * Math.min(1, dt * 16)

  if (skidIntensity > 0.08) {
    const jitter = Math.sin(time * 58) * 0.025 * skidIntensity
    const crouch = 0.09 * skidIntensity
    state.card.position.set(jitter, bounceHop * 0.4, 0)
    state.card.scale.set(flipX * (1 + crouch * 1.05), 1 - crouch, 1)
    state.card.rotation.z = state.leanCurrent
    state.shadow.scale.set(0.86, 0.64, 1)
  } else if (dashing) {
    state.card.position.set(0, 0.16 + bounceHop * 0.5, 0)
    state.card.scale.set(flipX * 1.1, 0.92 + bounceSquash, 1)
    state.card.rotation.z = state.leanCurrent
    state.shadow.scale.set(0.7, 0.52, 1)
  } else if (speedRatio > 0.08) {
    state.phase += dt * (8.5 + speedRatio * 5.2)
    const hop = Math.abs(Math.sin(state.phase))
    const squash = Math.sin(state.phase * 2) * 0.055 * speedRatio
    state.card.position.set(0, hop * 0.22 * speedRatio + bounceHop, 0)
    state.card.scale.set(flipX * (1 - squash - bounceSquash * 0.4), 1 + squash * 1.14 + bounceSquash, 1)
    state.card.rotation.z = state.leanCurrent
    const sScale = 1 - hop * 0.16 * speedRatio
    state.shadow.scale.set(0.76 * sScale, 0.58 * sScale, 1)
  } else {
    state.phase += dt * 2.6
    const breathe = Math.sin(state.phase) * 0.018
    state.card.position.set(0, bounceHop, 0)
    state.card.scale.set(flipX * (1 - breathe * 0.5 - bounceSquash * 0.4), 1 + breathe + bounceSquash, 1)
    state.card.rotation.z = state.leanCurrent
    state.shadow.scale.set(0.76, 0.58, 1)
  }
}

export function resetHerder(state: HerderState) {
  state.phase = 0
  state.facing = 1
  state.facingCurrent = 1
  state.headingYaw = 0.25
  state.leanCurrent = 0
  state.happyTimer = 0
  state.flipBounce = 0
  state.card.position.set(0, 0, 0)
  state.card.rotation.set(0, 0, 0)
  state.card.scale.set(1, 1, 1)
  state.shadow.visible = true
  state.shadow.scale.set(0.76, 0.58, 1)
}
