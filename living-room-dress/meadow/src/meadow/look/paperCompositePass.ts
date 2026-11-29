import * as THREE from 'three'
import {
  LOOK_PRESETS,
  SEASON_PALETTES,
  TIME_PALETTES,
  type LookParams,
  type LookPresetId,
  type SeasonId,
  type TimeOfDay,
} from './lookConfig'

const META_VS = /* glsl */ `
  varying vec3 vViewNormal;
  varying float vLinearDepth;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vLinearDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`

const META_FS = /* glsl */ `
  precision highp float;
  varying vec3 vViewNormal;
  varying float vLinearDepth;
  uniform float uInkId;
  uniform float uDepthScale;
  void main() {
    vec3 vn = normalize(vViewNormal);
    float d = clamp(vLinearDepth / uDepthScale, 0.04, 1.0);
    gl_FragColor = vec4(vn.x * 0.5 + 0.5, vn.y * 0.5 + 0.5, uInkId, d);
  }
`

const SPRITE_META_VS = /* glsl */ `
  varying vec2 vUv;
  varying float vLinearDepth;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vLinearDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`

const SPRITE_META_FS = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying float vLinearDepth;
  uniform sampler2D uMap;
  uniform float uDepthScale;
  void main() {
    vec4 s = texture2D(uMap, vUv);
    if (s.a < 0.42) discard;
    float d = clamp(vLinearDepth / uDepthScale, 0.04, 1.0);
    gl_FragColor = vec4(0.5, 0.5, 0.96, d);
  }
`

const COMP_VS = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const COMP_FS = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uColorTex;
  uniform sampler2D uMetaTex;
  uniform vec2 uRes;
  uniform float uDpr;
  uniform float uInkWidth;
  uniform float uWobble;
  uniform float uHatch;
  uniform float uPaper;
  uniform float uSlabShadow;
  uniform vec3 uPaperCol;
  uniform vec3 uInkCol;
  uniform vec3 uGrade;
  uniform float uTimeMode;
  uniform float uTime;
  uniform vec3 uViewLightDir;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec2 px = gl_FragCoord.xy / max(1.0, uDpr);

    // Subtle Little City organic pen wobble (skipped directly on crisp 2D sprite pixels)
    vec4 mRaw = texture2D(uMetaTex, vUv);
    bool isSpriteRaw = mRaw.b > 0.94;
    vec2 wob = isSpriteRaw ? vec2(0.0) : (vec2(noise(px * 0.065), noise(px * 0.065 + 31.7)) - 0.5) * (uWobble * 1.05);
    vec2 uvW = clamp(vUv + (wob * uDpr) / max(uRes, vec2(1.0)), vec2(0.001), vec2(0.999));

    vec4 surf = texture2D(uColorTex, uvW);
    vec4 mC = texture2D(uMetaTex, uvW);
    bool isBg = surf.a < 0.03 && mC.a < 0.02;
    bool isSprite = mC.b > 0.94;

    vec3 col;
    if (isBg) {
      // Bare sketchbook paper + gentle floating island drop shadow
      vec2 dSlab = (vUv - vec2(0.50, 0.48)) * vec2(1.0, 1.38);
      float sh = smoothstep(0.48, 0.16, length(dSlab)) * uSlabShadow;
      col = mix(uPaperCol, uInkCol, sh);

      // Gentle stars on bare night paper
      if (uTimeMode > 1.5) {
        vec2 sg = floor(px * 0.042);
        float r = hash(sg);
        if (r > 0.985) {
          float star = smoothstep(0.18, 0.03, length(fract(px * 0.042) - 0.5));
          float tw = 0.62 + 0.38 * sin(uTime * 2.1 + r * 75.0);
          col += vec3(0.96, 0.93, 0.78) * star * tw * 0.78;
        }
      }
    } else {
      vec3 baseRgb = surf.a < 0.99 ? mix(uPaperCol, surf.rgb, surf.a) : surf.rgb;
      // Preserve gentle readability on 2D hero standees even at night
      vec3 gradeUse = isSprite ? mix(vec3(1.0), uGrade, 0.58) : uGrade;
      col = baseRgb * gradeUse;

      // Subtle diagonal pencil hatching on shaded 3D faces (never over crisp 2D sprite!)
      if (!isSprite && uHatch > 0.01 && mC.a >= 0.02) {
        vec2 nxy = mC.rg * 2.0 - 1.0;
        float nz = sqrt(max(0.0, 1.0 - dot(nxy, nxy)));
        vec3 vn = normalize(vec3(nxy, nz));
        float ndl = dot(vn, normalize(uViewLightDir));
        float shade = smoothstep(0.18, -0.32, ndl);
        if (shade > 0.08) {
          float diag = (px.x + px.y * 0.85) + (noise(px * 0.08) - 0.5) * 2.0;
          float stroke = smoothstep(0.68, 0.94, sin(diag * 1.15));
          col = mix(col, uInkCol, shade * uHatch * 0.22 * stroke);
        }
      }
    }

    // Little City 3-channel screen-space ink outlines (3D world only; 2D standee keeps native edge)
    if (uInkWidth > 0.02 && !isSprite) {
      vec2 stepUv = (vec2(uInkWidth * 0.72) * uDpr) / max(uRes, vec2(1.0));
      vec4 mL = texture2D(uMetaTex, uvW + vec2(-stepUv.x, 0.0));
      vec4 mR = texture2D(uMetaTex, uvW + vec2( stepUv.x, 0.0));
      vec4 mU = texture2D(uMetaTex, uvW + vec2(0.0,  stepUv.y));
      vec4 mD = texture2D(uMetaTex, uvW + vec2(0.0, -stepUv.y));
      bool nearSprite = (mL.b > 0.94 || mR.b > 0.94 || mU.b > 0.94 || mD.b > 0.94);

      if (!nearSprite) {
        bool cEmpty = mC.a < 0.02;
        float bgEdge = (
          (mL.a < 0.02) != cEmpty ||
          (mR.a < 0.02) != cEmpty ||
          (mU.a < 0.02) != cEmpty ||
          (mD.a < 0.02) != cEmpty
        ) ? 1.0 : 0.0;

        float d2 = abs((mL.a + mR.a) - 2.0 * mC.a) + abs((mU.a + mD.a) - 2.0 * mC.a);
        float sil = max(bgEdge, smoothstep(0.008, 0.022, d2));

        float idJump = max(
          max(abs(mL.b - mC.b), abs(mR.b - mC.b)),
          max(abs(mU.b - mC.b), abs(mD.b - mC.b))
        );
        float seam = cEmpty ? 0.0 : smoothstep(0.014, 0.028, idJump);

        float nJump = length(mL.rg - mR.rg) + length(mU.rg - mD.rg);
        float crease = cEmpty ? 0.0 : smoothstep(0.32, 0.62, nJump) * 0.68;

        float penVar = 0.84 + 0.16 * noise(px * 0.14);
        float ink = clamp(max(sil, max(seam * 0.88, crease)), 0.0, 1.0) * penVar;
        ink *= smoothstep(0.0, 0.45, uInkWidth);
        col = mix(col, uInkCol, ink * 0.84);
      }
    }

    // Subtle sketchbook paper grain added last so it survives at any brightness
    if (uPaper > 0.01) {
      float g1 = hash(floor(px * 0.95)) - 0.5;
      float g2 = noise(px * 0.18) - 0.5;
      col += (g1 * 0.024 + g2 * 0.020) * uPaper;
    }

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`

const WORLD_LIGHT_DIR = new THREE.Vector3(0.48, 0.85, 0.42).normalize()

/**
 * Dual-target Little City × Sokpop screen-space ink + hatching + paper composite renderer.
 * Uses two standard WebGLRenderTargets (colorRT + metaRT) so it works reliably on both
 * WebGL2 and WebGL1 (iOS/WeChat WebViews) with crisp 2D plane standees and transparent decals.
 */
export class PaperCompositePass {
  private renderer: THREE.WebGLRenderer
  private colorRT: THREE.WebGLRenderTarget
  private metaRT: THREE.WebGLRenderTarget
  private metaMatCache = new Map<number, THREE.ShaderMaterial>()
  private spriteMetaMat: THREE.ShaderMaterial
  private compScene: THREE.Scene
  private compCamera: THREE.OrthographicCamera
  private compMat: THREE.ShaderMaterial
  private preset: LookPresetId = 'hybrid'
  private timeOfDay: TimeOfDay = 'day'
  private season: SeasonId = 'summer'
  private params: LookParams = { ...LOOK_PRESETS.hybrid }
  private savedMaterials: { mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[]; vis: boolean }[] = []
  private tmpNormalMatrix = new THREE.Matrix3()
  private tmpViewLight = new THREE.Vector3()
  private depthScale = 48

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number) {
    this.renderer = renderer
    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    }
    this.colorRT = new THREE.WebGLRenderTarget(Math.max(2, width), Math.max(2, height), rtOpts)
    this.metaRT = new THREE.WebGLRenderTarget(Math.max(2, width), Math.max(2, height), rtOpts)

    this.spriteMetaMat = new THREE.ShaderMaterial({
      vertexShader: SPRITE_META_VS,
      fragmentShader: SPRITE_META_FS,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: null },
        uDepthScale: { value: this.depthScale },
      },
    })

    this.compScene = new THREE.Scene()
    this.compCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const pal = TIME_PALETTES[this.timeOfDay]
    this.compMat = new THREE.ShaderMaterial({
      vertexShader: COMP_VS,
      fragmentShader: COMP_FS,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uColorTex: { value: this.colorRT.texture },
        uMetaTex: { value: this.metaRT.texture },
        uRes: { value: new THREE.Vector2(width, height) },
        uDpr: { value: renderer.getPixelRatio() },
        uInkWidth: { value: this.params.inkWidth },
        uWobble: { value: this.params.wobble },
        uHatch: { value: this.params.hatch },
        uPaper: { value: this.params.paper },
        uSlabShadow: { value: this.params.slabShadow },
        uPaperCol: { value: pal.paper.clone() },
        uInkCol: { value: pal.ink.clone() },
        uGrade: { value: pal.grade.clone() },
        uTimeMode: { value: pal.modeIndex },
        uTime: { value: 0 },
        uViewLightDir: { value: new THREE.Vector3(0.4, 0.7, 0.5) },
      },
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compMat)
    this.compScene.add(quad)
  }

  public setPreset(preset: LookPresetId) {
    this.preset = preset
    this.params = { ...LOOK_PRESETS[preset] }
    this.syncUniforms()
  }

  public getPreset(): LookPresetId {
    return this.preset
  }

  public setTimeOfDay(tod: TimeOfDay) {
    this.timeOfDay = tod
    this.syncUniforms()
  }

  public getTimeOfDay(): TimeOfDay {
    return this.timeOfDay
  }

  public setSeason(season: SeasonId) {
    this.season = season
    this.syncUniforms()
  }

  public getSeason(): SeasonId {
    return this.season
  }

  private syncUniforms() {
    const pal = TIME_PALETTES[this.timeOfDay]
    const sp = SEASON_PALETTES[this.season]
    const u = this.compMat.uniforms
    u.uInkWidth.value = this.params.inkWidth
    u.uWobble.value = this.params.wobble
    u.uHatch.value = this.params.hatch
    u.uPaper.value = this.params.paper
    u.uSlabShadow.value = this.params.slabShadow

    const targetPaper = this.preset === 'sokpop' ? pal.sokpopSky.clone() : pal.paper.clone()
    if (this.timeOfDay === 'day' && this.preset !== 'sokpop') {
      targetPaper.lerp(sp.paperTint, 0.85)
    }
    ;(u.uPaperCol.value as THREE.Color).copy(targetPaper)
    ;(u.uInkCol.value as THREE.Color).copy(pal.ink)

    const grade = pal.grade.clone()
    if (this.timeOfDay !== 'night') {
      grade.multiply(sp.gradeTint)
    }
    ;(u.uGrade.value as THREE.Vector3).copy(grade)
    u.uTimeMode.value = pal.modeIndex
  }

  public resize(cssW: number, cssH: number) {
    const dpr = this.renderer.getPixelRatio()
    const pw = Math.max(2, Math.floor(cssW * dpr))
    const ph = Math.max(2, Math.floor(cssH * dpr))
    this.colorRT.setSize(pw, ph)
    this.metaRT.setSize(pw, ph)
    this.compMat.uniforms.uRes.value.set(pw, ph)
    this.compMat.uniforms.uDpr.value = dpr
  }

  private getMetaMaterial(inkId: number): THREE.ShaderMaterial {
    const bucket = Math.max(1, Math.min(99, Math.round(inkId * 100)))
    let mat = this.metaMatCache.get(bucket)
    if (!mat) {
      mat = new THREE.ShaderMaterial({
        vertexShader: META_VS,
        fragmentShader: META_FS,
        uniforms: {
          uInkId: { value: bucket / 100 },
          uDepthScale: { value: this.depthScale },
        },
      })
      this.metaMatCache.set(bucket, mat)
    }
    return mat
  }

  public render(scene: THREE.Scene, camera: THREE.Camera, elapsedSeconds: number) {
    const renderer = this.renderer
    const prevTarget = renderer.getRenderTarget()

    // 1) Color pass
    renderer.setRenderTarget(this.colorRT)
    renderer.setClearColor(0x000000, 0)
    renderer.clear(true, true, false)
    renderer.render(scene, camera)

    // 2) Meta pass
    const needMeta = this.params.inkWidth > 0.02 || this.params.hatch > 0.01
    renderer.setRenderTarget(this.metaRT)
    renderer.setClearColor(0x808000, 0)
    renderer.clear(true, true, false)

    if (needMeta) {
      this.savedMaterials.length = 0
      scene.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return
        const mesh = obj as THREE.Mesh
        if (!mesh.visible) return
        const mat = mesh.material
        const isArray = Array.isArray(mat)
        const firstMat = isArray ? mat[0] : mat

        if (mesh.userData.isSprite2D || firstMat?.userData?.isSprite2D) {
          const basic = firstMat as THREE.MeshBasicMaterial
          this.savedMaterials.push({ mesh, mat, vis: mesh.visible })
          if (basic?.map) {
            this.spriteMetaMat.uniforms.uMap.value = basic.map
            mesh.material = this.spriteMetaMat
          } else {
            mesh.visible = false
          }
          return
        }

        const skipInk =
          mesh.userData.noInk === true ||
          (firstMat && firstMat.transparent && (firstMat.alphaTest ?? 0) <= 0.01)

        this.savedMaterials.push({ mesh, mat, vis: mesh.visible })
        if (skipInk) {
          mesh.visible = false
        } else {
          const inkId =
            typeof mesh.userData.inkId === 'number'
              ? mesh.userData.inkId
              : typeof firstMat?.userData?.inkId === 'number'
                ? firstMat.userData.inkId
                : 0.5
          mesh.material = this.getMetaMaterial(inkId)
        }
      })

      renderer.render(scene, camera)

      for (let i = 0; i < this.savedMaterials.length; i++) {
        const entry = this.savedMaterials[i]
        entry.mesh.material = entry.mat
        entry.mesh.visible = entry.vis
      }
      this.savedMaterials.length = 0
    }

    // 3) Fullscreen composite pass
    this.tmpNormalMatrix.getNormalMatrix(camera.matrixWorldInverse)
    this.tmpViewLight.copy(WORLD_LIGHT_DIR).applyMatrix3(this.tmpNormalMatrix).normalize()
    this.compMat.uniforms.uViewLightDir.value.copy(this.tmpViewLight)
    this.compMat.uniforms.uTime.value = elapsedSeconds

    renderer.setRenderTarget(prevTarget)
    renderer.render(this.compScene, this.compCamera)
  }

  public dispose() {
    this.colorRT.dispose()
    this.metaRT.dispose()
    this.spriteMetaMat.dispose()
    for (const m of this.metaMatCache.values()) m.dispose()
    this.metaMatCache.clear()
    this.compMat.dispose()
  }
}
