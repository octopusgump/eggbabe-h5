import './style.css'
import { playBaa, setSoundEnabled, soundEnabled, unlockSound } from './meadow/feedback'
import type { LevelId } from './meadow/levels'
import { SEASON_PALETTES, type LookPresetId, type SeasonId, type TimeOfDay } from './meadow/look/lookConfig'
import { MeadowApp } from './meadow/MeadowApp'
import {
  isEmbeddedMode,
  readHostContext,
  requestReturnRoom,
  syncSfxPreference,
} from './meadow/storeBridge'

if (isEmbeddedMode()) {
  document.body.classList.add('is-embedded')
}
try {
  if (new URLSearchParams(window.location.search).get('clean') === '1') {
    document.body.classList.add('is-clean-shot')
  }
} catch {
  /* ignore */
}

const hostCtx = readHostContext()
setSoundEnabled(hostCtx.sfxOn)

const canvas = document.getElementById('canvas') as HTMLCanvasElement | null
if (!canvas) throw new Error('#canvas missing')

const app = new MeadowApp(canvas)

document.getElementById('again')?.addEventListener('click', () => app.restart())
document.getElementById('next')?.addEventListener('click', () => app.nextLevel())
document.getElementById('back')?.addEventListener('click', () => app.gotoLevel(1))
document.getElementById('btn-return-room')?.addEventListener('click', () => requestReturnRoom())
document.getElementById('btn-pause-room')?.addEventListener('click', () => requestReturnRoom())
document.getElementById('btn-standalone-back')?.addEventListener('click', (e) => {
  e.preventDefault()
  requestReturnRoom()
})

const pauseBtn = document.getElementById('btn-pause')
pauseBtn?.addEventListener('click', () => {
  app.setPaused(!app.isPaused())
})
document.getElementById('btn-resume')?.addEventListener('click', () => app.setPaused(false))
document.getElementById('btn-pause-restart')?.addEventListener('click', () => app.restart())
document.getElementById('pause-backdrop')?.addEventListener('click', () => app.setPaused(false))

document.querySelectorAll<HTMLButtonElement>('[data-level-pick]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const lvl = Number(btn.dataset.levelPick)
    if (lvl >= 1 && lvl <= 6) {
      if (app.isFreeRoam()) {
        app.setFreeRoam(false)
        paintRoamDock()
      }
      app.gotoLevel(lvl as LevelId)
    }
  })
})

// ---- Outdoor 3D Roam / Camera / Look / Time / Season / Outfit / Postcard Dock ----
const btnRoam = document.getElementById('btn-toggle-roam')
const btnCam = document.getElementById('btn-toggle-cam')
const btnPet = document.getElementById('btn-toggle-pet')
const btnOutfit = document.getElementById('btn-cycle-outfit')
const btnSeason = document.getElementById('btn-cycle-season')
const btnLook = document.getElementById('btn-cycle-look')
const btnTime = document.getElementById('btn-cycle-time')
const btnStandee = document.getElementById('btn-toggle-standee')
const btnPostcard = document.getElementById('btn-take-postcard')
const btnLandmark = document.getElementById('landmark-prompt')

const LOOK_ORDER: LookPresetId[] = ['hybrid', 'littlecity', 'sokpop']
const LOOK_LABELS: Record<LookPresetId, string> = {
  hybrid: '✨ 淡线融合',
  littlecity: '✒️ 强墨线',
  sokpop: '🧊 纯平',
}

const TIME_ORDER: TimeOfDay[] = ['day', 'dusk', 'night']
const TIME_LABELS: Record<TimeOfDay, string> = {
  day: '☀️ 白天',
  dusk: '🌇 黄昏',
  night: '🌙 夜晚',
}

const SEASON_ORDER: SeasonId[] = ['spring', 'summer', 'autumn', 'winter']

function paintRoamDock() {
  if (btnRoam) {
    const roam = app.isFreeRoam()
    btnRoam.textContent = roam ? '🐑 回牧羊关' : '🗺️ 自由逛岛'
    btnRoam.classList.toggle('is-active', roam)
  }
  if (btnCam) {
    const fly = app.getCameraMode() === 'fly'
    btnCam.textContent = fly ? '🗺️ 360° 箱庭' : '🚀 穿越漫游'
    btnCam.classList.toggle('is-active', fly)
  }
  if (btnPet) {
    btnPet.textContent = app.getPetId() === 'yutu' ? '🐰 玉兔' : '🐟 锦鲤'
  }
  if (btnOutfit) {
    btnOutfit.textContent = `👗 ${app.getFlatOutfitLabel()}`
    btnOutfit.hidden = app.getStandeeStyle() !== 'flat'
  }
  if (btnSeason) {
    btnSeason.textContent = SEASON_PALETTES[app.getSeason()].label
  }
  if (btnLook) {
    btnLook.textContent = LOOK_LABELS[app.getLookPreset()]
  }
  if (btnTime) {
    btnTime.textContent = TIME_LABELS[app.getTimeOfDay()]
  }
  if (btnStandee) {
    btnStandee.textContent = app.getStandeeStyle() === 'flat' ? '🖼️ 手绘立牌' : '🧸 室内穿搭'
  }
  if (btnPostcard) {
    btnPostcard.hidden = !app.isFreeRoam()
  }
}

paintRoamDock()

btnRoam?.addEventListener('click', () => {
  unlockSound()
  app.setFreeRoam(!app.isFreeRoam())
  paintRoamDock()
})

btnCam?.addEventListener('click', () => {
  unlockSound()
  const next = app.getCameraMode() === 'fly' ? 'iso' : 'fly'
  app.setCameraMode(next)
  paintRoamDock()
})

btnPet?.addEventListener('click', () => {
  unlockSound()
  app.togglePet()
  paintRoamDock()
})

btnOutfit?.addEventListener('click', () => {
  unlockSound()
  app.cycleFlatOutfit()
  paintRoamDock()
})

btnSeason?.addEventListener('click', () => {
  const cur = app.getSeason()
  const next = SEASON_ORDER[(SEASON_ORDER.indexOf(cur) + 1) % SEASON_ORDER.length]!
  app.setSeason(next)
  paintRoamDock()
})

btnLook?.addEventListener('click', () => {
  const cur = app.getLookPreset()
  const next = LOOK_ORDER[(LOOK_ORDER.indexOf(cur) + 1) % LOOK_ORDER.length]!
  app.setLookPreset(next)
  paintRoamDock()
})

btnTime?.addEventListener('click', () => {
  const cur = app.getTimeOfDay()
  const next = TIME_ORDER[(TIME_ORDER.indexOf(cur) + 1) % TIME_ORDER.length]!
  app.setTimeOfDay(next)
  paintRoamDock()
})

btnStandee?.addEventListener('click', () => {
  unlockSound()
  app.toggleStandeeStyle()
  paintRoamDock()
})

btnPostcard?.addEventListener('click', () => {
  app.takeScenicPostcard()
})

btnLandmark?.addEventListener('click', () => {
  app.triggerActiveLandmark()
})

const soundBtn = document.getElementById('sound')
const iconSoundOn = document.getElementById('icon-sound-on')
const iconSoundOff = document.getElementById('icon-sound-off')

function paintSound() {
  if (!soundBtn) return
  const on = soundEnabled()
  soundBtn.setAttribute('aria-pressed', String(on))
  soundBtn.setAttribute('aria-label', on ? '关闭声音' : '打开声音')
  if (iconSoundOn) iconSoundOn.style.display = on ? 'block' : 'none'
  if (iconSoundOff) iconSoundOff.style.display = on ? 'none' : 'block'
}

paintSound()
soundBtn?.addEventListener('click', () => {
  unlockSound()
  const next = !soundEnabled()
  setSoundEnabled(next)
  syncSfxPreference(next)
  paintSound()
  if (next) playBaa('idle', true)
})

function frame() {
  app.tick()
  requestAnimationFrame(frame)
}
frame()