import * as THREE from 'three'

export type LookPresetId = 'hybrid' | 'littlecity' | 'sokpop'
export type TimeOfDay = 'day' | 'dusk' | 'night'
export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter'

export type SeasonPalette = {
  label: string
  paperTint: THREE.Color
  gradeTint: THREE.Vector3
  grassPad: number
  treeTop: number
  treeMid: number
  treeLow: number
  flowerA: number
  flowerB: number
  showSnowCap: boolean
}

export const SEASON_PALETTES: Record<SeasonId, SeasonPalette> = {
  spring: {
    label: '🌸 春',
    paperTint: new THREE.Color('#F7F0E6'),
    gradeTint: new THREE.Vector3(1.01, 1.0, 0.98),
    grassPad: 0xa6c78d,
    treeTop: 0xb6cf8c,
    treeMid: 0x99b874,
    treeLow: 0x7f9f5d,
    flowerA: 0xebb8bc,
    flowerB: 0xf6e3a8,
    showSnowCap: false,
  },
  summer: {
    label: '🌿 夏',
    paperTint: new THREE.Color('#F5EFE4'),
    gradeTint: new THREE.Vector3(1.0, 1.0, 1.0),
    grassPad: 0x97bc80,
    treeTop: 0x9cb976,
    treeMid: 0x82a564,
    treeLow: 0x6c8f52,
    flowerA: 0xf4dc88,
    flowerB: 0xfff8e6,
    showSnowCap: false,
  },
  autumn: {
    label: '🍁 秋',
    paperTint: new THREE.Color('#F4E9D8'),
    gradeTint: new THREE.Vector3(1.04, 0.97, 0.90),
    grassPad: 0xc9a870,
    treeTop: 0xdba05c,
    treeMid: 0xc9824d,
    treeLow: 0xa96a42,
    flowerA: 0xdc7b5c,
    flowerB: 0xebc476,
    showSnowCap: false,
  },
  winter: {
    label: '❄️ 冬',
    paperTint: new THREE.Color('#EEF3F6'),
    gradeTint: new THREE.Vector3(0.96, 0.99, 1.04),
    grassPad: 0xb7ccd0,
    treeTop: 0xc2d4d8,
    treeMid: 0x9fb8be,
    treeLow: 0x859fa7,
    flowerA: 0xd98074,
    flowerB: 0xf6fafb,
    showSnowCap: true,
  },
}

export type LookParams = {
  inkWidth: number
  wobble: number
  hatch: number
  paper: number
  slabShadow: number
}

export const LOOK_PRESETS: Record<LookPresetId, LookParams> = {
  // Default: Little City hand-drawn delicacy + Sokpop clean pastel softness
  hybrid: {
    inkWidth: 0.85,
    wobble: 0.45,
    hatch: 0.18,
    paper: 0.48,
    slabShadow: 0.11,
  },
  // Classic Little City sketchbook look
  littlecity: {
    inkWidth: 1.35,
    wobble: 0.85,
    hatch: 0.44,
    paper: 0.72,
    slabShadow: 0.14,
  },
  // Pure Sokpop unlit flat blocks (zero ink lines)
  sokpop: {
    inkWidth: 0.0,
    wobble: 0.0,
    hatch: 0.0,
    paper: 0.0,
    slabShadow: 0.08,
  },
}

export type TimePalette = {
  paper: THREE.Color
  sokpopSky: THREE.Color
  ink: THREE.Color
  grade: THREE.Vector3
  modeIndex: number // 0 = day, 1 = dusk, 2 = night
  lampGlow: number
}

export const TIME_PALETTES: Record<TimeOfDay, TimePalette> = {
  day: {
    paper: new THREE.Color('#F5EFE4'),
    sokpopSky: new THREE.Color('#B5CED8'),
    ink: new THREE.Color('#342E2A'),
    grade: new THREE.Vector3(1.0, 1.0, 1.0),
    modeIndex: 0,
    lampGlow: 0.0,
  },
  dusk: {
    paper: new THREE.Color('#F2DEC5'),
    sokpopSky: new THREE.Color('#D4B9A5'),
    ink: new THREE.Color('#382B26'),
    grade: new THREE.Vector3(1.04, 0.91, 0.80),
    modeIndex: 1,
    lampGlow: 0.55,
  },
  night: {
    paper: new THREE.Color('#243140'),
    sokpopSky: new THREE.Color('#263445'),
    ink: new THREE.Color('#141C25'),
    grade: new THREE.Vector3(0.64, 0.70, 0.86),
    modeIndex: 2,
    lampGlow: 1.0,
  },
}

/** Shared restrained Sokpop × Little City ink IDs (0.04..0.96) for crisp seams */
export const INK_ID = {
  islandIce: 0.08,
  islandRim: 0.12,
  islandCliff: 0.16,
  water: 0.20,
  snowWall: 0.24,
  bumper: 0.28,
  boostPad: 0.31,
  penWood: 0.36,
  penLantern: 0.40,
  treeTrunk: 0.46,
  treeLeaf: 0.50,
  cloud: 0.54,
  sheepWool: 0.60,
  sheepFace: 0.64,
  sheepAccent: 0.68,
  powerup: 0.72,
  petBody: 0.78,
  petEar: 0.82,
  petDetail: 0.85,
  petAccessory: 0.90,
  sprite2D: 0.96,
} as const
