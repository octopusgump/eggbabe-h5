import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { moveHerder } from './bounds'
import { LEVEL_COUNT, ROUND_SECONDS } from './constants'
import { EyeCamController, type CameraMode } from './eyecam'
import {
  SEASON_PALETTES,
  TIME_PALETTES,
  type LookPresetId,
  type SeasonId,
  type TimeOfDay,
} from './look/lookConfig'
import { PaperCompositePass } from './look/paperCompositePass'
import {
  buzz,
  flyStarsToHud,
  playBaa,
  playBellPickup,
  playBoostWhoosh,
  playBump,
  playBumperBoing,
  playDash,
  playGoldenJuke,
  playPenned,
  playRushFanfare,
  playSheepSlide,
  playSkateStep,
  playStarRankUp,
  playStartWhistle,
  playStrikeBonus,
  playTick,
  playTroublemakerPenalty,
  playWallBoing,
  popAtScreen,
  stepBgm,
  stopScream,
  unlockSound,
  updateSkidSound,
} from './feedback'
import { clearImpacts, spawnImpact, stepImpacts } from './impact'
import { createIsland, kickBumper, stepIsland, type IslandRig } from './island'
import {
  computeStarTier,
  groundHeight,
  herderHome,
  levelConfig,
  maxLevelScore,
  pushOutOfWater,
  resolveCircleObstacles,
  sampleBoostPad,
  sheepLayout,
  type LevelId,
} from './levels'
import { felt } from './materials'
import {
  createCornerPens,
  kickPen,
  kickPenDanger,
  resetPens,
  setPenRushMode,
  setPenStarTier,
  stepPens,
  type PenRig,
} from './pen'
import {
  applyScorePenalty,
  bounceInArena,
  computeGateScoreDelta,
  createSkaterState,
  DEFAULT_SKATER_PARAMS,
  resolveElasticBump,
  stepSkaterVelocity,
  triggerSkaterDash,
  type SkaterState,
} from './physics'
import {
  createHerder,
  orientHerderToCamera,
  resetHerder,
  setHerderFlatOutfit,
  setHerderStandeeStyle,
  stepHerder as playHerder,
  switchHerderPet,
  triggerHerderHappy,
  type HerderState,
  type StandeeStyle,
} from './herder'
import {
  checkBellPickup,
  createBellPowerup,
  hideBell,
  spawnBell,
  stepBell,
  type BellPowerupRig,
} from './powerups'
import {
  createSheep,
  FEVER_FEAR,
  resetSheep,
  SHEEP_FEAR,
  stepSheep,
  type SheepState,
} from './sheep'
import {
  getFlatOutfits,
  mapIndoorSetToFlatOutfit,
  readHostContext,
  resolveFlatOutfitEntry,
  resolvePetStandeeUrls,
  sendMeadowPostcard,
  settleMeadowRound,
  unlockMeadowKeepsake,
  type HostContext,
  type PetId,
} from './storeBridge'
import {
  clearTrails,
  spawnIceSpray,
  spawnPenBurst,
  spawnSkidMark,
  spawnTwinSkidMarks,
  stepTrails,
} from './trails'
import { createTrees, setTreesSeason, stepTrees } from './trees'
import {
  boostBoat,
  boostWindmill,
  createLittleCityVillage,
  setVillageSeason,
  stepLittleCityVillage,
  VILLAGE_LANDMARKS,
  type VillageLandmark,
  type VillageRig,
} from './village'

const CAM_POS = new THREE.Vector3(3.6, 15.2, 16.4)
const LOOK = new THREE.Vector3(0, -0.1, 0.25)
const ARENA_HERDER_LIMIT = 7.12
const TOUCH = 1.28
const SHEEP_PAIR_DIST = 0.86
const BUMP_COOLDOWN = 0.22
const COMBO_WINDOW = 2.4
const STICK_MAX_OFFSET = 36
const FEVER_DURATION = 4.5
const RUSH_SECONDS = 8
const BEST_STARS_KEY = 'eggbabe_meadow_best_stars_v1'
const PREFS_KEY = 'eggbabe_meadow_prefs_v1'

type MeadowPrefs = {
  lookPreset?: LookPresetId
  standeeStyle?: StandeeStyle
  season?: SeasonId
  flatOutfitByPet?: Partial<Record<PetId, string>>
}

function loadPrefs(): MeadowPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function savePrefs(prefs: MeadowPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* ignore */
  }
}

function loadBestStars(): Record<string, number> {
  try {
    const raw = localStorage.getItem(BEST_STARS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function saveBestStars(map: Record<string, number>) {
  try {
    localStorage.setItem(BEST_STARS_KEY, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

export class MeadowApp {
  private renderer: THREE.WebGLRenderer
  private paperPass: PaperCompositePass
  private eyeCam: EyeCamController
  private scene: THREE.Scene
  private camera: THREE.OrthographicCamera
  private controls: OrbitControls
  private sheep: SheepState[] = []
  private herder: HerderState
  private skater: SkaterState = createSkaterState()
  private freeRoam = false
  private elapsedTime = 0
  private herdRange: {
    group: THREE.Group
    fillMat: THREE.MeshBasicMaterial
    ringMat: THREE.MeshBasicMaterial
  }
  private bell: BellPowerupRig
  private clouds: THREE.Group
  private village: VillageRig
  private pens: PenRig
  private islandRig: IslandRig | null = null
  private trees: THREE.Group | null = null
  private level: LevelId = 1
  private clock = new THREE.Clock()
  private canvas: HTMLCanvasElement
  private readonly homePolar: number
  private readonly homeAzimuth: number
  private remaining = ROUND_SECONDS
  private baaWait = 2.4
  private started = false
  private paused = false
  private over = false
  private shownSecond = ROUND_SECONDS
  private hostCtx: HostContext
  private bestStars: Record<string, number> = loadBestStars()
  private prefs: MeadowPrefs = loadPrefs()
  private season: SeasonId = 'summer'
  private flatOutfitByPet: Record<PetId, string> = { yutu: 'base', koi: 'base' }
  private activeLandmark: VillageLandmark | null = null
  private toastTimer = 0
  private landmarkPromptEl: HTMLButtonElement | null = null
  private roamToastEl: HTMLElement | null = null
  private photoFlashEl: HTMLElement | null = null

  // Live scoring, star rank-up, Fever, Rush & Billiard Strike juice
  private penOccupancy = [0]
  private roundScore = 0
  private displayedScore = 0
  private currentStarTier: 0 | 1 | 2 | 3 = 0
  private comboCount = 0
  private comboTimer = 0
  private cameraShake = 0
  private hitstopTimer = 0
  private feverTimer = 0
  private rushTriggered = false
  private meteorSpawned = false
  private bellSpawnsLeft: number[] = [17, 9]
  private lastBlockPop = 0
  private skidMarkTimer = 0
  private skidSprayTimer = 0
  private sheepTrailTimer = 0
  private herderOnBoost = false
  private previewBell = false
  private previewRush = false

  // Unified pointer + keyboard visual joystick state
  private pointerStickX = 0
  private pointerStickY = 0
  private pointerActiveId: number | null = null
  private visualStickX = 0
  private visualStickY = 0
  private keys = new Set<string>()
  private lastInputWorldX = 0
  private lastInputWorldZ = 1

  // DOM refs
  private timeEl: HTMLElement | null
  private countEl: HTMLElement | null
  private liveScoreEl: HTMLElement | null
  private hudStarEls: NodeListOf<HTMLElement>
  private levelEl: HTMLElement | null
  private petBadgeEl: HTMLElement | null
  private timePill: HTMLElement | null
  private countPill: HTMLElement | null
  private scorePill: HTMLElement | null
  private noticeEl: HTMLElement | null
  private stickEl: HTMLElement | null
  private stickKnobEl: HTMLElement | null
  private stickDirs: NodeListOf<HTMLElement>
  private dashBtnEl: HTMLButtonElement | null
  private dashRingEl: SVGCircleElement | null
  private resultModalEl: HTMLElement | null
  private resultTagEl: HTMLElement | null
  private scoreEl: HTMLElement | null
  private starsEl: HTMLElement | null
  private rewardPillEl: HTMLElement | null
  private replyEl: HTMLElement | null
  private nextEl: HTMLButtonElement | null
  private againEl: HTMLButtonElement | null
  private backEl: HTMLButtonElement | null
  private pauseModalEl: HTMLElement | null
  private standaloneStarEl: HTMLElement | null
  private levelButtons: NodeListOf<HTMLButtonElement>

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.hostCtx = readHostContext()

    this.timeEl = document.getElementById('time')
    this.countEl = document.getElementById('count')
    this.liveScoreEl = document.getElementById('live-score')
    this.hudStarEls = document.querySelectorAll<HTMLElement>('[data-hud-star]')
    this.levelEl = document.getElementById('level')
    this.petBadgeEl = document.getElementById('pet-badge')
    this.timePill = document.getElementById('time-pill')
    this.countPill = document.getElementById('count-pill')
    this.scorePill = document.getElementById('score-pill')
    this.noticeEl = document.getElementById('ready-notice')
    this.stickEl = document.getElementById('stick')
    this.stickKnobEl = document.getElementById('stick-knob')
    this.stickDirs = document.querySelectorAll<HTMLElement>('.stick-dir')
    this.dashBtnEl = document.getElementById('btn-dash') as HTMLButtonElement | null
    this.dashRingEl = document.getElementById('dash-ring-progress') as SVGCircleElement | null
    this.resultModalEl = document.getElementById('result-modal')
    this.resultTagEl = document.getElementById('result-tag')
    this.scoreEl = document.getElementById('score')
    this.starsEl = document.getElementById('stars')
    this.rewardPillEl = document.getElementById('reward-pill')
    this.replyEl = document.getElementById('pet-reply')
    this.nextEl = document.getElementById('next') as HTMLButtonElement | null
    this.againEl = document.getElementById('again') as HTMLButtonElement | null
    this.backEl = document.getElementById('back') as HTMLButtonElement | null
    this.pauseModalEl = document.getElementById('pause-modal')
    this.standaloneStarEl = document.getElementById('standalone-star-pill')
    this.levelButtons = document.querySelectorAll<HTMLButtonElement>('[data-level-pick]')
    this.landmarkPromptEl = document.getElementById('landmark-prompt') as HTMLButtonElement | null
    this.roamToastEl = document.getElementById('roam-toast')
    this.photoFlashEl = document.getElementById('photo-flash')

    // Restore saved M1 preferences, then allow URL query params to override cleanly
    let initialLook: LookPresetId = this.prefs.lookPreset || 'hybrid'
    let initialCam: CameraMode = 'iso'
    let initialStandee: StandeeStyle = this.prefs.standeeStyle || 'flat'
    this.season = this.prefs.season || 'summer'
    const mappedFlat = mapIndoorSetToFlatOutfit(this.hostCtx.petId, this.hostCtx.equippedSetId)
    this.flatOutfitByPet = {
      yutu: this.prefs.flatOutfitByPet?.yutu || (this.hostCtx.petId === 'yutu' ? mappedFlat : 'base'),
      koi: this.prefs.flatOutfitByPet?.koi || (this.hostCtx.petId === 'koi' ? mappedFlat : 'base'),
    }
    let customStartPos: [number, number] | null = null

    try {
      const qs = new URLSearchParams(window.location.search)
      const qLvl = Number(qs.get('level'))
      if (qLvl >= 1 && qLvl <= LEVEL_COUNT) {
        this.level = qLvl as LevelId
      }
      this.previewBell = qs.get('bell') === '1'
      this.previewRush = qs.get('rush') === '1'
      if (qs.get('mode') === 'roam') this.freeRoam = true
      const qLook = qs.get('look')
      if (qLook === 'hybrid' || qLook === 'littlecity' || qLook === 'sokpop') {
        initialLook = qLook
      }
      const qSeason = qs.get('season')
      if (qSeason === 'spring' || qSeason === 'summer' || qSeason === 'autumn' || qSeason === 'winter') {
        this.season = qSeason
      }
      const qOutfit = qs.get('outfit')
      if (qOutfit) {
        this.flatOutfitByPet[this.hostCtx.petId] = qOutfit
        initialStandee = 'flat'
      }
      if (qs.get('cam') === 'fly') initialCam = 'fly'
      if (qs.get('standee') === 'outfit') initialStandee = 'outfit'
      else if (qs.get('standee') === 'flat') initialStandee = 'flat'
      const qPos = qs.get('pos')
      if (qPos && qPos.includes(',')) {
        const [px, pz] = qPos.split(',').map(Number)
        if (Number.isFinite(px) && Number.isFinite(pz)) {
          customStartPos = [clamp(px, -7, 7), clamp(pz, -7, 7)]
        }
      }
    } catch {
      /* ignore */
    }

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: true,
    })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = false
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NoToneMapping

    this.scene = new THREE.Scene()

    this.camera = new THREE.OrthographicCamera(-9.5, 9.5, 10, -10, 0.1, 90)
    this.camera.position.copy(CAM_POS)
    this.camera.lookAt(LOOK)

    const offset = new THREE.Vector3().subVectors(CAM_POS, LOOK)
    const spherical = new THREE.Spherical().setFromVector3(offset)
    this.homePolar = spherical.phi
    this.homeAzimuth = spherical.theta

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.target.copy(LOOK)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = false
    this.controls.enableRotate = true
    this.controls.zoomSpeed = 0.55

    this.eyeCam = new EyeCamController(
      this.camera,
      this.controls,
      canvas,
      CAM_POS,
      LOOK,
      this.homePolar,
      this.homeAzimuth,
    )
    this.eyeCam.configureOrbitLimits(this.freeRoam)

    this.paperPass = new PaperCompositePass(
      this.renderer,
      Math.max(2, canvas.clientWidth),
      Math.max(2, canvas.clientHeight),
    )
    this.paperPass.setPreset(initialLook)
    this.paperPass.setTimeOfDay(this.hostCtx.timeOfDay)
    this.paperPass.setSeason(this.season)

    this.clouds = createFeltClouds()
    this.scene.add(this.clouds)

    this.village = createLittleCityVillage(this.season)
    this.scene.add(this.village.root)

    this.mountTerrain()
    this.pens = createCornerPens()
    this.scene.add(this.pens.root)
    this.rebuildSheep()

    const initialFlatEntry = resolveFlatOutfitEntry(
      this.hostCtx.petId,
      this.flatOutfitByPet[this.hostCtx.petId],
    )
    this.herder = createHerder(
      this.hostCtx.petId,
      initialFlatEntry,
      this.hostCtx.outfitImageUrl,
      this.hostCtx.fallbackImageUrl,
      initialStandee,
    )
    if (customStartPos) {
      const [cx, cz] = customStartPos
      this.herder.group.position.set(cx, groundHeight(this.level, cx, cz), cz)
    } else {
      this.placeHerderHome()
    }
    this.scene.add(this.herder.group)

    this.herdRange = createHerdRange(SHEEP_FEAR)
    const [hx, hz] = herderHome(this.level)
    this.herdRange.group.position.set(hx, groundHeight(this.level, hx, hz), hz)
    this.scene.add(this.herdRange.group)

    this.bell = createBellPowerup()
    this.scene.add(this.bell.group)
    if (this.previewBell) {
      spawnBell(this.bell, this.level, hx, hz)
    }
    if (this.previewRush) {
      this.remaining = RUSH_SECONDS
      this.triggerFinalRush()
    }

    if (initialCam === 'fly') {
      this.eyeCam.setMode('fly', this.freeRoam, this.herder.group.position)
    }
    document.body.classList.toggle('is-roam-mode', this.freeRoam)

    this.paintHostMeta()
    this.bindUnifiedStick()
    this.bindDashButton()
    this.bindKeyboard()
    this.resize()
    this.updateLevelPills()
    this.updateNotice()
    this.updateHud()
    window.addEventListener('resize', () => this.resize())
  }

  private persistPrefs() {
    this.prefs = {
      lookPreset: this.paperPass.getPreset(),
      standeeStyle: this.herder.standeeStyle,
      season: this.season,
      flatOutfitByPet: { ...this.flatOutfitByPet },
    }
    savePrefs(this.prefs)
  }

  private paintHostMeta() {
    if (this.petBadgeEl) {
      this.petBadgeEl.textContent = `${this.hostCtx.petName}`
    }
    if (this.standaloneStarEl) {
      this.standaloneStarEl.textContent = `✦ ${this.hostCtx.starBalance}`
    }
  }

  private placeHerderHome() {
    const [x, z] = herderHome(this.level)
    this.herder.group.position.set(x, groundHeight(this.level, x, z), z)
  }

  private mountTerrain() {
    if (this.islandRig) {
      this.scene.remove(this.islandRig.root)
      disposeGeometries(this.islandRig.root)
    }
    if (this.trees) {
      this.scene.remove(this.trees)
      disposeGeometries(this.trees)
    }
    this.islandRig = createIsland(this.level)
    this.trees = createTrees(this.level, this.season)
    this.scene.add(this.islandRig.root)
    this.scene.add(this.trees)
  }

  /** Rebuilds scoreable sheep (6 -> 16) plus Level 2-6 Troublemaker Black Sheep */
  private rebuildSheep() {
    for (const s of this.sheep) {
      this.scene.remove(s.group)
      disposeGeometries(s.group)
    }
    this.sheep = []
    const layout = sheepLayout(this.level)
    for (const spec of layout) {
      const state = createSheep(spec.isGolden ? 'golden' : 'white')
      state.homeX = spec.x
      state.homeZ = spec.z
      state.group.scale.setScalar(spec.isGolden ? 1.24 : 1.15)
      resetSheep(state, this.level)
      this.sheep.push(state)
      this.scene.add(state.group)
    }
    const cfg = levelConfig(this.level)
    for (const [tx, tz] of cfg.troublemakers) {
      const bad = createSheep('troublemaker')
      bad.homeX = tx
      bad.homeZ = tz
      bad.group.scale.setScalar(1.2)
      resetSheep(bad, this.level)
      this.sheep.push(bad)
      this.scene.add(bad.group)
    }
  }

  /** Spawns 1 surprise Meteor Golden Sheep during Final 8s Golden Rush if few sheep remain! */
  private spawnMeteorGoldenSheep() {
    if (this.meteorSpawned) return
    this.meteorSpawned = true
    const mx = (Math.random() - 0.5) * 3.2
    const mz = -3.4
    const meteor = createSheep('golden')
    meteor.homeX = mx
    meteor.homeZ = mz
    meteor.group.scale.setScalar(1.3)
    resetSheep(meteor, this.level)
    meteor.velocity.set((Math.random() - 0.5) * 3.2, 3.8)
    meteor.mode = 'slide'
    meteor.sliding = true
    meteor.slideCarry = 1.2
    this.sheep.push(meteor)
    this.scene.add(meteor.group)
    const gy = groundHeight(this.level, mx, mz)
    spawnPenBurst(this.scene, mx, gy, mz, true)
    const pos = this.projectToScreen(mx, gy + 1.0, mz)
    popAtScreen(pos.x, pos.y, '🌠 流星金羊空降！', 'gold')
  }

  private triggerFinalRush() {
    if (this.rushTriggered) return
    this.rushTriggered = true
    setPenRushMode(this.pens, true)
    this.timePill?.classList.add('is-rush')
    playRushFanfare()
    const pos = this.projectToScreen(0, 1.8, 1.2)
    popAtScreen(pos.x, pos.y, '✨ 最后 8 秒 · 得分 2×！', 'rush')
    const remainingGoal = this.goalSheepCount() - this.pennedCount()
    if (remainingGoal < 4) {
      this.spawnMeteorGoldenSheep()
    }
  }

  private projectToScreen(wx: number, wy: number, wz: number): { x: number; y: number } {
    const v = new THREE.Vector3(wx, wy, wz).project(this.eyeCam.activeCamera)
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
    }
  }

  /** Unified pointer + keyboard visual joystick so desktop Arrow/WASD physically moves the knob */
  private bindUnifiedStick() {
    const zone = this.stickEl
    if (!zone) return

    const updateFromClient = (clientX: number, clientY: number) => {
      const rect = zone.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      const dx = clientX - cx
      const dy = -(clientY - cy)
      const dist = Math.hypot(dx, dy)
      const maxR = Math.max(24, rect.width * 0.34)
      const mag = Math.min(1, dist / maxR)
      if (dist > 2) {
        this.pointerStickX = (dx / dist) * mag
        this.pointerStickY = (dy / dist) * mag
      } else {
        this.pointerStickX = 0
        this.pointerStickY = 0
      }
      if (!this.started && !this.over && !this.paused && mag >= 0.14) {
        this.beginRound()
      }
    }

    zone.addEventListener('pointerdown', (e) => {
      if (this.over || this.paused) return
      e.stopPropagation()
      unlockSound()
      this.pointerActiveId = e.pointerId
      zone.setPointerCapture?.(e.pointerId)
      updateFromClient(e.clientX, e.clientY)
    })

    zone.addEventListener('pointermove', (e) => {
      if (this.pointerActiveId !== e.pointerId) return
      if (this.over || this.paused) return
      e.stopPropagation()
      updateFromClient(e.clientX, e.clientY)
    })

    const endPointer = (e: PointerEvent) => {
      if (this.pointerActiveId !== e.pointerId) return
      this.pointerActiveId = null
      this.pointerStickX = 0
      this.pointerStickY = 0
    }
    zone.addEventListener('pointerup', endPointer)
    zone.addEventListener('pointercancel', endPointer)
  }

  private bindDashButton() {
    if (!this.dashBtnEl) return
    this.dashBtnEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      unlockSound()
      this.performDash()
    })
  }

  private bindKeyboard() {
    const moveKeys = new Set([
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
    ])
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.over) {
        this.setPaused(!this.paused)
        return
      }
      if (e.code === 'Space' && !this.over && !this.paused) {
        e.preventDefault()
        unlockSound()
        this.performDash()
        return
      }
      if (!moveKeys.has(e.code)) return
      e.preventDefault()
      unlockSound()
      this.keys.add(e.code)
      if (!this.started && !this.over && !this.paused) {
        this.beginRound()
      }
    })
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code)
    })
    window.addEventListener('blur', () => {
      this.keys.clear()
      this.releaseStick()
    })
  }

  private performDash() {
    if (this.over || this.paused) return
    if (!this.started) this.beginRound()
    const input = this.readInputVector()
    const world = this.screenInputToWorld(input.x, input.y)
    const dirX = Math.hypot(world.x, world.z) > 0.15 ? world.x : this.lastInputWorldX
    const dirZ = Math.hypot(world.x, world.z) > 0.15 ? world.z : this.lastInputWorldZ
    const dashParams =
      this.feverTimer > 0
        ? { ...DEFAULT_SKATER_PARAMS, dashCooldown: 0.65, dashSpeed: 9.4 }
        : DEFAULT_SKATER_PARAMS
    const ok = triggerSkaterDash(this.skater, dirX, dirZ, dashParams)
    if (!ok) return
    playDash()
    buzz(14)
    triggerHerderHappy(this.herder, 0.75)
    const pos = this.herder.group.position
    spawnIceSpray(
      this.scene,
      pos.x,
      pos.y,
      pos.z,
      -dirX,
      -dirZ,
      0.9,
      6,
      this.feverTimer > 0 ? 0xffdf78 : 0xfff8e2,
    )
    this.dashBtnEl?.classList.remove('is-triggered')
    void this.dashBtnEl?.offsetWidth
    this.dashBtnEl?.classList.add('is-triggered')
  }

  private readInputVector(): { x: number; y: number } {
    let x = this.pointerStickX
    let y = this.pointerStickY
    if (this.keys.size > 0) {
      let kx = 0
      let ky = 0
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) kx -= 1
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) kx += 1
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) ky += 1
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) ky -= 1
      const len = Math.hypot(kx, ky)
      if (len > 0) {
        x = kx / len
        y = ky / len
      }
    }
    return { x, y }
  }

  private screenInputToWorld(ix: number, iy: number): { x: number; z: number } {
    const mag = Math.hypot(ix, iy)
    if (mag < 0.05) return { x: 0, z: 0 }
    const e = this.eyeCam.activeCamera.matrixWorld.elements
    const rightX = e[0]
    const rightZ = e[2]
    const fwdX = -e[8]
    const fwdZ = -e[10]
    const rlen = Math.hypot(rightX, rightZ) || 1
    const flen = Math.hypot(fwdX, fwdZ) || 1
    const wx = (rightX / rlen) * ix + (fwdX / flen) * iy
    const wz = (rightZ / rlen) * ix + (fwdZ / flen) * iy
    const wlen = Math.hypot(wx, wz) || 1
    return { x: (wx / wlen) * Math.min(1, mag), z: (wz / wlen) * Math.min(1, mag) }
  }

  private updateVisualStick(dt: number, inputX: number, inputY: number, skidding: boolean) {
    const ease = Math.min(1, dt * 18)
    this.visualStickX += (inputX - this.visualStickX) * ease
    this.visualStickY += (inputY - this.visualStickY) * ease

    if (this.stickKnobEl) {
      const tx = this.visualStickX * STICK_MAX_OFFSET
      const ty = -this.visualStickY * STICK_MAX_OFFSET
      this.stickKnobEl.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`
    }
    const active = Math.hypot(inputX, inputY) > 0.12
    this.stickEl?.classList.toggle('is-active', active)
    this.stickEl?.classList.toggle('is-skidding', skidding)

    this.stickDirs.forEach((el) => {
      const dir = el.dataset.dir
      let lit = false
      if (dir === 'up') lit = inputY > 0.35
      else if (dir === 'down') lit = inputY < -0.35
      else if (dir === 'left') lit = inputX < -0.35
      else if (dir === 'right') lit = inputX > 0.35
      el.classList.toggle('is-lit', lit)
    })

    if (this.dashBtnEl) {
      const ready = this.skater.dashCooldown <= 0
      this.dashBtnEl.classList.toggle('is-cooling', !ready)
      if (this.dashRingEl) {
        const circum = 150.8
        const ratio = Math.max(0, Math.min(1, 1 - this.skater.dashCooldown / DEFAULT_SKATER_PARAMS.dashCooldown))
        this.dashRingEl.style.strokeDashoffset = (circum * (1 - ratio)).toFixed(1)
      }
    }
  }

  private releaseStick() {
    this.pointerActiveId = null
    this.pointerStickX = 0
    this.pointerStickY = 0
  }

  private beginRound() {
    if (this.started) return
    this.started = true
    playStartWhistle()
    this.updateNotice()
  }

  private updateNotice() {
    if (!this.noticeEl) return
    if (this.freeRoam) {
      this.noticeEl.textContent = '自由逛岛中：拖拽 360° 旋转 · 摇杆/WASD 陪伙伴漫步小岛'
      this.noticeEl.classList.toggle('is-hidden', this.started || this.paused)
      return
    }
    const cfg = levelConfig(this.level)
    this.noticeEl.textContent = cfg.hint
    this.noticeEl.classList.toggle('is-hidden', this.started || this.over || this.paused)
  }

  private updateLevelPills() {
    this.levelButtons.forEach((btn) => {
      const id = Number(btn.dataset.levelPick) as LevelId
      btn.classList.toggle('is-active', id === this.level)
      const best = Number(this.bestStars[String(id)] || 0)
      const starSpan = btn.querySelector('.eb-level-chip__stars')
      if (starSpan) {
        starSpan.textContent = `${'✦'.repeat(best)}${'✧'.repeat(3 - best)}`
      }
    })
  }

  private syncHudStarRank(animated = false) {
    const tier = computeStarTier(this.level, this.roundScore)
    const leveledUp = tier > this.currentStarTier
    this.currentStarTier = tier
    setPenStarTier(this.pens, tier)

    this.hudStarEls.forEach((el) => {
      const idx = Number(el.dataset.hudStar)
      const lit = idx <= tier
      const wasLit = el.classList.contains('is-lit')
      el.classList.toggle('is-lit', lit)
      if (animated && lit && !wasLit) {
        el.classList.remove('is-pop')
        void el.offsetWidth
        el.classList.add('is-pop')
      }
    })

    if (animated && leveledUp) {
      playStarRankUp(tier)
      const screen = this.projectToScreen(0, 1.55, 5.2)
      popAtScreen(screen.x, screen.y - 26, `升至 ${'★'.repeat(tier)}！`, 'rank')
      this.pulse(this.scorePill)
    }
  }

  setPaused(next: boolean) {
    if (this.over) return
    this.paused = next
    if (next) {
      this.releaseStick()
      this.keys.clear()
      updateSkidSound(0)
      this.updateLevelPills()
    }
    if (this.pauseModalEl) {
      this.pauseModalEl.hidden = !next
      this.pauseModalEl.setAttribute('aria-hidden', String(!next))
    }
    this.updateNotice()
  }

  isPaused() {
    return this.paused
  }

  getLevel(): LevelId {
    return this.level
  }

  private stepHerder(dt: number, t: number) {
    const pos = this.herder.group.position
    const input = this.readInputVector()
    const worldIn = this.screenInputToWorld(input.x, input.y)
    if (Math.hypot(worldIn.x, worldIn.z) > 0.12) {
      this.lastInputWorldX = worldIn.x
      this.lastInputWorldZ = worldIn.z
    }

    const res = stepSkaterVelocity(this.skater, worldIn.x, worldIn.z, dt, DEFAULT_SKATER_PARAMS)
    this.updateVisualStick(dt, input.x, input.y, res.skidding)

    // Level 5/6 warm-gold starlight boost pad push on herder!
    const boost = sampleBoostPad(this.level, pos.x, pos.z)
    if (boost.active) {
      this.skater.vx += boost.fx * dt * 0.85
      this.skater.vz += boost.fz * dt * 0.85
      if (!this.herderOnBoost) {
        playBoostWhoosh()
        spawnIceSpray(this.scene, pos.x, pos.y, pos.z, -boost.fx, -boost.fz, 0.7, 4, 0xfff2b0)
      }
      this.herderOnBoost = true
    } else {
      this.herderOnBoost = false
    }

    const rawX = pos.x + this.skater.vx * dt
    const rawZ = pos.z + this.skater.vz * dt
    const bounded = bounceInArena(rawX, rawZ, this.skater.vx, this.skater.vz, ARENA_HERDER_LIMIT, 0.48)
    this.skater.vx = bounded.vx
    this.skater.vz = bounded.vz
    if (bounded.bounced && res.speed > 2.2) {
      playWallBoing()
      spawnIceSpray(this.scene, bounded.x, pos.y, bounded.z, bounded.nx, bounded.nz, 0.5, 3)
      this.cameraShake = Math.max(this.cameraShake, 0.08)
    }

    // Solid collision against snow bumpers (L2/6) & pine trees (L3)
    const obs = resolveCircleObstacles(this.level, bounded.x, bounded.z, this.skater.vx, this.skater.vz, 0.5)
    this.skater.vx = obs.vx
    this.skater.vz = obs.vz
    if (obs.hitKind === 'bumper') {
      kickBumper(this.islandRig, obs.bumperIndex)
      playBumperBoing()
      spawnImpact(this.scene, obs.x, obs.z, obs.nx, obs.nz, 0.9)
      this.cameraShake = Math.max(this.cameraShake, 0.12)
    }

    const next = moveHerder(obs.x, obs.z, this.level)
    pos.x = next.x
    pos.z = next.z
    pos.y = groundHeight(this.level, pos.x, pos.z)

    const e = this.eyeCam.activeCamera.matrixWorld.elements
    const rightX = e[0]
    const rightZ = e[2]
    const rlen = Math.hypot(rightX, rightZ) || 1
    const screenVelX = (this.skater.vx * rightX + this.skater.vz * rightZ) / rlen

    const speedRatio = Math.min(1, res.speed / DEFAULT_SKATER_PARAMS.maxSpeed)
    playHerder(this.herder, dt, {
      speedRatio,
      velX: this.skater.vx,
      velZ: this.skater.vz,
      screenVelX,
      skidIntensity: res.skidIntensity,
      dashing: res.dashing,
      time: t,
    })

    updateSkidSound(res.skidIntensity)
    if (res.skidIntensity > 0.12) {
      this.skidMarkTimer -= dt
      if (this.skidMarkTimer <= 0) {
        spawnTwinSkidMarks(this.scene, pos.x, pos.y, pos.z, res.skidDirX, res.skidDirZ, res.skidIntensity)
        this.skidMarkTimer = 0.045
      }
      this.skidSprayTimer -= dt
      if (this.skidSprayTimer <= 0) {
        spawnIceSpray(
          this.scene,
          pos.x,
          pos.y,
          pos.z,
          res.skidDirX,
          res.skidDirZ,
          res.skidIntensity,
          res.skidIntensity > 0.6 ? 4 : 2,
        )
        this.skidSprayTimer = 0.06
      }
    } else if (res.speed > 1.8) {
      if (Math.hypot(input.x, input.y) > 0.25 && !res.dashing) {
        playSkateStep(speedRatio)
      }
      this.skidMarkTimer -= dt
      if (this.skidMarkTimer <= 0) {
        const ang = Math.atan2(-this.skater.vz, this.skater.vx)
        spawnSkidMark(this.scene, pos.x, pos.y, pos.z, ang, 0.26, 0.055, false)
        this.skidMarkTimer = res.dashing ? 0.04 : 0.12
      }
    }

    const feverOn = this.feverTimer > 0
    const targetScale = feverOn ? FEVER_FEAR / SHEEP_FEAR : 1
    const curScale = this.herdRange.group.scale.x
    const nextScale = curScale + (targetScale - curScale) * Math.min(1, dt * 8)
    this.herdRange.group.scale.set(nextScale, 1, nextScale)
    this.herdRange.ringMat.color.setHex(feverOn ? 0xf6c234 : 0xfffcf2)
    this.herdRange.fillMat.color.setHex(feverOn ? 0xffdf7a : 0xffffff)

    const targetRing = feverOn ? 0.58 : res.skidding ? 0.42 : res.speed > 0.6 ? 0.28 : 0.14
    const targetFill = feverOn ? 0.14 : res.skidding ? 0.09 : res.speed > 0.6 ? 0.05 : 0.02
    this.herdRange.ringMat.opacity += (targetRing - this.herdRange.ringMat.opacity) * Math.min(1, dt * 7)
    this.herdRange.fillMat.opacity += (targetFill - this.herdRange.fillMat.opacity) * Math.min(1, dt * 7)
  }

  private collideHerderWithSheep(s: SheepState, hx: number, hz: number) {
    if (s.mode === 'penned' || s.bumpCooldown > 0) return
    const dashing = this.skater.dashTimer > 0
    const extraPush = dashing ? 5.6 : 3.0
    const hit = resolveElasticBump(
      hx,
      hz,
      this.skater.vx,
      this.skater.vz,
      s.group.position.x,
      s.group.position.z,
      s.velocity.x,
      s.velocity.y,
      TOUCH,
      2.6,
      1.0,
      0.95,
      extraPush,
    )
    if (!hit.collided) return

    const clamped = pushOutOfWater(
      this.level,
      clamp(hit.bPos.x, -7.0, 7.0),
      clamp(hit.bPos.z, -7.0, 7.0),
      0.26,
    )
    s.group.position.x = clamp(clamped.x, -7.0, 7.0)
    s.group.position.z = clamp(clamped.z, -7.0, 7.0)
    s.group.position.y = groundHeight(this.level, s.group.position.x, s.group.position.z)

    const launchSpd = Math.hypot(hit.bVel.x, hit.bVel.z)
    const maxLaunch = dashing ? 10.2 : 7.6
    const scale = launchSpd > maxLaunch ? maxLaunch / launchSpd : 1
    s.velocity.set(hit.bVel.x * scale, hit.bVel.z * scale)
    s.slideCarry = dashing ? 1.45 : 1.0
    s.mode = 'slide'
    s.sliding = true
    s.bumpCooldown = BUMP_COOLDOWN

    // Mark sheep as high-energy cue ball for Billiard Chain Strikes!
    if (dashing && !s.isTroublemaker) {
      s.strikeTimer = 1.75
      s.chainHits = 0
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.045)
    }

    // Celebrate deflecting a Troublemaker Black Sheep away from the South gate!
    if (s.isTroublemaker && s.group.position.z > 1.8 && performance.now() - this.lastBlockPop > 900) {
      this.lastBlockPop = performance.now()
      const sp = this.projectToScreen(s.group.position.x, s.group.position.y + 0.9, s.group.position.z)
      popAtScreen(sp.x, sp.y, '🛡️ 挡住捣蛋羊！', 'strike')
    }

    this.skater.vx = hit.aVel.x
    this.skater.vz = hit.aVel.z

    spawnImpact(this.scene, (s.group.position.x + hx) / 2, (s.group.position.z + hz) / 2, hit.nx, hit.nz, dashing ? 1.1 : 0.85)
    spawnIceSpray(this.scene, s.group.position.x, s.group.position.y, s.group.position.z, hit.nx, hit.nz, 0.85, dashing ? 6 : 4)
    playBump(hit.impactSpeed / 4.0, false)
    playSheepSlide()
    if (dashing || hit.impactSpeed > 3.0) {
      this.cameraShake = Math.max(this.cameraShake, dashing ? 0.17 : 0.09)
      buzz(dashing ? 22 : 12)
    }
  }

  private resolveSheepChainCollisions() {
    for (let i = 0; i < this.sheep.length; i++) {
      const a = this.sheep[i]
      if (a.mode === 'penned') continue
      for (let j = i + 1; j < this.sheep.length; j++) {
        const b = this.sheep[j]
        if (b.mode === 'penned') continue
        const hit = resolveElasticBump(
          a.group.position.x,
          a.group.position.z,
          a.velocity.x,
          a.velocity.y,
          b.group.position.x,
          b.group.position.z,
          b.velocity.x,
          b.velocity.y,
          SHEEP_PAIR_DIST,
          1.0,
          1.0,
          0.92,
          0,
        )
        if (!hit.collided) continue

        a.group.position.x = clamp(hit.aPos.x, -7.0, 7.0)
        a.group.position.z = clamp(hit.aPos.z, -7.0, 7.0)
        b.group.position.x = clamp(hit.bPos.x, -7.0, 7.0)
        b.group.position.z = clamp(hit.bPos.z, -7.0, 7.0)
        a.velocity.set(hit.aVel.x, hit.aVel.z)
        b.velocity.set(hit.bVel.x, hit.bVel.z)

        if (hit.impactSpeed > 1.35) {
          a.mode = 'slide'
          b.mode = 'slide'
          a.slideCarry = Math.max(a.slideCarry, 0.78)
          b.slideCarry = Math.max(b.slideCarry, 0.88)

          // Billiard Strike chain propagation!
          const strikeActive = (a.strikeTimer > 0 || b.strikeTimer > 0) && !a.isTroublemaker && !b.isTroublemaker
          if (strikeActive) {
            const target = a.strikeTimer > 0 ? b : a
            target.strikeTimer = 1.65
            target.chainHits = Math.max(1, target.chainHits + 1)
            a.strikeTimer = Math.max(a.strikeTimer, 1.35)
            b.strikeTimer = Math.max(b.strikeTimer, 1.35)
            playStrikeBonus()
            const mx = (a.group.position.x + b.group.position.x) / 2
            const mz = (a.group.position.z + b.group.position.z) / 2
            const sp = this.projectToScreen(mx, groundHeight(this.level, mx, mz) + 0.85, mz)
            popAtScreen(sp.x, sp.y, '🎱 连撞!', 'strike')
          } else {
            playBump(hit.impactSpeed / 3.8, true)
          }

          spawnImpact(
            this.scene,
            (a.group.position.x + b.group.position.x) / 2,
            (a.group.position.z + b.group.position.z) / 2,
            hit.nx,
            hit.nz,
            strikeActive ? 0.9 : 0.65,
          )
        }
      }
    }
  }

  private pulse(el: HTMLElement | null) {
    if (!el) return
    el.classList.remove('pop')
    void el.offsetWidth
    el.classList.add('pop')
  }

  resize() {
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    if (w === 0 || h === 0) return
    this.renderer.setSize(w, h, false)
    this.paperPass.resize(w, h)
    this.eyeCam.resize(w, h)
    const aspect = w / h
    const minHalfW = 9.4
    const minHalfH = aspect >= 1 ? 9.5 : 10.6
    const halfH = Math.max(minHalfH, minHalfW / Math.max(0.42, aspect))
    const halfW = halfH * aspect
    const zoom = this.camera.zoom
    this.camera.left = -halfW
    this.camera.right = halfW
    this.camera.top = halfH
    this.camera.bottom = -halfH
    this.camera.zoom = zoom
    this.camera.updateProjectionMatrix()
  }

  public isFreeRoam(): boolean {
    return this.freeRoam
  }

  public setFreeRoam(roam: boolean) {
    if (this.freeRoam === roam) return
    this.freeRoam = roam
    document.body.classList.toggle('is-roam-mode', roam)
    this.eyeCam.configureOrbitLimits(roam)
    if (roam) {
      this.over = false
      this.paused = false
      if (this.resultModalEl) {
        this.resultModalEl.hidden = true
        this.resultModalEl.setAttribute('aria-hidden', 'true')
      }
      if (this.noticeEl) {
        this.noticeEl.textContent = '自由逛岛中：拖拽可 360° 旋转，点「穿越漫游」贴近伙伴漫步小岛'
        this.noticeEl.classList.remove('is-hidden')
      }
    } else {
      this.eyeCam.setMode('iso', false, this.herder.group.position)
      this.eyeCam.resetHome(false)
      this.restart()
    }
    this.updateHud()
  }

  public getCameraMode(): CameraMode {
    return this.eyeCam.mode
  }

  public setCameraMode(mode: CameraMode) {
    this.eyeCam.setMode(mode, this.freeRoam, this.herder.group.position)
  }

  public getLookPreset(): LookPresetId {
    return this.paperPass.getPreset()
  }

  public setLookPreset(preset: LookPresetId) {
    this.paperPass.setPreset(preset)
    this.persistPrefs()
  }

  public getTimeOfDay(): TimeOfDay {
    return this.paperPass.getTimeOfDay()
  }

  public setTimeOfDay(tod: TimeOfDay) {
    this.paperPass.setTimeOfDay(tod)
  }

  public getSeason(): SeasonId {
    return this.season
  }

  public setSeason(season: SeasonId) {
    this.season = season
    this.paperPass.setSeason(season)
    setVillageSeason(this.village, season)
    setTreesSeason(this.trees, season)
    this.persistPrefs()
    this.showRoamToast(`已切换至 ${SEASON_PALETTES[season].label}季绘本色调`)
  }

  public getStandeeStyle(): StandeeStyle {
    return this.herder.standeeStyle
  }

  public toggleStandeeStyle(): StandeeStyle {
    const next: StandeeStyle = this.herder.standeeStyle === 'flat' ? 'outfit' : 'flat'
    setHerderStandeeStyle(this.herder, next)
    this.persistPrefs()
    return next
  }

  public getFlatOutfitLabel(): string {
    const entry = resolveFlatOutfitEntry(this.herder.petId, this.flatOutfitByPet[this.herder.petId])
    return entry.label
  }

  public cycleFlatOutfit(): string {
    const pet = this.herder.petId
    const list = getFlatOutfits(pet)
    const curId = this.flatOutfitByPet[pet] || 'base'
    const idx = Math.max(0, list.findIndex((o) => o.id === curId))
    const next = list[(idx + 1) % list.length]!
    this.flatOutfitByPet[pet] = next.id
    setHerderFlatOutfit(this.herder, next)
    triggerHerderHappy(this.herder, 0.9)
    this.persistPrefs()
    this.showRoamToast(`换上手绘穿搭：${next.label}`)
    return next.label
  }

  public getPetId(): PetId {
    return this.herder.petId
  }

  public togglePet(): PetId {
    const next: PetId = this.herder.petId === 'yutu' ? 'koi' : 'yutu'
    const urls = resolvePetStandeeUrls(next, next === this.hostCtx.petId ? this.hostCtx.equippedSetId : 'base')
    const flatEntry = resolveFlatOutfitEntry(next, this.flatOutfitByPet[next])
    switchHerderPet(this.herder, next, flatEntry, urls.outfitImageUrl, urls.fallbackImageUrl)
    if (this.petBadgeEl) {
      this.petBadgeEl.textContent = next === 'yutu' ? '玉兔' : '锦鲤'
    }
    return next
  }

  private showRoamToast(message: string, duration = 2.8) {
    if (!this.roamToastEl) return
    this.roamToastEl.textContent = message
    this.roamToastEl.hidden = false
    this.roamToastEl.classList.add('is-visible')
    this.toastTimer = duration
  }

  private updateLandmarkProximity() {
    if (!this.landmarkPromptEl) return
    if (!this.freeRoam || this.paused || this.over) {
      this.activeLandmark = null
      this.landmarkPromptEl.hidden = true
      return
    }
    const px = this.herder.group.position.x
    const pz = this.herder.group.position.z
    let closest: VillageLandmark | null = null
    let bestD = Infinity
    for (const lm of VILLAGE_LANDMARKS) {
      const d = Math.hypot(px - lm.x, pz - lm.z)
      if (d <= lm.radius && d < bestD) {
        bestD = d
        closest = lm
      }
    }
    this.activeLandmark = closest
    if (closest) {
      this.landmarkPromptEl.textContent = closest.actionLabel
      this.landmarkPromptEl.hidden = false
    } else {
      this.landmarkPromptEl.hidden = true
    }
  }

  public triggerActiveLandmark() {
    const lm = this.activeLandmark
    if (!lm) return
    unlockSound()
    triggerHerderHappy(this.herder, 1.4)
    const pos = this.herder.group.position
    const sp = this.projectToScreen(pos.x, pos.y + 1.5, pos.z)

    if (lm.id === 'cottage') {
      const otherPet = this.herder.petId === 'yutu' ? '锦鲤' : '玉兔'
      const lines =
        this.herder.petId === 'yutu'
          ? [
              `${otherPet}从阁楼小窗探出头：「茶壶刚烧热，逛完小岛回来喝一杯呀～」`,
              `${otherPet}挥挥鱼鳍：「今天风好轻，记得帮我拍张灯塔明信片！」`,
              `${otherPet}：「烟囱正冒着暖烟呢，把今天的好心情也收进来吧。」`,
            ]
          : [
              `${otherPet}竖起长耳朵：「小炉子烤了热乎乎的小饼干，回来分你一半！」`,
              `${otherPet}从窗边挥爪：「今天的云像刚洗过的羊毛，慢悠悠逛完再回家～」`,
              `${otherPet}：「刚整理完多宝格，在风车和码头捡到的小物都可以摆进去哦！」`,
            ]
      const msg = lines[Math.floor(Math.random() * lines.length)]!
      playBellPickup()
      spawnPenBurst(this.scene, pos.x, pos.y, pos.z, false)
      popAtScreen(sp.x, sp.y, '🏠 咚咚咚～', 'normal')
      this.showRoamToast(msg, 4.0)
      return
    }

    if (lm.id === 'windmill') {
      boostWindmill(this.village, 3.0)
      playBoostWhoosh()
      spawnPenBurst(this.scene, pos.x, pos.y, pos.z, true)
      popAtScreen(sp.x, sp.y, '🌀 呼呼——风车转起来啦！', 'combo')
      if (lm.keepsakeId) {
        const { alreadyOwned } = unlockMeadowKeepsake(lm.keepsakeId, lm.name)
        this.showRoamToast(
          alreadyOwned
            ? '🌀 风车迎风呼呼转动！多宝格里的「纸风车」也在跟着轻转呢'
            : '✨ 拾取「纸风车」！已自动送进室内多宝收藏格',
          3.6,
        )
      }
      return
    }

    if (lm.id === 'lighthouse') {
      this.takeScenicPostcard('红白灯塔 · 绘本明信片')
      return
    }

    if (lm.id === 'pier') {
      boostBoat(this.village, 2.6)
      playBellPickup()
      spawnPenBurst(this.scene, pos.x, pos.y, pos.z, false)
      popAtScreen(sp.x, sp.y, '⛵ 岸边漂来一只折纸船！', 'normal')
      if (lm.keepsakeId) {
        const { alreadyOwned } = unlockMeadowKeepsake(lm.keepsakeId, lm.name)
        this.showRoamToast(
          alreadyOwned
            ? '⛵ 小帆船在浪纹里轻晃～「折纸船」已经安稳摆在多宝格里啦'
            : '✨ 拾取「折纸船」！已自动送进室内多宝收藏格',
          3.6,
        )
      }
      return
    }

    if (lm.id === 'well') {
      playBellPickup()
      spawnPenBurst(this.scene, pos.x, pos.y, pos.z, true)
      popAtScreen(sp.x, sp.y, '🌸 井边飘落淡淡桂花香', 'gold')
      if (lm.keepsakeId) {
        const { alreadyOwned } = unlockMeadowKeepsake(lm.keepsakeId, lm.name)
        this.showRoamToast(
          alreadyOwned
            ? '🌸 微风拂过花亭，多宝格里的「桂花枝」透着温柔香气'
            : '✨ 拾取「桂花枝」！已自动送进室内多宝收藏格',
          3.6,
        )
      }
    }
  }

  public takeScenicPostcard(customTitle?: string) {
    unlockSound()
    triggerHerderHappy(this.herder, 1.35)
    // Ensure latest crisp frame is rendered right before snapshot capture
    orientHerderToCamera(this.herder, this.eyeCam.activeCamera)
    this.paperPass.render(this.scene, this.eyeCam.activeCamera, this.elapsedTime)

    let snapshotDataUrl = ''
    try {
      // Scale down neatly to 640px wide JPEG for instant storage & silky indoor wall display
      const src = this.canvas
      const out = document.createElement('canvas')
      const targetW = Math.min(640, src.width || 640)
      const targetH = Math.max(240, Math.round(targetW * ((src.height || 400) / Math.max(1, src.width || 640))))
      out.width = targetW
      out.height = targetH
      const ctx = out.getContext('2d')
      if (ctx) {
        ctx.drawImage(src, 0, 0, targetW, targetH)
        snapshotDataUrl = out.toDataURL('image/jpeg', 0.84)
      } else {
        snapshotDataUrl = src.toDataURL('image/jpeg', 0.82)
      }
    } catch {
      snapshotDataUrl = ''
    }

    // Subtle polaroid shutter flash
    if (this.photoFlashEl) {
      this.photoFlashEl.classList.remove('is-flash')
      void this.photoFlashEl.offsetWidth
      this.photoFlashEl.classList.add('is-flash')
    }

    const petName = this.herder.petId === 'yutu' ? '玉兔' : '锦鲤'
    const seasonLabel = SEASON_PALETTES[this.season].label
    const outfitLabel =
      this.herder.standeeStyle === 'flat' ? this.getFlatOutfitLabel() : '室内穿搭'
    const title = customTitle || `${seasonLabel} · 蛋宝宝浮岛绘本`
    const text = `${petName}穿着「${outfitLabel}」在浮岛村落散步时，给你寄回了一张新鲜出炉的手绘明信片。`

    sendMeadowPostcard({
      petId: this.herder.petId,
      setId: this.herder.petId === this.hostCtx.petId ? this.hostCtx.equippedSetId : 'base',
      title,
      text,
      snapshotDataUrl,
    })

    playStarRankUp(3)
    buzz([12, 24, 14])
    const pos = this.herder.group.position
    const sp = this.projectToScreen(pos.x, pos.y + 1.5, pos.z)
    popAtScreen(sp.x, sp.y, '📷 咔嚓！已寄回信箱', 'gold')
    this.showRoamToast('📮 手绘明信片已寄回室内信箱并挂上墙面相框！', 3.8)
  }

  restart() {
    stopScream()
    updateSkidSound(0)
    this.skater = createSkaterState()
    this.remaining = ROUND_SECONDS
    this.shownSecond = ROUND_SECONDS
    this.started = false
    this.paused = false
    this.over = false
    this.penOccupancy = [0]
    this.roundScore = 0
    this.displayedScore = 0
    this.currentStarTier = 0
    this.comboCount = 0
    this.comboTimer = 0
    this.cameraShake = 0
    this.hitstopTimer = 0
    this.feverTimer = 0
    this.rushTriggered = false
    this.meteorSpawned = false
    this.bellSpawnsLeft = [17, 9]
    this.herderOnBoost = false
    this.releaseStick()
    this.keys.clear()
    this.placeHerderHome()
    resetHerder(this.herder)
    hideBell(this.bell)
    this.herdRange.group.scale.set(1, 1, 1)
    this.herdRange.ringMat.color.setHex(0xfffcf2)
    this.herdRange.fillMat.color.setHex(0xffffff)
    this.timePill?.classList.remove('urgent', 'pop', 'is-rush')
    this.countPill?.classList.remove('pop')
    this.scorePill?.classList.remove('pop', 'is-fever')
    this.rebuildSheep()
    this.baaWait = 2.4
    clearImpacts()
    clearTrails()
    resetPens(this.pens, this.level)
    this.syncHudStarRank(false)
    if (this.resultModalEl) {
      this.resultModalEl.hidden = true
      this.resultModalEl.setAttribute('aria-hidden', 'true')
    }
    if (this.pauseModalEl) {
      this.pauseModalEl.hidden = true
      this.pauseModalEl.setAttribute('aria-hidden', 'true')
    }
    this.updateLevelPills()
    this.updateNotice()
    this.updateHud()
  }

  private goalSheepCount() {
    return this.sheep.filter((s) => !s.isTroublemaker).length
  }

  private pennedCount() {
    return this.sheep.filter((s) => !s.isTroublemaker && s.mode === 'penned').length
  }

  private finish() {
    this.over = true
    this.paused = false
    updateSkidSound(0)
    this.releaseStick()
    this.keys.clear()
    hideBell(this.bell)

    const n = this.pennedCount()
    const totalSheep = this.goalSheepCount()
    const maxPts = maxLevelScore(this.level)
    const tierStars = computeStarTier(this.level, this.roundScore)
    const prevBest = Number(this.bestStars[String(this.level)] || 0)
    if (tierStars > prevBest) {
      this.bestStars[String(this.level)] = tierStars
      saveBestStars(this.bestStars)
    }

    const cfg = levelConfig(this.level)
    // Scale level progress into cross-end-store reward (up to +12✦, daily 45✦ cap)
    const normalizedPenned = Math.round((this.roundScore / Math.max(1, maxPts)) * 11)
    const settled = settleMeadowRound({
      level: this.level,
      penned: Math.min(11, normalizedPenned),
      total: 11,
      reason: 'round',
    })
    this.hostCtx.starBalance = settled.starBalance
    this.paintHostMeta()

    if (this.resultTagEl) {
      this.resultTagEl.textContent = `第 ${this.level} 关 · ${cfg.name}`
    }
    if (this.scoreEl) {
      this.scoreEl.textContent = `进圈 ${n}/${totalSheep} · 得分 ${this.roundScore} ✦`
    }
    if (this.starsEl) {
      this.starsEl.textContent = `${'✦'.repeat(tierStars)}${'✧'.repeat(3 - tierStars)}`
    }
    if (this.rewardPillEl) {
      if (settled.starsAwarded > 0) {
        this.rewardPillEl.textContent = `到账 +${settled.starsAwarded} ✦（今日 ${settled.dailyEarned}/${settled.dailyCap}✦）`
      } else {
        this.rewardPillEl.textContent = `今日游艺已满额 · 改赠 +${settled.expAwarded || 5} EXP`
      }
    }
    if (this.replyEl) {
      this.replyEl.textContent = `${this.hostCtx.petName}：「${settled.petReply}」`
    }

    const hasNext = this.level < LEVEL_COUNT
    if (this.nextEl) this.nextEl.hidden = !hasNext
    if (this.againEl) {
      this.againEl.className = hasNext ? 'eb-btn eb-btn--secondary-soft' : 'eb-btn eb-btn--primary'
      this.againEl.textContent = hasNext ? '重玩本关' : '再来一局'
    }
    if (this.backEl) this.backEl.hidden = this.level === 1

    if (this.resultModalEl) {
      this.resultModalEl.hidden = false
      this.resultModalEl.setAttribute('aria-hidden', 'false')
    }
    this.updateLevelPills()
    this.updateNotice()
    this.updateHud()
  }

  private updateHud() {
    const sec = Math.max(0, Math.ceil(this.remaining - 1e-4))
    const m = Math.floor(sec / 60)
    const s = sec % 60
    const cfg = levelConfig(this.level)
    if (this.timeEl) this.timeEl.textContent = `${m}:${s.toString().padStart(2, '0')}`
    if (this.countEl) this.countEl.textContent = `${this.pennedCount()}/${this.goalSheepCount()}`
    if (this.liveScoreEl) this.liveScoreEl.textContent = `✦ ${this.displayedScore}`
    if (this.levelEl) {
      this.levelEl.textContent = this.rushTriggered
        ? `第${this.level}关 · 2× 冲刺`
        : `第${this.level}关 · ${cfg.name}`
    }
    const urgent = this.started && !this.over && !this.paused && sec <= 5 && sec >= 1
    this.timePill?.classList.toggle('urgent', urgent)
    this.scorePill?.classList.toggle('is-fever', this.feverTimer > 0)
    if (sec !== this.shownSecond) {
      if (urgent) {
        this.pulse(this.timePill)
        playTick()
      }
      this.shownSecond = sec
    }
  }

  gotoLevel(level: LevelId) {
    this.level = level
    this.mountTerrain()
    this.restart()
  }

  nextLevel() {
    const next = Math.min(LEVEL_COUNT, this.level + 1) as LevelId
    this.gotoLevel(next)
  }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05)
    const t = this.clock.elapsedTime

    stepFeltClouds(this.clouds, t)
    stepTrees(this.trees, t)
    stepIsland(this.islandRig, dt, t)
    stepBell(this.bell, dt)

    if (!this.paused) {
      if (this.comboTimer > 0) {
        this.comboTimer = Math.max(0, this.comboTimer - dt)
        if (this.comboTimer === 0) this.comboCount = 0
      }
      if (this.feverTimer > 0) {
        this.feverTimer = Math.max(0, this.feverTimer - dt)
      }

      // 45ms crisp arcade hitstop on dash-shoves
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt)
      } else if (!this.over) {
        if (this.started && !this.freeRoam) {
          this.remaining = Math.max(0, this.remaining - dt)
          stepBgm(dt, true, this.rushTriggered || this.remaining <= RUSH_SECONDS)

          // Spawn Golden Herder Bell power-up at 17s & 9s remaining
          if (this.bellSpawnsLeft.length > 0 && this.remaining <= this.bellSpawnsLeft[0]!) {
            this.bellSpawnsLeft.shift()
            if (!this.bell.active) {
              spawnBell(
                this.bell,
                this.level,
                this.herder.group.position.x,
                this.herder.group.position.z,
              )
            }
          }

          // Final 8s 2x Golden Rush!
          if (!this.rushTriggered && this.remaining <= RUSH_SECONDS) {
            this.triggerFinalRush()
          }
        }
        this.stepHerder(dt, t)

        const hx = this.herder.group.position.x
        const hz = this.herder.group.position.z
        this.herdRange.group.position.set(hx, groundHeight(this.level, hx, hz), hz)

        // Check Golden Herder Bell pickup -> 4.5s Golden Bell Fever!
        if (checkBellPickup(this.bell, hx, hz)) {
          this.feverTimer = FEVER_DURATION
          triggerHerderHappy(this.herder, 1.4)
          playBellPickup()
          buzz([18, 25, 18])
          const gy = groundHeight(this.level, hx, hz)
          spawnPenBurst(this.scene, hx, gy, hz, true)
          const sp = this.projectToScreen(hx, gy + 1.15, hz)
          popAtScreen(sp.x, sp.y, '🔔 铃铛 Fever！滑冲加倍', 'bell')
          this.pulse(this.scorePill)
        }

        this.baaWait -= dt
        const activeCount = this.sheep.filter((s) => !s.isTroublemaker && s.mode !== 'penned').length
        const wantIdle = activeCount > 0 && this.baaWait <= 0
        this.sheepTrailTimer -= dt
        const emitSheepTrail = this.sheepTrailTimer <= 0
        if (emitSheepTrail) this.sheepTrailTimer = 0.06
        const activeFear = this.feverTimer > 0 ? FEVER_FEAR : SHEEP_FEAR

        for (const s of this.sheep) {
          const event = stepSheep(
            s,
            dt,
            t,
            hx,
            hz,
            this.level,
            (penIdx) => {
              const cur = this.penOccupancy[penIdx] || 0
              this.penOccupancy[penIdx] = cur + 1
              return cur
            },
            activeFear,
            this.skater.vx,
            this.skater.vz,
          )

          // Crisp wide frost slide ribbon behind every belly-sliding sheep!
          if (s.sliding && emitSheepTrail) {
            const ang = Math.atan2(-s.velocity.y, s.velocity.x)
            spawnSkidMark(
              this.scene,
              s.group.position.x,
              groundHeight(this.level, s.group.position.x, s.group.position.z),
              s.group.position.z,
              ang,
              0.38,
              s.isGolden ? 0.2 : 0.17,
              false,
            )
          }

          if (event?.kind === 'slideStart') {
            if (this.started) playSheepSlide()
            spawnIceSpray(
              this.scene,
              event.x,
              groundHeight(this.level, event.x, event.z),
              event.z,
              -s.velocity.x,
              -s.velocity.y,
              0.48,
              2,
              event.isGolden ? 0xfff0b2 : 0xffffff,
            )
          } else if (event?.kind === 'juke') {
            if (this.started) playGoldenJuke()
            const gy = groundHeight(this.level, event.x, event.z)
            spawnIceSpray(this.scene, event.x, gy, event.z, -event.nx, -event.nz, 0.72, 4, 0xffe88c)
            const sp = this.projectToScreen(event.x, gy + 0.85, event.z)
            popAtScreen(sp.x, sp.y, '⚡ 闪避!', 'gold')
          } else if (event?.kind === 'wallBounce') {
            if (this.started) playWallBoing()
            spawnIceSpray(
              this.scene,
              event.x,
              groundHeight(this.level, event.x, event.z),
              event.z,
              event.nx,
              event.nz,
              0.42,
              2,
            )
          } else if (event?.kind === 'bumper') {
            kickBumper(this.islandRig, event.bumperIndex)
            if (this.started) playBumperBoing()
            spawnImpact(this.scene, event.x, event.z, event.nx, event.nz, 0.85)
          } else if (event?.kind === 'fence') {
            spawnImpact(this.scene, event.x, event.z, event.nx, event.nz, 0.7)
            if (this.started) playWallBoing()
          } else if (event?.kind === 'troublemakerPen') {
            this.roundScore = applyScorePenalty(this.roundScore, 2)
            this.displayedScore = Math.min(this.displayedScore, this.roundScore)
            this.comboCount = 0
            this.comboTimer = 0

            const gy = groundHeight(this.level, event.x, event.z)
            kickPenDanger(this.pens)
            playTroublemakerPenalty()
            spawnImpact(this.scene, event.x, event.z, 0, -1, 1.05)
            const screenPos = this.projectToScreen(event.x, gy + 0.95, event.z)
            popAtScreen(screenPos.x, screenPos.y, '-2 ✦ 捣蛋羊混进来了！', 'penalty')
            this.syncHudStarRank(false)
            if (this.liveScoreEl) this.liveScoreEl.textContent = `✦ ${this.displayedScore}`
            this.pulse(this.scorePill)
            this.cameraShake = Math.max(this.cameraShake, 0.22)
            buzz([30, 40, 30])
          } else if (event?.kind === 'penned') {
            triggerHerderHappy(this.herder, event.isGolden ? 1.45 : 0.95)
            const delta = computeGateScoreDelta(
              event.isGolden,
              this.rushTriggered,
              Boolean(event.hasChainBonus),
            )
            const pts = delta.total
            this.roundScore += pts
            this.comboCount++
            this.comboTimer = COMBO_WINDOW

            const gy = groundHeight(this.level, event.x, event.z)
            spawnImpact(this.scene, event.x, event.z, event.nx, event.nz, event.isGolden ? 1.15 : 0.9)
            spawnPenBurst(this.scene, event.x, gy, event.z, event.isGolden || this.rushTriggered)
            kickPen(this.pens, event.penIndex, event.isGolden || this.rushTriggered)

            // Instant on-gate popup (2x rush, billiard chain strike, golden crown, or combo)
            const screenPos = this.projectToScreen(event.x, gy + 0.9, event.z)
            if (delta.chainBonus > 0) {
              popAtScreen(screenPos.x, screenPos.y, `🎱 桌球连撞 +${pts} ✦！`, 'strike')
            } else if (event.isGolden) {
              popAtScreen(
                screenPos.x,
                screenPos.y,
                this.rushTriggered ? `+${pts} ✦ 👑 2×` : '+3 ✦ 👑',
                'gold',
              )
            } else if (this.rushTriggered) {
              popAtScreen(screenPos.x, screenPos.y, `+${pts} ✦ 2×`, 'rush')
            } else if (this.comboCount >= 2) {
              popAtScreen(screenPos.x, screenPos.y, `+${pts} ✦ ×${this.comboCount}`, 'combo')
            } else {
              popAtScreen(screenPos.x, screenPos.y, `+${pts} ✦`, 'normal')
            }

            const orbCount = Math.min(4, pts)
            flyStarsToHud(screenPos.x, screenPos.y, orbCount, event.isGolden || this.rushTriggered, () => {
              this.displayedScore = Math.min(this.roundScore, this.displayedScore + Math.ceil(pts / orbCount))
              if (this.liveScoreEl) this.liveScoreEl.textContent = `✦ ${this.displayedScore}`
              this.pulse(this.scorePill)
            })

            this.syncHudStarRank(true)
            this.pulse(this.countPill)

            // If player clears almost everyone during Final Rush, drop a Meteor Golden Sheep!
            const remainingGoal = this.goalSheepCount() - this.pennedCount()
            if (this.rushTriggered && remainingGoal === 0 && !this.meteorSpawned) {
              this.spawnMeteorGoldenSheep()
            }

            const last = this.pennedCount() === this.goalSheepCount()
            playPenned(this.comboCount, event.isGolden, last)
            this.cameraShake = Math.max(this.cameraShake, event.isGolden ? 0.2 : 0.11)
            buzz(last ? [16, 30, 28] : event.isGolden ? [16, 20, 24] : 16)
          }

          this.collideHerderWithSheep(s, hx, hz)
        }

        this.resolveSheepChainCollisions()

        if (wantIdle && this.started) {
          playBaa('idle')
          this.baaWait = 3.2 + Math.random() * 3.4
        }
        if (!this.freeRoam && this.started && (this.remaining <= 0 || this.pennedCount() === this.goalSheepCount())) {
          this.displayedScore = this.roundScore
          this.finish()
        } else {
          this.updateHud()
        }
      }
      stepPens(this.pens, dt, this.level)
      stepImpacts(dt)
      stepTrails(dt)
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt)
      if (this.toastTimer === 0 && this.roamToastEl) {
        this.roamToastEl.classList.remove('is-visible')
        this.roamToastEl.hidden = true
      }
    }
    this.updateLandmarkProximity()

    this.elapsedTime += dt
    const pal = TIME_PALETTES[this.paperPass.getTimeOfDay()]
    stepLittleCityVillage(this.village, dt, this.elapsedTime, pal.lampGlow)
    if (this.cameraShake > 0.002) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.1)
    } else {
      this.cameraShake = 0
    }

    const moving = Math.hypot(this.skater.vx, this.skater.vz) > 0.35
    this.eyeCam.update(
      dt,
      this.herder.group.position,
      this.herder.headingYaw,
      moving,
      this.cameraShake,
    )

    this.herdRange.group.visible = !this.over && !this.freeRoam
    orientHerderToCamera(this.herder, this.eyeCam.activeCamera)
    this.paperPass.render(this.scene, this.eyeCam.activeCamera, this.elapsedTime)
  }
}

function disposeGeometries(root: THREE.Object3D) {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    mesh.geometry?.dispose()
  })
}

function createFeltClouds(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'felt_clouds'
  const mat = felt(0xfffdf7, 0xf3ece0, 1, 0.025)
  const specs: { x: number; y: number; z: number; scale: number; phase: number }[] = [
    { x: -11.4, y: 1.6, z: -6.2, scale: 1.25, phase: 0.2 },
    { x: 10.6, y: 2.2, z: -7.2, scale: 1.18, phase: 1.6 },
    { x: -12.2, y: -1.8, z: 4.5, scale: 1.05, phase: 3.1 },
    { x: 11.2, y: -1.6, z: 3.6, scale: 1.08, phase: 4.4 },
  ]
  const puffs: [number, number, number, number][] = [
    [0, 0.15, 0, 0.82],
    [-0.75, 0.0, 0.12, 0.62],
    [0.78, -0.02, -0.08, 0.64],
    [0.24, 0.42, 0.16, 0.56],
    [-0.3, 0.36, -0.14, 0.5],
  ]
  for (const spec of specs) {
    const cloud = new THREE.Group()
    cloud.userData.baseX = spec.x
    cloud.userData.baseY = spec.y
    cloud.userData.phase = spec.phase
    for (const [px, py, pz, r] of puffs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat)
      m.position.set(px, py, pz)
      m.scale.set(1.08, 0.82, 0.96)
      cloud.add(m)
    }
    cloud.scale.setScalar(spec.scale)
    cloud.position.set(spec.x, spec.y, spec.z)
    root.add(cloud)
  }
  return root
}

function stepFeltClouds(root: THREE.Group, t: number) {
  for (const c of root.children) {
    const baseX = Number(c.userData.baseX || 0)
    const baseY = Number(c.userData.baseY || 0)
    const phase = Number(c.userData.phase || 0)
    c.position.x = baseX + Math.sin(t * 0.22 + phase) * 0.85
    c.position.y = baseY + Math.cos(t * 0.36 + phase) * 0.22
  }
}

function createHerdRange(radius: number) {
  const group = new THREE.Group()
  const fillMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.02,
    depthWrite: false,
  })
  const fill = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), fillMat)
  fill.rotation.x = -Math.PI / 2
  fill.position.y = 0.029
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfffcf2,
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(0.05, radius - 0.07), radius, 64),
    ringMat,
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.042
  group.add(fill, ring)
  return { group, fillMat, ringMat }
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}