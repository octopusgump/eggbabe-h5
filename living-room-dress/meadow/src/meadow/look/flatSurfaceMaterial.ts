import * as THREE from 'three'

const FLAT_VS = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const FLAT_FS = /* glsl */ `
  precision highp float;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  uniform vec3 uColor;
  uniform vec3 uEmissive;
  uniform float uEmissiveIntensity;
  uniform float uUnlit;
  uniform float uOpacity;
  uniform vec3 uLightDir;
  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 col = uColor;
    if (uUnlit < 0.5) {
      float ndl = dot(n, normalize(uLightDir));
      // Sokpop clean 2-step flat pastel bands (zero muddy gradients, zero glossy hotspots)
      float band = ndl > 0.14 ? 1.02 : (ndl > -0.35 ? 0.92 : 0.84);
      // Gentle top-face lift so horizontal planes read like crisp paper/blocks
      float topBoost = n.y > 0.68 ? 1.03 : 1.0;
      col = col * band * topBoost;
    }
    col += uEmissive * uEmissiveIntensity;
    gl_FragColor = vec4(col, uOpacity);
  }
`

export type FlatSurfaceOptions = {
  color: number | string
  inkId?: number
  unlit?: boolean
  emissive?: number | string
  emissiveIntensity?: number
  opacity?: number
  transparent?: boolean
  side?: THREE.Side
  depthWrite?: boolean
}

const SHARED_LIGHT_DIR = new THREE.Vector3(0.48, 0.85, 0.42).normalize()

/**
 * Sokpop × Little City flat-shaded matte 3D material.
 * Exposes `.color`, `.emissive`, and `.emissiveIntensity` properties so existing
 * interactive meadow animations (lantern pulses, bumper kicks, fever glow) work seamlessly.
 */
export class FlatSurfaceMaterial extends THREE.ShaderMaterial {
  private _color: THREE.Color
  private _emissive: THREE.Color
  private _emissiveIntensity: number
  public readonly inkId: number

  constructor(opts: FlatSurfaceOptions) {
    const col = new THREE.Color(opts.color)
    const emi = new THREE.Color(opts.emissive ?? 0x000000)
    const emiInt = opts.emissiveIntensity ?? 0
    const opacity = opts.opacity ?? 1
    const transparent = opts.transparent ?? opacity < 0.99

    super({
      vertexShader: FLAT_VS,
      fragmentShader: FLAT_FS,
      uniforms: {
        uColor: { value: col },
        uEmissive: { value: emi },
        uEmissiveIntensity: { value: emiInt },
        uUnlit: { value: opts.unlit ? 1.0 : 0.0 },
        uOpacity: { value: opacity },
        uLightDir: { value: SHARED_LIGHT_DIR },
      },
      transparent,
      depthWrite: opts.depthWrite ?? !transparent,
      side: opts.side ?? THREE.FrontSide,
    })

    this._color = col
    this._emissive = emi
    this._emissiveIntensity = emiInt
    this.inkId = opts.inkId ?? 0.5
    this.userData.isFlatSurface = true
    this.userData.inkId = this.inkId
  }

  get color(): THREE.Color {
    return this._color
  }

  set color(v: THREE.Color) {
    this._color.copy(v)
    this.uniforms.uColor.value = this._color
  }

  get emissive(): THREE.Color {
    return this._emissive
  }

  set emissive(v: THREE.Color) {
    this._emissive.copy(v)
    this.uniforms.uEmissive.value = this._emissive
  }

  get emissiveIntensity(): number {
    return this._emissiveIntensity
  }

  set emissiveIntensity(v: number) {
    this._emissiveIntensity = v
    this.uniforms.uEmissiveIntensity.value = v
  }
}

export function createFlatSurfaceMaterial(opts: FlatSurfaceOptions): FlatSurfaceMaterial {
  return new FlatSurfaceMaterial(opts)
}
