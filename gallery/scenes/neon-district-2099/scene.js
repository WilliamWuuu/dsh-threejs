import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  rng, makeAsphaltTextures, makePavementTexture, makeConcreteTexture, makeMetalTexture,
  makeWindowTextures, makeSignTexture, makeHoloTexture, makeBillboardTexture, makeVendingTexture,
  makeMenuTexture, makeNorenTexture, makeLanternTexture, makeAframeTexture, makeGlowTexture,
  makePosterTexture, makeHazardTexture, makeGrateTexture, makeStripeTexture,
  makeConvenienceTexture, makeArcadeTexture, makeLobbyTexture, makeWorkshopTexture,
  makeTrainWindowTexture
} from './city-art.js'

const PI = Math.PI
const V3 = (a, b, c) => new T.Vector3(a, b, c)

/* ------------------------------------------------------------------------- *
 *  NEON DISTRICT 2099
 *  A hand-built, fully procedural rain-night street for realtime WebGL.
 *  Coordinate convention: X = across street, Y = up, Z = along street.
 *  The ramen shop sits on the -X kerb, the hero camera on the +X side.
 * ------------------------------------------------------------------------- */
export async function buildScene({ THREE: _unused, scene, kit, plan }) {
  // `three` is imported above and shared with the host inspector; build with that
  // exact instance so textures, materials and raycasts all live in one realm.
  const _ = _unused
  scene.background = new T.Color('#040913')
  scene.fog = new T.FogExp2('#06101d', 0.0094)
  scene.environmentIntensity = 0.32
  const rand = rng(2099)

  const roots = {}
  for (const po of plan.objects) {
    const g = new T.Group()
    g.name = po.id
    g.userData.planId = po.id
    g.userData.tier = po.tier
    if (po.role) g.userData.role = po.role
    if (po.zone) g.userData.zone = po.zone
    if (po.label) g.userData.label = po.label
    scene.add(g)
    roots[po.id] = g
  }

  const anim = []
  const flickers = []
  const blinkers = []
  const interactives = []
  const norenMats = []
  const state = { open: true, weather: 'drizzle', quality: 'high', time: 0 }
  const api = {}

  // -------------------------------------------------------------------------
  //  Small construction helpers
  // -------------------------------------------------------------------------
  function box(parent, w, h, d, material, x = 0, y = 0, z = 0, opts = {}) {
    const geo = opts.radius ? new RoundedBoxGeometry(w, h, d, 2, opts.radius) : new T.BoxGeometry(w, h, d)
    const m = new T.Mesh(geo, material)
    m.position.set(x, y, z)
    if (opts.rx) m.rotation.x = opts.rx
    if (opts.ry) m.rotation.y = opts.ry
    if (opts.rz) m.rotation.z = opts.rz
    m.castShadow = opts.cast !== false
    m.receiveShadow = opts.receive !== false
    if (opts.renderOrder !== undefined) m.renderOrder = opts.renderOrder
    parent.add(m)
    return m
  }
  function cyl(parent, rTop, rBot, h, seg, material, x = 0, y = 0, z = 0, opts = {}) {
    const geo = new T.CylinderGeometry(rTop, rBot, h, seg, opts.hSegments || 1, opts.open || false, opts.thetaStart, opts.thetaLength)
    const m = new T.Mesh(geo, material)
    m.position.set(x, y, z)
    if (opts.rx) m.rotation.x = opts.rx
    if (opts.ry) m.rotation.y = opts.ry
    if (opts.rz) m.rotation.z = opts.rz
    m.castShadow = opts.cast !== false
    m.receiveShadow = opts.receive !== false
    parent.add(m)
    return m
  }
  function plane(parent, w, h, material, x = 0, y = 0, z = 0, opts = {}) {
    const geo = opts.geometry || new T.PlaneGeometry(w, h, opts.segX || 1, opts.segY || 1)
    const m = new T.Mesh(geo, material)
    m.position.set(x, y, z)
    if (opts.rx) m.rotation.x = opts.rx
    if (opts.ry) m.rotation.y = opts.ry
    if (opts.rz) m.rotation.z = opts.rz
    m.castShadow = opts.cast === true
    m.receiveShadow = opts.receive !== false
    m.renderOrder = opts.renderOrder ?? 0
    parent.add(m)
    return m
  }
  function tubeBetween(parent, a, b, r, material, seg = 7, opts = {}) {
    const av = new T.Vector3(...a), bv = new T.Vector3(...b)
    const dir = bv.clone().sub(av)
    const len = dir.length()
    const m = new T.Mesh(new T.CylinderGeometry(r, r, len, seg), material)
    m.position.copy(av).addScaledVector(dir, 0.5)
    m.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.normalize())
    m.castShadow = opts.cast === true
    m.receiveShadow = opts.receive !== false
    parent.add(m)
    return m
  }
  function cord(parent, pts, radius, material, seg = 28, radial = 5) {
    const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)))
    const m = new T.Mesh(new T.TubeGeometry(curve, seg, radius, radial, false), material)
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  function glowMat(color, intensity = 1.8, opts = {}) {
    const c = new T.Color(color).multiplyScalar(intensity * 0.8)
    return new T.MeshBasicMaterial({ color: c, toneMapped: true, fog: opts.fog ?? true, transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1, side: opts.side ?? T.FrontSide, depthWrite: opts.depthWrite ?? true, blending: opts.additive ? T.AdditiveBlending : T.NormalBlending })
  }
  function imageMat(tex, opts = {}) {
    const c = new T.Color(opts.tint || '#ffffff').multiplyScalar((opts.intensity ?? 1.35) * 0.72)
    return new T.MeshBasicMaterial({ map: tex, color: c, transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1, side: opts.side ?? T.DoubleSide, toneMapped: true, depthWrite: opts.depthWrite ?? true, fog: opts.fog ?? true, alphaTest: opts.alphaTest ?? 0, blending: opts.additive ? T.AdditiveBlending : T.NormalBlending })
  }
  function cloneRepeat(tex, x, y) {
    const t = tex.clone()
    t.repeat.set(x, y)
    t.needsUpdate = true
    return t
  }

  // -------------------------------------------------------------------------
  //  Textures & shared materials
  // -------------------------------------------------------------------------
  const asphalt = makeAsphaltTextures(T)
  const pavement = makePavementTexture(T)
  const texConcreteDark = makeConcreteTexture(T, { base: '#26323f', seed: 12, repeat: [2, 3], panel: 0 })
  const texConcreteRoof = makeConcreteTexture(T, { base: '#1c2630', seed: 19, repeat: [2, 2], streaks: false })
  const texConcreteWarm = makeConcreteTexture(T, { base: '#3a2e2a', seed: 26, repeat: [1, 2], streaks: true })
  const texMetalDark = makeMetalTexture(T, { base: '#243340', seed: 23, repeat: [2, 2], rust: 0.75 })
  const texMetalRust = makeMetalTexture(T, { base: '#39302b', seed: 41, repeat: [2, 2], rust: 1.2 })
  const texMetalLight = makeMetalTexture(T, { base: '#667785', seed: 37, repeat: [2, 2], rust: 0.5 })
  const texShutter = makeMetalTexture(T, { base: '#344753', seed: 47, repeat: [1, 2], rust: 0.9 })
  const texHazard = makeHazardTexture(T)
  const texGrate = makeGrateTexture(T)
  const texGrateWarm = makeGrateTexture(T, true)
  const texGlow = makeGlowTexture(T)
  const texStripe = makeStripeTexture(T)

  const M = {}
  M.asphalt = new T.MeshPhysicalMaterial({
    map: asphalt.map, roughnessMap: asphalt.roughnessMap, bumpMap: asphalt.bumpMap, bumpScale: 0.032,
    color: new T.Color().setRGB(0.56, 0.62, 0.75), roughness: 0.76, metalness: 0.08,
    clearcoat: 0.3, clearcoatRoughness: 0.34, envMapIntensity: 0.58, specularIntensity: 0.36
  })
  M.pavement = new T.MeshPhysicalMaterial({
    map: pavement.map, bumpMap: pavement.bumpMap, bumpScale: 0.025, color: new T.Color().setRGB(0.52, 0.58, 0.7),
    roughness: 0.54, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.25, envMapIntensity: 0.46
  })
  M.concrete = new T.MeshStandardMaterial({ map: texConcreteDark, color: '#93a1b0', roughness: 0.82, metalness: 0.08, envMapIntensity: 0.4 })
  M.concreteSide = new T.MeshStandardMaterial({ map: texConcreteDark, color: '#8796a6', roughness: 0.44, metalness: 0.15, envMapIntensity: 0.5 })
  M.concreteWarm = new T.MeshStandardMaterial({ map: texConcreteWarm, color: '#d6c6b8', roughness: 0.86, metalness: 0.04 })
  M.roof = new T.MeshStandardMaterial({ map: texConcreteRoof, color: '#7b8792', roughness: 0.6, metalness: 0.35, envMapIntensity: 0.5 })
  M.metal = new T.MeshStandardMaterial({ map: texMetalDark, color: '#a8bac8', roughness: 0.39, metalness: 0.82, envMapIntensity: 0.9 })
  M.metalDark = new T.MeshStandardMaterial({ map: texMetalDark, color: '#7f929f', roughness: 0.5, metalness: 0.75, envMapIntensity: 0.8 })
  M.metalRust = new T.MeshStandardMaterial({ map: texMetalRust, color: '#d8c5b7', roughness: 0.66, metalness: 0.55, envMapIntensity: 0.6 })
  M.metalLight = new T.MeshStandardMaterial({ map: texMetalLight, color: '#b0c0cb', roughness: 0.28, metalness: 0.9, envMapIntensity: 1.0 })
  M.shutter = new T.MeshStandardMaterial({ map: texShutter, color: '#91a0ab', roughness: 0.46, metalness: 0.72, envMapIntensity: 0.72 })
  M.rubber = new T.MeshStandardMaterial({ color: '#0b0f15', roughness: 0.86, metalness: 0.02 })
  M.blackPlastic = new T.MeshStandardMaterial({ color: '#141b23', roughness: 0.52, metalness: 0.15 })
  M.ceramic = new T.MeshPhysicalMaterial({ color: '#e7d5b6', roughness: 0.28, clearcoat: 0.55, clearcoatRoughness: 0.2 })
  M.ceramicDark = new T.MeshPhysicalMaterial({ color: '#231b19', roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.18 })
  M.brass = new T.MeshStandardMaterial({ color: '#b8874b', roughness: 0.32, metalness: 0.9, envMapIntensity: 1.2 })
  M.woodDark = kit.wood('#3c2519', { roughness: 0.58, seed: 12, repeat: [1, 1] })
  M.woodWarm = kit.wood('#875232', { roughness: 0.62, seed: 7, repeat: [1, 1] })
  M.woodPale = kit.wood('#bd8554', { roughness: 0.67, seed: 19, repeat: [1, 1] })
  M.woodOld = kit.wood('#5e4032', { roughness: 0.8, seed: 31, repeat: [1, 1] })
  M.glass = new T.MeshPhysicalMaterial({ color: '#8cc4de', roughness: 0.06, metalness: 0.08, transparent: true, opacity: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, side: T.DoubleSide, envMapIntensity: 1.4, depthWrite: false })
  M.glassDark = new T.MeshPhysicalMaterial({ color: '#16242e', roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.58, clearcoat: 1, clearcoatRoughness: 0.08, side: T.DoubleSide, envMapIntensity: 1.3, depthWrite: false })
  M.cloth = new T.MeshStandardMaterial({ color: '#c8a171', roughness: 0.94, side: T.DoubleSide })
  M.clothDark = new T.MeshStandardMaterial({ color: '#1b2632', roughness: 0.9, side: T.DoubleSide })
  M.paintGhost = new T.MeshStandardMaterial({ color: '#b7aa89', roughness: 0.46, metalness: 0.04, transparent: true, opacity: 0.56, depthWrite: false })
  M.paintCyan = glowMat('#7adff5', 1.6)
  M.paintPink = glowMat('#ff4d9f', 1.7)
  M.paintAmber = glowMat('#ffb65f', 2.0)
  M.paintRed = glowMat('#ff4c3d', 1.6)

  const paint = (w, h) => new T.MeshStandardMaterial({ color: '#b8ad90', roughness: 0.52, metalness: 0.02, transparent: true, opacity: 0.45 + 0.18 * rand(), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })

  // window/facade material factory
  const windowBaseCache = new Map()
  function facadeMaterial(style, seed, widthM, heightM) {
    const key = `${style}:${seed}`
    let base = windowBaseCache.get(key)
    if (!base) {
      base = makeWindowTextures(T, { seed, style, cols: 8, rows: 14 })
      windowBaseCache.set(key, base)
    }
    const rx = Math.max(0.45, widthM / (8 * 1.48))
    const ry = Math.max(0.45, heightM / (14 * 2.75))
    const map = cloneRepeat(base.map, rx, ry)
    const emissiveMap = cloneRepeat(base.emissiveMap, rx, ry)
    return new T.MeshStandardMaterial({
      map, emissiveMap, emissive: new T.Color('#ffffff'), emissiveIntensity: 1.02,
      color: '#9eafc2', roughness: 0.48, metalness: 0.26, envMapIntensity: 0.62
    })
  }
  function building(parent, { x, z, w, d, h, y0 = 0, style = 'office', seed = 1, cast = true, roofMat = M.roof, extra = 0.14, cap = true }) {
    const mx = facadeMaterial(style, seed, d, h)
    const mz = facadeMaterial(style, seed, w, h)
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), [mx, mx, roofMat, roofMat, mz, mz])
    m.position.set(x, y0 + h / 2, z)
    m.castShadow = cast
    m.receiveShadow = true
    parent.add(m)
    // parapet and a wet metal coping strip
    if (cap) {
      box(parent, w + extra * 2, 0.22, d + extra * 2, M.concrete, x, y0 + h + 0.11, z, { cast: false })
      box(parent, w + extra * 2 + 0.08, 0.08, d + extra * 2 + 0.08, M.metalDark, x, y0 + h + 0.26, z, { cast: false })
    }
    return m
  }

  // -------------------------------------------------------------------------
  //  Sky dome & synthetic wet-night environment
  // -------------------------------------------------------------------------
  const skyUniforms = { uTime: { value: 0 }, uZenith: { value: new T.Color('#02040b') }, uHorizon: { value: new T.Color('#091729') }, uGlow: { value: new T.Color('#342550') } }
  const skyMat = new T.ShaderMaterial({
    uniforms: skyUniforms, depthWrite: false, side: T.BackSide, fog: false,
    vertexShader: [
      'varying vec3 vDir;',
      'void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }'
    ].join('\n'),
    fragmentShader: [
      'uniform float uTime; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow; varying vec3 vDir;',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
      'float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x), f.y); }',
      'float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+vec2(17.3,9.1); a*=0.5; } return v; }',
      'void main(){ vec3 d=normalize(vDir); float h=max(d.y,0.0);',
      '  vec3 col=mix(uHorizon, uZenith, smoothstep(-0.03,0.72,h));',
      '  col+=uGlow*exp(-h*8.5)*0.32;',
      '  vec2 q=d.xz/(0.28+h)*1.7+vec2(uTime*0.0035,0.0);',
      '  float c=fbm(q*1.2+vec2(2.4,1.3));',
      '  float clouds=smoothstep(0.46,0.78,c)*smoothstep(-0.03,0.16,h);',
      '  vec3 cloudCol=mix(vec3(0.012,0.022,0.045), vec3(0.055,0.085,0.135), fbm(q*2.7+4.0))* (0.55+0.6*h);',
      '  col=mix(col, cloudCol, clouds*0.58);',
      '  vec3 md=normalize(vec3(-0.35,0.42,-0.84)); float halo=pow(max(dot(d,md),0.0),38.0);',
      '  col+=vec3(0.18,0.26,0.42)*halo*0.34;',
      '  col+=vec3(0.17,0.09,0.22)*exp(-h*22.0)*(0.35+0.3*noise(d.xz*9.0+2.0));',
      '  gl_FragColor=vec4(col,1.0); }'
    ].join('\n')
  })
  const sky = new T.Mesh(new T.SphereGeometry(260, 40, 24), skyMat)
  sky.frustumCulled = false
  sky.renderOrder = -100
  sky.userData.sky = true
  roots.sky_dome.add(sky)

  // -------------------------------------------------------------------------
  //  Street level: wet asphalt, pavements, marking, service covers
  // -------------------------------------------------------------------------
  const road = plane(roots.wet_road, 74, 112, M.asphalt, -2, 0, -10, { rx: -PI / 2, receive: true, renderOrder: -10 })
  road.userData.ground = true
  // road extends under the alley and T-junction
  const roadA = plane(roots.wet_road, 54, 26, M.asphalt, -1, -0.004, -35.7, { rx: -PI / 2, receive: true, renderOrder: -11 })

  function sidewalk(side, z0, z1, xIn = 3.5, xOut = 5.75) {
    const len = z1 - z0, cz = (z0 + z1) / 2
    const xa = Math.min(side * xIn, side * xOut), xb = Math.max(side * xIn, side * xOut)
    const cx = (xa + xb) / 2, w = xb - xa
    box(roots.wet_road, w, 0.13, len, M.concreteSide, cx, 0.052, cz, { cast: false })
    const topMat = M.pavement
    plane(roots.wet_road, w, len, topMat, cx, 0.121, cz, { rx: -PI / 2, receive: true })
    // pale granite kerb
    box(roots.wet_road, 0.17, 0.16, len, M.concreteSide, side * (xIn + 0.04), 0.07, cz, { cast: false })
    // dark gutter channel at the kerb
    box(roots.wet_road, 0.26, 0.015, len - 0.6, M.metalDark, side * (xIn - 0.14), 0.012, cz, { cast: false, receive: false })
  }
  sidewalk(-1, -29.5, 27.0, 3.5, 4.70)
  sidewalk(1, -29.5, 27.0, 3.5, 4.90)
  // far side of the T-junction
  sidewalk(-1, -35.2, -29.4, 3.5, 4.70)
  sidewalk(1, -35.2, -29.4, 3.5, 4.90)
  box(roots.wet_road, 27, 0.13, 2.8, M.concreteSide, 0.3, 0.052, -31.2, { cast: false })
  plane(roots.wet_road, 27, 2.8, M.pavement, 0.3, 0.121, -31.2, { rx: -PI / 2, receive: true })
  box(roots.wet_road, 27, 0.16, 0.17, M.concreteSide, 0.3, 0.07, -29.74, { cast: false })

  // Worn lane paint, slight bend to the street.
  for (let z = 19; z > -20.5; z -= 4.2) {
    const x = z < -8 ? 0.08 + (-8 - z) * 0.035 : 0.08
    const mat = paint(0.14, 1.9)
    plane(roots.wet_road, 0.13, 1.75 + Math.sin(z * 2.1) * 0.12, mat, x, 0.016, z, { rx: -PI / 2, rz: 0.022 * Math.sin(z), receive: true })
  }
  for (const [x, z] of [[-2.85, 6], [-2.85, -5], [-2.85, -14], [2.85, 6], [2.85, -5], [2.85, -12]]) {
    plane(roots.wet_road, 0.085, 7.3, paint(0.09, 7.3), x, 0.015, z, { rx: -PI / 2, receive: true })
  }
  // zebra crossing at the T-junction
  for (let i = 0; i < 9; i++) {
    const x = -2.75 + i * 0.68
    plane(roots.wet_road, 0.38 + 0.03 * Math.sin(i), 2.45, paint(0.38, 2.45), x, 0.017, -23.6, { rx: -PI / 2, rz: (i % 3 - 1) * 0.012, receive: true })
  }
  plane(roots.wet_road, 5.9, 0.24, paint(5.9, 0.24), 0, 0.017, -21.3, { rx: -PI / 2, receive: true })
  // worn directional arrow
  ;[[0.2, 11.0], [-0.25, -5.3]].forEach(([x, z], i) => {
    box(roots.wet_road, 0.13, 0.004, 1.45, M.paintGhost, x, 0.018, z, { cast: false, receive: false, rz: i ? 0.02 : -0.01 })
    const a = new T.Mesh(new T.ConeGeometry(0.35, 0.5, 3), M.paintGhost)
    a.rotation.set(-PI / 2, 0, -PI / 2); a.position.set(x - 0.17, 0.021, z - 0.9); roots.wet_road.add(a)
  })
  // manhole covers
  function manhole(x, z, r = 0.43, mat = M.metalDark) {
    cyl(roots.wet_road, r, r, 0.045, 28, mat, x, 0.014, z, { cast: false, receive: true })
    const rim = new T.Mesh(new T.TorusGeometry(r + 0.015, 0.035, 6, 28), M.metal)
    rim.rotation.x = PI / 2; rim.position.set(x, 0.035, z); rim.receiveShadow = true; roots.wet_road.add(rim)
    for (let i = 0; i < 4; i++) {
      const c = box(roots.wet_road, r * 1.45, 0.012, 0.035, M.metal, x, 0.046, z, { cast: false, receive: false })
      c.rotation.y = i * PI / 4
    }
  }
  manhole(0.75, 9.3, 0.45)
  manhole(-1.2, -7.2, 0.4)
  manhole(1.6, -16.6, 0.37, M.metalRust)
  // gutter drain grates (instanced geometry would only save a few draws here)
  function drain(x, z, w = 0.42, l = 0.8, warm = false) {
    const g = plane(roots.wet_road, w, l, new T.MeshStandardMaterial({ map: warm ? texGrateWarm : texGrate, roughness: 0.32, metalness: 0.85, color: '#b8cad8', emissive: warm ? '#ff6a2a' : '#000000', emissiveIntensity: warm ? 0.3 : 0 }), x, 0.028, z, { rx: -PI / 2, receive: true })
    box(roots.wet_road, w + 0.09, 0.035, l + 0.09, M.metalDark, x, 0.013, z, { cast: false, receive: true })
    return g
  }
  drain(-3.25, 11.5); drain(-3.25, 1.7); drain(-3.25, -10.8); drain(-3.25, -21.2)
  drain(3.25, 4.8); drain(3.25, -4.5); drain(3.25, -13.7, 0.42, 0.8, true); drain(3.25, -22.5)
  // kerbside rain run-off strips: thin reflective channels visually lead the eye to the T-junction
  const wetStripMat = new T.MeshPhysicalMaterial({ color: '#0a1828', roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4, depthWrite: false })
  plane(roots.wet_road, 0.22, 37, wetStripMat, -3.24, 0.009, -2.0, { rx: -PI / 2, receive: false, renderOrder: 2 })
  plane(roots.wet_road, 0.2, 34, wetStripMat, 3.24, 0.009, -2.8, { rx: -PI / 2, receive: false, renderOrder: 2 })

  // -------------------------------------------------------------------------
  //  Buildings — left row, right row, skyline
  // -------------------------------------------------------------------------
  // LEFT: 24h convenience store is the ground floor of the near block.
  building(roots.convenience_store, { x: -8.05, z: 8.7, w: 6.7, d: 11.4, h: 3.78, y0: 0.12, style: 'residential', seed: 11, roofMat: M.roof, cap: false })
  // give the ground floor a solid metal/plaster skin temporarily; storefront panels cover it
  box(roots.convenience_store, 5.6, 3.55, 10.9, M.concrete, -8.2, 1.95, 8.7, { cast: false })
  building(roots.left_row_upper, { x: -8.05, z: 8.7, w: 6.7, d: 11.4, h: 7.3, y0: 3.90, style: 'residential', seed: 11 })
  // ramen upper storeys
  building(roots.left_row_upper, { x: -7.3, z: -3.05, w: 5.6, d: 6.8, h: 5.45, y0: 3.86, style: 'residential', seed: 23 })
  // left old block behind the camera, visible when orbiting
  building(roots.left_row_upper, { x: -8.0, z: 19.1, w: 6.5, d: 8.6, h: 14.5, y0: 0.05, style: 'office', seed: 53 })
  building(roots.left_row_upper, { x: -8.3, z: -25.05, w: 6.4, d: 7.9, h: 16.3, y0: 0.05, style: 'megablock', seed: 43 })
  // repair shop
  building(roots.repair_shop, { x: -7.55, z: -13.1, w: 5.3, d: 7.2, h: 12.4, y0: 0.06, style: 'industrial', seed: 31 })

  // RIGHT row: arcade block, capsule hotel, low service annex under the track, corner block.
  building(roots.right_row, { x: 7.85, z: 10.0, w: 5.8, d: 11.6, h: 15.4, y0: 0.06, style: 'megablock', seed: 61 })
  building(roots.right_row, { x: 7.9, z: -4.8, w: 5.8, d: 12.2, h: 23.8, y0: 0.06, style: 'hotel', seed: 67 })
  building(roots.right_row, { x: 8.0, z: -13.9, w: 5.7, d: 5.0, h: 8.4, y0: 0.06, style: 'industrial', seed: 71, roofMat: M.metalDark })
  building(roots.right_row, { x: 8.2, z: -25.05, w: 5.9, d: 7.6, h: 17.2, y0: 0.06, style: 'megablock', seed: 73 })
  building(roots.right_row, { x: 8.05, z: 21.4, w: 6.0, d: 7.8, h: 13.2, y0: 0.06, style: 'residential', seed: 79 })

  // Secondary towers directly flanking / behind the street canyon.
  building(roots.skyline_towers, { x: -16.5, z: -8.0, w: 10.0, d: 13.0, h: 37, style: 'megablock', seed: 87, cast: false })
  building(roots.skyline_towers, { x: 16.2, z: -6.0, w: 10.0, d: 15.0, h: 42, style: 'hotel', seed: 89, cast: false })
  building(roots.skyline_towers, { x: -19.0, z: -28.5, w: 11.0, d: 11.0, h: 44, style: 'office', seed: 91, cast: false })
  building(roots.skyline_towers, { x: 19.5, z: -27.3, w: 11.0, d: 11.0, h: 50, style: 'megablock', seed: 93, cast: false })
  building(roots.skyline_towers, { x: -17.3, z: 7.5, w: 9.0, d: 12.0, h: 34, style: 'industrial', seed: 95, cast: false })
  building(roots.skyline_towers, { x: 16.0, z: 7.0, w: 9.0, d: 11.0, h: 32, style: 'office', seed: 97, cast: false })

  // Distant megatowers. Each gets a setback crown, vertical edge luminaires and an antenna.
  const towerSpecs = [
    { x: -12.5, z: -62, w: 12, d: 12, h: 72, style: 'megablock', seed: 101, light: '#68e8ff', spire: 11 },
    { x: 1.0, z: -80, w: 14, d: 12, h: 62, style: 'office', seed: 113, light: '#7fe6ff', spire: 10 },
    { x: 16.0, z: -58, w: 12.5, d: 12, h: 56, style: 'megablock', seed: 127, light: '#ff59ad', spire: 8 },
    { x: -29.0, z: -64, w: 13, d: 14, h: 66, style: 'industrial', seed: 131, light: '#ffb560', spire: 9 },
    { x: 27.0, z: -76, w: 15, d: 14, h: 84, style: 'office', seed: 137, light: '#7fe3ff', spire: 12 },
    { x: -8.0, z: -96, w: 16, d: 14, h: 92, style: 'megablock', seed: 149, light: '#ff64b8', spire: 12 },
    { x: 13.0, z: -98, w: 11, d: 11, h: 98, style: 'hotel', seed: 151, light: '#7fe8ff', spire: 9 },
    { x: -38.0, z: -86, w: 13, d: 12, h: 54, style: 'office', seed: 157, light: '#938aff', spire: 7 },
    { x: 38.0, z: -56, w: 14, d: 14, h: 72, style: 'hotel', seed: 163, light: '#ff6fb6', spire: 10 },
    { x: -29.0, z: -96, w: 12, d: 12, h: 86, style: 'residential', seed: 167, light: '#ffbb72', spire: 8 },
    { x: 5.0, z: -116, w: 15, d: 13, h: 112, style: 'office', seed: 173, light: '#6ce0ff', spire: 10 },
    { x: -52.0, z: -72, w: 14, d: 14, h: 61, style: 'megablock', seed: 179, light: '#ff5ca9', spire: 8 },
    { x: 52.0, z: -82, w: 15, d: 14, h: 78, style: 'office', seed: 181, light: '#72e6ff', spire: 9 }
  ]
  const beaconMats = []
  function addSpire(parent, x, z, y, height, lightColor) {
    cyl(parent, 0.1, 0.22, height, 6, M.metalDark, x, y + height / 2, z, { cast: false })
    for (let i = 1; i < 4; i++) {
      const yy = y + height * (i / 4)
      box(parent, 1.5 - i * 0.25, 0.07, 0.07, M.metalDark, x, yy, z, { cast: false })
    }
    const bm = glowMat('#ff4433', 5.0, { fog: false })
    const b = new T.Mesh(new T.SphereGeometry(0.24, 10, 8), bm)
    b.position.set(x, y + height + 0.15, z); parent.add(b)
    blinkers.push({ mat: bm, base: 5.0, period: 2.2 + (beaconMats.length % 4) * 0.37, phase: beaconMats.length * 1.31 })
    beaconMats.push(bm)
    // thin steady vertical luminaire along one front edge
    box(parent, 0.12, height * 0.66, 0.14, glowMat(lightColor, 2.3), x - 0.6, y + height * 0.34, z + 0.2, { cast: false })
  }
  for (const [i, s] of towerSpecs.entries()) {
    building(roots.skyline_towers, { x: s.x, z: s.z, w: s.w, d: s.d, h: s.h, style: s.style, seed: s.seed, cast: false })
    const topW = s.w * 0.72, topD = s.d * 0.72, topH = 10 + (i % 4) * 3
    building(roots.skyline_towers, { x: s.x, z: s.z, w: topW, d: topD, h: topH, y0: s.h, style: s.style, seed: s.seed + 7, cast: false, roofMat: M.metalDark })
    // led band at the setback shoulder
    box(roots.skyline_towers, topW + 0.12, 0.16, topD + 0.12, glowMat(s.light, 2.2), s.x, s.h + 0.45, s.z, { cast: false })
    // a few vertical fins on the face towards the street
    const faceZ = s.z + s.d / 2 + 0.07
    for (let k = -1; k <= 1; k += 2) {
      box(roots.skyline_towers, 0.22, s.h * 0.66, 0.26, M.metalDark, s.x + k * s.w * 0.34, s.h * 0.44, faceZ, { cast: false })
      box(roots.skyline_towers, 0.07, s.h * 0.52, 0.3, glowMat(s.light, 1.9), s.x + k * s.w * 0.34, s.h * 0.45, faceZ + 0.02, { cast: false })
    }
    addSpire(roots.skyline_towers, s.x, s.z, s.h + topH, s.spire, s.light)
  }

  // -------------------------------------------------------------------------
  //  RAMEN SHOP — exterior shell (details & interior follow below)
  // -------------------------------------------------------------------------
  const RX_FRONT = -4.6
  const RX_BACK = -10.1
  const RZ = -3.05
  const RHALF = 3.4
  const FLOOR = 0.12
  const ROOF = 3.86
  const ramen = roots.ramen_shop

  // raised timber/concrete plinth
  box(ramen, 5.28, 0.14, 6.9, M.concrete, -7.5, 0.05, RZ, { receive: true })
  // rear wall — warm aged plaster and dark cedar wainscot
  box(ramen, 0.18, 3.5, 6.8, M.concreteWarm, -10.0, 1.88, RZ)
  box(ramen, 5.36, 1.25, 0.16, M.concreteWarm, -7.35, 0.78, -6.38)
  box(ramen, 5.36, 1.25, 0.16, M.concreteWarm, -7.35, 0.78, 0.28)
  box(ramen, 5.36, 2.22, 0.15, M.woodDark, -7.35, 2.56, -6.39)
  box(ramen, 5.36, 2.22, 0.15, M.woodDark, -7.35, 2.56, 0.29)
  // floor asphalt continues inside but gets a dark non-slip wood look
  plane(ramen, 5.32, 6.6, M.woodOld, -7.35, 0.137, RZ, { rx: -PI / 2, receive: true })

  // front timber and aged steel frame
  const pillarZ = [-6.27, -2.28, -0.07]
  for (const pz of pillarZ) {
    box(ramen, 0.23, 3.45, 0.25, M.woodDark, RX_FRONT - 0.07, 1.86, pz)
    box(ramen, 0.31, 0.2, 0.33, M.metalRust, RX_FRONT - 0.07, 0.23, pz)
  }
  box(ramen, 0.26, 0.36, 6.58, M.woodDark, RX_FRONT - 0.06, 3.44, RZ)
  box(ramen, 0.12, 0.12, 6.4, M.metalRust, RX_FRONT + 0.075, 2.48, RZ)
  // counter front panel (aged metal) below the serving hatch, with cedar ledge
  box(ramen, 0.18, 0.92, 3.75, M.metalRust, RX_FRONT - 0.08, 0.6, -4.18)
  box(ramen, 0.2, 0.13, 3.85, M.woodDark, RX_FRONT + 0.03, 0.2, -4.18)
  box(ramen, 0.48, 0.095, 3.92, M.woodWarm, RX_FRONT + 0.06, 1.11, -4.18)
  box(ramen, 0.09, 0.42, 3.82, M.woodDark, RX_FRONT + 0.03, 0.82, -4.18)
  // vertical battens on the low steel panel
  for (let i = 0; i < 11; i++) box(ramen, 0.045, 0.7, 0.07, M.metalDark, RX_FRONT + 0.035, 0.61, -5.8 + i * 0.32, { cast: false })

  // roof, eaves and corrugated canopy
  box(ramen, 5.95, 0.18, 7.0, M.metalDark, -7.22, 3.76, RZ)
  box(ramen, 0.92, 0.07, 7.0, M.shutter, -4.24, 3.64, RZ, { rz: -0.16 })
  box(ramen, 0.08, 0.22, 7.0, M.metalRust, -3.81, 3.445, RZ)
  // rafters under the canopy (visible from close up)
  for (let i = 0; i < 8; i++) box(ramen, 0.82, 0.055, 0.07, M.woodDark, -4.25, 3.57, -6.35 + i * 0.95, { rz: -0.16, cast: false })
  // gutter + downpipe / rain chain
  box(ramen, 0.13, 0.14, 6.98, M.metalRust, -3.76, 3.33, RZ)
  cyl(ramen, 0.06, 0.06, 3.18, 8, M.metalRust, -3.77, 1.72, 0.14)
  cyl(ramen, 0.085, 0.085, 0.14, 8, M.metal, -3.77, 2.78, 0.14)
  cyl(ramen, 0.085, 0.085, 0.14, 8, M.metal, -3.77, 1.03, 0.14)

  // Noren curtain panels across the entrance bay (z from -2.18 to -0.25)
  const norenChars = ['麺', '拉', '鳴', '夜']
  const norenGroup = new T.Group()
  norenGroup.userData.noMerge = true
  norenGroup.position.set(RX_FRONT - 0.02, 2.64, -2.16)
  ramen.add(norenGroup)
  for (let i = 0; i < 4; i++) {
    const hinge = new T.Group()
    hinge.position.set(0, 0, i * 0.48 + 0.23)
    const tex = makeNorenTexture(T, norenChars[i], { seed: i })
    const mat = new T.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.08, side: T.DoubleSide, roughness: 0.93, emissive: '#ff6f2f', emissiveIntensity: 0.28, emissiveMap: tex, depthWrite: false })
    norenMats.push(mat)
    const p = plane(hinge, 0.455, 0.92, mat, 0, -0.46, 0, { ry: PI / 2, cast: true })
    p.geometry.translate(0, -0.0, 0)
    norenGroup.add(hinge)
    anim.push(t => { hinge.rotation.z = Math.sin(t * 0.62 + i * 0.9) * 0.022 + Math.sin(t * 1.37 + i) * 0.007 })
  }
  // curtain rod
  tubeBetween(ramen, [RX_FRONT - 0.02, 2.65, -2.26], [RX_FRONT - 0.02, 2.65, -0.05], 0.027, M.woodDark, 8)
  // sliding glass door bay, right side, open enough to see in
  plane(ramen, 1.92, 2.25, M.glass, RX_FRONT - 0.05, 1.34, -1.2, { ry: PI / 2, cast: false, receive: false, renderOrder: 3 })
  box(ramen, 0.055, 2.32, 0.055, M.metalDark, RX_FRONT - 0.05, 1.36, -0.2)
  box(ramen, 0.05, 0.06, 1.95, M.metalDark, RX_FRONT - 0.05, 2.49, -1.2)
  box(ramen, 0.05, 0.06, 1.95, M.metalDark, RX_FRONT - 0.05, 0.27, -1.2)

  // main illuminated fascia sign
  const mainSignGroup = new T.Group()
  roots.ramen_sign.add(mainSignGroup)
  const mainSignTex = makeSignTexture(T, {
    width: 1536, height: 300, lines: ['夜鳴拉麺'],
    sub: 'NIGHTINGALE RAMEN  ·  深夜営業 02:17  ·  醤油 / 味噌 / 塩',
    color: '#ffb55b', subColor: '#ffd59c', bg: '#2b120c', bg2: '#40180d', border: '#ffb257',
    font: 'jp', seal: '営', wear: 0.75, subSize: 30, fontSize: 190, lineGap: 0.86
  })
  const mainSignMat = imageMat(mainSignTex, { intensity: 1.0, transparent: false, side: T.FrontSide, fog: false })
  box(roots.ramen_sign, 0.15, 1.18, 5.7, M.metalDark, -4.57, 4.16, RZ)
  plane(roots.ramen_sign, 5.56, 1.08, mainSignMat, -4.485, 4.16, RZ, { ry: PI / 2, receive: false })
  // warm bulbs under the fascia
  for (let i = 0; i < 6; i++) {
    const b = new T.Mesh(new T.SphereGeometry(0.05, 10, 8), M.paintAmber)
    b.position.set(-4.32, 3.54, -5.55 + i * 1.0); roots.ramen_sign.add(b)
  }
  const mainSignHit = plane(roots.ramen_sign, 5.75, 1.5, new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), -4.42, 4.12, RZ, { ry: PI / 2, receive: false, cast: false })
  mainSignHit.userData.action = 'toggleRamen'
  mainSignHit.userData.cursor = 'pointer'
  mainSignHit.userData.label = '切换 夜鳴拉麺 营业灯光'
  interactives.push(mainSignHit)

  // projecting vertical sign (also clickable)
  const blade = new T.Group()
  blade.position.set(-4.02, 5.62, 0.64)
  roots.ramen_sign.add(blade)
  const bladeTex = makeSignTexture(T, { width: 256, height: 1024, lines: ['夜鳴'], sub: 'RAMEN', color: '#ffbd63', color2: '#ffdfab', subColor: '#ffe9c2', bg: '#2d0e0a', bg2: '#4b160e', border: '#ffc36e', vertical: true, font: 'jp', seal: null, wear: 0.7, subSize: 44 })
  const bladeMat = imageMat(bladeTex, { intensity: 1.25, fog: false })
  box(blade, 0.86, 3.1, 0.12, M.metalDark, 0, 0, 0)
  plane(blade, 0.8, 2.98, bladeMat, 0, 0, 0.067, { receive: false })
  plane(blade, 0.8, 2.98, bladeMat, 0, 0, -0.067, { ry: PI, receive: false })
  // mounting arms to the wall
  box(blade, 0.74, 0.05, 0.05, M.metalDark, -0.28, 1.12, 0, { cast: false })
  box(blade, 0.74, 0.05, 0.05, M.metalDark, -0.28, -1.12, 0, { cast: false })
  const bladeHit = plane(blade, 0.98, 3.2, new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }), 0, 0, 0.09, { receive: false })
  bladeHit.userData.action = 'toggleRamen'
  bladeHit.userData.cursor = 'pointer'
  interactives.push(bladeHit)

  // -------------------------------------------------------------------------
  //  Ramen interior — readable through the serving hatch
  // -------------------------------------------------------------------------
  const inside = roots.ramen_interior
  // warm back wall, menu slats and shelves
  plane(inside, 6.55, 3.32, M.concreteWarm, -9.9, 1.8, RZ, { ry: PI / 2, receive: true })
  const menuTex = makeMenuTexture(T)
  const menuMat = new T.MeshStandardMaterial({ map: menuTex, emissiveMap: menuTex, emissive: '#ffc789', emissiveIntensity: 0.44, roughness: 0.72, color: '#fff0dc' })
  plane(inside, 5.25, 1.28, menuMat, -9.775, 2.34, -3.2, { ry: PI / 2, receive: false })
  box(inside, 0.09, 1.4, 5.5, M.woodDark, -9.82, 2.34, -3.2, { cast: false })
  // back counter & kitchen pass
  box(inside, 0.78, 0.88, 6.2, M.metalLight, -9.2, 0.57, RZ)
  box(inside, 0.92, 0.08, 6.35, M.metal, -9.2, 1.05, RZ)
  // main cedar dining counter: guests sit street-side facing the kitchen
  box(inside, 0.72, 0.1, 5.55, M.woodPale, -7.25, 1.11, -3.05)
  box(inside, 0.46, 0.88, 5.35, M.woodWarm, -7.25, 0.61, -3.05)
  box(inside, 0.08, 0.75, 5.2, M.woodDark, -7.0, 0.62, -3.05)
  box(inside, 0.2, 0.05, 5.2, M.brass, -6.68, 0.34, -3.05)
  // wooden slats on the guest-facing counter apron
  for (let i = 0; i < 18; i++) box(inside, 0.035, 0.68, 0.065, M.woodPale, -6.99, 0.65, -5.55 + i * 0.29, { cast: false })
  // little raised condiment shelf at the street-side edge
  box(inside, 0.17, 0.05, 4.8, M.woodWarm, -6.47, 1.17, -3.0, { cast: false })

  // stools (four, each slightly rotated — small-lived-in micro angles)
  const stoolZ = [-5.15, -3.86, -2.57, -1.28]
  const stoolGroups = []
  for (let i = 0; i < stoolZ.length; i++) {
    const g = new T.Group()
    g.position.set(-6.28 + (i % 2 ? 0.035 : -0.02), 0.14, stoolZ[i])
    g.rotation.y = (i - 1.5) * 0.28 + 0.12
    inside.add(g); stoolGroups.push(g)
    cyl(g, 0.2, 0.2, 0.085, 20, i % 2 ? M.rubber : M.woodWarm, 0, 0.69, 0, { radius: 0.04 })
    cyl(g, 0.045, 0.05, 0.66, 10, M.metal, 0, 0.34, 0)
    cyl(g, 0.23, 0.26, 0.035, 20, M.metalDark, 0, 0.02, 0)
    const ring = new T.Mesh(new T.TorusGeometry(0.16, 0.018, 6, 20), M.brass)
    ring.rotation.x = PI / 2; ring.position.y = 0.23; g.add(ring)
    for (let k = 0; k < 3; k++) { const a = k * PI * 2 / 3; tubeBetween(g, [0, 0.03, 0], [Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2], 0.016, M.metalDark, 6) }
  }

  // bowls: lathe-profile, with noodles, broth, chashu, egg and scallion dots
  const bowlShape = [[0.06, 0], [0.115, 0.012], [0.145, 0.045], [0.158, 0.085], [0.168, 0.09], [0.158, 0.1], [0.14, 0.085], [0.115, 0.045], [0.06, 0.025]]
  function bowlGeometry(scale = 1) {
    return new T.LatheGeometry(bowlShape.map(([x, y]) => new T.Vector2(x * scale, y * scale)), 24)
  }
  const bowlGeo = bowlGeometry()
  function ramenBowl(parent, x, y, z, rot = 0, opts = {}) {
    const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = rot; parent.add(g)
    const mat = opts.dark ? M.ceramicDark : M.ceramic
    const bowl = new T.Mesh(bowlGeo, mat); bowl.castShadow = true; bowl.receiveShadow = true; g.add(bowl)
    const lip = new T.Mesh(new T.TorusGeometry(0.166, 0.006, 6, 24), mat); lip.rotation.x = PI / 2; lip.position.y = 0.093; g.add(lip)
    const broth = new T.Mesh(new T.CircleGeometry(0.146, 24), new T.MeshPhysicalMaterial({ color: '#b2682c', roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.12, emissive: '#5d2508', emissiveIntensity: 0.15 }))
    broth.rotation.x = -PI / 2; broth.position.y = 0.073; g.add(broth)
    if (opts.filled !== false) {
      // noodle coils
      const noodleMat = new T.MeshStandardMaterial({ color: '#e8bb67', roughness: 0.42, emissive: '#8a4a12', emissiveIntensity: 0.1 })
      for (let i = 0; i < 5; i++) {
        const tor = new T.Mesh(new T.TorusGeometry(0.075 - i * 0.006, 0.006, 5, 18, 4.4), noodleMat)
        tor.rotation.x = PI / 2; tor.rotation.z = i * 0.75; tor.position.set(0.018 * Math.sin(i * 2), 0.083 + i * 0.0015, 0.014 * Math.cos(i * 1.6)); g.add(tor)
      }
      // chashu slices
      const meat = new T.MeshStandardMaterial({ color: '#b77150', roughness: 0.5 })
      const fat = new T.MeshStandardMaterial({ color: '#e7c5a2', roughness: 0.42 })
      for (let i = 0; i < 2; i++) {
        const c = cyl(g, 0.047, 0.05, 0.013, 16, meat, -0.07 + i * 0.05, 0.09 + i * 0.004, 0.035 - i * 0.06, { rx: 0.16, rz: 0.25 }); c.castShadow = false
        const ring = new T.Mesh(new T.TorusGeometry(0.032, 0.007, 5, 12), fat); ring.rotation.x = PI / 2 + 0.16; ring.position.set(-0.07 + i * 0.05, 0.099 + i * 0.004, 0.035 - i * 0.06); g.add(ring)
      }
      // soft egg half
      const egg = new T.Mesh(new T.SphereGeometry(0.039, 14, 10), new T.MeshStandardMaterial({ color: '#f5e4bc', roughness: 0.35 }))
      egg.scale.set(1.0, 0.7, 1.35); egg.position.set(0.075, 0.092, -0.035); g.add(egg)
      const yolk = new T.Mesh(new T.CircleGeometry(0.02, 14), new T.MeshStandardMaterial({ color: '#f1a431', roughness: 0.45 }))
      yolk.rotation.x = -PI / 2; yolk.position.set(0.075, 0.121, -0.035); g.add(yolk)
      // nori
      const nori = box(g, 0.085, 0.01, 0.115, new T.MeshStandardMaterial({ color: '#0d1a18', roughness: 0.55, side: T.DoubleSide }), 0.075, 0.135, 0.07, { rx: 0.3, rz: -0.2, cast: false })
      nori.rotation.y = -0.5
      // scallions
      const scallionMat = new T.MeshStandardMaterial({ color: '#5f9c3f', roughness: 0.6 })
      for (let i = 0; i < 8; i++) { const a = i * 2.3, rr = 0.035 + (i % 3) * 0.028; cyl(g, 0.006, 0.006, 0.006, 6, scallionMat, Math.cos(a) * rr, 0.087, Math.sin(a) * rr, { cast: false }) }
    }
    return g
  }
  // bowls on the dining counter, on the pass, and one in a cook's hand position
  ramenBowl(inside, -7.15, 1.175, -4.58, 0.4)
  ramenBowl(inside, -7.16, 1.175, -3.05, -0.6, { dark: true })
  ramenBowl(inside, -7.15, 1.175, -1.55, 1.2)
  ramenBowl(inside, -8.55, 1.11, -4.78, 0.3)
  ramenBowl(inside, -8.55, 1.11, -3.58, -0.2)
  ramenBowl(inside, -8.55, 1.11, -2.24, 0.7, { dark: true })
  // stacked empty bowls for service
  for (let i = 0; i < 5; i++) { const b = new T.Mesh(bowlGeo, M.ceramic); b.position.set(-9.48, 1.1 + i * 0.034, -5.92); b.castShadow = i === 4; inside.add(b) }
  for (let i = 0; i < 3; i++) { const b = new T.Mesh(bowlGeo, M.ceramicDark); b.position.set(-9.48, 1.1 + i * 0.034, -0.42); b.castShadow = i === 2; inside.add(b) }

  // chopstick holders, chopsticks, condiment bottles and cups
  const chopstickMat = new T.MeshStandardMaterial({ color: '#c29b63', roughness: 0.55 })
  function chopstickHolder(x, z, y = 1.175) {
    const g = new T.Group(); g.position.set(x, y, z); inside.add(g)
    cyl(g, 0.05, 0.054, 0.14, 14, M.woodDark, 0, 0.07, 0)
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05
      const s = cyl(g, 0.006, 0.008, 0.27, 5, chopstickMat, Math.cos(a) * 0.023, 0.18, Math.sin(a) * 0.023, { rz: (i % 3 - 1) * 0.12, rx: (i % 2 ? 1 : -1) * 0.08 })
      s.castShadow = false
    }
    return g
  }
  chopstickHolder(-6.62, -4.9); chopstickHolder(-6.62, -2.82); chopstickHolder(-6.62, -1.15)
  function condimentBottle(x, z, color, label, y = 1.175) {
    const g = new T.Group(); g.position.set(x, y, z); inside.add(g)
    const bodyMat = new T.MeshPhysicalMaterial({ color, roughness: 0.18, clearcoat: 0.75, clearcoatRoughness: 0.12, transparent: label === 'clear', opacity: label === 'clear' ? 0.58 : 1 })
    cyl(g, 0.032, 0.035, 0.13, 14, bodyMat, 0, 0.065, 0)
    cyl(g, 0.015, 0.028, 0.055, 12, bodyMat, 0, 0.155, 0)
    cyl(g, 0.021, 0.018, 0.028, 12, label === 'clear' ? M.metal : M.paintRed, 0, 0.195, 0)
    // paper label band
    const band = cyl(g, 0.036, 0.036, 0.055, 14, new T.MeshStandardMaterial({ color: label === 'dark' ? '#e8d5a7' : '#f0dfbe', roughness: 0.82 }), 0, 0.075, 0, { open: true })
    return g
  }
  condimentBottle(-6.77, -4.15, '#5d1710', 'red'); condimentBottle(-6.79, -3.52, '#18130e', 'dark'); condimentBottle(-6.76, -2.37, '#b8d2d4', 'clear'); condimentBottle(-6.78, -1.78, '#b78b35', 'gold')
  // water glasses
  for (let i = 0; i < 3; i++) cyl(inside, 0.036, 0.029, 0.105, 12, M.glass, -6.57, 1.23, -4.32 + i * 0.9, { cast: false })

  // kitchen: stainless hood, stove, stock pots, utensils, tile backsplash
  const hoodMat = M.metalLight
  // backsplash tile panel
  const tileTex = makeConcreteTexture(T, { base: '#667779', seed: 61, repeat: [4, 2], streaks: false, panel: 10 })
  const tileMat = new T.MeshStandardMaterial({ map: tileTex, color: '#d4d7ce', roughness: 0.32, metalness: 0.18, envMapIntensity: 0.9 })
  box(inside, 0.06, 1.2, 5.9, tileMat, -9.7, 1.78, -3.3, { cast: false })
  // extraction hood: main body + sloped front lip
  box(inside, 1.05, 0.48, 4.75, M.metal, -9.02, 2.92, -3.42)
  const hoodLip = box(inside, 0.68, 0.07, 4.92, M.metalLight, -8.4, 2.7, -3.42, { rz: -0.26 })
  box(inside, 0.1, 0.14, 4.4, glowMat('#ffb766', 1.25), -8.37, 2.6, -3.42, { cast: false })
  // filters under the hood (slats)
  for (let i = 0; i < 8; i++) box(inside, 0.035, 0.045, 4.32, M.metalDark, -8.85 + i * 0.08, 2.66, -3.42, { cast: false })
  // stove range and pots
  box(inside, 0.82, 0.68, 4.5, M.metalDark, -9.02, 0.49, -3.42)
  for (let i = 0; i < 3; i++) {
    const z = -5.05 + i * 1.45
    cyl(inside, 0.31, 0.31, 0.06, 22, M.metal, -8.92, 0.86, z)
    const br = new T.Mesh(new T.TorusGeometry(0.24, 0.025, 6, 22), M.rubber); br.rotation.x = PI / 2; br.position.set(-8.92, 0.9, z); inside.add(br)
  }
  function stockPot(x, y, z, r, h, lid = true, color = '#c7d2d8') {
    const g = new T.Group(); g.position.set(x, y, z); inside.add(g)
    const potMat = new T.MeshStandardMaterial({ color, roughness: 0.24, metalness: 0.92, envMapIntensity: 1.25 })
    cyl(g, r, r * 0.93, h, 24, potMat, 0, h / 2, 0)
    const rim = new T.Mesh(new T.TorusGeometry(r, 0.018, 6, 24), potMat); rim.rotation.x = PI / 2; rim.position.y = h; g.add(rim)
    for (const s of [-1, 1]) { const hd = box(g, 0.12, 0.035, 0.06, M.metalDark, s * (r + 0.06), h * 0.72, 0, { cast: false }) }
    if (lid) {
      cyl(g, r * 0.93, r, 0.035, 24, potMat, 0, h + 0.025, 0)
      const knob = new T.Mesh(new T.SphereGeometry(0.04, 10, 8), M.rubber); knob.position.y = h + 0.085; g.add(knob)
      const hd = new T.Mesh(new T.TorusGeometry(0.105, 0.014, 5, 16, PI), M.metalDark); hd.rotation.x = PI / 2; hd.position.y = h + 0.055; g.add(hd)
    } else {
      const soup = new T.Mesh(new T.CircleGeometry(r * 0.9, 22), new T.MeshPhysicalMaterial({ color: '#9f662e', roughness: 0.16, clearcoat: 0.8, clearcoatRoughness: 0.12 }))
      soup.rotation.x = -PI / 2; soup.position.y = h - 0.035; g.add(soup)
    }
    g.userData.potTop = y + h
    return g
  }
  stockPot(-8.92, 0.88, -5.05, 0.27, 0.37, false, '#bfcbd2')
  stockPot(-8.92, 0.88, -3.6, 0.3, 0.32, true, '#aebcc5')
  stockPot(-8.92, 0.88, -2.12, 0.25, 0.3, false, '#d1dadf')
  // little countertop gas/induction control boxes and pot handles
  for (let i = 0; i < 3; i++) { box(inside, 0.04, 0.09, 0.34, M.blackPlastic, -8.58, 0.76, -5.05 + i * 1.45); for (let k = 0; k < 3; k++) { const kn = cyl(inside, 0.023, 0.023, 0.03, 12, M.metalLight, -8.55, 0.76, -5.17 + k * 0.11 + i * 1.45, { rz: PI / 2 }); kn.castShadow = false } }
  // hanging utensils rail
  cyl(inside, 0.02, 0.02, 4.0, 8, M.metalDark, -8.12, 2.36, -3.45, { rx: PI / 2 })
  const utensilMat = M.metal
  for (let i = 0; i < 7; i++) {
    const z = -5.15 + i * 0.55
    tubeBetween(inside, [-8.12, 2.34, z], [-8.12, 2.12, z + 0.02], 0.012, utensilMat, 6)
    if (i % 3 === 0) { const ladle = cyl(inside, 0.065, 0.055, 0.035, 14, utensilMat, -8.12, 2.09, z, { open: true }); ladle.castShadow = false }
    else { const pan = box(inside, 0.02, 0.17, 0.17, utensilMat, -8.12, 2.0, z + 0.02, { rz: 0.05 }); pan.castShadow = false }
  }
  // shelf along back wall with sauce bottles and stacked crockery
  box(inside, 0.3, 0.05, 5.35, M.woodDark, -9.62, 1.53, -3.4)
  for (let i = 0; i < 12; i++) {
    const c = ['#6d2219', '#d2b168', '#1f3131', '#9b5234'][i % 4]
    cyl(inside, 0.035, 0.045, 0.17 + (i % 3) * 0.035, 10, new T.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.15 }), -9.59, 1.65 + (i % 3) * 0.017, -5.78 + i * 0.43, { cast: false })
    cyl(inside, 0.02, 0.025, 0.05, 8, M.metalLight, -9.59, 1.77 + (i % 3) * 0.02, -5.78 + i * 0.43, { cast: false })
  }

  // four warm pendant lamps over the counter
  const pendantMats = []
  const pendantBulbs = []
  for (let i = 0; i < 4; i++) {
    const z = -5.25 + i * 1.45
    const y0 = 3.36, drop = 0.62 + (i % 2) * 0.08
    tubeBetween(inside, [-7.38, y0, z], [-7.38, y0 - drop, z], 0.012, M.rubber, 6)
    const shadeMat = new T.MeshStandardMaterial({ color: i % 2 ? '#22312e' : '#3e2416', roughness: 0.32, metalness: 0.55, side: T.DoubleSide })
    const shade = new T.Mesh(new T.ConeGeometry(0.25, 0.2, 24, 1, true), shadeMat)
    shade.position.set(-7.38, y0 - drop - 0.02, z); shade.castShadow = false; inside.add(shade)
    const bMat = glowMat('#ffc078', 3.3, { fog: false })
    pendantMats.push(bMat)
    const b = new T.Mesh(new T.SphereGeometry(0.052, 14, 10), bMat); b.position.set(-7.38, y0 - drop - 0.15, z); inside.add(b)
    pendantBulbs.push(b)
    const ring = new T.Mesh(new T.TorusGeometry(0.25, 0.013, 5, 24), M.brass); ring.rotation.x = PI / 2; ring.position.set(-7.38, y0 - drop - 0.12, z); inside.add(ring)
  }

  // bowl count on menu hanger near the entrance and other small interior props
  const poster1 = plane(inside, 0.44, 0.6, new T.MeshStandardMaterial({ map: makePosterTexture(T, 1), roughness: 0.85 }), -9.79, 2.12, -0.34, { ry: PI / 2, receive: false })
  const poster2 = plane(inside, 0.42, 0.58, new T.MeshStandardMaterial({ map: makePosterTexture(T, 4), roughness: 0.85 }), -6.22, 2.13, -6.285, { receive: false })

  // -------------------------------------------------------------------------
  //  Elevated maglev viaduct & waiting train (static blockout in V1)
  // -------------------------------------------------------------------------
  const TRACK_Z = -18.8
  const TRACK_Y = 10.2
  const track = roots.maglev_track
  box(track, 70, 0.62, 3.9, M.metalDark, -1, TRACK_Y, TRACK_Z, { radius: 0.08 })
  // guideway beams and rails
  for (const s of [-1, 1]) {
    box(track, 70, 0.25, 0.25, M.metal, -1, TRACK_Y + 0.43, TRACK_Z + s * 0.91, { cast: false })
    box(track, 70, 0.12, 0.08, M.paintCyan, -1, TRACK_Y - 0.06, TRACK_Z + s * 1.96, { cast: false })
    box(track, 70, 0.1, 0.12, M.metalRust, -1, TRACK_Y - 0.27, TRACK_Z + s * 1.52, { cast: false })
  }
  // cross ribs
  for (let x = -34; x <= 32; x += 4) {
    box(track, 0.28, 0.42, 4.02, M.metalRust, x, TRACK_Y - 0.45, TRACK_Z, { cast: false })
    box(track, 0.06, 0.3, 1.1, M.metal, x, TRACK_Y - 0.76, TRACK_Z, { cast: false })
  }
  // under-deck pipes and cable trays
  tubeBetween(track, [-36, TRACK_Y - 0.83, TRACK_Z + 0.72], [34, TRACK_Y - 0.83, TRACK_Z + 0.72], 0.085, M.metalRust, 8)
  tubeBetween(track, [-36, TRACK_Y - 0.82, TRACK_Z + 0.48], [34, TRACK_Y - 0.82, TRACK_Z + 0.48], 0.055, M.metal, 8)
  box(track, 70, 0.14, 0.24, M.metalDark, -1, TRACK_Y - 0.62, TRACK_Z - 0.98, { cast: false })
  // maintenance walkway & railings
  for (const s of [-1, 1]) {
    box(track, 70, 0.06, 0.5, M.metal, -1, TRACK_Y + 0.33, TRACK_Z + s * 1.55, { cast: false })
    for (let x = -34; x <= 32; x += 2.8) {
      tubeBetween(track, [x, TRACK_Y + 0.35, TRACK_Z + s * 1.78], [x, TRACK_Y + 1.15, TRACK_Z + s * 1.78], 0.023, M.metalRust, 5, { cast: false })
      tubeBetween(track, [x, TRACK_Y + 1.13, TRACK_Z + s * 1.78], [x + 2.8, TRACK_Y + 1.13, TRACK_Z + s * 1.78], 0.023, M.metalRust, 5, { cast: false })
      tubeBetween(track, [x, TRACK_Y + 0.73, TRACK_Z + s * 1.78], [x + 2.8, TRACK_Y + 0.73, TRACK_Z + s * 1.78], 0.014, M.metalRust, 5, { cast: false })
    }
  }
  // piers: hourglass waist, wide bearing cap, hazard band, cyan service strip
  const pierXs = [-28, -16, -4.7, 4.7, 16, 28]
  for (const px of pierXs) {
    const capY = TRACK_Y - 0.62
    box(track, 1.7, 0.5, 3.7, M.concrete, px, capY + 0.25, TRACK_Z)
    const pierFoot = Math.abs(px) < 6 ? 0.121 : 0.02
    box(track, 1.08, 8.31, 1.35, M.concrete, px, 5.425, TRACK_Z)
    box(track, 0.26, 7.82, 1.06, M.metalDark, px + 0.54, 5.43, TRACK_Z, { cast: false })
    box(track, 1.24, 1.15, 1.5, M.metalDark, px, pierFoot + 0.575, TRACK_Z)
    // hazard bands at the base, upper neck and repairs
    box(track, 1.27, 0.28, 1.53, new T.MeshStandardMaterial({ map: texHazard, roughness: 0.5, metalness: 0.1 }), px, pierFoot + 1.03, TRACK_Z, { cast: false })
    box(track, 0.55, 0.08, 0.84, M.paintCyan, px + 0.1, 5.2, TRACK_Z + 0.69, { cast: false })
    // drainage stains & anchor bolts
    for (let k = 0; k < 4; k++) cyl(track, 0.07, 0.07, 0.08, 8, M.metalRust, px - 0.6 + k * 0.4, capY + 0.54, TRACK_Z + (k % 2 ? 1.25 : -1.25), { cast: false })
    // angled knee braces
    tubeBetween(track, [px, 8.55, TRACK_Z + 0.7], [px + 2.15, capY + 0.05, TRACK_Z + 0.6], 0.045, M.metalRust, 6)
    tubeBetween(track, [px, 8.55, TRACK_Z - 0.7], [px - 2.15, capY + 0.05, TRACK_Z - 0.6], 0.045, M.metalRust, 6)
  }
  // track signal: click target summons a train
  const signal = new T.Group()
  signal.position.set(4.35, 0.12, -16.3)
  track.add(signal)
  cyl(signal, 0.085, 0.11, 8.9, 10, M.metalDark, 0, 4.45, 0)
  cyl(signal, 0.17, 0.22, 0.18, 10, M.metal, 0, 0.09, 0)
  // horizontal mast arm reaching over the road toward the track
  box(signal, 2.45, 0.1, 0.11, M.metalDark, -1.2, 8.45, 0)
  tubeBetween(signal, [0.1, 8.05, 0], [-1.25, 8.42, 0], 0.04, M.metalRust, 6)
  // three-lens signal head, facing the hero camera
  box(signal, 0.36, 1.12, 0.3, M.blackPlastic, -2.05, 8.12, 0.05, { radius: 0.045 })
  const signalLenses = []
  const lensColors = ['#ff493b', '#ffc15c', '#66f4ff']
  for (let i = 0; i < 3; i++) {
    const lm = glowMat(lensColors[i], i === 2 ? 3.2 : 0.16, { fog: false })
    signalLenses.push(lm)
    const lens = cyl(signal, 0.09, 0.09, 0.045, 18, lm, -2.05, 8.47 - i * 0.34, 0.225, { rx: PI / 2, cast: false })
    const hood = new T.Mesh(new T.CylinderGeometry(0.12, 0.12, 0.15, 16, 1, true, 0, PI), M.blackPlastic)
    hood.rotation.x = PI / 2; hood.position.set(-2.05, 8.51 - i * 0.34, 0.29); signal.add(hood)
  }
  // small placard with track code
  const sigPlateTex = makeSignTexture(T, { width: 512, height: 128, lines: ['MAGLEV  /  L-09'], color: '#bcefff', bg: '#07131f', border: null, font: 'display', fontSize: 56, wear: 0.4, sideMarks: false })
  plane(signal, 1.9, 0.42, imageMat(sigPlateTex, { intensity: 1.2, fog: false }), -1.15, 8.86, 0.08, { receive: false })
  const signalHit = box(signal, 0.72, 1.5, 0.65, new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), -2.05, 8.1, 0.2)
  signalHit.userData.action = 'callTrain'
  signalHit.userData.cursor = 'pointer'
  signalHit.userData.label = '点击信号灯召唤磁悬浮列车'
  interactives.push(signalHit)
  signalHit.name = 'signal_call_train_hit'

  // Three-car maglev express. Local +X is the streamlined nose; the whole
  // consist is driven along the guideway in the animation pass.
  const train = roots.maglev_train
  train.position.set(-19, 12.65, TRACK_Z)
  const trainBodyMat = new T.MeshStandardMaterial({ map: texMetalLight, color: '#8ba4b4', metalness: 0.92, roughness: 0.22, envMapIntensity: 1.35 })
  const trainAccentMat = new T.MeshStandardMaterial({ color: '#163b53', roughness: 0.32, metalness: 0.72, envMapIntensity: 0.95 })
  const trainWinTex = makeTrainWindowTexture(T)
  trainWinTex.repeat.set(2, 1)
  trainWinTex.needsUpdate = true
  const trainWinMat = new T.MeshStandardMaterial({ map: trainWinTex, emissiveMap: trainWinTex, emissive: '#e8f8ff', emissiveIntensity: 1.14, color: '#d1e9f6', metalness: 0.42, roughness: 0.24, envMapIntensity: 1.15 })
  const trainGlassMat = new T.MeshPhysicalMaterial({ color: '#09151f', roughness: 0.04, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.8 })
  const bogieMat = new T.MeshStandardMaterial({ color: '#0f1922', roughness: 0.42, metalness: 0.62, envMapIntensity: 0.7 })
  for (const [ci, cx] of [-8.5, 0, 8.5].entries()) {
    const carG = new T.Group(); carG.position.x = cx; carG.name = `maglev_car_${ci + 1}`; train.add(carG)
    // pressure cabin: long capsule turned along the guideway
    const bodyGeo = new T.CapsuleGeometry(1.12, 5.55, 8, 20)
    bodyGeo.rotateZ(PI / 2); bodyGeo.scale(1, 1.08, 0.86)
    const body = new T.Mesh(bodyGeo, trainBodyMat); body.position.y = 0.1; body.castShadow = true; body.receiveShadow = true; carG.add(body)
    // belly fairing + levitation skids
    box(carG, 6.9, 0.44, 1.55, trainAccentMat, 0, -0.82, 0, { radius: 0.2 })
    for (const bx of [-2.42, 2.42]) {
      box(carG, 1.36, 0.28, 1.34, bogieMat, bx, -1.09, 0, { radius: 0.09 })
      box(carG, 1.1, 0.045, 0.92, glowMat('#68e6ff', 1.6, { fog: false }), bx, -1.25, 0, { cast: false })
      for (const sz of [-0.73, 0.73]) box(carG, 0.95, 0.085, 0.045, glowMat('#77e8ff', 1.45, { fog: false }), bx, -1.08, sz, { cast: false })
    }
    // panoramic window band wrapping the cabin (two texture tiles around its girth)
    const bandGeo = new T.CylinderGeometry(1.008, 1.008, 5.5, 28, 1, true)
    bandGeo.rotateZ(PI / 2); bandGeo.rotateX(PI / 2); bandGeo.scale(1, 1.215, 0.98)
    const band = new T.Mesh(bandGeo, trainWinMat); band.position.y = 0.1; band.castShadow = false; band.receiveShadow = true; carG.add(band)
    // roof spine, sensor fin and two low-profile air-conditioning pods
    box(carG, 5.2, 0.07, 0.22, trainAccentMat, 0, 1.31, 0, { radius: 0.03 })
    box(carG, 4.95, 0.03, 0.065, glowMat('#8defff', 1.9, { fog: false }), 0, 1.36, 0, { cast: false })
    for (const bx of [-1.45, 1.42]) {
      box(carG, 1.25, 0.2, 0.92, M.metalDark, bx, 1.34, 0, { radius: 0.07 })
      for (let k = 0; k < 4; k++) box(carG, 0.86, 0.025, 0.04, M.metal, bx, 1.448, -0.3 + k * 0.2, { cast: false })
    }
    box(carG, 0.75, 0.19, 0.12, trainAccentMat, 2.55, 1.42, 0, { rz: 0.18 })
    // car number and a thin red service stripe
    box(carG, 3.6, 0.035, 0.02, M.paintRed, 0, -0.47, 0.955, { cast: false })
    glowTextPlate(carG, `L-09  /  CAR ${ci + 1}`, 0, -0.32, 0.955, 0.86, 0.17)
  }
  function glowTextPlate(parent, text, x, y, z, w, h) {
    const tex = makeSignTexture(T, { width: 512, height: 96, lines: [text], color: '#b5edf7', bg: '#0d1a25', border: null, font: 'display', fontSize: 56, wear: 0.15, sideMarks: false, glow: false })
    for (const s of [1, -1]) plane(parent, w, h, imageMat(tex, { intensity: 0.85 }), x, y, s * z, { ry: s > 0 ? 0 : PI, receive: false })
  }
  // articulated gangways between the cars
  for (const gx of [-4.25, 4.25]) {
    box(train, 0.66, 1.86, 1.66, M.rubber, gx, 0.06, 0, { radius: 0.22 })
    for (const dx of [-0.22, 0, 0.22]) box(train, 0.075, 1.94, 1.72, M.metalDark, gx + dx, 0.06, 0, { radius: 0.15 })
    box(train, 0.55, 0.08, 1.08, trainAccentMat, gx, 1.05, 0, { radius: 0.05 })
    tubeBetween(train, [gx, -0.84, 0.45], [gx, -0.96, 0.45], 0.035, M.metalRust, 6)
    tubeBetween(train, [gx, -0.84, -0.45], [gx, -0.96, -0.45], 0.035, M.metalRust, 6)
  }
  // sleek nose: elongated ellipsoid, wrap-around visor, running lights and nose blade
  const nose = new T.Mesh(new T.SphereGeometry(1, 24, 16), trainBodyMat)
  nose.scale.set(2.08, 0.99, 0.88); nose.position.set(12.12, 0.08, 0); nose.castShadow = true; train.add(nose)
  const visor = new T.Mesh(new T.SphereGeometry(1, 18, 12), trainGlassMat)
  visor.scale.set(1.16, 0.39, 0.72); visor.position.set(13.2, 0.4, 0); train.add(visor)
  const visorF = visor.clone(); visorF.scale.set(1.16, 0.39, 0.72); visorF.position.set(13.2, 0.39, 0.01)
  for (const sz of [-0.52, 0.52]) {
    const hl = new T.Mesh(new T.SphereGeometry(0.1, 12, 8), glowMat('#d4f8ff', 5.5, { fog: false }))
    hl.position.set(13.72, -0.3, sz); hl.scale.set(0.95, 0.7, 1.55); train.add(hl)
    const hb = box(train, 0.22, 0.22, 0.38, M.blackPlastic, 13.6, -0.3, sz, { radius: 0.07 }); hb.castShadow = false
    box(train, 0.035, 0.035, 0.46, glowMat('#e0fbff', 3.6, { fog: false }), 13.75, -0.58, sz, { cast: false })
  }
  box(train, 0.05, 0.045, 0.86, glowMat('#d8f8ff', 3.4, { fog: false }), 14.13, -0.4, 0, { cast: false })
  box(train, 1.35, 0.12, 0.42, trainAccentMat, 11.5, 1.02, 0, { rz: -0.16, radius: 0.04 })
  // tail cap and red marker lights on the last car
  const tailCap = new T.Mesh(new T.SphereGeometry(1, 20, 14), trainBodyMat)
  tailCap.scale.set(1.25, 0.97, 0.88); tailCap.position.set(-12.22, 0.05, 0); train.add(tailCap)
  const tailVisor = new T.Mesh(new T.SphereGeometry(1, 16, 10), trainGlassMat)
  tailVisor.scale.set(0.72, 0.34, 0.68); tailVisor.position.set(-12.98, 0.42, 0); train.add(tailVisor)
  for (const sz of [-0.55, 0.55]) {
    box(train, 0.045, 0.2, 0.2, glowMat('#ff4e3e', 4.4, { fog: false }), -13.15, -0.1, sz, { cast: false })
    box(train, 0.04, 0.045, 0.28, glowMat('#ff6b4e', 3.0, { fog: false }), -13.11, -0.52, sz, { cast: false })
  }
  box(train, 0.045, 0.045, 0.65, glowMat('#ff4e3e', 3.6, { fog: false }), -12.96, 0.76, 0, { cast: false })
  // lights travelling with the train — they brush nearby facades and puddles
  const trainCool = new T.PointLight('#86e7ff', 155, 23, 2); trainCool.position.set(4.5, 1.2, 2.0); trainCool.userData.lightRole = 'fixture'; train.add(trainCool)
  const trainWarm = new T.PointLight('#ffbd7a', 52, 8.5, 2); trainWarm.position.set(-2.5, 0.1, 2.0); trainWarm.userData.lightRole = 'fixture'; train.add(trainWarm)
  const trainState = { active: true, dir: 1, x: -19, speed: 17.5, nextAt: 0, pendingAt: -1, passes: 0 }
  train.rotation.y = 0

  // -------------------------------------------------------------------------
  //  Neon blade signs (initial set; more added in detail pass)
  // -------------------------------------------------------------------------
  const signs = roots.neon_blade_signs
  function addFlicker(mat, opts = {}) {
    flickers.push({ mat, base: mat.color.clone(), seed: opts.seed ?? Math.random() * 9, intensity: opts.intensity ?? 1, amplitude: opts.amplitude ?? 0.25, speed: opts.speed ?? 1.0 })
  }
  function bladeSign({ x, y, z, w = 0.86, h = 3.2, lines, sub = '', color, bg = '#071321', border, font = 'jp', vertical = true, face = 'z', texW = 256, texH = 1024, intensity = 1.5, flicker = 0, backing = true, wallX = null }) {
    const g = new T.Group(); g.position.set(x, y, z); signs.add(g)
    const tex = makeSignTexture(T, { width: texW, height: texH, lines, sub, color, color2: color, subColor: '#e9f6ff', bg, border, vertical, font, wear: 0.65, subSize: Math.max(22, w * 46), seal: null })
    const mat = imageMat(tex, { intensity, fog: false })
    if (face === 'z') {
      if (backing) box(g, w + 0.06, h + 0.08, 0.11, M.metalDark, 0, 0, 0)
      plane(g, w, h, mat, 0, 0, 0.061, { receive: false })
      plane(g, w, h, mat, 0, 0, -0.061, { ry: PI, receive: false })
      box(g, w * 0.4, 0.055, 0.48, M.metalDark, 0, h * 0.33, -0.27, { cast: false })
      box(g, w * 0.4, 0.055, 0.48, M.metalDark, 0, -h * 0.33, -0.27, { cast: false })
      if (wallX !== null) {
        const dx = wallX - x
        for (const sy of [-0.33, 0.33]) box(g, Math.abs(dx), 0.048, 0.05, M.metalDark, dx / 2, h * sy, 0, { cast: false })
      }
    } else {
      if (backing) box(g, 0.11, h + 0.08, w + 0.06, M.metalDark, 0, 0, 0)
      plane(g, w, h, mat, 0.061, 0, 0, { ry: PI / 2, receive: false })
      plane(g, w, h, mat, -0.061, 0, 0, { ry: -PI / 2, receive: false })
    }
    if (flicker) addFlicker(mat, { seed: flicker, intensity })
    return g
  }
  // left row: convenience / repair / far block
  bladeSign({ x: -3.94, y: 5.6, z: 4.35, wallX: -4.7, w: 0.82, h: 2.7, lines: ['夜市'], sub: '24H', color: '#ffe7b0', bg: '#4a0c13', border: '#ff5a4c', font: 'cn', intensity: 1.3, flicker: 2.1 })
  bladeSign({ x: -3.94, y: 6.45, z: -9.3, wallX: -4.9, w: 0.95, h: 3.3, lines: ['機械'], sub: 'REPAIR', color: '#ffe063', bg: '#151908', border: '#c1ee48', font: 'jp', intensity: 1.3, flicker: 4.2 })
  bladeSign({ x: -4.18, y: 8.6, z: -21.55, wallX: -5.1, w: 0.95, h: 3.5, lines: ['酒場'], sub: 'BAR', color: '#ff6cb4', bg: '#200b25', border: '#ff63b7', font: 'jp', intensity: 1.4, flicker: 6.3 })
  // right row: arcade / hotel / beer / far corner
  bladeSign({ x: 3.93, y: 6.45, z: 11.0, wallX: 4.95, w: 0.86, h: 2.95, lines: ['電脳'], sub: 'ARCADE', color: '#75edff', bg: '#071b2a', border: '#4fdcff', font: 'jp', intensity: 1.35, flicker: 1.3 })
  bladeSign({ x: 3.92, y: 8.3, z: -0.8, wallX: 5.0, w: 1.03, h: 4.1, lines: ['NOVA'], sub: 'HOTEL', color: '#ff80cc', bg: '#1e0b2a', border: '#6ee7ff', font: 'display', intensity: 1.42, flicker: 3.2 })
  bladeSign({ x: 3.96, y: 5.6, z: -11.85, wallX: 5.15, w: 0.95, h: 3.2, lines: ['居酒屋'], sub: '生ビール', color: '#ffd285', bg: '#4b1012', border: '#ff5b4d', font: 'jp', intensity: 1.35 })
  bladeSign({ x: 4.0, y: 7.2, z: -21.6, wallX: 5.25, w: 0.9, h: 3.3, lines: ['未来'], sub: '2099', color: '#7ff1ff', bg: '#071425', border: '#65e6ff', font: 'jp', intensity: 1.4, flicker: 5.7 })
  // horizontal fascias: convenience store and repair shop
  const convTex = makeSignTexture(T, { width: 1536, height: 256, lines: ['NightMart  24H'], sub: '便利店  ·  OPEN ALL NIGHT  ·  02:17', color: '#d7fbff', subColor: '#ffe3a8', bg: '#062937', bg2: '#0b1d2b', border: '#65e6ff', font: 'display', fontSize: 150, subSize: 34, wear: 0.45 })
  const convMat = imageMat(convTex, { intensity: 1.65, fog: false })
  box(roots.convenience_store, 0.15, 0.92, 9.7, M.metalDark, -4.66, 3.25, 8.45)
  plane(roots.convenience_store, 9.55, 0.82, convMat, -4.575, 3.25, 8.45, { ry: PI / 2, receive: false })
  const repairTex = makeSignTexture(T, { width: 1536, height: 256, lines: ['KAIJU  REPAIR'], sub: '機械維修  ·  CYBERNETICS  ·  ROBOTICS  ·  SINCE 2074', color: '#f4f374', subColor: '#d3f4ff', bg: '#141505', bg2: '#0c1a19', border: '#c6e75c', font: 'display', fontSize: 146, subSize: 32, wear: 0.65 })
  const repairMat = imageMat(repairTex, { intensity: 1.5, fog: false })
  box(roots.repair_shop, 0.15, 1.02, 7.4, M.metalDark, -4.82, 3.82, -13.45)
  plane(roots.repair_shop, 7.28, 0.92, repairMat, -4.735, 3.82, -13.45, { ry: PI / 2, receive: false })

  // -------------------------------------------------------------------------
  //  Vending machine on the right pavement
  // -------------------------------------------------------------------------
  const vend = roots.vending_machine
  const vendTex = makeVendingTexture(T)
  const vendFrontMat = new T.MeshStandardMaterial({ map: vendTex, emissiveMap: vendTex, emissive: '#ffffff', emissiveIntensity: 1.65, roughness: 0.22, metalness: 0.25, color: '#ffffff' })
  const vx = 4.225, vz = 7.25
  const vg = new T.Group(); vg.position.set(vx, 0, vz); vg.rotation.y = 0.45; vend.add(vg)
  box(vg, 0.82, 1.96, 1.04, M.metalDark, 0, 1.10, 0, { radius: 0.045 })
  plane(vg, 0.93, 1.83, vendFrontMat, -0.416, 1.10, 0, { ry: -PI / 2, receive: false })
  box(vg, 0.84, 0.08, 1.06, M.metal, 0, 2.095, 0, { radius: 0.02 })
  box(vg, 0.11, 0.1, 1.02, M.paintCyan, -0.4, 2.045, 0, { cast: false })
  box(vg, 0.55, 0.12, 0.78, M.blackPlastic, -0.43, 0.22, 0)
  const vendLight = new T.PointLight('#69dff4', 10, 5.4, 2)
  vendLight.position.set(3.25, 1.45, 7.95); vend.add(vendLight)

  // -------------------------------------------------------------------------
  //  Facade detail pass: glazed shopfronts, hotel lobby, retrofit balconies,
  //  fire escapes, upper windows, and the Nightingale Gate podium at the T-junction
  // -------------------------------------------------------------------------
  const storeMat = (tex, mul = 1.04) => new T.MeshBasicMaterial({ map: tex, color: new T.Color().setRGB(mul, mul, mul), toneMapped: true, fog: true, side: T.FrontSide })
  function shopFrame(parent, x, zc, width, yb, yt, postsU, flip = 1, mat = M.metalDark) {
    box(parent, 0.115, 0.14, width + 0.16, mat, x, yt + 0.07, zc, { cast: false })
    box(parent, 0.115, 0.14, width + 0.16, mat, x, yb - 0.07, zc, { cast: false })
    for (const u of postsU) box(parent, 0.115, yt - yb + 0.14, 0.09, mat, x, (yb + yt) / 2, zc + flip * (u - 0.5) * width, { cast: false })
  }
  function plantPot(parent, x, y, z, s = 1, potMat = M.metalRust) {
    const g = new T.Group(); g.position.set(x, y, z); parent.add(g)
    cyl(g, 0.14 * s, 0.1 * s, 0.22 * s, 14, potMat, 0, 0.11 * s, 0)
    cyl(g, 0.13 * s, 0.13 * s, 0.035 * s, 14, M.rubber, 0, 0.23 * s, 0)
    const leafMat = new T.MeshStandardMaterial({ color: '#315d42', roughness: 0.78 })
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + 0.3, rr = 0.11 * s
      const leaf = new T.Mesh(new T.ConeGeometry(0.052 * s, (0.38 + (i % 3) * 0.1) * s, 5), leafMat)
      leaf.position.set(Math.cos(a) * rr, (0.44 + (i % 2) * 0.08) * s, Math.sin(a) * rr)
      leaf.rotation.set(Math.sin(a) * 0.55, a, Math.cos(a) * 0.55); leaf.castShadow = true; g.add(leaf)
    }
    return g
  }
  function balcony(parent, { wallX, dir, zc, widthZ, y, proj = 0.58, light = '#ffb66e', plants = 0, glassTop = 1.04, clothes = 0 }) {
    const cx = wallX + dir * (proj / 2 + 0.003)
    box(parent, proj, 0.11, widthZ, M.concreteWarm, cx, y, zc)
    box(parent, 0.08, 0.08, widthZ + 0.06, M.metalRust, wallX + dir * proj, y + 0.015, zc, { cast: false })
    const outerX = wallX + dir * (proj + 0.02)
    plane(parent, widthZ - 0.08, glassTop - 0.1, M.glass, outerX, y + 0.1 + (glassTop - 0.1) / 2, zc, { ry: dir > 0 ? PI / 2 : -PI / 2, receive: false, renderOrder: 4 })
    tubeBetween(parent, [outerX, y + glassTop + 0.03, zc - widthZ / 2], [outerX, y + glassTop + 0.03, zc + widthZ / 2], 0.03, M.metalDark, 6, { cast: false })
    for (const u of [0, 0.5, 1]) box(parent, 0.045, glassTop + 0.05, 0.045, M.metalDark, outerX, y + (glassTop + 0.05) / 2 + 0.02, zc + (u - 0.5) * widthZ, { cast: false })
    for (const s of [-1, 1]) tubeBetween(parent, [wallX + dir * 0.03, y + glassTop + 0.03, zc + s * (widthZ / 2 - 0.04)], [outerX, y + glassTop + 0.03, zc + s * (widthZ / 2 - 0.04)], 0.027, M.metalDark, 6, { cast: false })
    box(parent, 0.035, 0.045, widthZ - 0.3, glowMat(light, 1.45), wallX + dir * (proj * 0.68), y - 0.085, zc, { cast: false })
    for (let i = 0; i < plants; i++) plantPot(parent, wallX + dir * (0.18 + (i % 2) * 0.26), y + 0.06, zc + (widthZ * 0.5 - 0.3) * (i ? 1 : -1) + (i - 1) * 0.2, 0.72 + (i % 2) * 0.18, i % 2 ? M.metalDark : M.metalRust)
    if (clothes) {
      const poleY = y + glassTop + 0.26
      tubeBetween(parent, [wallX + dir * 0.28, poleY, zc - widthZ * 0.4], [wallX + dir * 0.28, poleY, zc + widthZ * 0.4], 0.02, M.metal, 6, { cast: false })
      const clothCols = ['#cab998', '#375f75', '#8d514a', '#d5c6ad', '#4c6e69']
      for (let i = 0; i < clothes; i++) {
        const z = zc - widthZ * 0.3 + i * (widthZ * 0.6 / Math.max(1, clothes - 1))
        const cm = new T.MeshStandardMaterial({ color: clothCols[i % clothCols.length], roughness: 0.94, side: T.DoubleSide })
        const cw = 0.33 + (i % 2) * 0.12, ch = 0.58 + (i % 3) * 0.11
        const cloth = plane(parent, cw, ch, cm, wallX + dir * 0.28, poleY - ch / 2 - 0.02, z, { ry: PI / 2, receive: true })
        cloth.castShadow = true
        cloth.userData.noMerge = true
        const peg = box(parent, 0.035, 0.04, cw * 0.4, M.woodPale, wallX + dir * 0.28, poleY - 0.015, z, { cast: false })
        anim.push(t => { cloth.rotation.x = Math.sin(t * 0.72 + i * 1.7 + z) * 0.045 + Math.sin(t * 1.5 + i) * 0.012 })
      }
    }
  }
  function fireEscape(parent, wallX, dir, zc, widthZ, levels, { dropTo = 2.55, strutZs = null, ladderAt = null } = {}) {
    const outerX = wallX + dir * 0.79
    const ladZ = ladderAt ?? (zc + widthZ / 2 - 0.48)
    for (const [li, lv] of levels.entries()) {
      box(parent, 0.77, 0.065, widthZ, M.metalDark, wallX + dir * 0.385, lv, zc)
      const floorMat = new T.MeshStandardMaterial({ map: texGrate, roughness: 0.38, metalness: 0.86, color: '#94a9b7' })
      plane(parent, 0.68, widthZ - 0.08, floorMat, wallX + dir * 0.39, lv + 0.035, zc, { rx: -PI / 2, receive: true })
      for (const h of [0.56, 1.02]) tubeBetween(parent, [outerX, lv + h, zc - widthZ / 2], [outerX, lv + h, zc + widthZ / 2], h > 0.9 ? 0.03 : 0.018, M.metalRust, 6, { cast: false })
      for (let i = 0; i <= 3; i++) tubeBetween(parent, [outerX, lv + 0.03, zc - widthZ / 2 + i * widthZ / 3], [outerX, lv + 1.04, zc - widthZ / 2 + i * widthZ / 3], 0.025, M.metalRust, 6, { cast: false })
      for (const s of [-1, 1]) {
        tubeBetween(parent, [wallX + dir * 0.04, lv + 1.02, zc + s * (widthZ / 2 - 0.03)], [outerX, lv + 1.02, zc + s * (widthZ / 2 - 0.03)], 0.027, M.metalRust, 6, { cast: false })
        tubeBetween(parent, [wallX + dir * 0.04, lv + 0.03, zc + s * (widthZ / 2 - 0.03)], [wallX + dir * 0.04, lv + 1.04, zc + s * (widthZ / 2 - 0.03)], 0.028, M.metalRust, 6, { cast: false })
      }
      const zs = strutZs || [zc - widthZ * 0.35, zc, zc + widthZ * 0.35]
      for (const sz of zs) tubeBetween(parent, [wallX + dir * 0.03, lv - 0.82, sz], [outerX - dir * 0.07, lv - 0.05, sz], 0.028, M.metalRust, 6, { cast: false })
      // dim bulkhead lamp for fire-escape readability
      box(parent, 0.06, 0.065, 0.15, glowMat('#ffbf73', 1.55), wallX + dir * 0.16, lv + 0.78, zc - widthZ / 2 + 0.42, { cast: false })
      // ladder to next landing (or down to the street for the lowest flight)
      const topY = li < levels.length - 1 ? levels[li + 1] + 0.03 : lv - 0.02
      const botY = li === 0 ? dropTo : lv + 0.07
      for (const off of [0.34, 0.64]) tubeBetween(parent, [wallX + dir * off, botY, ladZ], [wallX + dir * off, topY, ladZ], 0.025, M.metalRust, 6, { cast: false })
      const rungH = (li === 0 ? 0.3 : topY - lv - 0.16)
      const n = Math.max(3, Math.round(rungH / 0.3))
      for (let k = 1; k < n; k++) tubeBetween(parent, [wallX + dir * 0.34, lv + 0.07 + k * 0.3, ladZ], [wallX + dir * 0.64, lv + 0.07 + k * 0.3, ladZ], 0.016, M.metalRust, 5, { cast: false })
      if (li === 0) for (let k = 0; k < 6; k++) tubeBetween(parent, [wallX + dir * 0.34, dropTo + 0.26 + k * 0.3, ladZ], [wallX + dir * 0.64, dropTo + 0.26 + k * 0.3, ladZ], 0.016, M.metalRust, 5, { cast: false })
    }
  }

  // 24-hour convenience store glass front, shallow rain canopy, ice chest and decals
  const stConvTex = makeConvenienceTexture(T)
  const convZ0 = 3.62, convZ1 = 13.46, convZC = (convZ0 + convZ1) / 2, convW = convZ1 - convZ0
  plane(roots.convenience_store, convW, 2.5, storeMat(stConvTex, 1.02), -4.682, 1.61, convZC, { ry: PI / 2, receive: false })
  shopFrame(roots.convenience_store, -4.64, convZC, convW, 0.36, 2.86, [0, 0.235, 0.405, 0.57, 0.72, 1], -1)
  for (const hz of [8.61, 8.67]) { const hd = cyl(roots.convenience_store, 0.02, 0.02, 0.56, 8, M.brass, -4.572, 1.44, hz); hd.castShadow = false }
  const convCanopyMat = new T.MeshStandardMaterial({ color: '#184753', roughness: 0.42, metalness: 0.52, envMapIntensity: 0.8 })
  box(roots.convenience_store, 0.45, 0.055, convW + 0.12, convCanopyMat, -4.49, 2.95, convZC, { rz: -0.09 })
  box(roots.convenience_store, 0.04, 0.045, convW + 0.08, glowMat('#62dff5', 1.42), -4.267, 2.885, convZC, { cast: false })
  for (const [z, p] of [[12.65, 0], [5.35, 2]]) plane(roots.convenience_store, 0.46, 0.61, new T.MeshStandardMaterial({ map: makePosterTexture(T, p), roughness: 0.7, emissive: '#ffd9a0', emissiveIntensity: 0.08 }), -4.571, 1.53, z, { ry: PI / 2, receive: false })
  // ice merchandiser just outside the left window
  const iceMat = new T.MeshStandardMaterial({ color: '#bfd8dc', roughness: 0.3, metalness: 0.42, envMapIntensity: 0.8 })
  box(roots.convenience_store, 0.58, 0.82, 1.0, iceMat, -4.32, 0.535, 4.36, { radius: 0.035 })
  box(roots.convenience_store, 0.56, 0.05, 0.96, glowMat('#8fe4f2', 1.25), -4.32, 0.975, 4.36, { cast: false })
  const icePlateTex = makeSignTexture(T, { width: 512, height: 192, lines: ['氷  ICE'], sub: 'CRUSHED · CUBED · 24H', color: '#173542', subColor: '#24434d', bg: '#bfe4e6', font: 'jp', fontSize: 76, subSize: 24, wear: 0.45, glow: false, border: null, sideMarks: false })
  plane(roots.convenience_store, 0.88, 0.35, new T.MeshStandardMaterial({ map: icePlateTex, roughness: 0.5, emissive: '#9fe6f1', emissiveIntensity: 0.15 }), -4.024, 0.59, 4.36, { ry: PI / 2, receive: false })

  // convenience-store upper balcony, laundry, plants and a warm second-floor window
  balcony(roots.left_row_upper, { wallX: -4.7, dir: 1, zc: 9.55, widthZ: 2.9, y: 5.0, proj: 0.6, plants: 3, clothes: 4, light: '#ffb56d' })
  // ramen upper storey balcony + two paper-lit windows
  balcony(roots.left_row_upper, { wallX: -4.5, dir: 1, zc: -3.02, widthZ: 2.55, y: 6.22, proj: 0.55, plants: 2, clothes: 1, light: '#ffac6a' })
  function upperWindow(parent, wallX, dir, z, y, w, h, warm = true) {
    const mat = new T.MeshStandardMaterial({ color: warm ? '#68402a' : '#284357', roughness: 0.58, metalness: 0.1, emissive: warm ? '#ffae5e' : '#72cbe4', emissiveIntensity: warm ? 0.46 : 0.28 })
    plane(parent, w, h, mat, wallX + dir * 0.012, y, z, { ry: dir > 0 ? PI / 2 : -PI / 2, receive: false })
    const fx = wallX + dir * 0.055
    for (const s of [-1, 1]) box(parent, 0.07, h + 0.12, 0.07, M.woodDark, fx, y, z + s * (w / 2 + 0.03), { cast: false })
    for (const sy of [-1, 1]) box(parent, 0.07, 0.07, w + 0.12, M.woodDark, fx, y + sy * (h / 2 + 0.035), z, { cast: false })
    box(parent, 0.055, h - 0.04, 0.035, M.woodDark, fx + dir * 0.002, y, z, { cast: false })
    box(parent, 0.055, 0.035, w - 0.04, M.woodDark, fx + dir * 0.002, y + h * 0.08, z, { cast: false })
    // soft curtain halves
    const cm = new T.MeshStandardMaterial({ color: warm ? '#d9b181' : '#86aebf', roughness: 0.95, side: T.DoubleSide, transparent: true, opacity: 0.4 })
    for (const s of [-1, 1]) plane(parent, w * 0.24, h * 0.86, cm, fx + dir * 0.012, y - h * 0.03, z + s * w * 0.37, { ry: dir > 0 ? PI / 2 : -PI / 2, receive: false })
  }
  upperWindow(roots.left_row_upper, -4.5, 1, -3.72, 6.88, 0.84, 1.02, true)
  upperWindow(roots.left_row_upper, -4.5, 1, -2.18, 6.88, 0.84, 1.02, false)
  // upper windows on the convenience block (additional warm-lit lived-in rooms)
  upperWindow(roots.left_row_upper, -4.7, 1, 12.3, 7.0, 0.88, 1.03, true)
  upperWindow(roots.left_row_upper, -4.7, 1, 5.2, 8.35, 0.8, 0.95, false)
  upperWindow(roots.left_row_upper, -4.7, 1, 12.2, 9.65, 0.82, 0.95, false)

  // right arcade storefront
  const stArcadeTex = makeArcadeTexture(T)
  const arcZ0 = 4.25, arcZ1 = 12.65, arcW = arcZ1 - arcZ0, arcZC = (arcZ0 + arcZ1) / 2
  plane(roots.right_row, arcW, 2.54, storeMat(stArcadeTex, 1.04), 4.934, 1.704, arcZC, { ry: -PI / 2, receive: false })
  shopFrame(roots.right_row, 4.886, arcZC, arcW, 0.435, 2.975, [0, 0.22, 0.405, 0.522, 0.763, 0.86, 1])
  const arcacyan = glowMat('#5fe9ff', 1.95), arcamag = glowMat('#ff5aae', 2.0)
  box(roots.right_row, 0.035, 2.42, 0.05, arcacyan, 4.823, 1.71, 8.94, { cast: false })
  box(roots.right_row, 0.035, 2.42, 0.05, arcamag, 4.823, 1.71, 10.95, { cast: false })
  box(roots.right_row, 0.035, 0.05, 2.05, arcamag, 4.823, 2.93, 9.95, { cast: false })
  const arcSignTex = makeSignTexture(T, { width: 1536, height: 192, lines: ['NEXUS  ARCADE'], sub: '電脳遊戯場  ·  OPEN ALL NIGHT  ·  CREDIT 2099', color: '#7cecff', subColor: '#ffdcc4', bg: '#0b0b20', bg2: '#1a0e2e', border: '#ff5aae', font: 'display', fontSize: 128, subSize: 28, wear: 0.45 })
  box(roots.neon_blade_signs, 0.14, 0.82, 4.46, M.metalDark, 4.868, 3.54, 5.86)
  plane(roots.neon_blade_signs, 4.32, 0.7, imageMat(arcSignTex, { intensity: 1.14, fog: false }), 4.79, 3.54, 5.86, { ry: -PI / 2, receive: false })
  // little transom strip lights along the game centre
  for (let i = 0; i < 5; i++) box(roots.right_row, 0.06, 0.035, 0.52, i % 2 ? arcamag : arcacyan, 4.82, 3.0, 4.7 + i * 1.65, { cast: false })

  // NOVA hotel lobby, canopy, facade name and three stacked glass balconies
  const stLobbyTex = makeLobbyTexture(T)
  const lobZ0 = -7.86, lobZ1 = -1.24, lobW = lobZ1 - lobZ0, lobZC = (lobZ0 + lobZ1) / 2
  plane(roots.right_row, lobW, 3.08, storeMat(stLobbyTex, 1.02), 4.985, 1.79, lobZC, { ry: -PI / 2, receive: false })
  shopFrame(roots.right_row, 4.94, lobZC, lobW, 0.27, 3.33, [0, 0.3, 0.5, 0.7, 1])
  box(roots.right_row, 0.74, 0.1, lobW + 0.25, M.metalDark, 4.62, 3.52, lobZC)
  box(roots.right_row, 0.055, 0.055, lobW + 0.05, glowMat('#73e4f5', 1.8), 4.27, 3.46, lobZC, { cast: false })
  for (let i = 0; i < 4; i++) box(roots.right_row, 0.12, 0.045, 0.3, glowMat('#ffcb89', 1.7), 4.48, 3.43, -7.0 + i * 1.64, { cast: false })
  const novaPlateTex = makeSignTexture(T, { width: 1280, height: 128, lines: ['NOVA  HOTEL  ·  夜想ホテル'], color: '#8cecf8', bg: '#0b1625', border: null, font: 'jp', fontSize: 66, wear: 0.35, sideMarks: false })
  plane(roots.right_row, 5.95, 0.6, imageMat(novaPlateTex, { intensity: 1.4, fog: false }), 4.95, 3.99, lobZC, { ry: -PI / 2, receive: false })
  for (let i = 0; i < 3; i++) {
    balcony(roots.right_row, { wallX: 5.0, dir: -1, zc: -4.82, widthZ: 3.12, y: 6.1 + i * 5.45, proj: 0.68, plants: i === 0 ? 2 : i === 1 ? 1 : 0, light: i % 2 ? '#ffb36f' : '#6fe7f6', glassTop: 1.02 })
  }
  // huge vertical NOVA facade banner, readable in the skyline shot
  const novaVertTex = makeSignTexture(T, { width: 320, height: 1024, lines: ['NOVA'], sub: 'SKY HOTEL', color: '#ff85cc', color2: '#7feeff', bg: '#160b25', border: '#6cdeef', vertical: true, font: 'display', fontSize: 190, subSize: 38, wear: 0.5, sideMarks: true })
  box(roots.neon_blade_signs, 0.16, 4.55, 1.38, M.metalDark, 4.86, 13.6, -8.85)
  plane(roots.neon_blade_signs, 1.3, 4.42, imageMat(novaVertTex, { intensity: 1.45, fog: false }), 4.775, 13.6, -8.85, { ry: -PI / 2, receive: false })

  // KAIJU repair shop: rolling shutter, workshop window, hot spot and fire escape
  const shMat = M.shutter
  box(roots.repair_shop, 0.085, 2.22, 3.42, shMat, -4.84, 1.29, -12.1)
  for (let i = 0; i < 16; i++) box(roots.repair_shop, 0.05, 0.036, 3.37, M.metalDark, -4.785, 0.27 + i * 0.135, -12.1, { cast: false })
  box(roots.repair_shop, 0.07, 0.25, 3.5, new T.MeshStandardMaterial({ map: texHazard, roughness: 0.55, metalness: 0.1 }), -4.79, 2.43, -12.1, { cast: false })
  for (const s of [-1, 1]) box(roots.repair_shop, 0.13, 2.42, 0.14, M.metalDark, -4.82, 1.32, -12.1 + s * 1.73)
  const kCanopyMat = new T.MeshStandardMaterial({ color: '#2c3a35', roughness: 0.48, metalness: 0.55, envMapIntensity: 0.8 })
  box(roots.repair_shop, 0.65, 0.07, 3.95, kCanopyMat, -4.55, 2.69, -12.1, { rz: -0.12 })
  box(roots.repair_shop, 0.045, 0.04, 3.85, glowMat('#ffd268', 1.5), -4.25, 2.59, -12.1, { cast: false })
  const serviceTex = makeSignTexture(T, { width: 768, height: 128, lines: ['修理受付  /  SERVICE'], color: '#f5f2aa', bg: '#12201f', border: null, font: 'jp', fontSize: 62, wear: 0.5, sideMarks: false })
  plane(roots.repair_shop, 2.3, 0.4, imageMat(serviceTex, { intensity: 1.3, fog: false }), -4.765, 2.94, -12.1, { ry: PI / 2, receive: false })
  const stWorkshopTex = makeWorkshopTexture(T)
  plane(roots.repair_shop, 2.36, 1.56, storeMat(stWorkshopTex, 1.06), -4.887, 1.64, -15.25, { ry: PI / 2, receive: false })
  shopFrame(roots.repair_shop, -4.84, -15.25, 2.36, 0.86, 2.42, [0, 0.5, 1])
  box(roots.repair_shop, 0.42, 0.055, 2.55, kCanopyMat, -4.68, 2.62, -15.25, { rz: -0.13 })
  const repairSpot = new T.PointLight('#ffb23d', 9, 5.5, 2); repairSpot.position.set(-4.28, 1.8, -15.2); repairSpot.userData.lightRole = 'fixture'; scene.add(repairSpot)
  fireEscape(roots.repair_shop, -4.9, 1, -13.1, 4.05, [5.25, 8.15, 11.05], { dropTo: 2.52, strutZs: [-14.45, -12.85, -11.3], ladderAt: -14.42 })
  // a tarp patch and roof plant on the repair block
  box(roots.repair_shop, 2.3, 0.06, 2.9, new T.MeshStandardMaterial({ color: '#405259', roughness: 0.88, metalness: 0.02, side: T.DoubleSide }), -8.5, 12.82, -11.6, { rx: 0.055, ry: 0.1 })
  box(roots.repair_shop, 1.05, 0.66, 1.3, M.metalRust, -7.0, 13.0, -13.5, { radius: 0.035 })
  cyl(roots.repair_shop, 0.5, 0.58, 1.25, 18, M.metalRust, -9.2, 13.28, -14.2)
  cyl(roots.repair_shop, 0.56, 0.56, 0.07, 18, M.metalDark, -9.2, 13.93, -14.2)

  // izakaya frontage on the right corner block + second fire escape
  const izPanelMat = new T.MeshStandardMaterial({ color: '#5c2b18', roughness: 0.7, emissive: '#ff9d56', emissiveIntensity: 0.68 })
  box(roots.right_row, 0.12, 2.5, 4.9, M.woodDark, 5.185, 1.62, -24.0)
  for (let i = 0; i < 3; i++) plane(roots.right_row, 1.25, 1.55, izPanelMat, 5.113, 1.58, -25.65 + i * 1.65, { ry: -PI / 2, receive: false })
  for (const z of [-26.3, -24.85, -23.2, -21.57]) box(roots.right_row, 0.12, 2.6, 0.14, M.woodDark, 5.11, 1.6, z)
  for (const yy of [0.38, 2.85]) box(roots.right_row, 0.14, 0.16, 5.05, M.woodDark, 5.11, yy, -24.0)
  for (const [z, yy] of [[-25.4, 1.5], [-24.2, 1.5], [-22.55, 1.5]]) { const lan = new T.Mesh(new T.CylinderGeometry(0.19, 0.19, 0.42, 16, 1, true), new T.MeshStandardMaterial({ map: makeLanternTexture(T, z === -24.2 ? '酒' : '夜'), emissive: '#ff7c33', emissiveIntensity: 0.9, emissiveMap: makeLanternTexture(T, z === -24.2 ? '酒' : '夜'), roughness: 0.72, side: T.DoubleSide })); lan.position.set(4.88, yy, z); roots.right_row.add(lan); const cap = cyl(roots.right_row, 0.2, 0.2, 0.045, 16, M.blackPlastic, 4.88, yy + 0.22, z); cyl(roots.right_row, 0.2, 0.2, 0.04, 16, M.blackPlastic, 4.88, yy - 0.22, z) }
  const izaTex = makeSignTexture(T, { width: 1024, height: 256, lines: ['酒処  灯  /  AKARI'], sub: 'IZAKAYA  ·  深夜二時十七分', color: '#ffd083', bg: '#2b0d11', bg2: '#431518', border: '#ff8a57', font: 'jp', fontSize: 112, subSize: 30, wear: 0.65 })
  box(roots.neon_blade_signs, 0.14, 1.1, 5.35, M.metalDark, 5.062, 3.95, -24.0)
  plane(roots.neon_blade_signs, 5.2, 0.98, imageMat(izaTex, { intensity: 1.5, fog: false }), 4.985, 3.95, -24.0, { ry: -PI / 2, receive: false })
  fireEscape(roots.right_row, 5.25, -1, -27.45, 2.2, [6.0, 9.4, 12.8], { dropTo: 2.5, strutZs: [-28.0, -27.45, -26.9], ladderAt: -26.83 })

  // Nightingale Gate: the low landmark podium closing the T-junction and echoing the shop's warmth
  building(roots.skyline_towers, { x: 0, z: -38.55, w: 14.0, d: 6.1, h: 20.6, style: 'megablock', seed: 197, cast: false, roofMat: M.metalDark })
  const gateSignTex = makeSignTexture(T, { width: 1536, height: 256, lines: ['NIGHTINGALE  GATE'], sub: '夜鳴横丁  ·  THE CITY IS STILL AWAKE', color: '#7eeaf7', subColor: '#ffd69a', bg: '#06131e', border: '#5edbee', font: 'display', fontSize: 134, subSize: 34, wear: 0.5 })
  plane(roots.skyline_towers, 9.8, 1.7, imageMat(gateSignTex, { intensity: 1.35, fog: false }), 0, 5.05, -35.44, { receive: false })
  for (let i = 0; i < 5; i++) {
    box(roots.skyline_towers, 1.5, 3.15, 0.1, glowMat(i % 2 ? '#ffb262' : '#62d9ee', 1.15), -4.6 + i * 2.3, 1.86, -35.47, { cast: false })
    for (const s of [-1, 1]) box(roots.skyline_towers, 0.16, 3.45, 0.22, M.metalDark, -4.6 + i * 2.3 + s * 0.83, 1.87, -35.4, { cast: false })
  }
  const gateRoof = box(roots.skyline_towers, 10.5, 0.26, 2.2, M.metalDark, 0, 3.65, -35.0, { cast: false })
  box(roots.skyline_towers, 10.5, 0.13, 0.14, glowMat('#ffb86f', 1.8), 0, 3.8, -33.95, { cast: false })

  // main billboard on Nightingale Gate, mounted 0.07 m proud of the podium so it never intersects the facade
  const podiumAdTex = makeBillboardTexture(T, 'noodle')
  box(roots.holo_ad, 12.2, 6.45, 0.32, M.metalDark, 0, 16.7, -35.25, { cast: false })
  plane(roots.holo_ad, 11.72, 5.88, storeMat(podiumAdTex, 1.06), 0, 16.7, -35.07, { receive: false })
  box(roots.holo_ad, 12.25, 0.13, 0.28, glowMat('#ffb564', 2.0), 0, 19.98, -35.05, { cast: false })
  box(roots.holo_ad, 12.25, 0.11, 0.28, glowMat('#72e5f3', 1.9), 0, 13.42, -35.05, { cast: false })
  for (const sx of [-1, 1]) box(roots.holo_ad, 0.13, 6.1, 0.2, glowMat('#72e5f3', 1.6), sx * 6.03, 16.7, -35.1, { cast: false })

  // Rooftop plant, vents and illuminated crowns make the Skyline view earn its altitude
  function roofUnit(parent, x, z, y, w, h, d, mat = M.metalRust, fan = true) {
    box(parent, w, h, d, mat, x, y + h / 2, z, { radius: 0.04 })
    if (fan) {
      const fx = x, fz = z + d / 2 + 0.015
      cyl(parent, Math.min(w, h) * 0.3, Math.min(w, h) * 0.3, 0.032, 18, M.blackPlastic, fx, y + h / 2, fz, { rx: PI / 2, cast: false })
      const ring = new T.Mesh(new T.TorusGeometry(Math.min(w, h) * 0.3, 0.026, 6, 20), M.metal)
      ring.position.set(fx, y + h / 2, fz + 0.018); parent.add(ring)
      for (let i = -1; i <= 1; i++) box(parent, w * 0.52, 0.02, 0.03, M.metal, fx, y + h / 2 + i * h * 0.15, fz + 0.028, { cast: false })
    }
    return y + h
  }
  // NEXUS block (top y = 15.76)
  roofUnit(roots.right_row, 7.4, 10.3, 15.76, 1.1, 0.58, 1.45, M.metalRust)
  roofUnit(roots.right_row, 9.1, 12.6, 15.76, 0.85, 0.46, 1.1, M.metalDark)
  cyl(roots.right_row, 0.13, 0.16, 1.5, 12, M.metalRust, 6.1, 16.51, 9.4)
  const rnVent = new T.Mesh(new T.CylinderGeometry(0.22, 0.22, 0.12, 16), M.metalDark); rnVent.position.set(6.1, 17.3, 9.4); roots.right_row.add(rnVent)
  box(roots.right_row, 0.22, 1.2, 2.2, M.metalDark, 5.55, 16.36, 5.4)
  box(roots.right_row, 0.06, 1.03, 2.05, glowMat('#6ce8ff', 1.5), 5.425, 16.36, 5.4, { cast: false })
  // NOVA hotel roof garden (top y = 24.16)
  for (const z of [-10.72, 1.12]) {
    box(roots.right_row, 0.08, 0.09, 11.95, glowMat('#74e9fb', 1.55), 5.12, 24.24, -4.8, { cast: false })
    box(roots.right_row, 0.08, 0.09, 11.95, glowMat('#ff68b7', 1.55), 10.68, 24.24, -4.8, { cast: false })
  }
  box(roots.right_row, 5.56, 0.09, 0.08, glowMat('#ff68b7', 1.45), 7.9, 24.24, -10.72, { cast: false })
  roofUnit(roots.right_row, 7.8, -4.9, 24.16, 1.35, 0.86, 2.05, M.metalRust)
  roofUnit(roots.right_row, 9.5, -7.2, 24.16, 0.9, 0.55, 1.25, M.metalDark)
  roofUnit(roots.right_row, 8.3, -1.8, 24.16, 0.95, 0.5, 1.1, M.metalRust)
  cyl(roots.right_row, 0.75, 0.75, 1.35, 20, M.metalRust, 7.1, 25.47, -8.6)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(roots.right_row, 0.055, 0.065, 0.5, 8, M.metalDark, 7.1 + sx * 0.56, 24.42, -8.6 + sz * 0.5)
  for (const yy of [25.15, 25.72]) { const band = new T.Mesh(new T.TorusGeometry(0.77, 0.035, 6, 20), M.metalDark); band.rotation.x = PI / 2; band.position.set(7.1, yy, -8.6); roots.right_row.add(band) }
  // slim antenna mast with red beacon on the hotel crown
  cyl(roots.right_row, 0.05, 0.085, 4.2, 8, M.metalRust, 5.65, 26.26, 0.95)
  const hotelBeacon = new T.Mesh(new T.SphereGeometry(0.075, 10, 8), glowMat('#ff4437', 4.2, { fog: false })); hotelBeacon.position.set(5.65, 28.43, 0.95); roots.right_row.add(hotelBeacon)
  blinkers.push({ mat: hotelBeacon.material, base: 4.2, period: 2.05, phase: 0.7 })
  // Arcade block roof water tank (top y = 24.12 in the annex? keep arcade roof skyline interesting: corner block top = 17.56)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(roots.right_row, 0.055, 0.065, 0.56, 8, M.metalDark, 9.2 + sx * 0.53, 17.84, -25.2 + sz * 0.48)
  cyl(roots.right_row, 0.72, 0.72, 1.4, 20, M.metalRust, 9.2, 18.82, -25.2)
  for (const yy of [18.3, 19.1, 19.48]) { const band = new T.Mesh(new T.TorusGeometry(0.74, 0.035, 6, 20), M.metalDark); band.rotation.x = PI / 2; band.position.set(9.2, yy, -25.2); roots.right_row.add(band) }
  roofUnit(roots.right_row, 7.3, -25.9, 17.56, 0.95, 0.52, 1.2, M.metalDark)
  // left convenience roof: an extra condenser and skylight box away from the utility tank
  roofUnit(roots.left_row_upper, -8.9, 5.6, 11.5, 1.05, 0.58, 1.4, M.metalRust)
  box(roots.left_row_upper, 1.55, 0.18, 1.1, M.metalDark, -6.6, 11.59, 5.8, { radius: 0.03 })
  plane(roots.left_row_upper, 1.36, 0.92, new T.MeshBasicMaterial({ color: new T.Color('#5ac6dd').multiplyScalar(0.55) }), -6.6, 11.69, 5.8, { rx: -PI / 2, receive: false })
  // ramen upper roof condenser + a small rain barrel
  roofUnit(roots.left_row_upper, -8.25, -4.55, 9.61, 0.85, 0.48, 1.1, M.metalRust)
  cyl(roots.left_row_upper, 0.36, 0.4, 0.95, 16, M.metalDark, -8.95, 10.1, -1.15)
  cyl(roots.left_row_upper, 0.41, 0.41, 0.07, 16, M.metalRust, -8.95, 10.6, -1.15)
  // near-left rear block roof silhouette
  roofUnit(roots.left_row_upper, -8.1, 18.3, 14.86, 1.2, 0.6, 1.55, M.metalDark)
  roofUnit(roots.left_row_upper, -9.65, 20.6, 14.86, 0.85, 0.47, 1.15, M.metalRust)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(roots.left_row_upper, 0.055, 0.065, 0.58, 8, M.metalDark, -8.7 + sx * 0.52, 15.15, 20.4 + sz * 0.44)
  cyl(roots.left_row_upper, 0.66, 0.66, 1.32, 18, M.metalRust, -8.7, 16.06, 20.4)
  // far-left block water tank
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(roots.left_row_upper, 0.06, 0.07, 0.6, 8, M.metalDark, -8.5 + sx * 0.6, 16.96, -25.0 + sz * 0.55)
  cyl(roots.left_row_upper, 0.8, 0.8, 1.55, 22, M.metalRust, -8.5, 18.0, -25.0)
  for (const yy of [17.5, 18.35, 18.72]) { const band = new T.Mesh(new T.TorusGeometry(0.82, 0.038, 6, 22), M.metalDark); band.rotation.x = PI / 2; band.position.set(-8.5, yy, -25.0); roots.left_row_upper.add(band) }

  // -------------------------------------------------------------------------
  //  Giant LED billboard + hologram artwork on the distant towers
  // -------------------------------------------------------------------------
  const holoMats = []
  function holoMaterial(map, { intensity = 1.05, seed = 0, opacity = 1 } = {}) {
    const mat = new T.ShaderMaterial({
      uniforms: {
        uMap: { value: map }, uTime: { value: 0 }, uIntensity: { value: intensity },
        uSeed: { value: seed }, uOpacity: { value: opacity }, uTint: { value: new T.Color('#d6efff') }
      },
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: [
        'uniform sampler2D uMap; uniform float uTime; uniform float uIntensity; uniform float uSeed; uniform float uOpacity; uniform vec3 uTint; varying vec2 vUv;',
        'float hash(float n){ return fract(sin(n)*43758.5453); }',
        'void main(){',
        '  float t=uTime; float seed=uSeed; vec2 uv=vUv;',
        '  float line=floor(vUv.y*46.0);',
        '  float trigger=step(0.955, hash(line*0.37 + floor(t*3.1 + seed*7.0)*1.93));',
        '  float shift=(hash(line + floor(t*8.0) + seed*12.0)-0.5)*0.055*trigger; uv.x+=shift;',
        '  vec4 tex=texture2D(uMap,clamp(uv,vec2(0.0),vec2(1.0)));',
        '  float lum=dot(tex.rgb,vec3(0.2126,0.7152,0.0722));',
        '  float scan=0.86+0.14*sin(vUv.y*720.0 - t*1.7);',
        '  float sweepPos=fract(t*(0.065+seed*0.012)+seed);',
        '  float sweep=smoothstep(0.03,0.0,abs(fract(vUv.y - sweepPos + 0.5)-0.5));',
        '  vec3 col=tex.rgb*uTint*uIntensity;',
        '  col+=vec3(0.26,0.58,0.86)*sweep*(0.32+0.68*lum);',
        '  col*=scan*(1.0-0.3*trigger);',
        '  float flicker=0.96+0.04*sin(t*2.3+seed*11.0);',
        '  float a=clamp(tex.a*scan*(0.92-0.2*trigger)*uOpacity,0.0,1.0);',
        '  gl_FragColor=vec4(col*a*flicker*1.18, a*flicker);',
        '}'
      ].join('\n')
    })
    holoMats.push(mat)
    return mat
  }
  const ads = roots.holo_ad
  const bbTex = makeBillboardTexture(T, 'noodleAlt')
  const bbMat = imageMat(bbTex, { intensity: 1.35, fog: false })
  // screen mounted on the face of the central far tower, facing the street (+Z)
  box(ads, 12.8, 6.7, 0.35, M.metalDark, 1.0, 35.6, -73.45, { cast: false })
  plane(ads, 12.25, 6.12, bbMat, 1.0, 35.6, -73.26, { receive: false })
  box(ads, 12.8, 0.12, 0.25, glowMat('#7fe8ff', 2.0), 1.0, 39.02, -73.23, { cast: false })
  box(ads, 12.8, 0.12, 0.25, glowMat('#ff6bb8', 2.0), 1.0, 32.18, -73.23, { cast: false })
  // translucent "digital geisha" hologram rising in front of the right-hand megatower
  const idolTex = makeHoloTexture(T, 'idol')
  const idolMat = holoMaterial(idolTex, { intensity: 1.08, seed: 0.32 })
  const idol = plane(ads, 11.4, 18.2, idolMat, 16.0, 36.3, -51.62, { receive: false, renderOrder: 4 })
  idol.userData.holoPlane = true
  // projection emitters along its base
  for (let i = 0; i < 5; i++) box(ads, 0.25, 0.18, 0.6, glowMat('#7be9ff', 2.3), 11.6 + i * 2.2, 26.5, -51.42, { cast: false })
  // koi hologram floating over the T-junction
  const koiTex = makeHoloTexture(T, 'koi')
  const koiMat = holoMaterial(koiTex, { intensity: 1.12, seed: 0.71 })
  const koi = plane(ads, 9.2, 9.2, koiMat, -5.2, 25.6, -44.0, { receive: false, renderOrder: 4 })
  // a small projection disk beneath it
  const koiBase = new T.Mesh(new T.RingGeometry(1.3, 1.56, 40), glowMat('#75e7ff', 1.6, { transparent: true, opacity: 0.5, fog: false, side: T.DoubleSide, additive: true, depthWrite: false }))
  koiBase.rotation.x = -PI / 2; koiBase.position.set(-5.2, 20.35, -44.0); ads.add(koiBase)
  anim.push(t => {
    idol.position.y = 36.3 + Math.sin(t * 0.21) * 0.24
    koi.position.y = 25.6 + Math.sin(t * 0.33 + 0.4) * 0.38
    koi.rotation.z = Math.sin(t * 0.26) * 0.028
    koiBase.position.y = 20.35 + Math.sin(t * 0.33 + 0.4) * 0.08
  })

  // -------------------------------------------------------------------------
  //  Sky traffic (short-range shuttles; full paths added in dynamics pass)
  // -------------------------------------------------------------------------
  const traffic = roots.sky_traffic
  function skyVehicle(color, scale = 1) {
    const g = new T.Group()
    const bodyMat = new T.MeshStandardMaterial({ color: '#26333f', roughness: 0.3, metalness: 0.9, envMapIntensity: 1.3 })
    box(g, 1.7, 0.34, 0.64, bodyMat, 0, 0, 0, { radius: 0.15 })
    box(g, 0.85, 0.22, 0.42, M.glassDark, 0.1, 0.22, 0, { radius: 0.08 })
    box(g, 0.4, 0.16, 1.5, M.metalDark, -0.2, -0.02, 0, { radius: 0.06 })
    box(g, 0.09, 0.11, 0.55, glowMat(color, 3.0, { fog: false }), 0.87, -0.02, 0.16, { cast: false })
    box(g, 0.09, 0.11, 0.55, glowMat(color, 3.0, { fog: false }), 0.87, -0.02, -0.16, { cast: false })
    const tail = glowMat('#ff3d33', 3.0, { fog: false })
    box(g, 0.04, 0.08, 0.3, tail, -0.86, 0.02, 0.16, { cast: false })
    box(g, 0.04, 0.08, 0.3, tail, -0.86, 0.02, -0.16, { cast: false })
    g.scale.setScalar(scale)
    traffic.add(g)
    return g
  }
  const skyVehicles = [
    { g: skyVehicle('#79e9ff', 1.6), a: [-34, 37, -46], b: [26, 41, -47], speed: 0.026, phase: 0.2 },
    { g: skyVehicle('#ff5cb8', 1.35), a: [26, 48, -49], b: [-28, 45, -47], speed: 0.022, phase: 0.62 },
    { g: skyVehicle('#ffd38a', 1.25), a: [-44, 29, -42], b: [-4, 26, -47], speed: 0.025, phase: 0.1 },
    { g: skyVehicle('#79e9ff', 1.15), a: [-30, 34, -36], b: [24, 38, -39], speed: 0.029, phase: 0.77 },
    { g: skyVehicle('#ff80c0', 1.0), a: [24, 56, -47], b: [-22, 53, -45], speed: 0.019, phase: 0.43 },
    { g: skyVehicle('#ffd38a', 0.95), a: [39, 31, -49], b: [7, 33, -46], speed: 0.031, phase: 0.35 }
  ]

  // -------------------------------------------------------------------------
  //  Puddles: one masked planar reflection for the whole street + live rain rings
  // -------------------------------------------------------------------------
  const puddleSpecs = [
    { x: 0.35, z: 8.1, rx: 1.72, rz: 2.55, phase: 0.4 },
    { x: -1.75, z: 3.45, rx: 0.72, rz: 1.42, phase: 1.7 },
    { x: 1.45, z: -1.35, rx: 1.28, rz: 2.12, phase: 0.8 },
    { x: -0.55, z: -8.55, rx: 1.5, rz: 2.3, phase: 2.3 },
    { x: 1.72, z: -12.7, rx: 0.68, rz: 1.32, phase: 5.2 },
    { x: -2.06, z: -13.7, rx: 0.42, rz: 0.86, phase: 0.1 },
    { x: 1.95, z: 17.0, rx: 1.05, rz: 1.4, phase: 3.0 },
    { x: -0.75, z: -19.0, rx: 0.6, rz: 1.1, phase: 4.3 }
  ]
  const PW = 1024, PH = 2048, PX0 = -18, PX1 = 18, PZ0 = -28, PZ1 = 28
  const maskCanvas = document.createElement('canvas')
  maskCanvas.width = PW; maskCanvas.height = PH
  const mx = maskCanvas.getContext('2d')
  mx.fillStyle = '#000'; mx.fillRect(0, 0, PW, PH)
  function blobPath(ctx, s, scale = 1) {
    const cx = (s.x - PX0) / (PX1 - PX0) * PW
    const cy = (PZ1 - s.z) / (PZ1 - PZ0) * PH
    const rx = s.rx * PW / (PX1 - PX0) * scale
    const rz = s.rz * PH / (PZ1 - PZ0) * scale
    ctx.beginPath()
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * PI * 2
      const f = 1 + 0.15 * Math.sin(a * 3 + s.phase) + 0.075 * Math.sin(a * 5 + s.phase * 2.8) + 0.045 * Math.cos(a * 8 - s.phase)
      const px = cx + Math.cos(a) * rx * f, py = cy + Math.sin(a) * rz * f
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py)
    }
    ctx.closePath()
  }
  // soft wet halo then a brighter irregular core
  mx.save(); mx.filter = 'blur(26px)'; mx.fillStyle = 'rgba(255,255,255,.55)'
  for (const s of puddleSpecs) { blobPath(mx, s, 1.12); mx.fill() }
  mx.restore()
  mx.save(); mx.filter = 'blur(5px)'; mx.fillStyle = '#ffffff'
  for (const s of puddleSpecs) { blobPath(mx, s, 1.0); mx.fill() }
  mx.restore()
  // a few tiny detached satellite puddles connect the larger pools
  mx.save(); mx.fillStyle = '#d8d8d8'
  for (const [x, z, rx, rz] of [[1.2, 5.95, 0.34, 0.55], [-2.2, 6.0, 0.25, 0.52], [0.25, 1.1, 0.45, 0.4], [-1.25, 0.1, 0.3, 0.45], [0.85, -4.8, 0.35, 0.55], [-1.9, -6.2, 0.28, 0.42], [0.8, -10.7, 0.3, 0.5], [-2.1, -10.4, 0.22, 0.35]]) { blobPath(mx, { x, z, rx, rz, phase: x * 1.4 }, 1); mx.fill() }
  mx.restore()
  const puddleMask = new T.CanvasTexture(maskCanvas)
  puddleMask.colorSpace = T.NoColorSpace
  puddleMask.minFilter = T.LinearFilter
  puddleMask.magFilter = T.LinearFilter
  puddleMask.needsUpdate = true
  const PuddleShader = {
    name: 'NeonPuddleReflection',
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      uTime: { value: 0 }, uMask: { value: null }, uWet: { value: 1.0 }
    },
    vertexShader: [
      'uniform mat4 textureMatrix; varying vec4 vProj; varying vec2 vUv; varying vec3 vWorld;',
      'void main(){ vUv=uv; vProj=textureMatrix*vec4(position,1.0); vec4 wp=modelMatrix*vec4(position,1.0); vWorld=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }'
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 color; uniform sampler2D tDiffuse; uniform sampler2D uMask; uniform float uTime; uniform float uWet;',
      'varying vec4 vProj; varying vec2 vUv; varying vec3 vWorld;',
      'float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }',
      'float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y); }',
      'void main(){',
      '  float m=texture2D(uMask,vUv).r; float mask=smoothstep(0.025,0.72,m); if(mask<0.005) discard;',
      '  vec2 p=vWorld.xz;',
      '  float wave=sin(p.x*6.2+uTime*1.25)*sin(p.y*4.8-uTime*0.95);',
      '  vec2 shimmer=vec2(sin(p.y*17.0+uTime*2.2), cos(p.x*14.0-uTime*1.85))*(0.00075+0.0010*mask);',
      '  shimmer+=vec2(wave,-wave)*0.00125;',
      '  vec2 uv=vProj.xy/vProj.w+shimmer;',
      '  vec3 refl=texture2D(tDiffuse,uv).rgb;',
      '  vec3 V=normalize(cameraPosition-vWorld);',
      '  float fres=pow(1.0-clamp(V.y,0.0,1.0),2.3);',
      '  vec3 deep=vec3(0.0025,0.006,0.014);',
      '  vec3 col=mix(deep,refl*color*0.9,mix(0.34,0.96,clamp(0.22+fres,0.0,1.0)));',
      '  col+=vec3(0.005,0.011,0.022)*(0.3+fres)*(0.65+0.35*wave);',
      '  // tiny micro-ripples that catch taxi / sign lights',
      '  float micro=pow(max(0.0,sin(p.x*37.0+uTime*3.1)*sin(p.y*31.0-uTime*2.4)),24.0);',
      '  col+=vec3(0.08,0.13,0.19)*micro*0.2*mask;',
      '  float a=smoothstep(0.02,0.62,m);',
      '  gl_FragColor=vec4(col,a*uWet);',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}'
    ].join('\n')
  }
  const reflector = new Reflector(new T.PlaneGeometry(36, 56), {
    clipBias: 0.002, textureWidth: 1536, textureHeight: 1536, color: '#8ea9c3',
    shader: PuddleShader, multisample: 0
  })
  reflector.rotation.x = -PI / 2
  reflector.position.set(0, 0.041, 0)
  reflector.material.transparent = true
  reflector.material.depthWrite = false
  reflector.material.side = T.DoubleSide
  reflector.material.uniforms.uMask.value = puddleMask
  reflector.material.uniforms.uTime.value = 0
  reflector.renderOrder = 2
  roots.puddle_plaza.add(reflector)
  const puddleMat = reflector.material
  // Performance fallback: when the visitor selects power-saver quality the
  // expensive planar render pass is swapped for this dark wet-mask sheet.
  const lowPuddleProxy = new T.Mesh(new T.PlaneGeometry(36, 56), new T.MeshBasicMaterial({
    map: puddleMask, color: '#122a40', transparent: true, opacity: 0.5, depthWrite: false, toneMapped: true, fog: true
  }))
  lowPuddleProxy.rotation.x = -PI / 2; lowPuddleProxy.position.set(0, 0.04, 0); lowPuddleProxy.visible = false; lowPuddleProxy.renderOrder = 2
  roots.puddle_plaza.add(lowPuddleProxy)

  // Rain rings: GPU-instanced expanding rings with independent periods.
  const RIPPLE_COUNT = 54
  const rippleGeo = new T.PlaneGeometry(1, 1)
  rippleGeo.rotateX(-PI / 2)
  const ripSeed = new Float32Array(RIPPLE_COUNT), ripRate = new Float32Array(RIPPLE_COUNT)
  for (let i = 0; i < RIPPLE_COUNT; i++) {
    const s = puddleSpecs[Math.floor(rand() * 5)] // only the five near pools, all inside the hero frame
    const a = rand() * PI * 2, rr = Math.sqrt(rand()) * 0.82
    const x = s.x + Math.cos(a) * s.rx * rr, z = s.z + Math.sin(a) * s.rz * rr
    const sx = (0.38 + rand() * 0.46) * Math.min(1.1, s.rx)
    const sz = (0.38 + rand() * 0.46) * Math.min(1.1, s.rx)
    const mtx = new T.Matrix4().compose(V3(x, 0.058, z), new T.Quaternion(), V3(sx, 1, sz))
    rippleGeo.setMatrixAt ? null : null
    ripSeed[i] = rand(); ripRate[i] = 0.38 + rand() * 0.36
    if (!rippleGeo.userData.matrices) rippleGeo.userData.matrices = []
    rippleGeo.userData.matrices.push(mtx)
  }
  rippleGeo.setAttribute('aSeed', new T.InstancedBufferAttribute(ripSeed, 1))
  rippleGeo.setAttribute('aRate', new T.InstancedBufferAttribute(ripRate, 1))
  const rippleMat = new T.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new T.Color('#c4e2ff').multiplyScalar(1.35) } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: [
      'attribute float aSeed; attribute float aRate; uniform float uTime; varying vec2 vUv; varying float vPhase;',
      'void main(){ vUv=uv; float ph=fract(uTime*aRate+aSeed); vPhase=ph; vec3 p=position; float s=0.06+ph*0.94; p.xz*=s;',
      '  vec4 mv=modelViewMatrix*instanceMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; }'
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uColor; varying vec2 vUv; varying float vPhase;',
      'void main(){ float d=length(vUv-0.5)*2.0;',
      '  float ring=smoothstep(0.075,0.0,abs(d-0.80)) + smoothstep(0.04,0.0,abs(d-0.52))*0.28;',
      '  float a=ring*pow(1.0-vPhase,1.7)*0.9; if(a<0.004) discard;',
      '  gl_FragColor=vec4(uColor*a,a); }'
    ].join('\n')
  })
  const ripples = new T.InstancedMesh(rippleGeo, rippleMat, RIPPLE_COUNT)
  ripples.frustumCulled = false
  ripples.renderOrder = 3
  ripples.castShadow = false; ripples.receiveShadow = false
  roots.puddle_plaza.add(ripples)
  for (let i = 0; i < RIPPLE_COUNT; i++) {
    ripples.setMatrixAt(i, rippleGeo.userData.matrices[i])
  }
  if (rippleGeo.attributes.instanceMatrix) rippleGeo.attributes.instanceMatrix.needsUpdate = true
  ripples.instanceMatrix.needsUpdate = true

  // -------------------------------------------------------------------------
  //  Street furniture: guard rails, A-frame, bollards, crates, bins, cones
  // -------------------------------------------------------------------------
  const furn = roots.street_furniture
  function guardRail(x, zc, len) {
    const g = new T.Group(); furn.add(g)
    for (const h of [0.48, 0.94]) tubeBetween(g, [x, h + 0.12, zc - len / 2], [x, h + 0.12, zc + len / 2], 0.027, M.metal, 7)
    for (let i = 0; i <= Math.floor(len / 1.5); i++) {
      const z = zc - len / 2 + i * (len / Math.floor(len / 1.5))
      tubeBetween(g, [x, 0.125, z], [x, 1.08, z], 0.033, M.metalDark, 7)
      cyl(g, 0.06, 0.075, 0.035, 10, M.metalRust, x, 0.14, z, { cast: false })
      cyl(g, 0.07, 0.07, 0.025, 10, M.paintCyan, x, 1.08, z, { cast: false })
    }
    // bent warning reflector centered on guard rail
    const plateTex = stripBannerTex()
    const p = plane(g, 0.8, 0.19, imageMat(plateTex, { intensity: 1.1 }), x + 0.033, 0.73, zc, { ry: -PI / 2, receive: false })
    p.castShadow = false
  }
  function stripBannerTex() {
    return makeSignTexture(T, { width: 512, height: 128, lines: ['雨夜路滑  ·  WET ROAD'], color: '#ffd074', bg: '#141b20', border: null, font: 'cn', fontSize: 50, wear: 0.45, sideMarks: false, glow: false })
  }
  guardRail(-3.72, 15.2, 4.3)
  guardRail(3.72, 14.6, 4.1)
  guardRail(3.72, -12.4, 3.5)
  guardRail(-3.72, 2.2, 1.9)
  guardRail(-3.72, -24.7, 3.2)
  guardRail(3.72, -24.9, 2.9)
  // bollards define the threshold without sealing the street
  function bollard(x, z, h = 0.76) {
    const g = new T.Group(); g.position.set(x, 0.121, z); furn.add(g)
    cyl(g, 0.075, 0.095, h, 14, M.metalDark, 0, h / 2, 0)
    cyl(g, 0.093, 0.093, 0.055, 14, M.paintAmber, 0, h * 0.68, 0, { cast: false })
    cyl(g, 0.09, 0.09, 0.028, 14, M.rubber, 0, h - 0.02, 0)
    const c = new T.Mesh(new T.SphereGeometry(0.064, 14, 8), M.paintAmber); c.position.y = h + 0.025; c.scale.y = 0.65; c.castShadow = false; g.add(c)
    return g
  }
  for (const [x, z] of [[-3.78, 21.0], [-3.78, 20.1], [-3.78, 19.2], [3.78, 20.9], [3.78, 20.0], [3.78, 19.1], [-3.78, 3.35], [3.78, 2.0], [3.78, -20.8], [-3.78, -20.8]]) bollard(x, z)

  // A-frame menu board outside the ramen shop
  const aframe = new T.Group()
  aframe.position.set(-4.14, 0.17, -1.04)
  aframe.rotation.y = 0.62
  furn.add(aframe)
  const afTex = makeAframeTexture(T)
  const afMat = new T.MeshStandardMaterial({ map: afTex, roughness: 0.82, metalness: 0.02, emissive: '#ffb66d', emissiveIntensity: 0.13, color: '#f0eadf' })
  const afFront = plane(aframe, 0.64, 0.96, afMat, 0, 0.48, 0.13, { rx: -0.17 })
  const afBack = plane(aframe, 0.64, 0.96, afMat, 0, 0.48, -0.13, { rx: 0.17, ry: PI })
  for (const s of [-1, 1]) {
    box(aframe, 0.045, 1.05, 0.045, M.woodWarm, s * 0.335, 0.49, 0.13, { rx: -0.17 })
    box(aframe, 0.045, 1.05, 0.045, M.woodWarm, s * 0.335, 0.49, -0.13, { rx: 0.17 })
  }
  box(aframe, 0.7, 0.045, 0.2, M.woodDark, 0, 0.98, 0, { cast: false })
  box(aframe, 0.72, 0.035, 0.3, M.rubber, 0, 0.035, 0.14, { rx: -0.17, cast: false })
  box(aframe, 0.72, 0.035, 0.3, M.rubber, 0, 0.035, -0.14, { rx: 0.17, cast: false })

  // sidewalk bin + recycling bin
  function trashBin(x, z, labelColor = '#4f9d95') {
    const g = new T.Group(); g.position.set(x, 0.121, z); furn.add(g)
    cyl(g, 0.235, 0.215, 0.8, 20, M.metalRust, 0, 0.41, 0)
    cyl(g, 0.255, 0.255, 0.055, 20, M.metalDark, 0, 0.84, 0)
    const handle = new T.Mesh(new T.TorusGeometry(0.095, 0.017, 6, 16, PI), M.metal); handle.rotation.x = -PI / 2; handle.position.y = 0.87; g.add(handle)
    const band = cyl(g, 0.239, 0.239, 0.2, 20, new T.MeshStandardMaterial({ color: labelColor, roughness: 0.55, metalness: 0.2 }), 0, 0.5, 0, { open: true })
    const label = plane(g, 0.25, 0.16, imageMat(makeSignTexture(T, { width: 256, height: 144, lines: ['資源'], color: '#f1ead8', bg: '#243138', font: 'jp', fontSize: 76, wear: 0.2, sideMarks: false, glow: false }), { intensity: 0.8 }), 0, 0.5, 0.24, { receive: false })
    g.rotation.y = 0.25
    return g
  }
  trashBin(-4.22, 1.08, '#3d7f88')
  trashBin(-4.27, 1.68, '#88513c')
  // crates of empties stacked between shop and convenience store; another at the alley
  function beverageCrate(x, y, z, color, rot = 0, bottles = true) {
    const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = rot; furn.add(g)
    const pm = new T.MeshStandardMaterial({ color, roughness: 0.56, metalness: 0.04 })
    box(g, 0.5, 0.3, 0.38, pm, 0, 0.15, 0, { radius: 0.03 })
    box(g, 0.43, 0.025, 0.31, M.rubber, 0, 0.298, 0, { cast: false })
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.045, 0.31, 0.045, new T.MeshStandardMaterial({ color, roughness: 0.5 }), sx * 0.235, 0.155, sz * 0.17, { radius: 0.012, cast: false })
    if (bottles) for (let i = 0; i < 8; i++) {
      const px = -0.165 + (i % 4) * 0.11, pz = i < 4 ? -0.075 : 0.085
      const glassMat = i % 3 === 0 ? new T.MeshPhysicalMaterial({ color: '#255842', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.8, clearcoat: 1 }) : new T.MeshPhysicalMaterial({ color: '#503924', roughness: 0.14, metalness: 0.1, transparent: true, opacity: 0.86, clearcoat: 1 })
      cyl(g, 0.029, 0.033, 0.17, 10, glassMat, px, 0.37, pz, { cast: false })
      cyl(g, 0.015, 0.028, 0.055, 10, glassMat, px, 0.475, pz, { cast: false })
      cyl(g, 0.017, 0.017, 0.018, 10, M.metal, px, 0.51, pz, { cast: false })
    }
    return g
  }
  beverageCrate(-4.22, 0.121, 2.28, '#a67828', 0.08)
  beverageCrate(-4.22, 0.42, 2.28, '#325a79', 0.04)
  beverageCrate(-4.22, 0.72, 2.27, '#9a4c2d', -0.06)
  beverageCrate(-4.22, 0.121, 2.7, '#6c7435', 0.14, false)
  beverageCrate(-4.26, 0.121, -10.1, '#8a5b28', -0.05)
  beverageCrate(-4.28, 0.42, -10.07, '#375d7e', 0.08)
  // flattened cardboard and boxes beside the vending machine
  const cardboard = new T.MeshStandardMaterial({ color: '#7c5b3d', roughness: 0.88 })
  const tape = new T.MeshStandardMaterial({ color: '#b9a172', roughness: 0.5 })
  box(furn, 0.58, 0.4, 0.46, cardboard, 4.46, 0.32, 8.46, { ry: 0.18 })
  box(furn, 0.05, 0.405, 0.47, tape, 4.46, 0.32, 8.46, { ry: 0.18, cast: false })
  box(furn, 0.41, 0.3, 0.35, cardboard, 4.55, 0.67, 8.5, { ry: -0.14 })
  box(furn, 0.7, 0.035, 0.52, cardboard, 4.38, 0.142, 9.12, { ry: -0.08, cast: false })
  // traffic cones near the roadworks / annex
  function cone(x, z, lean = 0) {
    const g = new T.Group(); g.position.set(x, 0.121, z); g.rotation.z = lean; furn.add(g)
    box(g, 0.4, 0.045, 0.4, M.rubber, 0, 0.022, 0, { radius: 0.02 })
    const m = new T.Mesh(new T.ConeGeometry(0.155, 0.56, 20, 1, true), new T.MeshStandardMaterial({ color: '#e85e25', roughness: 0.52 }))
    m.position.y = 0.33; m.castShadow = true; g.add(m)
    cyl(g, 0.1, 0.12, 0.11, 20, new T.MeshStandardMaterial({ color: '#ece3cd', roughness: 0.5 }), 0, 0.34, 0, { open: true, cast: false })
    return g
  }
  cone(3.97, -13.4); cone(4.04, -12.76); cone(-3.87, -20.1)
  // trash bags heaped near the side of the shop
  const bagMat = new T.MeshStandardMaterial({ color: '#0c1016', roughness: 0.27, metalness: 0.02, envMapIntensity: 1.15 })
  for (const [x, y, z, s, ry] of [[-4.25, 0.4, 2.98, 0.34, 0.3], [-4.38, 0.351, 3.15, 0.28, 1.2], [-4.05, 0.326, 3.18, 0.25, 2.1], [-4.35, 0.66, 3.04, 0.24, 0.6]]) {
    const b = new T.Mesh(new T.SphereGeometry(s, 14, 10), bagMat)
    b.position.set(x, y, z); b.scale.set(1, 0.82, 1.08); b.rotation.y = ry; b.castShadow = true; b.receiveShadow = true; furn.add(b)
    const knot = new T.Mesh(new T.ConeGeometry(s * 0.26, s * 0.35, 7), bagMat); knot.position.set(x, y + s * 0.76, z); knot.rotation.z = 0.2; furn.add(knot)
  }
  // small litter: cans, paper cups and a couple of bottle caps in the gutters
  const litterMats = [new T.MeshStandardMaterial({ color: '#c4c6b6', roughness: 0.35, metalness: 0.7 }), new T.MeshStandardMaterial({ color: '#b34330', roughness: 0.42, metalness: 0.3 }), new T.MeshStandardMaterial({ color: '#dfd5bd', roughness: 0.7 }), new T.MeshStandardMaterial({ color: '#3c9eaa', roughness: 0.4, metalness: 0.3 })]
  for (let i = 0; i < 24; i++) {
    const side = i % 2 ? 1 : -1
    const z = -17 + rand() * 34
    const x = side * (2.84 + rand() * 0.13)
    if (i % 4 === 0) cyl(furn, 0.033, 0.033, 0.11, 10, litterMats[i % 4], x, 0.039, z, { rz: PI / 2, ry: rand() * PI })
    else if (i % 4 === 1) box(furn, 0.085, 0.008, 0.125, litterMats[2], x, 0.012, z, { ry: rand() * PI, cast: false })
    else { const m = cyl(furn, 0.036, 0.029, 0.13, 10, litterMats[i % 4], x, 0.071, z, { ry: rand() * PI }); m.rotation.z = (i % 3 - 1) * 0.18 }
  }

  // -------------------------------------------------------------------------
  //  Narrow service alley between the ramen shop and KAIJU repair
  // -------------------------------------------------------------------------
  const alley = roots.alley_structures
  const AZ = -7.99
  box(alley, 0.16, 8.6, 2.82, M.concrete, -9.86, 4.31, AZ)
  box(alley, 4.94, 0.24, 0.26, M.metalRust, -7.42, 8.42, -6.74)
  box(alley, 4.94, 0.24, 0.26, M.metalRust, -7.42, 8.42, -9.16)
  box(alley, 0.13, 0.2, 2.75, M.metalDark, -9.74, 5.38, AZ, { cast: false })
  // service hatch in the back wall
  box(alley, 0.055, 2.22, 1.03, M.metalRust, -9.77, 1.25, -8.02)
  box(alley, 0.04, 0.07, 1.15, M.metalLight, -9.725, 2.38, -8.02, { cast: false })
  box(alley, 0.05, 0.5, 0.42, M.concrete, -9.75, 0.38, -8.02, { cast: false })
  // cyan work-light above the hatch, casting a little spill into the alley
  box(alley, 0.08, 0.055, 0.72, glowMat('#65e8ff', 2.2), -9.7, 2.7, -8.02, { cast: false })
  const alleyLight = new T.PointLight('#57d9ef', 8, 6.0, 2); alleyLight.position.set(-9.1, 2.4, -8.0); alley.add(alleyLight)
  // two fat downpipes and an elbow bundle under the retrofit gantry
  cord(alley, [[-9.72, 0.03, -9.1], [-9.72, 4.8, -9.1], [-9.68, 8.15, -9.1], [-8.3, 8.15, -9.1]], 0.078, M.metalRust)
  cord(alley, [[-9.66, 0.03, -6.9], [-9.66, 6.2, -6.9], [-9.62, 7.55, -6.9], [-8.6, 7.55, -6.9]], 0.055, M.metal)
  for (const yy of [1.2, 3.0, 5.1, 7.3]) { cyl(alley, 0.105, 0.105, 0.13, 10, M.metalDark, -9.72, yy, -9.1); cyl(alley, 0.075, 0.075, 0.11, 10, M.metalDark, -9.66, yy + 0.16, -6.9) }
  tubeBetween(alley, [-9.72, 5.05, -9.1], [-8.3, 5.05, -8.55], 0.06, M.metal)
  tubeBetween(alley, [-8.3, 5.05, -8.55], [-8.3, 6.35, -8.55], 0.06, M.metal)
  // a wheezing line of small pipes along the back wall
  for (let i = 0; i < 3; i++) tubeBetween(alley, [-9.78, 3.45 + i * 0.12, -9.32], [-9.78, 3.45 + i * 0.12, -6.72], 0.03 + i * 0.006, i === 1 ? M.brass : M.metalDark)
  // dumpster with an ajar lid and bottles perched on the lip
  const dumpster = new T.Group(); dumpster.position.set(-8.12, 0.025, -7.73); alley.add(dumpster)
  box(dumpster, 1.54, 0.98, 0.86, M.metalRust, 0, 0.58, 0, { radius: 0.045 })
  const lid = box(dumpster, 1.59, 0.075, 0.92, M.metalDark, 0, 1.1, -0.05, { rx: -0.24 })
  box(dumpster, 1.1, 0.035, 0.05, M.metal, 0, 0.9, 0.45, { cast: false })
  box(dumpster, 0.9, 0.06, 0.05, M.metal, 0.38, 0.92, 0.445, { cast: false })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = cyl(dumpster, 0.11, 0.11, 0.08, 12, M.rubber, sx * 0.56, 0.12, sz * 0.33, { rz: PI / 2 }); w.castShadow = false }
  const dLabel = plane(dumpster, 0.62, 0.3, imageMat(makeSignTexture(T, { width: 384, height: 192, lines: ['廃棄物'], sub: '02-WARD · NIGHT COLLECTION', color: '#d9e9ca', bg: '#1c2e28', font: 'jp', fontSize: 70, subSize: 22, wear: 0.7, sideMarks: false, border: null }), { intensity: 0.72 }), 0, 0.62, 0.435, { receive: false })
  // stained cardboard and bottle crates tucked by the dumpster
  for (let i = 0; i < 3; i++) box(alley, 0.58 - i * 0.05, 0.32, 0.44, cardboard, -9.2, 0.19 + i * 0.31, -6.97 + (i % 2) * 0.04, { ry: 0.14 + i * 0.12, rx: (i % 2 ? 0.04 : -0.03) })
  box(alley, 0.65, 0.015, 0.48, cardboard, -6.6, 0.018, -9.1, { ry: -0.28, cast: false })
  for (let i = 0; i < 3; i++) { const b = cyl(alley, 0.028, 0.032, 0.16, 8, i === 0 ? M.metalRust : M.metalDark, -7.55 + i * 0.12, 1.22, -7.75, { rz: (i - 1) * 0.2 }); b.castShadow = false }
  // wall-mounted vent fan on the repair shop's alley wall
  const alleyFan = new T.Group(); alleyFan.position.set(-7.1, 4.82, -9.33); alley.add(alleyFan)
  box(alleyFan, 0.95, 0.72, 0.26, M.metalDark, 0, 0, 0, { radius: 0.03 })
  const afRing = new T.Mesh(new T.TorusGeometry(0.245, 0.035, 8, 28), M.metal); afRing.position.z = 0.14; alleyFan.add(afRing)
  const afBlade = new T.Group(); afBlade.position.z = 0.13; alleyFan.add(afBlade)
  afBlade.userData.noMerge = true
  for (let i = 0; i < 4; i++) { const b = box(afBlade, 0.19, 0.06, 0.015, M.metalRust, 0.115 * Math.cos(i * PI / 2), 0.115 * Math.sin(i * PI / 2), 0, { rz: i * PI / 2 + 0.34, cast: false }); b.geometry.translate(0.08, 0, 0) }
  anim.push((t) => { afBlade.rotation.z = -t * 2.2 })
  box(alleyFan, 1.08, 0.06, 0.32, M.metalRust, 0, -0.4, 0.02, { cast: false })
  // service ladder up to the roofs
  for (const z of [-9.23, -8.67]) tubeBetween(alley, [-9.67, 0.04, z], [-9.67, 8.22, z], 0.028, M.metalRust, 7)
  for (let i = 0; i < 25; i++) tubeBetween(alley, [-9.67, 0.24 + i * 0.326, -9.23], [-9.67, 0.24 + i * 0.326, -8.67], 0.019, M.metalRust, 6)
  for (const yy of [2.4, 4.5, 6.6]) { tubeBetween(alley, [-9.67, yy, -9.25], [-9.82, yy, -9.25], 0.026, M.metalDark, 6); tubeBetween(alley, [-9.67, yy, -8.65], [-9.82, yy, -8.65], 0.026, M.metalDark, 6) }
  // sagging cable and one warm bulb across the alley, making the gap feel lived-in
  cord(alley, [[-9.8, 4.55, -6.58], [-7.45, 3.95, -7.95], [-4.98, 4.85, -9.27]], 0.016, M.rubber, 22, 5)
  const alleyBulb = new T.Mesh(new T.SphereGeometry(0.065, 12, 8), glowMat('#ffbe72', 3.2, { fog: false })); alleyBulb.position.set(-7.45, 3.88, -7.95); alley.add(alleyBulb)
  tubeBetween(alley, [-7.45, 3.96, -7.95], [-7.45, 4.16, -7.95], 0.018, M.metalDark, 6)
  const alleyWarm = new T.PointLight('#ffae63', 5.5, 4.2, 2); alleyWarm.position.set(-7.45, 3.76, -7.95); alley.add(alleyWarm)
  // small side door with a tiny sign
  const sideDoor = plane(alley, 0.54, 0.34, imageMat(makeSignTexture(T, { width: 384, height: 240, lines: ['夜鳴 裏口'], sub: 'STAFF ONLY', color: '#ffbf70', subColor: '#e6f5ff', bg: '#29120c', font: 'jp', fontSize: 66, subSize: 24, wear: 0.7, sideMarks: false }), { intensity: 1.0, fog: false }), -9.765, 2.02, -8.0, { ry: PI / 2, receive: false })

  // -------------------------------------------------------------------------
  //  Glazed pedestrian skybridge with a return stair — third layer over the street
  // -------------------------------------------------------------------------
  const bridge = roots.pedestrian_bridge
  const BZ = -24.9
  box(bridge, 10.3, 0.27, 1.82, M.metalDark, 0.075, 6.36, BZ, { radius: 0.045 })
  box(bridge, 9.9, 0.035, 1.45, M.metal, 0.05, 6.515, BZ, { cast: false })
  for (const s of [-1, 1]) {
    plane(bridge, 9.86, 1.78, M.glass, 0.05, 7.47, BZ + s * 0.89, { ry: s < 0 ? PI : 0, cast: false, receive: false, renderOrder: 4 })
    for (let x = -4.8; x <= 4.9; x += 1.38) {
      box(bridge, 0.095, 1.96, 0.095, M.metalDark, x, 7.45, BZ + s * 0.9)
      const b0 = box(bridge, 0.15, 0.14, 0.15, M.metalRust, x, 6.53, BZ + s * 0.9, { cast: false })
    }
    box(bridge, 10.08, 0.11, 0.12, M.metalRust, 0.05, 8.43, BZ + s * 0.9)
    box(bridge, 10.2, 0.08, 0.11, M.metalDark, 0.05, 6.55, BZ + s * 0.93, { cast: false })
  }
  box(bridge, 10.3, 0.11, 2.04, M.metalDark, 0.075, 8.56, BZ)
  for (let x = -4.8; x <= 4.9; x += 1.66) box(bridge, 0.06, 0.08, 1.98, M.metalRust, x, 8.47, BZ, { cast: false })
  box(bridge, 9.38, 0.045, 0.11, glowMat('#7ce8f8', 2.2), 0.05, 8.39, BZ, { cast: false })
  box(bridge, 9.62, 0.027, 0.07, glowMat('#ffbd78', 1.8), 0.05, 6.54, BZ + 0.62, { cast: false })
  // portal frames touch the corner buildings flush
  for (const [x, w] of [[-4.985, 0.16], [5.135, 0.16]]) {
    box(bridge, w, 3.2, 2.08, M.metalDark, x, 7.12, BZ)
    box(bridge, w + 0.04, 0.16, 2.26, M.metalRust, x, 8.74, BZ, { cast: false })
    box(bridge, 0.055, 2.55, 0.17, glowMat('#78e6ff', 1.9), x + (x < 0 ? 0.1 : -0.1), 7.25, BZ + 1.03, { cast: false })
  }
  const bridgeSignTex = makeSignTexture(T, { width: 768, height: 128, lines: ['SKYWALK 02  /  ↗  NIGHT ARCADE'], color: '#8eeef8', bg: '#07121d', border: null, font: 'display', fontSize: 54, wear: 0.4, sideMarks: false })
  plane(bridge, 4.5, 0.74, imageMat(bridgeSignTex, { intensity: 1.55, fog: false }), 0.05, 7.87, BZ + 0.972, { receive: false })
  // slim columns down to the pavements
  for (const x of [-4.58, 4.55]) {
    box(bridge, 0.22, 5.97, 0.23, M.concrete, x, 3.105, x < 0 ? BZ : BZ - 0.52)
    box(bridge, 0.46, 0.24, 0.44, M.metalDark, x, 6.14, x < 0 ? BZ : BZ - 0.52)
    box(bridge, 0.27, 0.3, 0.27, new T.MeshStandardMaterial({ map: texHazard, roughness: 0.5 }), x, 0.3, x < 0 ? BZ : BZ - 0.52, { cast: false })
  }
  // steep return stair on the right pavement (26 risers, landing on the sidewalk)
  const stairX = 4.35
  for (let i = 0; i < 26; i++) {
    const topY = 0.14 + (i + 1) * 0.245, z = -20.22 - i * 0.17
    box(bridge, 0.88, 0.07, 0.23, i % 2 ? M.metal : M.metalDark, stairX, topY - 0.035, z, { cast: i > 20 })
    if (i % 2 === 0) box(bridge, 0.86, 0.04, 0.04, M.metalRust, stairX, topY - 0.015, z + 0.09, { cast: false })
  }
  const stairLen = Math.hypot(4.35, 6.37)
  const stairAng = Math.atan2(6.37, 4.35)
  for (const sx of [-0.43, 0.43]) {
    box(bridge, 0.085, 0.16, stairLen + 0.06, M.metalDark, stairX + sx, 3.37, -22.16, { rx: stairAng })
    tubeBetween(bridge, [stairX + sx, 1.22, -20.2], [stairX + sx, 7.45, -24.5], 0.034, M.metalRust, 7)
    tubeBetween(bridge, [stairX + sx, 0.72, -20.2], [stairX + sx, 6.95, -24.5], 0.022, M.metalDark, 6)
    for (let i = 0; i <= 6; i++) {
      const t = i / 6
      const z = -20.2 + (-24.5 + 20.2) * t, y = 0.14 + 6.37 * t
      tubeBetween(bridge, [stairX + sx, y, z], [stairX + sx, y + 1.08, z], 0.026, M.metalRust, 6)
    }
  }
  // small landing plate at the foot of the stair
  box(bridge, 0.95, 0.035, 0.56, M.metal, stairX, 0.1385, -19.92, { cast: false })

  // -------------------------------------------------------------------------
  //  Utility layer: pipes, AC condensers, signage hardware, cables, roof plant
  // -------------------------------------------------------------------------
  const utility = roots.utility_details
  const utilityFans = []
  function facadePipe(side, wallX, z, h, opts = {}) {
    const dir = side === 'left' ? 1 : -1
    const x = wallX + dir * 0.1
    const mat = opts.mat || M.metalRust
    cord(utility, [[x, opts.y0 ?? 0.16, z], [x, h * 0.62, z], [x, h - 0.45, z + 0.04], [x, h, z + (opts.out ?? 0.65)]], opts.r || 0.058, mat, 24, 7)
    for (let yy = 1.2; yy < h - 0.4; yy += 2.05) cyl(utility, (opts.r || 0.058) + 0.028, (opts.r || 0.058) + 0.028, 0.1, 10, M.metalDark, x, yy, z)
    if (opts.valve) {
      const v = new T.Mesh(new T.TorusGeometry(0.15, 0.025, 6, 18), M.metal); v.rotation.x = PI / 2; v.position.set(x + dir * 0.13, opts.valve, z); utility.add(v)
      tubeBetween(utility, [x, opts.valve, z], [x + dir * 0.13, opts.valve, z], 0.035, M.metal, 6)
      for (let k = 0; k < 3; k++) { const sp = box(utility, 0.28, 0.025, 0.025, M.metal, x + dir * 0.13, opts.valve, z, { cast: false }); sp.rotation.z = k * PI / 3 }
    }
  }
  facadePipe('left', -4.7, 3.28, 11.1, { valve: 2.15, mat: M.metalRust })
  facadePipe('left', -4.7, 14.0, 11.05, { mat: M.metal, r: 0.045, out: 0.35 })
  facadePipe('left', -5.1, -21.45, 15.8, { valve: 1.9, mat: M.metalRust })
  facadePipe('left', -4.9, -9.72, 12.2, { mat: M.metal, r: 0.048, out: 0.3 })
  facadePipe('left', -4.9, -16.55, 12.25, { valve: 2.2 })
  facadePipe('right', 4.95, 4.57, 15.1, { mat: M.metalRust, valve: 2.0 })
  facadePipe('right', 4.95, 15.45, 15.2, { mat: M.metal, r: 0.05, out: 0.45 })
  facadePipe('right', 5.0, -10.4, 23.6, { mat: M.metalRust, valve: 2.2 })
  facadePipe('right', 5.0, 0.78, 23.55, { mat: M.metal, r: 0.048, out: 0.3 })
  facadePipe('right', 5.25, -21.6, 17.0, { mat: M.metalRust })

  // horizontal service bundle over the repair shop
  cord(utility, [[-4.82, 5.45, -16.45], [-4.82, 5.45, -13.2], [-4.82, 5.55, -10.0]], 0.052, M.metalRust, 24, 6)
  cord(utility, [[-4.78, 5.72, -16.45], [-4.78, 5.72, -12.8], [-4.78, 5.7, -10.0]], 0.028, M.brass, 22, 6)
  // big louvered ventilation intake on the repair shop facade
  const ventG = new T.Group(); ventG.position.set(-4.86, 7.0, -15.55); utility.add(ventG)
  box(ventG, 0.13, 1.12, 1.42, M.metalDark, 0, 0, 0, { radius: 0.025 })
  for (let i = 0; i < 8; i++) { const sl = box(ventG, 0.045, 0.055, 1.25, M.metalRust, 0.078, 0.42 - i * 0.12, 0, { rz: -0.35, cast: false }); sl.rotation.y = 0 }
  const ventFan = new T.Group(); ventFan.position.set(-4.775, 7.0, -15.55); utility.add(ventFan)
  ventFan.userData.noMerge = true
  for (let i = 0; i < 4; i++) { const bl = box(ventFan, 0.03, 0.1, 0.45, M.metal, 0, 0, 0, { rz: i * PI / 2, cast: false }); bl.geometry.translate(0, 0.27, 0) }
  anim.push((t) => { ventFan.rotation.x = -t * 1.25 })

  function acUnit(side, wallX, z, y, opts = {}) {
    const dir = side === 'left' ? 1 : -1
    const depth = opts.depth || 0.38, hh = opts.h || 0.56, ww = opts.w || 0.8
    const cx = wallX + dir * (depth / 2 + 0.004)
    const g = new T.Group(); g.position.set(cx, y, z); utility.add(g)
    box(g, depth, hh, ww, opts.mat || M.metalLight, 0, 0, 0, { radius: 0.035 })
    const fx = dir * (depth / 2 + 0.012)
    const fanBg = cyl(g, 0.2, 0.2, 0.022, 22, M.blackPlastic, fx, -0.02, -0.11, { rz: PI / 2, cast: false })
    const fan = new T.Group(); fan.position.set(fx + dir * 0.02, -0.02, -0.11); g.add(fan)
    for (let i = 0; i < 3; i++) { const blade = box(fan, 0.018, 0.11, 0.19, M.metalDark, 0, 0.075, 0.05, { rx: 0.35, cast: false }); blade.geometry.translate(0, 0, 0); const piv = new T.Group(); piv.rotation.x = i * PI * 2 / 3; piv.add(blade); fan.add(piv); fan.remove(blade); blade.position.set(0, 0.075, 0.05); piv.add(blade) }
    const ring = new T.Mesh(new T.TorusGeometry(0.2, 0.022, 6, 24), M.metalDark); ring.rotation.y = PI / 2; ring.position.set(fx + dir * 0.032, -0.02, -0.11); g.add(ring)
    const grille = new T.Group(); grille.position.set(fx + dir * 0.035, -0.02, -0.11); g.add(grille)
    for (let i = -2; i <= 2; i++) { const bar = box(grille, 0.018, 0.022, 0.37, M.metalRust, 0, i * 0.07, 0, { rx: 0.0, rz: 0.3, cast: false }) }
    // side grille slots
    for (let i = 0; i < 5; i++) box(g, depth + 0.008, 0.018, ww * 0.22, M.metalDark, 0, -0.2 + i * 0.07, ww * 0.33, { cast: false })
    // rusted L brackets to the wall
    for (const sz of [-0.29, 0.29]) {
      box(g, depth * 0.72, 0.035, 0.04, M.metalRust, -dir * depth * 0.16, -hh / 2 - 0.045, sz, { cast: false })
      box(g, 0.035, 0.36, 0.04, M.metalRust, -dir * (depth / 2 + 0.005), -hh / 2 - 0.2, sz, { cast: false })
    }
    // little condensation stain pipe under the unit
    tubeBetween(g, [dir * 0.08, -hh / 2, ww * 0.24], [dir * 0.08, -hh / 2 - 0.34, ww * 0.24], 0.015, M.rubber, 6)
    fan.userData.noMerge = true
    utilityFans.push({ fan, speed: (opts.speed || 1.4) * (opts.reverse ? -1 : 1), phase: rand() * 6 })
    return g
  }
  acUnit('left', -4.7, 5.25, 5.42, { mat: M.metalRust }); acUnit('left', -4.7, 7.45, 5.34, { speed: 1.8 }); acUnit('left', -4.7, 11.7, 5.35, { mat: M.metalRust, reverse: true }); acUnit('left', -4.7, 12.75, 8.42, { w: 0.82, speed: 1.1 });
  acUnit('left', -4.79, 1.05, 6.25, { mat: M.metalRust, w: 0.72 }); // on ramen upper (upper facade begins x=-4.5 -> wall x=-4.5)
  // ramen upper facade wall sits at x=-4.5: move that condenser strictly onto the wall
  utility.children[utility.children.length - 1].position.x = -4.5 + 0.194; utilityFans[utilityFans.length - 1].fan.position.x = 0.21
  acUnit('right', 4.95, 6.4, 5.15, { mat: M.metalRust }); acUnit('right', 4.95, 8.7, 5.22, { speed: 1.6 }); acUnit('right', 4.95, 12.85, 7.4, { mat: M.metalRust, reverse: true }); acUnit('right', 4.95, 9.5, 10.3, { w: 0.85, speed: 1.2 });
  acUnit('right', 5.0, -8.95, 5.5, { mat: M.metalRust }); acUnit('right', 5.0, -2.9, 6.15, { speed: 1.7 }); acUnit('right', 5.0, 0.2, 10.25, { mat: M.metalRust, reverse: true }); acUnit('right', 5.0, -7.9, 11.9, { w: 0.8 });
  acUnit('left', -4.9, -15.75, 9.55, { mat: M.metalRust }); acUnit('left', -4.9, -11.1, 6.15, { speed: 1.5 }); acUnit('left', -5.1, -23.5, 9.45, { mat: M.metalRust, reverse: true }); acUnit('right', 5.25, -26.3, 8.2, { speed: 1.3 });

  // rooftop water tank, plant and antenna on the convenience-store block
  const roofTank = new T.Group(); roofTank.position.set(-9.45, 11.47, 10.25); utility.add(roofTank)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(roofTank, 0.06, 0.075, 0.58, 8, M.metalRust, sx * 0.62, 0.29, sz * 0.55)
  cyl(roofTank, 0.77, 0.77, 1.42, 22, M.metalRust, 0, 1.25, 0)
  cyl(roofTank, 0.8, 0.8, 0.08, 22, M.metalDark, 0, 1.99, 0)
  cyl(roofTank, 0.82, 0.82, 0.07, 22, M.metalDark, 0, 1.1, 0)
  cyl(roofTank, 0.82, 0.82, 0.07, 22, M.metalDark, 0, 0.65, 0)
  cyl(roofTank, 0.28, 0.36, 0.16, 14, M.metalDark, 0, 2.11, 0)
  cord(roofTank, [[0.7, 0.45, 0.2], [1.0, 0.45, 0.2], [1.0, 0.0, 0.2]], 0.045, M.metal, 14, 6)
  // a patchwork lean-to on the roof
  box(utility, 1.6, 0.09, 1.5, M.shutter, -5.8, 12.35, 11.4, { rz: -0.15 })
  for (const z of [10.75, 12.0]) cyl(utility, 0.045, 0.05, 1.15, 8, M.metalRust, -6.4, 11.85, z)
  // antenna and its beacons
  const mast = new T.Group(); mast.position.set(-5.3, 11.46, 13.2); utility.add(mast)
  cyl(mast, 0.055, 0.095, 5.25, 8, M.metalRust, 0, 2.62, 0)
  for (let i = 0; i < 4; i++) { box(mast, 1.8 - i * 0.27, 0.045, 0.045, M.metalDark, 0, 3.25 + i * 0.43, 0, { cast: false }); for (const sx of [-1, 1]) cyl(mast, 0.022, 0.022, 0.42, 6, M.metalDark, sx * (0.84 - i * 0.13), 3.46 + i * 0.43, 0) }
  const mastLamp = new T.Mesh(new T.SphereGeometry(0.075, 10, 7), glowMat('#ff473a', 4.5, { fog: false })); mastLamp.position.y = 5.36; mast.add(mastLamp)
  blinkers.push({ mat: mastLamp.material, base: 4.5, period: 1.85, phase: 1.1 })
  // silvery satellite dish bolted at the corner roof
  const dish = new T.Group(); dish.position.set(-5.55, 12.0, 9.3); utility.add(dish)
  cyl(dish, 0.035, 0.045, 0.8, 8, M.metalRust, 0, -.35, 0)
  const dishBowl = new T.Mesh(new T.SphereGeometry(0.52, 20, 10, 0, PI * 2, 0, PI * 0.28), M.metalLight)
  dishBowl.position.set(0.12, 0.15, 0); dishBowl.rotation.set(0.75, 0.2, -0.42); dishBowl.material.side = T.DoubleSide; dish.add(dishBowl)
  tubeBetween(dish, [0.1, 0.18, 0], [0.36, 0.34, 0.25], 0.02, M.metalDark, 6)
  // fire-escape ladder and cables are added in the facade-detail pass
  // extra roof antennae for the skyline silhouette
  for (const [x, y, z, hh] of [[-12.5, 86.5, -62, 11], [1.0, 76.5, -80, 10], [16.0, 69.2, -58, 8]]) {
    // already represented by tower spires; keep utility root independent from skyline owners
  }

  // overhead cables crossing the street at several heights (dark, thin, never blocking the shop sign)
  const cablePts = [
    [[-4.68, 5.22, 10.15], [-0.25, 4.46, 10.45], [4.92, 5.18, 10.75]],
    [[-4.68, 7.35, 6.9], [0.4, 6.58, 7.15], [4.92, 7.42, 7.4]],
    [[-4.68, 8.7, 13.85], [0.8, 7.62, 14.15], [4.92, 8.55, 14.55]],
    [[-4.5, 6.25, 2.0], [0.3, 5.37, 2.35], [4.95, 6.22, 2.8]],
    [[-4.84, 5.72, -11.6], [-0.2, 4.84, -10.4], [4.95, 5.9, -9.1]],
    [[-4.84, 7.88, -15.65], [-0.2, 6.85, -14.65], [4.98, 7.74, -13.65]],
    [[-4.84, 8.95, -11.2], [0.1, 8.05, -9.4], [4.95, 9.02, -7.6]],
    [[-4.6, 7.05, 0.9], [0.1, 6.58, 1.1], [4.92, 6.92, 1.5]]
  ]
  for (const [i, pts] of cablePts.entries()) cord(utility, pts, 0.018 + (i % 3) * 0.006, i % 2 ? M.rubber : M.metalDark, 20, 5)
  // two tiny string lights snagged on the lowest foreground cable
  for (const [x, y, z, c] of [[-2.55, 4.66, 10.32, '#ffc67d'], [-1.3, 4.52, 10.4, '#77e4f5'], [1.3, 4.62, 10.52, '#ffc67d']]) {
    const s = new T.Mesh(new T.SphereGeometry(0.045, 8, 6), glowMat(c, 2.6, { fog: false })); s.position.set(x, y, z); utility.add(s)
    tubeBetween(utility, [x, y + 0.03, z], [x, y + 0.2, z], 0.008, M.rubber, 4)
  }
  // drainpipes and a roof drain bucket on the arcade block, visible when orbiting
  cord(utility, [[4.86, 15.25, 15.7], [4.86, 15.6, 15.7], [4.86, 15.62, 14.6], [4.86, 14.0, 14.3]], 0.06, M.metalRust, 16, 6)

  // -------------------------------------------------------------------------
  //  Steam: soft GPU point sprites from pots, a roof exhaust stack and pavement vents
  // -------------------------------------------------------------------------
  const steamRoot = roots.steam
  const steamTimeUniforms = []
  const steamPxScale = { value: 700 }
  function steamEmitter({ count, origin, spread = [0.4, 0.05, 0.4], rise = 2.2, size = [0.28, 0.8], speed = [0.06, 0.1], opacity = 0.22, color = '#ffd8ad', drift = [0.12, 0.18, 0.06], ySpawn = 0.15 }) {
    const geo = new T.BufferGeometry()
    const pos = new Float32Array(count * 3), seed = new Float32Array(count), rate = new Float32Array(count), sz = new Float32Array(count), dft = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      pos[i * 3] = origin[0] + (rand() - 0.5) * spread[0]
      pos[i * 3 + 1] = origin[1] + (rand() - 0.5) * spread[1] + rand() * ySpawn
      pos[i * 3 + 2] = origin[2] + (rand() - 0.5) * spread[2]
      seed[i] = rand(); rate[i] = speed[0] + rand() * (speed[1] - speed[0]); sz[i] = size[0] + rand() * (size[1] - size[0])
      dft[i * 3] = (rand() - 0.5) * drift[0]; dft[i * 3 + 1] = (rand() - 0.5) * drift[1]; dft[i * 3 + 2] = (rand() - 0.5) * drift[2]
    }
    geo.setAttribute('position', new T.BufferAttribute(pos, 3))
    geo.setAttribute('aSeed', new T.BufferAttribute(seed, 1))
    geo.setAttribute('aRate', new T.BufferAttribute(rate, 1))
    geo.setAttribute('aSize', new T.BufferAttribute(sz, 1))
    geo.setAttribute('aDrift', new T.BufferAttribute(dft, 3))
    const uTime = { value: 0 }; steamTimeUniforms.push(uTime)
    const mat = new T.ShaderMaterial({
      uniforms: { uTime, uRise: { value: rise }, uOpacity: { value: opacity }, uColor: { value: new T.Color(color) }, uWind: { value: new T.Vector3(0.05, 0, 0.035) }, uPxScale: steamPxScale },
      transparent: true, depthWrite: false, blending: T.NormalBlending,
      vertexShader: [
        'attribute float aSeed; attribute float aRate; attribute float aSize; attribute vec3 aDrift;',
        'uniform float uTime; uniform float uRise; uniform vec3 uWind; uniform float uPxScale;',
        'varying float vAlpha; varying float vSeed; varying float vLife;',
        'void main(){ float life=fract(uTime*aRate+aSeed); vLife=life; vSeed=aSeed;',
        '  vec3 p=position; p.y+=life*uRise; p.x+=sin(uTime*0.52+aSeed*21.0+life*4.2)*0.16*life + uWind.x*life + aDrift.x*life;',
        '  p.z+=cos(uTime*0.41+aSeed*17.0+life*3.1)*0.13*life + uWind.z*life + aDrift.z*life;',
        '  p.y+=aDrift.y*life*0.25;',
        '  vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;',
        '  gl_PointSize=clamp(aSize*(0.52+life*1.45)*uPxScale/max(0.6,-mv.z),1.0,240.0);',
        '  float fadeIn=smoothstep(0.0,0.12,life); float fadeOut=1.0-smoothstep(0.5,1.0,life);',
        '  vAlpha=fadeIn*fadeOut*(1.0-life*0.42);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor; uniform float uOpacity; varying float vAlpha; varying float vSeed; varying float vLife;',
        'void main(){ vec2 q=gl_PointCoord-0.5; float d=length(q)*2.0; if(d>1.0) discard;',
        '  float a=smoothstep(1.0,0.12,d); a=a*a*(3.0-2.0*a);',
        '  float wisp=0.76+0.24*sin(q.x*17.0+vSeed*31.0+vLife*9.0)*sin(q.y*13.0-vSeed*13.0);',
        '  gl_FragColor=vec4(uColor, a*vAlpha*wisp*uOpacity);',
        '}'
      ].join('\n')
    })
    const pts = new T.Points(geo, mat)
    pts.frustumCulled = false; pts.renderOrder = 5
    pts.onBeforeRender = (renderer, sceneRef, camera) => {
      const h = renderer.getDrawingBufferSize(new T.Vector2()).y
      mat.uniforms.uPxScale.value = h / (2 * Math.tan(T.MathUtils.degToRad(camera.fov) / 2))
    }
    steamRoot.add(pts)
    return { pts, mat, uTime }
  }
  // kitchen stock pots (source sits just above the bubbling broth)
  const potSteamA = steamEmitter({ count: 70, origin: [-8.9, 1.33, -5.05], spread: [0.32, 0.04, 0.32], rise: 1.95, size: [0.24, 0.66], speed: [0.062, 0.096], opacity: 0.27, color: '#ffd7a8' })
  const potSteamB = steamEmitter({ count: 46, origin: [-8.9, 1.3, -2.12], spread: [0.28, 0.04, 0.28], rise: 1.65, size: [0.2, 0.55], speed: [0.075, 0.115], opacity: 0.22, color: '#ffe0bd' })
  const kitchenSteamMats = [{ mat: potSteamA.mat, base: 0.27 }, { mat: potSteamB.mat, base: 0.22 }]
  // exterior exhaust stack on the ramen roof
  const stack = new T.Group(); stack.position.set(-9.32, 0, -5.55); utility.add(stack)
  cyl(stack, 0.17, 0.19, 2.15, 16, M.metalRust, 0, 4.92, 0)
  cyl(stack, 0.25, 0.25, 0.09, 18, M.metalDark, 0, 6.04, 0)
  cyl(stack, 0.22, 0.22, 0.04, 18, M.blackPlastic, 0, 6.09, 0)
  const stackSteam = steamEmitter({ count: 56, origin: [-9.32, 6.22, -5.55], spread: [0.3, 0.05, 0.3], rise: 2.7, size: [0.38, 1.0], speed: [0.036, 0.058], opacity: 0.24, color: '#bed9e9', drift: [0.68, 0.3, 0.35], ySpawn: 0.1 })
  steamEmitter({ count: 28, origin: [3.25, 0.08, -13.7], spread: [0.18, 0.01, 0.36], rise: 1.8, size: [0.24, 0.68], speed: [0.042, 0.072], opacity: 0.17, color: '#c6d9e7', drift: [0.28, 0.15, 0.2] })
  steamEmitter({ count: 24, origin: [-3.25, 0.08, -10.8], spread: [0.18, 0.01, 0.42], rise: 1.5, size: [0.2, 0.58], speed: [0.048, 0.078], opacity: 0.16, color: '#d3dfe6', drift: [0.25, 0.1, 0.16] })
  steamEmitter({ count: 30, origin: [-7.3, 0.08, -8.45], spread: [0.8, 0.01, 0.28], rise: 2.2, size: [0.3, 0.86], speed: [0.033, 0.055], opacity: 0.18, color: '#bdd4df', drift: [0.3, 0.15, 0.2] })
  // An invisible, zero-thickness bounds carrier keeps the steam volume in the
  // authored plan measurements even though its visible particles are points.
  plane(steamRoot, 2.6, 6.2, new T.MeshBasicMaterial({ transparent: true, opacity: 0.001, depthWrite: false, colorWrite: false }), -6.8, 3.2, -4.8, { ry: 0.6, receive: false })

  // -------------------------------------------------------------------------
  //  Rain: GPU-simulated line streaks with wind, gusts and three weather modes
  // -------------------------------------------------------------------------
  const rainRoot = roots.rain_system
  const RAIN_N = 5200
  const rainPos = new Float32Array(RAIN_N * 2 * 3)
  const rainEnd = new Float32Array(RAIN_N * 2)
  const rainSeed = new Float32Array(RAIN_N * 2)
  const rainSpeed = new Float32Array(RAIN_N * 2)
  for (let i = 0; i < RAIN_N; i++) {
    const x = -15 + rand() * 30, y = rand() * 31, z = -28 + rand() * 50, sd = rand(), sp = 15.5 + rand() * 9.5
    for (let k = 0; k < 2; k++) {
      const vi = (i * 2 + k) * 3
      rainPos[vi] = x; rainPos[vi + 1] = y; rainPos[vi + 2] = z
      rainEnd[i * 2 + k] = k; rainSeed[i * 2 + k] = sd; rainSpeed[i * 2 + k] = sp
    }
  }
  const rainGeo = new T.BufferGeometry()
  rainGeo.setAttribute('position', new T.BufferAttribute(rainPos, 3))
  rainGeo.setAttribute('aEnd', new T.BufferAttribute(rainEnd, 1))
  rainGeo.setAttribute('aSeed', new T.BufferAttribute(rainSeed, 1))
  rainGeo.setAttribute('aSpeed', new T.BufferAttribute(rainSpeed, 1))
  const rainUniforms = {
    uTime: { value: 0 }, uDensity: { value: 0.56 }, uOpacity: { value: 0.63 }, uSpeed: { value: 1 },
    uWind: { value: new T.Vector2(0.09, 0.035) }, uColor: { value: new T.Color('#b8d7eb') }
  }
  const rainMat = new T.ShaderMaterial({
    uniforms: rainUniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
    vertexShader: [
      'attribute float aEnd; attribute float aSeed; attribute float aSpeed;',
      'uniform float uTime; uniform float uDensity; uniform float uSpeed; uniform vec2 uWind;',
      'varying float vAlpha;',
      'void main(){',
      '  if(aSeed>uDensity){ gl_Position=vec4(2.0,2.0,2.0,1.0); vAlpha=0.0; return; }',
      '  float H=31.0; float yy=mod(position.y - uTime*aSpeed*uSpeed + 62.0, H);',
      '  float travel=1.0-yy/H;',
      '  vec3 p=position; p.y=yy;',
      '  p.x += uWind.x*travel*10.0 + sin(uTime*0.5+position.z*0.9+position.y*0.2)*0.18;',
      '  p.z += uWind.y*travel*5.0;',
      '  p += vec3(uWind.x+0.012, 1.0, uWind.y+0.006) * aEnd * (0.42+aSpeed*0.018);',
      '  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);',
      '  vAlpha=mix(0.8,0.17,aEnd)*(0.62+0.38*aSeed);',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uColor; uniform float uOpacity; varying float vAlpha;',
      'void main(){ gl_FragColor=vec4(uColor*uOpacity*vAlpha, uOpacity*vAlpha*0.9); }'
    ].join('\n')
  })
  const rainLines = new T.LineSegments(rainGeo, rainMat)
  rainLines.frustumCulled = false; rainLines.castShadow = false; rainLines.renderOrder = 8; rainRoot.add(rainLines)
  // low near-ground splash sparkle, kept sparse so it reads as fine rain, not snow
  const splashCount = 90
  const splashPos = new Float32Array(splashCount * 3)
  for (let i = 0; i < splashCount; i++) { splashPos[i * 3] = -3.1 + rand() * 6.2; splashPos[i * 3 + 1] = 0.07 + rand() * 0.03; splashPos[i * 3 + 2] = -21 + rand() * 35 }
  const splashGeo = new T.BufferGeometry(); splashGeo.setAttribute('position', new T.BufferAttribute(splashPos, 3))
  const splashMat = new T.PointsMaterial({ color: new T.Color('#c3e3f5').multiplyScalar(0.85), size: 0.016, sizeAttenuation: true, transparent: true, opacity: 0.6, depthWrite: false, blending: T.AdditiveBlending, toneMapped: true, fog: true })
  const splashes = new T.Points(splashGeo, splashMat); splashes.frustumCulled = false; rainRoot.add(splashes)
  const weatherTargets = {
    drizzle: { density: 0.56, opacity: 0.63, windX: 0.09, windZ: 0.035, speed: 1.0, fog: 0.0094, wet: 1.0, splash: 0.55 },
    storm: { density: 1.0, opacity: 0.95, windX: 0.27, windZ: 0.1, speed: 1.42, fog: 0.0120, wet: 1.06, splash: 1.0 },
    after: { density: 0.07, opacity: 0.42, windX: 0.035, windZ: 0.014, speed: 0.82, fog: 0.0085, wet: 1.0, splash: 0.22 }
  }
  const weatherNow = { ...weatherTargets.drizzle }

  // -------------------------------------------------------------------------
  //  Lighting rig — tune in the lighting pass, kept minimal for V1
  // -------------------------------------------------------------------------
  const hemi = new T.HemisphereLight('#5579b4', '#140e20', 0.24)
  hemi.userData.lightRole = 'fill'; scene.add(hemi)
  const moon = new T.DirectionalLight('#7894cc', 0.72)
  moon.position.set(-22, 38, 18)
  moon.target.position.set(0, 2, -10)
  moon.castShadow = true
  moon.shadow.mapSize.set(2048, 2048)
  moon.shadow.camera.left = -24; moon.shadow.camera.right = 24
  moon.shadow.camera.top = 30; moon.shadow.camera.bottom = -24
  moon.shadow.camera.near = 1; moon.shadow.camera.far = 85
  moon.shadow.bias = -0.0005; moon.shadow.normalBias = 0.05; moon.shadow.radius = 2.8
  moon.userData.lightRole = 'fill'; scene.add(moon, moon.target)

  const ramenKey = new T.PointLight('#ffac62', 38, 12.5, 2)
  ramenKey.position.set(-5.0, 2.05, -3.0); ramenKey.userData.lightRole = 'fixture'; scene.add(ramenKey)
  const ramenWarmFill = new T.PointLight('#ff9a50', 23, 8.0, 2)
  ramenWarmFill.position.set(-7.55, 2.2, -3.5); ramenWarmFill.userData.lightRole = 'fixture'; scene.add(ramenWarmFill)
  const ramenSpill = new T.PointLight('#ff9a50', 28, 10.0, 2)
  ramenSpill.position.set(-3.2, 1.9, -2.7); ramenSpill.userData.lightRole = 'fixture'; scene.add(ramenSpill)
  const coolKey = new T.PointLight('#4fc9ec', 11, 15, 2)
  coolKey.position.set(3.6, 5.3, 8.1); coolKey.userData.lightRole = 'fixture'; scene.add(coolKey)
  const pinkKey = new T.PointLight('#ff4e9d', 16, 17, 2)
  pinkKey.position.set(3.6, 6.7, -1.8); pinkKey.userData.lightRole = 'fixture'; scene.add(pinkKey)
  const cyanKey = new T.PointLight('#5fe3ff', 14, 17, 2)
  cyanKey.position.set(-3.9, 6.6, -12.0); cyanKey.userData.lightRole = 'fixture'; scene.add(cyanKey)
  const magentaKey = new T.PointLight('#ff4ba5', 14, 16, 2)
  magentaKey.position.set(-3.5, 7.1, -22.0); magentaKey.userData.lightRole = 'fixture'; scene.add(magentaKey)
  // Rare sheet-lightning in storm mode; silent, cool and brief, never a strobe.
  const stormLight = new T.DirectionalLight('#c2dcff', 0)
  stormLight.position.set(-16, 42, -26); stormLight.target.position.set(0, 3, -6)
  stormLight.userData.lightRole = 'fill'; scene.add(stormLight, stormLight.target)

  // -------------------------------------------------------------------------
  //  Draw-call batching: merge static opaque meshes per authored root + material.
  //  Animated parts, transparent sheets, shaders, instanced meshes and whole
  //  moving assemblies are left untouched. Geometry stays editable in scene.js.
  // -------------------------------------------------------------------------
  function optimizeStaticGeometry() {
    scene.updateMatrixWorld(true)
    const skipRoots = new Set(['sky_dome', 'puddle_plaza', 'steam', 'rain_system', 'maglev_train', 'sky_traffic'])
    let removed = 0, created = 0
    const normalizeGeometry = (node) => {
      const src = node.geometry
      let g = src.index ? src.toNonIndexed() : src.clone()
      g.applyMatrix4(node.matrixWorld)
      const count = g.attributes.position.count
      if (!g.attributes.normal) g.computeVertexNormals()
      if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(count * 2), 2))
      const out = new T.BufferGeometry()
      out.setAttribute('position', g.attributes.position.clone())
      out.setAttribute('normal', g.attributes.normal.clone())
      out.setAttribute('uv', g.attributes.uv.clone())
      g.dispose()
      return out
    }
    for (const [rootId, root] of Object.entries(roots)) {
      if (skipRoots.has(rootId)) continue
      const buckets = new Map()
      const collect = (node, blocked) => {
        if (node !== root && (node.userData?.noMerge || node.userData?.dynamic)) blocked = true
        if (blocked) return
        if (node.isMesh && !node.isInstancedMesh && !node.isPoints && !node.isLine && !node.isSprite) {
          const mat = node.material
          const eligible = node.geometry?.attributes?.position &&
            mat && !Array.isArray(mat) && !mat.transparent && (mat.opacity ?? 1) >= 0.999 &&
            mat.blending === T.NormalBlending && !mat.isShaderMaterial && !mat.isRawShaderMaterial &&
            !node.userData.action && !(node.geometry.morphAttributes && Object.keys(node.geometry.morphAttributes).length) &&
            !(node.isReflector)
          if (eligible) {
            let bucket = buckets.get(mat.uuid)
            if (!bucket) { bucket = { material: mat, items: [] }; buckets.set(mat.uuid, bucket) }
            bucket.items.push(node)
          }
        }
        for (const child of node.children) collect(child, false)
      }
      collect(root, false)
      for (const bucket of buckets.values()) {
        if (bucket.items.length < 2) continue
        const geos = []
        let cast = false, receive = false
        for (const node of bucket.items) {
          try { geos.push(normalizeGeometry(node)); cast ||= node.castShadow; receive ||= node.receiveShadow } catch (error) { /* leave original if a geometry is unusual */ }
        }
        if (geos.length < 2) { geos.forEach(g => g.dispose()); continue }
        let merged = null
        try { merged = mergeGeometries(geos, false) } catch (error) { merged = null }
        if (!merged) { geos.forEach(g => g.dispose()); continue }
        geos.forEach(g => g.dispose())
        const batched = new T.Mesh(merged, bucket.material)
        batched.castShadow = cast
        batched.receiveShadow = receive
        batched.matrixAutoUpdate = false
        batched.frustumCulled = true
        batched.userData.mergedStatic = bucket.items.length
        for (const node of bucket.items) { if (node.parent) node.parent.remove(node) }
        root.add(batched)
        removed += bucket.items.length; created++
      }
    }
    scene.updateMatrixWorld(true)
    return { removed, created }
  }
  const batchStats = optimizeStaticGeometry()
  api.batchStats = batchStats

  // -------------------------------------------------------------------------
  //  Runtime state: ramen lights, weather, train dispatch, sign flicker, vehicle traffic
  // -------------------------------------------------------------------------
  const warmBlocks = [
    { mat: mainSignMat, kind: 'basic', baseColor: mainSignMat.color.clone(), weight: 0.52 },
    { mat: bladeMat, kind: 'basic', baseColor: bladeMat.color.clone(), weight: 0.52 },
    { mat: menuMat, kind: 'emissive', baseEmissive: menuMat.emissiveIntensity, weight: 0.7 },
    ...norenMats.map(m => ({ mat: m, kind: 'emissive', baseEmissive: m.emissiveIntensity, weight: 0.6 })),
    ...pendantMats.map(m => ({ mat: m, kind: 'basic', baseColor: m.color.clone(), weight: 1.0 }))
  ]
  const ramenLights = [
    { light: ramenKey, base: 38 }, { light: ramenWarmFill, base: 23 }, { light: ramenSpill, base: 28 }
  ]
  const ramenFactor = { value: 1, target: 1 }
  function applyRamenFactor(f) {
    for (const e of ramenLights) e.light.intensity = e.base * (0.045 + 0.955 * f)
    for (const w of warmBlocks) {
      if (w.kind === 'basic') w.mat.color.copy(w.baseColor).multiplyScalar(0.24 + 0.76 * f)
      else w.mat.emissiveIntensity = w.baseEmissive * (0.2 + 0.8 * f)
    }
  }
  api.toggleRamen = () => {
    state.open = !state.open
    ramenFactor.target = state.open ? 1 : 0.04
    return state.open
  }
  api.setRamenOpen = (open) => { state.open = !!open; ramenFactor.target = state.open ? 1 : 0.04; return state.open }
  api.setWeather = (mode) => {
    if (!weatherTargets[mode]) return state.weather
    state.weather = mode
    return mode
  }
  api.cycleWeather = () => {
    const order = ['drizzle', 'storm', 'after']
    api.setWeather(order[(order.indexOf(state.weather) + 1) % order.length])
    return state.weather
  }
  api.callTrain = () => {
    trainState.pendingAt = state.time + (trainState.active ? 3.6 : 1.15)
    return true
  }
  function spawnTrain() {
    trainState.dir = trainState.nextDir
    trainState.x = trainState.dir > 0 ? -57 : 57
    trainState.active = true
    trainState.pendingAt = -1
    trainState.nextAt = 0
    trainState.passes++
    train.rotation.y = trainState.dir > 0 ? 0 : PI
    train.position.set(trainState.x, 12.65, TRACK_Z)
  }
  const signalLensBase = [new T.Color('#ff493b'), new T.Color('#ffc15c'), new T.Color('#66f4ff')]
  const lightning = { start: -30, nextAt: 6.5 }
  api.quality = state.quality
  api.setQuality = (level) => {
    state.quality = level
    const low = level === 'low'
    reflector.visible = !low
    lowPuddleProxy.visible = low
    return level
  }
  api.viewWeights = { hero: 1.0, street_level: 1.0, ramen_shop: 1.0, skyline: 1.12, vertical_city: 1.2 }

  api.update = (time, dt = 0.016) => {
    state.time = time
    dt = Math.min(Math.max(dt, 0.001), 0.05)
    skyUniforms.uTime.value = time
    puddleMat.uniforms.uTime.value = time
    rippleMat.uniforms.uTime.value = time
    for (const u of steamTimeUniforms) u.value = time
    for (const m of holoMats) m.uniforms.uTime.value = time
    for (const f of utilityFans) f.fan.rotation.x = time * f.speed + f.phase
    for (const fn of anim) fn(time, dt)

    // business lights fade smoothly when the ramen sign is clicked
    ramenFactor.value += (ramenFactor.target - ramenFactor.value) * (1 - Math.exp(-dt * 5.0))
    applyRamenFactor(ramenFactor.value)
    for (const s of kitchenSteamMats) s.mat.uniforms.uOpacity.value = s.base * (0.16 + 0.84 * ramenFactor.value)

    // weather interpolation (rain density, wind, fog and puddle wetness)
    const wt = weatherTargets[state.weather] || weatherTargets.drizzle
    const wk = 1 - Math.exp(-dt * 1.35)
    for (const key of ['density', 'opacity', 'windX', 'windZ', 'speed', 'fog', 'wet', 'splash']) weatherNow[key] += (wt[key] - weatherNow[key]) * wk
    rainUniforms.uTime.value = time
    rainUniforms.uDensity.value = weatherNow.density
    rainUniforms.uOpacity.value = weatherNow.opacity
    rainUniforms.uWind.value.set(weatherNow.windX, weatherNow.windZ)
    rainUniforms.uSpeed.value = weatherNow.speed
    splashMat.opacity = 0.65 * weatherNow.splash
    puddleMat.uniforms.uWet.value = weatherNow.wet
    scene.fog.density = weatherNow.fog
    hemi.intensity = 0.24 - Math.max(0, weatherNow.density - 0.56) * 0.045
    // distant sheet lightning only when the storm mode is active and fully faded in
    let flash = 0
    const stormness = Math.min(1, Math.max(0, (weatherNow.density - 0.62) / 0.38))
    if (state.weather === 'storm' && stormness > 0.05) {
      if (time > lightning.nextAt) { lightning.start = time; lightning.nextAt = time + 7.5 + (0.5 + 0.5 * Math.sin(time * 3.7 + 1.3)) * 9.0 }
      const e = time - lightning.start
      if (e >= 0 && e < 0.66) {
        flash = (Math.exp(-e * 20) + 0.52 * Math.exp(-Math.abs(e - 0.2) * 26) + 0.24 * Math.exp(-Math.abs(e - 0.44) * 30)) * Math.max(0, 1 - e / 0.66)
      }
    }
    stormLight.intensity = flash * 1.5 * stormness
    hemi.intensity += flash * 0.1 * stormness

    // beacon blinkers — soft slow pulse with a short bright peak
    for (const b of blinkers) {
      const k = 0.12 + Math.pow(0.5 + 0.5 * Math.sin(time * (PI * 2 / b.period) + b.phase), 9) * 1.0
      b.mat.color.setRGB(1.0 * b.base * k, 0.16 * b.base * k, 0.11 * b.base * k)
    }
    // neon signs: gentle mains hum and short irregular brown-outs
    for (const f of flickers) {
      const t = time * f.speed + f.seed * 7.317
      const drama = Math.max(0, Math.sin(t * 0.73 + 1.1)) * Math.sin(t * 1.97) + Math.sin(t * 0.37) * 0.3
      let k = 0.93 + 0.065 * Math.sin(t * 21.0) + 0.02 * Math.sin(t * 3.1)
      if (drama > 0.72 + f.amplitude * 0.2) k *= 0.34 + 0.32 * (0.5 + 0.5 * Math.sin(t * 43.0))
      f.mat.color.copy(f.base).multiplyScalar(Math.max(0.18, k))
    }
    // distant sky traffic — smooth airborne motion with proper heading
    for (const v of skyVehicles) {
      const p = ((time * v.speed + v.phase) % 1 + 1) % 1
      const eased = p * p * (3 - 2 * p)
      v.g.position.set(v.a[0] + (v.b[0] - v.a[0]) * eased, v.a[1] + (v.b[1] - v.a[1]) * eased + Math.sin(time * 0.8 + v.phase * 10) * 0.25, v.a[2] + (v.b[2] - v.a[2]) * eased)
      v.g.rotation.y = v.b[0] >= v.a[0] ? 0 : PI
      v.g.visible = p > 0.045 && p < 0.955
    }
    // maglev timetable: one train already passing on load, then periodic night service
    if (!trainState.active) {
      if (trainState.pendingAt >= 0 && time >= trainState.pendingAt) spawnTrain()
      else if (time >= trainState.nextAt) spawnTrain()
      if (!trainState.active) train.position.set(trainState.dir > 0 ? -77 : 77, 12.65, TRACK_Z)
    } else {
      trainState.x += trainState.dir * trainState.speed * dt
      train.position.set(trainState.x, 12.65, TRACK_Z)
      if ((trainState.dir > 0 && trainState.x > 59) || (trainState.dir < 0 && trainState.x < -59)) {
        trainState.active = false
        trainState.nextDir = -trainState.dir
        trainState.nextAt = time + 11.5 + (trainState.passes % 3) * 2.2
        train.rotation.y = trainState.nextDir > 0 ? 0 : PI
        train.position.set(trainState.nextDir > 0 ? -78 : 78, 12.65, TRACK_Z)
      }
    }
    // signal head: waiting = flashing amber, passing = red, idle = cyan go
    const pending = !trainState.active && trainState.pendingAt >= 0
    if (signalLenses.length === 3) {
      const gain = [trainState.active ? 1 : 0.05, pending ? (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 11.0))) : 0.05, (!trainState.active && !pending) ? 1 : 0.05]
      for (let i = 0; i < 3; i++) signalLenses[i].color.copy(signalLensBase[i]).multiplyScalar(3.25 * gain[i])
    }
  }

  const GradeShader = {
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.3 }, uGrain: { value: 0.017 }, uSaturation: { value: 1.04 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uGrain; uniform float uSaturation; varying vec2 vUv;',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }',
      'void main(){ vec2 d=vUv-0.5; float r2=dot(d,d); vec2 ca=d*r2*0.004;',
      '  vec3 c; c.r=texture2D(tDiffuse,vUv+ca).r; c.g=texture2D(tDiffuse,vUv).g; c.b=texture2D(tDiffuse,vUv-ca).b;',
      '  float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=mix(vec3(l),c,uSaturation);',
      '  c+=vec3(-0.007,0.004,0.013)*(1.0-smoothstep(0.0,0.22,l));',
      '  float vig=smoothstep(0.86,0.24,length(d*vec2(1.0,0.92))); c*=mix(1.0-uVignette,1.0,vig);',
      '  c+=(hash(vUv*vec2(1633.0,937.0)+fract(uTime))-0.5)*uGrain*(0.35+l);',
      '  gl_FragColor=vec4(max(c,0.0),1.0); }'
    ].join('\n')
  }

  function buildEnvironment(renderer) {
    if (scene.userData.ndEnvTexture) {
      scene.environment = scene.userData.ndEnvTexture
      return
    }
    const pmrem = new T.PMREMGenerator(renderer)
    pmrem.compileEquirectangularShader?.()
    const envScene = new T.Scene()
    envScene.background = new T.Color('#030712')
    // dark wet street canyon with cool sky slit and bright colored signage volumes
    const addGlowPanel = (color, intensity, w, h, x, y, z, ry = 0) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(intensity), side: T.DoubleSide }))
      m.position.set(x, y, z); m.rotation.y = ry; envScene.add(m)
    }
    addGlowPanel('#729fe8', 1.3, 14, 30, 0, 22, -26) // cool sky slot
    addGlowPanel('#ffab5d', 4.0, 10, 4.5, -14, 5, 2, PI / 2)
    addGlowPanel('#57deff', 3.2, 6, 9, 14, 7, 4, -PI / 2)
    addGlowPanel('#ff4c9c', 2.8, 4, 10, 12, 13, -14, -PI / 2)
    addGlowPanel('#ff5e9c', 2.3, 5, 12, -13, 11, -17, PI / 2)
    addGlowPanel('#6de5f2', 1.8, 24, 10, 0, 9, -25)
    const floor = new T.Mesh(new T.PlaneGeometry(80, 80), new T.MeshBasicMaterial({ color: '#04090e' }))
    floor.rotation.x = -PI / 2; floor.position.y = -4; envScene.add(floor)
    const tex = pmrem.fromScene(envScene, 0.04).texture
    scene.userData.ndEnvTexture = tex
    scene.environment = tex
    scene.environmentIntensity = 0.32
    pmrem.dispose()
  }

  function createComposer(renderer, sceneRef, camera) {
    buildEnvironment(renderer)
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.9
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    const composer = new EffectComposer(renderer)
    for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.samples = Math.min(2, renderer.capabilities.maxSamples || 2)
    composer.addPass(new RenderPass(sceneRef, camera))
    const bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.3, 0.5, 0.92)
    composer.addPass(bloom)
    const grade = new ShaderPass(GradeShader)
    composer.addPass(grade)
    composer.addPass(new OutputPass())
    const previous = composer.render.bind(composer)
    composer.render = (dt) => {
      grade.uniforms.uTime.value = state.time
      previous(dt)
    }
    api.composer = composer
    api.bloom = bloom
    api.grade = grade
    return composer
  }

  api.groundHeight = () => 0
  api.state = state
  api.roots = roots
  api.interactives = interactives
  api.interactions = {
    toggleRamen: () => api.toggleRamen(),
    callTrain: () => api.callTrain(),
    setWeather: (mode) => api.setWeather(mode),
    cycleWeather: () => api.cycleWeather(),
    setQuality: (level) => api.setQuality(level)
  }

  return { createComposer, groundHeight: api.groundHeight, update: api.update, state, interactives, interactions: api.interactions, api }
}
