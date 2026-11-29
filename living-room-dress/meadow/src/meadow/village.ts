import * as THREE from 'three'
import { INK_ID, SEASON_PALETTES, type SeasonId } from './look/lookConfig'
import { flatMat } from './materials'

export type LandmarkId = 'cottage' | 'windmill' | 'lighthouse' | 'pier' | 'well'

export type VillageLandmark = {
  id: LandmarkId
  name: string
  actionLabel: string
  x: number
  z: number
  radius: number
  keepsakeId?: string
}

/**
 * Interactive landmarks around the 360° Little City island perimeter (reachable from inside the rink rim!).
 */
export const VILLAGE_LANDMARKS: VillageLandmark[] = [
  {
    id: 'cottage',
    name: '红顶小屋',
    actionLabel: '🏠 敲敲小屋门',
    x: -6.3,
    z: -6.1,
    radius: 3.3,
  },
  {
    id: 'windmill',
    name: '木风车',
    actionLabel: '🌀 听风车转',
    x: 6.3,
    z: -6.1,
    radius: 3.3,
    keepsakeId: 'boon_koi_paper_pinwheel',
  },
  {
    id: 'lighthouse',
    name: '红白灯塔',
    actionLabel: '📷 拍绘本明信片',
    x: 6.8,
    z: 2.0,
    radius: 3.3,
  },
  {
    id: 'pier',
    name: '木栈桥码头',
    actionLabel: '⛵ 码头拾漂流物',
    x: -6.6,
    z: 3.2,
    radius: 3.4,
    keepsakeId: 'k_k04_origami_paper_boat',
  },
  {
    id: 'well',
    name: '花亭许愿井',
    actionLabel: '🌸 井边拾桂花',
    x: 6.0,
    z: 6.0,
    radius: 3.3,
    keepsakeId: 'jade_rabbit_osmanthus_branch',
  },
]

type OrigamiBird = {
  group: THREE.Group
  leftWing: THREE.Mesh
  rightWing: THREE.Mesh
  orbitR: number
  baseY: number
  speed: number
  phase: number
}

type Firefly = {
  mesh: THREE.Mesh
  baseX: number
  baseY: number
  baseZ: number
  phase: number
}

type WaterRipple = {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  phase: number
}

export type VillageRig = {
  root: THREE.Group
  windmillBlades: THREE.Group
  windmillBoost: number
  boatBoost: number
  smokePuffs: { mesh: THREE.Mesh; baseY: number; phase: number }[]
  boat: THREE.Group
  windowMats: ReturnType<typeof flatMat>[]
  lampMats: ReturnType<typeof flatMat>[]
  grassPadMat: ReturnType<typeof flatMat>
  bushTopMat: ReturnType<typeof flatMat>
  bushLowMat: ReturnType<typeof flatMat>
  flowerAMat: ReturnType<typeof flatMat>
  flowerBMat: ReturnType<typeof flatMat>
  birds: OrigamiBird[]
  fireflies: Firefly[]
  fireflyMat: THREE.MeshBasicMaterial
  ripples: WaterRipple[]
}

function makeStreetlamp(
  x: number,
  y: number,
  z: number,
  postMat: ReturnType<typeof flatMat>,
  lampMat: ReturnType<typeof flatMat>,
): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.05, 6), postMat)
  post.position.y = 0.52
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.04), postMat)
  arm.position.set(0.1, 1.02, 0)
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), lampMat)
  bulb.position.set(0.2, 0.94, 0)
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.1, 6), postMat)
  cap.position.set(0.2, 1.06, 0)
  g.add(post, arm, bulb, cap)
  return g
}

function makeOrigamiBird(mat: ReturnType<typeof flatMat>): OrigamiBird {
  const group = new THREE.Group()
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 3), mat)
  body.rotation.x = Math.PI / 2
  group.add(body)

  const wingGeo = new THREE.ConeGeometry(0.16, 0.34, 3)
  wingGeo.scale(1, 1, 0.15)
  const leftWing = new THREE.Mesh(wingGeo, mat)
  leftWing.rotation.z = Math.PI / 2
  leftWing.position.set(-0.16, 0.02, 0)

  const rightWing = new THREE.Mesh(wingGeo, mat)
  rightWing.rotation.z = -Math.PI / 2
  rightWing.position.set(0.16, 0.02, 0)

  group.add(leftWing, rightWing)
  return {
    group,
    leftWing,
    rightWing,
    orbitR: 8.5,
    baseY: 4.5,
    speed: 0.32,
    phase: 0,
  }
}

/**
 * 100% Procedural Little City-inspired living miniature village placed around the floating island:
 * - NW Cozy Cottage with pitched terracotta roof, chimney & drifting smoke puffs + warm streetlamp
 * - NE Spinning Wooden Windmill (boostable on interaction!)
 * - East Striped Miniature Lighthouse with glowing dusk/night lantern
 * - SW Wooden Pier + Bobbing Paper Sailboat + expanding flat water ripples + streetlamp
 * - SE Flower Gazebo / Wishing Well with seasonal pastel flower bushes
 * - 3 Procedural Origami Paper Birds circling overhead + dusk/night drifting fireflies
 * ZERO external 3D models (.glb) or PBR textures!
 */
export function createLittleCityVillage(season: SeasonId = 'summer'): VillageRig {
  const root = new THREE.Group()
  root.name = 'little_city_village'

  const windowMats: ReturnType<typeof flatMat>[] = []
  const lampMats: ReturnType<typeof flatMat>[] = []
  const smokePuffs: { mesh: THREE.Mesh; baseY: number; phase: number }[] = []

  const plasterCream = flatMat(0xf8f1e4, INK_ID.penWood + 0.02)
  const plasterWarm = flatMat(0xefe4d0, INK_ID.penWood + 0.03)
  const roofTerra = flatMat(0xd97b62, INK_ID.bumper + 0.02)
  const roofSlate = flatMat(0x6e8fa0, INK_ID.bumper + 0.03)
  const roofRed = flatMat(0xd6645a, INK_ID.bumper + 0.04)
  const woodOak = flatMat(0xb9895b, INK_ID.penWood)
  const ironDark = flatMat(0x4b4642, INK_ID.penWood + 0.01)
  const sailCream = flatMat(0xfcf8ef, INK_ID.cloud)
  const puffMat = flatMat(0xfaf5eb, INK_ID.cloud)
  const stoneWarm = flatMat(0xcac3b5, INK_ID.islandCliff)

  const sp = SEASON_PALETTES[season]
  const grassPadMat = flatMat(sp.grassPad, INK_ID.islandRim)
  const bushTopMat = flatMat(sp.treeTop, INK_ID.treeLeaf)
  const bushLowMat = flatMat(sp.treeLow, INK_ID.treeLeaf + 0.01)
  const flowerAMat = flatMat(sp.flowerA, INK_ID.powerup)
  const flowerBMat = flatMat(sp.flowerB, INK_ID.powerup + 0.01)

  const makeWindowMat = () => {
    const m = flatMat(0x88aec0, INK_ID.penLantern, {
      emissive: 0xffd27a,
      emissiveIntensity: 0.0,
    })
    windowMats.push(m)
    return m
  }

  const makeLampBulbMat = () => {
    const m = flatMat(0xf4e8c8, INK_ID.penLantern, {
      emissive: 0xffd172,
      emissiveIntensity: 0.0,
    })
    lampMats.push(m)
    return m
  }

  // ==================== 1. NW Cozy Cottage + Streetlamp ====================
  const cottage = new THREE.Group()
  cottage.position.set(-8.65, 0.08, -8.35)
  cottage.rotation.y = 0.58

  const nwPad = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.5, 0.52, 8), grassPadMat)
  nwPad.position.y = -0.26
  cottage.add(nwPad)

  const cBody = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.05, 1.15), plasterCream)
  cBody.position.y = 0.52
  cottage.add(cBody)

  const cRoof = new THREE.Mesh(new THREE.ConeGeometry(1.22, 0.78, 4), roofTerra)
  cRoof.rotation.y = Math.PI / 4
  cRoof.scale.set(1.06, 1, 0.88)
  cRoof.position.y = 1.42
  cottage.add(cRoof)

  const cDoor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.52, 0.08), woodOak)
  cDoor.position.set(-0.22, 0.26, 0.58)
  cottage.add(cDoor)

  const cWinMat = makeWindowMat()
  const cWin1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.08), cWinMat)
  cWin1.position.set(0.32, 0.54, 0.58)
  const cWin2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.3), cWinMat)
  cWin2.position.set(0.73, 0.54, 0.0)
  cottage.add(cWin1, cWin2)

  // Tiny seasonal flower bush beside the cottage door
  const cBush = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), bushTopMat)
  cBush.position.set(-0.88, 0.2, 0.45)
  const cFlw = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), flowerAMat)
  cFlw.position.set(-0.82, 0.42, 0.56)
  cottage.add(cBush, cFlw)

  cottage.add(makeStreetlamp(1.05, 0.0, 0.72, ironDark, makeLampBulbMat()))

  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.58, 0.22), plasterWarm)
  chim.position.set(0.36, 1.56, -0.18)
  cottage.add(chim)

  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.11 + i * 0.03, 10, 8), puffMat)
    puff.position.set(0.36, 1.98 + i * 0.28, -0.18)
    cottage.add(puff)
    smokePuffs.push({ mesh: puff, baseY: 1.92, phase: i * 0.33 })
  }
  root.add(cottage)

  // ==================== 2. NE Miniature Windmill ====================
  const mill = new THREE.Group()
  mill.position.set(8.65, 0.08, -8.25)
  mill.rotation.y = -0.62

  const nePad = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.28, 0.52, 8), grassPadMat)
  nePad.position.y = -0.26
  mill.add(nePad)

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.72, 1.85, 8), plasterWarm)
  tower.position.y = 0.92
  mill.add(tower)

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.56, 8), roofSlate)
  cap.position.y = 2.12
  mill.add(cap)

  const mDoor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.48, 0.08), woodOak)
  mDoor.position.set(0, 0.24, 0.66)
  const mWin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.08), makeWindowMat())
  mWin.position.set(0, 1.08, 0.55)
  mill.add(mDoor, mWin)

  const windmillBlades = new THREE.Group()
  windmillBlades.position.set(0, 1.72, 0.55)
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 10), woodOak)
  hub.rotation.x = Math.PI / 2
  windmillBlades.add(hub)

  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group()
    arm.rotation.z = (i * Math.PI) / 2
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.15, 0.05), woodOak)
    spar.position.y = 0.58
    const sail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.86, 0.03), sailCream)
    sail.position.set(0.14, 0.68, 0.02)
    arm.add(spar, sail)
    windmillBlades.add(arm)
  }
  mill.add(windmillBlades)
  root.add(mill)

  // ==================== 3. East Striped Lighthouse ====================
  const lh = new THREE.Group()
  lh.position.set(9.15, 0.02, 2.35)

  const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.95, 0.48, 8), grassPadMat)
  lhBase.position.y = -0.24
  lh.add(lhBase)

  const bands: [number, number, number, ReturnType<typeof flatMat>][] = [
    [0.44, 0.52, 0.44, plasterCream],
    [0.39, 0.44, 0.42, roofRed],
    [0.34, 0.39, 0.42, plasterCream],
    [0.29, 0.34, 0.42, roofRed],
  ]
  let curY = 0
  for (const [rt, rb, h, mat] of bands) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 10), mat)
    seg.position.y = curY + h / 2
    lh.add(seg)
    curY += h
  }
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.36, 0.1, 10), woodOak)
  deck.position.y = curY + 0.05
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 10), makeWindowMat())
  lantern.position.y = curY + 0.26
  const lhRoof = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.34, 10), roofRed)
  lhRoof.position.y = curY + 0.58
  lh.add(deck, lantern, lhRoof)
  root.add(lh)

  // ==================== 4. SW Wooden Pier + Sailboat + Ripples + Streetlamp ====================
  const pier = new THREE.Group()
  pier.position.set(-8.85, -0.12, 3.65)
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 0.82), woodOak)
  pier.add(plank)
  for (const px of [-0.72, 0.0, 0.72]) {
    for (const pz of [-0.32, 0.32]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 8), woodOak)
      post.position.set(px, -0.22, pz)
      pier.add(post)
    }
  }
  pier.add(makeStreetlamp(0.68, 0.06, -0.3, ironDark, makeLampBulbMat()))
  root.add(pier)

  const boat = new THREE.Group()
  boat.position.set(-10.55, -0.22, 4.75)
  boat.rotation.y = 0.45
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.26, 0.56), woodOak)
  hull.position.y = 0.12
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 6), woodOak)
  mast.position.set(0.04, 0.72, 0)
  const sail = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.92, 3), sailCream)
  sail.position.set(0.08, 0.76, 0)
  sail.scale.set(0.28, 1, 1)
  boat.add(hull, mast, sail)
  root.add(boat)

  // Expanding flat water ripple rings around the sailboat (noInk so they stay soft & painterly)
  const ripples: WaterRipple[] = []
  for (let i = 0; i < 2; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xf7f2e8,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    rMat.userData.noInk = true
    const rMesh = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.71, 24), rMat)
    rMesh.userData.noInk = true
    rMesh.rotation.x = -Math.PI / 2
    rMesh.position.set(-10.55, -0.28, 4.75)
    root.add(rMesh)
    ripples.push({ mesh: rMesh, mat: rMat, phase: i * 0.5 })
  }

  // ==================== 5. SE Flower Gazebo / Wishing Well (completes all 4 corners!) ====================
  const well = new THREE.Group()
  well.position.set(8.35, 0.05, 8.2)
  well.rotation.y = -0.78

  const sePad = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.22, 0.48, 8), grassPadMat)
  sePad.position.y = -0.24
  well.add(sePad)

  const wellRim = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.44, 8), stoneWarm)
  wellRim.position.y = 0.22
  const wellWater = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.05, 8),
    flatMat(0x7ca7b8, INK_ID.water),
  )
  wellWater.position.y = 0.43
  well.add(wellRim, wellWater)

  for (const px of [-0.42, 0.42]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.96, 0.08), woodOak)
    post.position.set(px, 0.82, 0)
    well.add(post)
  }
  const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(0.84, 0.52, 4), roofTerra)
  wellRoof.rotation.y = Math.PI / 4
  wellRoof.position.y = 1.54
  well.add(wellRoof)

  // Seasonal pastel bushes & flower dots around the well
  const bushCoords: [number, number, number, number][] = [
    [-0.86, 0.22, 0.35, 0.32],
    [0.84, 0.2, 0.42, 0.28],
    [0.12, 0.22, -0.84, 0.34],
  ]
  bushCoords.forEach(([bx, by, bz, r], idx) => {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(r, 10, 8),
      idx % 2 === 0 ? bushTopMat : bushLowMat,
    )
    b.position.set(bx, by, bz)
    const f1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 8, 6),
      idx % 2 === 0 ? flowerAMat : flowerBMat,
    )
    f1.position.set(bx + 0.12, by + r * 0.72, bz + 0.1)
    const f2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 6),
      idx % 2 === 0 ? flowerBMat : flowerAMat,
    )
    f2.position.set(bx - 0.14, by + r * 0.62, bz - 0.06)
    well.add(b, f1, f2)
  })
  root.add(well)

  // ==================== 6. Three Procedural Origami Paper Birds ====================
  const birdMat = flatMat(0xfdf9f0, INK_ID.cloud)
  const birds: OrigamiBird[] = []
  const birdSpecs = [
    { orbitR: 7.4, baseY: 4.9, speed: 0.31, phase: 0.4 },
    { orbitR: 8.6, baseY: 5.4, speed: 0.26, phase: 2.5 },
    { orbitR: 6.4, baseY: 4.5, speed: 0.36, phase: 4.6 },
  ]
  for (const spec of birdSpecs) {
    const bird = makeOrigamiBird(birdMat)
    bird.orbitR = spec.orbitR
    bird.baseY = spec.baseY
    bird.speed = spec.speed
    bird.phase = spec.phase
    root.add(bird.group)
    birds.push(bird)
  }

  // ==================== 7. Dusk / Night Drifting Fireflies ====================
  const fireflyMat = new THREE.MeshBasicMaterial({
    color: 0xffe488,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  })
  fireflyMat.userData.noInk = true
  const fireflies: Firefly[] = []
  const flyAnchors: [number, number, number][] = [
    [-7.8, 1.3, -7.2],
    [-8.9, 1.9, -6.9],
    [-7.2, 1.1, -8.5],
    [8.2, 1.6, 1.8],
    [9.4, 2.3, 2.9],
    [8.5, 1.4, 3.4],
    [-8.2, 1.1, 3.2],
    [-9.5, 1.4, 4.3],
    [7.4, 1.2, 7.6],
    [8.6, 1.8, 7.3],
    [7.9, 1.5, -7.4],
    [9.1, 2.1, -8.6],
  ]
  const ffGeo = new THREE.SphereGeometry(0.065, 6, 6)
  flyAnchors.forEach(([fx, fy, fz], i) => {
    const m = new THREE.Mesh(ffGeo, fireflyMat)
    m.userData.noInk = true
    m.position.set(fx, fy, fz)
    m.visible = false
    root.add(m)
    fireflies.push({ mesh: m, baseX: fx, baseY: fy, baseZ: fz, phase: i * 1.17 })
  })

  return {
    root,
    windmillBlades,
    windmillBoost: 0,
    boatBoost: 0,
    smokePuffs,
    boat,
    windowMats,
    lampMats,
    grassPadMat,
    bushTopMat,
    bushLowMat,
    flowerAMat,
    flowerBMat,
    birds,
    fireflies,
    fireflyMat,
    ripples,
  }
}

export function setVillageSeason(rig: VillageRig, season: SeasonId) {
  const sp = SEASON_PALETTES[season]
  rig.grassPadMat.color.setHex(sp.grassPad)
  rig.bushTopMat.color.setHex(sp.treeTop)
  rig.bushLowMat.color.setHex(sp.treeLow)
  rig.flowerAMat.color.setHex(sp.flowerA)
  rig.flowerBMat.color.setHex(sp.flowerB)
}

export function boostWindmill(rig: VillageRig, duration = 2.6) {
  rig.windmillBoost = Math.max(rig.windmillBoost, duration)
}

export function boostBoat(rig: VillageRig, duration = 2.0) {
  rig.boatBoost = Math.max(rig.boatBoost, duration)
}

export function stepLittleCityVillage(rig: VillageRig, dt: number, t: number, nightGlow: number) {
  // Windmill sails (boosted spin when player interacts!)
  if (rig.windmillBoost > 0) {
    rig.windmillBoost = Math.max(0, rig.windmillBoost - dt)
  }
  const spinRate = 0.78 + Math.min(1, rig.windmillBoost) * 3.8
  rig.windmillBlades.rotation.z -= dt * spinRate

  // Rise & loop chimney smoke puffs
  for (const p of rig.smokePuffs) {
    const cycle = (t * 0.28 + p.phase) % 1
    p.mesh.position.y = p.baseY + cycle * 1.05
    p.mesh.position.x = 0.36 + Math.sin(cycle * Math.PI * 2 + t) * 0.1
    const s = Math.sin(cycle * Math.PI) * 1.15
    p.mesh.scale.setScalar(Math.max(0.01, s))
  }

  // Gentle bobbing sailboat (extra joyful bob when player interacts at pier!)
  if (rig.boatBoost > 0) {
    rig.boatBoost = Math.max(0, rig.boatBoost - dt)
  }
  const boatAmp = 0.07 + Math.min(1, rig.boatBoost) * 0.12
  rig.boat.position.y = -0.22 + Math.sin(t * (rig.boatBoost > 0 ? 5.5 : 1.6)) * boatAmp
  rig.boat.rotation.z = Math.sin(t * (rig.boatBoost > 0 ? 4.8 : 1.2)) * (0.06 + Math.min(1, rig.boatBoost) * 0.12)

  // Expanding water ripples around boat
  for (const r of rig.ripples) {
    const cyc = (t * (rig.boatBoost > 0 ? 0.65 : 0.3) + r.phase) % 1
    const sc = 0.85 + cyc * 1.85
    r.mesh.scale.setScalar(sc)
    r.mat.opacity = Math.sin(cyc * Math.PI) * (rig.boatBoost > 0 ? 0.68 : 0.36)
  }

  // Circling origami paper birds with flapping triangular wings
  for (const b of rig.birds) {
    const a = t * b.speed + b.phase
    const nx = Math.cos(a) * b.orbitR
    const nz = Math.sin(a) * b.orbitR * 0.86
    const dx = -Math.sin(a) * b.orbitR
    const dz = Math.cos(a) * b.orbitR * 0.86
    b.group.position.set(nx, b.baseY + Math.sin(t * 1.4 + b.phase) * 0.38, nz)
    b.group.rotation.y = Math.atan2(dx, dz)
    const flap = Math.sin(t * 7.2 + b.phase * 2.1) * 0.42
    b.leftWing.rotation.z = Math.PI / 2 + flap
    b.rightWing.rotation.z = -Math.PI / 2 - flap
  }

  // Warm cottage & lighthouse windows + streetlamps glow at dusk / night
  for (const m of rig.windowMats) {
    m.emissiveIntensity = nightGlow * 0.88
  }
  for (const m of rig.lampMats) {
    m.emissiveIntensity = nightGlow * 0.95
  }

  // Dusk / Night glowing fireflies drifting around landmarks
  const showFlies = nightGlow > 0.12
  rig.fireflyMat.opacity = showFlies ? nightGlow * 0.88 : 0
  for (const f of rig.fireflies) {
    f.mesh.visible = showFlies
    if (!showFlies) continue
    f.mesh.position.set(
      f.baseX + Math.sin(t * 0.85 + f.phase) * 0.52,
      f.baseY + Math.sin(t * 1.35 + f.phase * 1.4) * 0.32,
      f.baseZ + Math.cos(t * 0.78 + f.phase * 0.9) * 0.52,
    )
    const pulse = 0.75 + 0.45 * Math.sin(t * 3.8 + f.phase * 2.3)
    f.mesh.scale.setScalar(pulse)
  }
}
