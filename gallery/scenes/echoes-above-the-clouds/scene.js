import * as T from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  TAU, PI, clamp, lerp, smoothstep, mulberry32, fbm2, easeInOut,
} from './procedural.js'
import { createTextures } from './procedural.js'
import { createMaterials } from './world-materials.js'
import {
  createIsland, addIslandRocks, addUndersideDetails, createFloatingRocks, createWaterSystem,
  patchWind, scatterGrass, scatterFlowers, scatterShrubs, createAncientTree,
  createPollenAndFireflies, createFallingLeaves, createButterflies,
} from './world-nature.js'
import { createSkyAndClouds } from './world-sky.js'
import { buildTemple } from './world-temple.js'
import { buildObservatory, buildArchIsland, buildGarden, buildConnectives, addPathSlabs } from './world-landmarks.js'
import { addVines } from './world-vines.js'
import {
  mainOutline, mainHeightAt, mainSlopeAt, mainRN, nearestRiver, riverWidthAt,
  onTempleFootprint, OBS, ARCH, GARDEN, obsHeightAt, archHeightAt, gardenHeightAt, insideSub,
  TREE_ANCHOR, TEMPLE, WATERFALL,
} from './world-layout.js'

// ---------------------------------------------------------------------------
// Palette: every value is either a THREE.Color, a THREE.Vector3 or a number,
// so three lighting states can be smoothly interpolated without pop-ins.
// ---------------------------------------------------------------------------
function createPalettes(THREE) {
  const c = h => new THREE.Color(h)
  const v = (x, y, z) => new THREE.Vector3(x, y, z)
  const base = {
    sunPos: v(40, 50, -33), sunTarget: v(0, 6, 0), sunDir: v(40, 50, -33).normalize(),
    skyTop: c('#1c4f9d'), skyMid: c('#4b92d5'), skyHorizon: c('#b6d6e9'), skyHaze: c('#f4d7b6'), skyBottom: c('#7da5c8'),
    cloudLit: c('#f7efdf'), cloudShade: c('#6f93ba'), fog: c('#a7c5dc'),
    sunColor: c('#ffe7bd'), sunLight: c('#ffe8c2'), hemiSky: c('#9dcfff'), hemiGround: c('#7d858a'), fillColor: c('#a9d2ff'),
    bounceColor: c('#93b6d6'), bounceIntensity: .7,
    fogDensity: .0027, sunDisc: 1.0, sunIntensity: 2.65, hemiIntensity: .8, fillIntensity: .42, cloudAmount: .66, night: 0.0,
    exposure: .84, bloomStrength: .16, bloomRadius: .55, bloomThreshold: .88,
    crystalEmissive: .42, crystalRim: .3, crystalInnerOpacity: .13, crystalInnerHdr: .62, coreOpacity: .13,
    crystalLight: 12, oreIntensity: 1.6, lampIntensity: 2.2, amberIntensity: 1.9, pinkIntensity: 1.7,
    petalEmissive: .8, runeBase: .22, floorGlow: .45, dustStrength: .5, pollenNight: 0, stairLight: .2, waterNight: 0,
    envIntensity: .55, butterflyOpacity: 1.0, cloudOp: .96,
  }
  const afternoon = {
    ...base,
    sunPos: v(40, 50, -33), sunDir: v(40, 50, -33).normalize(),
    skyTop: c('#1c4f9d'), skyMid: c('#4b92d5'), skyHorizon: c('#b6d6e9'), skyHaze: c('#f4d7b6'), skyBottom: c('#7da5c8'),
    cloudLit: c('#f7efdf'), cloudShade: c('#6f93ba'), fog: c('#a7c5dc'),
    sunColor: c('#ffe7bd'), sunLight: c('#ffe8c2'), hemiSky: c('#9dcfff'), hemiGround: c('#7e878d'), fillColor: c('#a9d2ff'),
    bounceColor: c('#93b6d6'), bounceIntensity: .7,
    exposure: .84, bloomStrength: .12, bloomThreshold: .9, crystalEmissive: .55, crystalLight: 13, floorGlow: .45, runeBase: .22,
    stairLight: .2, envIntensity: .55, night: 0.0, waterNight: 0, fogDensity: .0027,
  }
  const golden = {
    ...base,
    sunPos: v(-66, 19, -24), sunDir: v(-.86, .28, -.35).normalize(),
    skyTop: c('#2e3b7c'), skyMid: c('#8d75aa'), skyHorizon: c('#ffb879'), skyHaze: c('#ffd19a'), skyBottom: c('#877da3'),
    cloudLit: c('#ffc68f'), cloudShade: c('#6a6a99'), fog: c('#b98279'),
    sunColor: c('#ffab5c'), sunLight: c('#ffac62'), hemiSky: c('#8e8ccb'), hemiGround: c('#68595f'), fillColor: c('#f2a27e'),
    bounceColor: c('#c99592'), bounceIntensity: .52,
    fogDensity: .0029, sunDisc: .96, sunIntensity: 2.75, hemiIntensity: .72, fillIntensity: .34, cloudAmount: .6, night: .08,
    exposure: .83, bloomStrength: .16, bloomRadius: .58, bloomThreshold: .88,
    crystalEmissive: .8, crystalRim: .42, crystalInnerOpacity: .2, crystalInnerHdr: .86, coreOpacity: .2,
    crystalLight: 19, oreIntensity: 2.5, lampIntensity: 2.8, amberIntensity: 2.8, pinkIntensity: 2.3,
    petalEmissive: 1.25, runeBase: .4, floorGlow: .65, dustStrength: .7, pollenNight: .35, stairLight: 1.1, waterNight: .25,
    envIntensity: .44, butterflyOpacity: .85, cloudOp: .95,
  }
  const night = {
    ...base,
    sunPos: v(30, 44, -28), sunDir: v(.48, .7, -.45).normalize(),
    skyTop: c('#030d20'), skyMid: c('#0b213f'), skyHorizon: c('#27426f'), skyHaze: c('#3c5a8a'), skyBottom: c('#08162d'),
    cloudLit: c('#7e9bd0'), cloudShade: c('#192e53'), fog: c('#132544'),
    sunColor: c('#bcd4ff'), sunLight: c('#b3ceff'), hemiSky: c('#4c6bb0'), hemiGround: c('#24314a'), fillColor: c('#6789c7'),
    bounceColor: c('#4667a2'), bounceIntensity: .3,
    fogDensity: .0027, sunDisc: .62, sunIntensity: 1.22, hemiIntensity: .62, fillIntensity: .25, cloudAmount: .33, night: 1.0,
    exposure: .9, bloomStrength: .24, bloomRadius: .6, bloomThreshold: .82,
    crystalEmissive: 1.75, crystalRim: .72, crystalInnerOpacity: .32, crystalInnerHdr: 1.18, coreOpacity: .34,
    crystalLight: 36, oreIntensity: 4.0, lampIntensity: 3.6, amberIntensity: 3.6, pinkIntensity: 3.0,
    petalEmissive: 1.7, runeBase: .78, floorGlow: .92, dustStrength: .9, pollenNight: 1, stairLight: 4.0, waterNight: 1,
    envIntensity: .27, butterflyOpacity: .35, cloudOp: .92,
  }
  return { afternoon, golden, night }
}
function clonePalette(THREE, p) {
  const o = {}
  for (const k of Object.keys(p)) {
    const val = p[k]
    o[k] = val?.isColor || val?.isVector3 ? val.clone() : val
  }
  return o
}
function copyPalette(cur, src) {
  for (const k of Object.keys(src)) {
    const v = src[k], o = cur[k]
    if (v?.isColor || v?.isVector3) o.copy(v); else cur[k] = v
  }
}
function lerpPalette(cur, tgt, a) {
  for (const k of Object.keys(tgt)) {
    const v = tgt[k], o = cur[k]
    if (v?.isColor || v?.isVector3) o.lerp(v, a)
    else if (typeof v === 'number') cur[k] = o + (v - o) * a
    else cur[k] = v
  }
}

function polylineDistance(x, z, pts) {
  let best = Infinity
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1]
    const vx = bx - ax, vz = bz - az
    const l2 = vx * vx + vz * vz || 1e-6
    const t = clamp(((x - ax) * vx + (z - az) * vz) / l2, 0, 1)
    const dx = x - (ax + vx * t), dz = z - (az + vz * t)
    const d = dx * dx + dz * dz
    if (d < best) best = d
  }
  return Math.sqrt(best)
}

function makeHitSphere(T, radius, x, y, z, landmark) {
  const mat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false, colorWrite: false, side: T.DoubleSide })
  const m = new T.Mesh(new T.SphereGeometry(radius, 14, 10), mat)
  m.position.set(x, y, z); m.userData.pick = true; m.userData.pickLandmark = landmark
  return m
}

function makeEnvelopeLine(T, x, y, z) {
  const mat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false, colorWrite: false, side: T.DoubleSide })
  const m = new T.Mesh(new T.SphereGeometry(1, 8, 6), mat)
  m.position.set(x, y, z); m.userData.pick = true; m.userData.pickLandmark = 'temple'
  return m
}
void makeEnvelopeLine

// Collapse static opaque meshes that share a material into a handful of batches.
// This preserves every vertex and material while cutting draw calls dramatically.
function batchStatic(root, exclude, sceneRoot) {
  root.updateWorldMatrix(true, true)
  const invRoot = new T.Matrix4().copy(root.matrixWorld).invert()
  const groups = new Map()
  const excluded = node => {
    for (let n = node; n; n = n.parent) if (exclude.has(n)) return true
    return false
  }
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences?.length) return
    if (o.userData.pick || o.userData.dynamic || excluded(o)) return
    if (Array.isArray(o.material)) return
    const m = o.material
    if (!m || m.transparent || m.opacity < 1 || m.visible === false) return
    if (!o.geometry?.attributes?.position) return
    if (o.isSkinnedMesh || o.children.some(c => c.isLight)) return
    const attrs = Object.keys(o.geometry.attributes).sort().join(',')
    const key = [m.uuid, attrs, o.geometry.index ? 'idx' : 'noidx', o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, o.renderOrder || 0].join('|')
    if (!groups.has(key)) groups.set(key, { material: m, cast: o.castShadow, receive: o.receiveShadow, renderOrder: o.renderOrder || 0, meshes: [] })
    groups.get(key).meshes.push(o)
  })
  let mergedCount = 0, absorbed = 0
  const temp = new T.Matrix4()
  for (const g of groups.values()) {
    if (g.meshes.length < 2) continue
    const geos = []
    for (const mesh of g.meshes) {
      const geo = mesh.geometry.clone()
      temp.multiplyMatrices(invRoot, mesh.matrixWorld)
      geo.applyMatrix4(temp)
      // mergeGeometries needs every input to have exactly the same attribute set
      if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i))
      for (const name of Object.keys(geo.attributes)) {
        if (!g.meshes[0].geometry.attributes[name]) geo.deleteAttribute(name)
      }
      geos.push(geo)
    }
    let merged
    try { merged = mergeGeometries(geos, false) } catch (err) { merged = null; console.warn('Static batch skipped:', err?.message || err) }
    if (!merged) { for (const geo of geos) geo.dispose(); continue }
    const batch = new T.Mesh(merged, g.material)
    batch.castShadow = g.cast; batch.receiveShadow = g.receive; batch.renderOrder = g.renderOrder
    batch.frustumCulled = true
    batch.userData.batched = true
    root.add(batch)
    for (const mesh of g.meshes) { mesh.parent?.remove(mesh) }
    for (const geo of geos) geo.dispose()
    mergedCount++; absorbed += g.meshes.length
  }
  return { mergedGroups: mergedCount, absorbedMeshes: absorbed }
}

export async function buildScene({ THREE: T3, scene, kit, plan, renderer, camera }) {
  const THREE = T3 || T
  void kit
  const textures = createTextures(THREE)
  const materials = createMaterials(THREE, textures)
  const uniforms = { uTime: { value: 0 } }
  const windShaders = []
  patchWind(materials.leaf, uniforms, windShaders, 'leaf', 0.085, 1.35, 0.045)
  patchWind(materials.leafTranslucent, uniforms, windShaders, 'leaf-soft', 0.075, 1.2, 0.035)
  patchWind(materials.grassBlade, uniforms, windShaders, 'grass', 0.19, 1.65, 0.022)

  scene.fog = new THREE.FogExp2('#bfd6e8', .0022)
  scene.background = new THREE.Color('#bfd6e8')

  const sky = createSkyAndClouds({ T: THREE, scene, textures })

  // ------------------------------------------------------------------ LIGHTS
  const hemi = new THREE.HemisphereLight('#a5d6ff', '#82735f', 1.04)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight('#fff0d2', 3.35)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = -44; sun.shadow.camera.right = 44
  sun.shadow.camera.top = 42; sun.shadow.camera.bottom = -42
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 160
  sun.shadow.bias = -.0005
  sun.shadow.normalBias = .055
  sun.shadow.radius = 1.6
  scene.add(sun)
  scene.add(sun.target)
  const fill = new THREE.DirectionalLight('#b8dbff', .62)
  fill.position.set(34, 22, 38)
  fill.target.position.set(0, 8, 0)
  scene.add(fill); scene.add(fill.target)
  const bounce = new THREE.DirectionalLight('#93b6d6', .42)
  bounce.position.set(8, -18, 25)
  bounce.target.position.set(0, -5, 0)
  scene.add(bounce); scene.add(bounce.target)

  // ------------------------------------------------------------- MAIN ISLAND
  const mainCfg = { rx: 26.8, rz: 17.8, depth: 18.2, outline: mainOutline, seed: 1.7, twistX: -1.15, twistZ: -.65 }
  const mainGroup = createIsland(THREE, mainCfg, mainHeightAt, materials, { kind: 'main', name: 'main_island', pos: [0, 0, 0] })
  mainGroup.userData.sceneRole = 'terrain'
  scene.add(mainGroup)
  addIslandRocks(THREE, mainGroup, mainCfg, mainHeightAt, materials, { kind: 'main', seed: 8, count: 36 })
  addUndersideDetails(THREE, mainGroup, materials)
  // Long ivy curtains spill over the cliff lip and hang beneath the island.
  const cliffVines = [
    { a: .34, len: 6.4, sway: .55 },
    { a: 1.25, len: 4.2, sway: -.4 },
    { a: 2.14, len: 7.0, sway: .5 },
    { a: 3.16, len: 5.4, sway: -.5 },
    { a: 4.25, len: 6.6, sway: .45 },
    { a: 5.34, len: 5.0, sway: -.45 },
  ].map((d, i) => {
    const pts = []
    for (let k = 0; k < 4; k++) {
      const t = k / 3
      const a = d.a + d.sway * t * t + Math.sin(k * 2.1 + i) * .035
      const edge = mainOutline(a)
      const rad = .965 + t * .065
      const y = mainHeightAt(Math.cos(a) * 26.8 * edge * .96, Math.sin(a) * 17.8 * edge * .96) + .08 - d.len * t
      pts.push([Math.cos(a) * 26.8 * edge * rad, y, Math.sin(a) * 17.8 * edge * rad])
    }
    return pts
  })
  addVines(mainGroup, cliffVines, { materials, leafMaterial: materials.leaf, seed: 91, tubeRadius: .05, leafScale: [.42, .72], leafCountPerMeter: 3.3, leafColorSet: ['#3f693a', '#507b3e', '#628b43', '#739448', '#436f3c'] })

  // trail from the southern meadow up to the temple steps
  const trailPts = [[2.45, 16.0], [1.15, 11.8], [.55, 8.5], [.25, 5.75], [0, 4.72]]
  addPathSlabs(THREE, mainGroup, materials, trailPts, mainHeightAt, 7, { width: 1.15, spacing: .8 })

  // ------------------------------------------------------------------ TEMPLE
  const temple = buildTemple({ T: THREE, parent: mainGroup, materials, textures, uniforms })
  // -------------------------------------------------------------------- TREE
  const tree = createAncientTree({ T: THREE, materials, uniforms, windShaders, heightAt: mainHeightAt, mainGroup })
  // ------------------------------------------------------------------- WATER
  const water = createWaterSystem({ T: THREE, parent: mainGroup, materials, heightAt: mainHeightAt, springPos: TEMPLE.spring, waterfall: WATERFALL })

  // --------------------------------------------------------------- SUB-ISLANDS
  const subState = []
  const obsGroup = createIsland(THREE, OBS, obsHeightAt, materials, { kind: 'obs', name: 'observatory_island', pos: OBS.pos, segments: 60, topRings: 10, cliffRings: 6 })
  scene.add(obsGroup)
  addIslandRocks(THREE, obsGroup, OBS, obsHeightAt, materials, { kind: 'obs', seed: 15, count: 13 })
  const observatory = buildObservatory({ T: THREE, parent: obsGroup, materials, textures, heightAt: obsHeightAt })
  subState.push({ group: obsGroup, baseY: OBS.pos[1], phase: 1.2, amp: .08 })

  const archGroup = createIsland(THREE, ARCH, archHeightAt, materials, { kind: 'arch', name: 'arch_island', pos: ARCH.pos, segments: 60, topRings: 10, cliffRings: 6 })
  scene.add(archGroup)
  addIslandRocks(THREE, archGroup, ARCH, archHeightAt, materials, { kind: 'arch', seed: 29, count: 13 })
  const archRuin = buildArchIsland({ T: THREE, parent: archGroup, materials, textures, cfg: ARCH, heightAt: archHeightAt })
  subState.push({ group: archGroup, baseY: ARCH.pos[1], phase: 2.7, amp: .07 })

  const gardenGroup = createIsland(THREE, GARDEN, gardenHeightAt, materials, { kind: 'garden', name: 'garden_island', pos: GARDEN.pos, segments: 60, topRings: 10, cliffRings: 6 })
  scene.add(gardenGroup)
  addIslandRocks(THREE, gardenGroup, GARDEN, gardenHeightAt, materials, { kind: 'garden', seed: 43, count: 9 })
  const garden = buildGarden({ T: THREE, parent: gardenGroup, materials, textures, heightAt: gardenHeightAt })
  subState.push({ group: gardenGroup, baseY: GARDEN.pos[1], phase: 4.3, amp: .065 })

  // --------------------------------------------------------------- CONNECTIVES
  const links = buildConnectives({
    // Bridges are anchored to the main island so they inherit its gentle breathing.
    T: THREE, parent: mainGroup, materials, textures, mainHeightAt,
    heightAtObs: obsHeightAt, heightAtArch: archHeightAt, heightAtGarden: gardenHeightAt,
  })

  // ------------------------------------------------------------ FLOATING ROCKS
  const floatDeco = createFloatingRocks(THREE, materials, { list: [], rise: false })
  floatDeco.group.userData.role = 'decor'
  scene.add(floatDeco.group)
  const floatAnchors = createFloatingRocks(THREE, materials, {
    rise: true,
    list: [
      [10.9, 12.2, 1.0, .5], [-10.9, 13.0, -1.5, .58], [9.9, 15.4, -9.6, .42], [-10.3, 15.2, -10.0, .48],
      [4.2, 19.3, 1.2, .36], [-4.5, 20.3, .2, .4], [7.7, 10.9, 6.2, .42], [-8.3, 11.8, 5.3, .46],
    ],
  })
  floatAnchors.group.position.set(0, 0, 0)
  mainGroup.add(floatAnchors.group)
  const floatItems = [...floatDeco.items, ...floatAnchors.items]

  // --------------------------------------------------------------- VEGETATION
  const windU = uniforms
  function grassMainAccept(rand) {
    const x = (rand() * 2 - 1) * 26.75, z = (rand() * 2 - 1) * 17.85
    if (mainRN(x, z) > .955) return null
    if (onTempleFootprint(x, z)) return null
    if (mainSlopeAt(x, z) > .82) return null
    if (polylineDistance(x, z, trailPts) < 1.22) return null
    const rv = nearestRiver(x, z)
    if (rv.dist < riverWidthAt(rv.t) + .48) return null
    if (Math.hypot(x - TREE_ANCHOR.x, z - TREE_ANCHOR.z) < 1.5) return null
    return [x, z]
  }
  scatterGrass({ T: THREE, parent: mainGroup, materials, count: 4300, seed: 4, heightLocal: mainHeightAt, accept: grassMainAccept, colorSet: ['#5f8d39', '#76a142', '#91ad50', '#a6b858', '#4c7c38', '#86a548', '#b1b864'] })
  scatterGrass({ T: THREE, parent: mainGroup, materials, count: 110, seed: 6, heightLocal: mainHeightAt, accept: rand => { const x = (rand() * 2 - 1) * 26.75, z = (rand() * 2 - 1) * 17.85; const rv = nearestRiver(x, z); const w = riverWidthAt(rv.t); if (mainRN(x, z) > .94 || rv.dist < w + .25 || rv.dist > w + 2.4 || onTempleFootprint(x, z)) return null; return [x, z] }, scaleRange: [.85, 1.55], colorSet: ['#7d9f4a', '#9caf58', '#648e40', '#b9ba62'] })
  scatterFlowers({ T: THREE, parent: mainGroup, materials, count: 165, seed: 9, heightLocal: mainHeightAt, palette: ['#ffe07b', '#ffa9c2', '#d8b7ff', '#fff3df', '#ff8f7e', '#9edcff'], accept: rand => { const x = (rand() * 2 - 1) * 25.2, z = (rand() * 2 - 1) * 16.6; if (mainRN(x, z) > .9 || onTempleFootprint(x, z) || mainSlopeAt(x, z) > .6) return null; if (polylineDistance(x, z, trailPts) < 1.5) return null; const rv = nearestRiver(x, z); if (rv.dist < riverWidthAt(rv.t) + 1.0) return null; return [x, z] }, scaleRange: [.9, 1.55], lift: .33 })
  scatterShrubs({ T: THREE, parent: mainGroup, materials, count: 96, seed: 13, heightLocal: mainHeightAt, accept: rand => { const x = (rand() * 2 - 1) * 25.7, z = (rand() * 2 - 1) * 17.0; if (mainRN(x, z) > .9 || onTempleFootprint(x, z) || mainSlopeAt(x, z) > .82) return null; if (polylineDistance(x, z, trailPts) < 2.15) return null; const rv = nearestRiver(x, z); if (rv.dist < riverWidthAt(rv.t) + 1.0) return null; if (Math.hypot(x - TREE_ANCHOR.x, z - TREE_ANCHOR.z) < 3.3) return null; return [x, z] }, scaleRange: [.52, 1.16] })
  scatterShrubs({ T: THREE, parent: mainGroup, materials, count: 88, seed: 17, heightLocal: mainHeightAt, accept: rand => { const x = (rand() * 2 - 1) * 25.4, z = (rand() * 2 - 1) * 16.9; if (mainRN(x, z) > .93 || onTempleFootprint(x, z)) return null; const rv = nearestRiver(x, z); const w = riverWidthAt(rv.t); if (rv.dist < w + .35 || rv.dist > w + 2.2) return null; return [x, z] }, scaleRange: [.34, .78], palette: ['#597c3e', '#6f9047', '#829b4c', '#7c934c', '#4f783c'] })

  // sub-island grass, flowers and shrubs
  function subAccept(cfg, opts = {}) {
    const { grass = false, flowers = false, shrubs = false } = opts
    return rand => {
      const x = (rand() * 2 - 1) * cfg.rx, z = (rand() * 2 - 1) * cfg.rz
      if (!insideSub(x, z, cfg, .07)) return null
      const r = Math.hypot(x, z)
      if (cfg === OBS) {
        if (Math.hypot(x + 2.15, z + .6) < (grass ? 2.35 : 2.25)) return null
        if (Math.hypot(x - 3.05, z + .3) < (grass ? 1.35 : 1.5)) return null
        if (Math.hypot(x + 1.0, z - 3.78) < 1.0) return null
      } else if (cfg === ARCH) {
        if (Math.hypot(x, z) < (grass ? 3.5 : 3.9)) return null
        if (Math.abs(x) < 1.0 && z > 0.2 && z < 6.2) return null
      } else if (cfg === GARDEN) {
        if (r < (grass ? 3.22 : 3.42)) return null
        if (z < -1.35 && Math.abs(x) < 2.95) return null
        if (z > -1.35 && z < 1.5 && Math.abs(x) < 1.4) return null
      }
      if (flowers) {
        if (cfg === OBS && Math.hypot(x - .4, z - 1.5) < 1.2) return null
      }
      if (shrubs) {
        if (r < 3.7) return null
      }
      return [x, z]
    }
  }
  scatterGrass({ T: THREE, parent: obsGroup, materials, count: 520, seed: 21, heightLocal: obsHeightAt, accept: subAccept(OBS, { grass: true }), scaleRange: [.7, 1.3] })
  scatterGrass({ T: THREE, parent: archGroup, materials, count: 560, seed: 23, heightLocal: archHeightAt, accept: subAccept(ARCH, { grass: true }), scaleRange: [.7, 1.35] })
  scatterGrass({ T: THREE, parent: gardenGroup, materials, count: 450, seed: 27, heightLocal: gardenHeightAt, accept: subAccept(GARDEN, { grass: true }), scaleRange: [.7, 1.28], colorSet: ['#658f3c', '#7da548', '#98b351', '#b3be60', '#557f3b', '#91aa4d'] })
  scatterFlowers({ T: THREE, parent: obsGroup, materials, count: 72, seed: 31, heightLocal: obsHeightAt, palette: ['#e8d2ff', '#fff4d8', '#a7d8ff', '#ffd17a', '#ffc2d6'], accept: subAccept(OBS, { flowers: true }), scaleRange: [.8, 1.25], lift: .31 })
  scatterFlowers({ T: THREE, parent: archGroup, materials, count: 95, seed: 33, heightLocal: archHeightAt, palette: ['#ffe07c', '#ffb2c8', '#fff1df', '#ccb2ff', '#ff977e'], accept: subAccept(ARCH, { flowers: true }), scaleRange: [.8, 1.3], lift: .31 })
  scatterFlowers({ T: THREE, parent: gardenGroup, materials, count: 360, seed: 37, heightLocal: gardenHeightAt, palette: ['#ff88b9', '#ffb2d0', '#f4d6ff', '#ffe17e', '#fff4e0', '#dfa0ec', '#ff967b', '#b7b1ff'], accept: subAccept(GARDEN, { flowers: true }), scaleRange: [.9, 1.6], lift: .34 })
  scatterShrubs({ T: THREE, parent: obsGroup, materials, count: 20, seed: 41, heightLocal: obsHeightAt, accept: subAccept(OBS, { shrubs: true }), scaleRange: [.46, .88] })
  scatterShrubs({ T: THREE, parent: archGroup, materials, count: 24, seed: 43, heightLocal: archHeightAt, accept: subAccept(ARCH, { shrubs: true }), scaleRange: [.5, .95] })
  scatterShrubs({ T: THREE, parent: gardenGroup, materials, count: 24, seed: 47, heightLocal: gardenHeightAt, accept: subAccept(GARDEN, { shrubs: true }), scaleRange: [.42, .8], palette: ['#4e7d3b', '#638f41', '#7b9f48', '#91ac50'] })

  // --------------------------------------------------------- STATIC BATCHING
  const dynamicExclusions = new Set([
    temple.crystalGroup, floatAnchors.group, links.stepGroup, tree.group,
    observatory.armillary, observatory.orb, observatory.orbCore, observatory.lens,
    garden.seed, garden.seedHalo,
    ...observatory.armPivots.map(p => p.pivot), ...observatory.planets.map(p => p.pv),
  ])
  const batchInfo = [mainGroup, obsGroup, archGroup, gardenGroup, links.group].map(r => batchStatic(r, dynamicExclusions, scene))
  scene.updateMatrixWorld(true)

  // ----------------------------------------------------------------- LIFECYCLE
  const treeHit = makeHitSphere(THREE, 7.8, TREE_ANCHOR.x + .2, TREE_ANCHOR.y + 8.2, TREE_ANCHOR.z + .2, 'tree')
  mainGroup.add(treeHit)

  const pollen = createPollenAndFireflies({ T: THREE, parent: scene, treeCenter: tree.canopyCenter })
  const fallingLeaves = createFallingLeaves({ T: THREE, parent: scene, treeCenter: tree.canopyCenter, materials, uniforms, windShaders })
  const butterflies = createButterflies({ T: THREE, parent: scene, center: new THREE.Vector3(GARDEN.pos[0], GARDEN.pos[1] + 2.45, GARDEN.pos[2]) })
  butterflies.group.traverse(o => { if (o.isMesh) o.userData.butterfly = true })

  // Collect clickable hit volumes after all builders have run.
  const pickables = []
  scene.traverse(o => { if (o.userData.pick) pickables.push(o) })

  // =============================================================== TIME / STATE
  const palettes = createPalettes(THREE)
  const defaultTime = palettes[plan.defaultTime] ? plan.defaultTime : 'afternoon'
  let timeName = defaultTime
  let timeTarget = palettes[defaultTime]
  const cur = clonePalette(THREE, timeTarget)
  let blendActive = false
  let energy = 0
  let energyTarget = 0
  let rendererRef = renderer || null
  let composerRef = null
  let bloomPass = null
  let envMaps = null
  let shadowTick = 0

  function applyPalette(p) {
    sky.setPalette(p)
    sun.position.copy(p.sunPos); sun.target.position.copy(p.sunTarget); sun.target.updateMatrixWorld()
    sun.color.copy(p.sunLight); sun.intensity = p.sunIntensity
    fill.color.copy(p.fillColor); fill.intensity = p.fillIntensity
    bounce.color.copy(p.bounceColor); bounce.intensity = p.bounceIntensity
    hemi.color.copy(p.hemiSky); hemi.groundColor.copy(p.hemiGround); hemi.intensity = p.hemiIntensity
    scene.fog.color.copy(p.fog); scene.fog.density = p.fogDensity
    scene.background.copy(p.fog)
    if (rendererRef) rendererRef.toneMappingExposure = p.exposure
    if (bloomPass) {
      bloomPass.strength = p.bloomStrength
      bloomPass.radius = p.bloomRadius
      bloomPass.threshold = p.bloomThreshold
    }
    if (envMaps && envMaps[timeName]) {
      scene.environment = envMaps[timeName].texture
      scene.environmentIntensity = p.envIntensity
    }
    water.setNight(p.waterNight)
    materials.oreCyan.emissiveIntensity = p.oreIntensity
    materials.oreGold.emissiveIntensity = p.oreIntensity * .9
    materials.cyanLamp.emissiveIntensity = p.lampIntensity
    materials.amberLamp.emissiveIntensity = p.amberIntensity
    materials.pinkLamp.emissiveIntensity = p.pinkIntensity
    garden.petalMat.emissiveIntensity = p.petalEmissive
    pollen.setNight(p.pollenNight)
    for (const mesh of butterflies.group.children) if (mesh.material) mesh.material.opacity = p.butterflyOpacity
  }

  function applyDynamics(time) {
    const p = cur
    const pulse = Math.sin(time * 1.8) * .06 + Math.sin(time * 3.1 + 1.2) * .035
    materials.crystal.emissiveIntensity = p.crystalEmissive + energy * (1.15 + p.night * .6) + pulse * .5
    materials.crystalRim.uniforms.uIntensity.value = p.crystalRim + energy * .42 + Math.sin(time * 1.4) * .03
    materials.crystalRim.uniforms.uTime.value = time
    materials.crystalInner.opacity = clamp(p.crystalInnerOpacity + energy * .16 + pulse * .4, 0, 1)
    materials.crystalInner.color.set('#8feeff').multiplyScalar(p.crystalInnerHdr + energy * .24)
    temple.coreGlow.material.color.set('#8fe9ff').multiplyScalar(.85 + p.crystalInnerHdr * .35 + energy * .35)
    temple.coreGlow.material.opacity = clamp(p.coreOpacity + energy * .2 + Math.sin(time * 2.4) * .025, 0, 1)
    temple.coreGlow.scale.setScalar(1 + Math.sin(time * 2.1) * .08 + energy * .18)
    temple.crystalHalo.material.opacity = clamp(.15 + p.night * .14 + energy * .24 + Math.sin(time * 1.2) * .02, 0, 1)
    temple.crystalHalo.scale.setScalar(1 + energy * .06 + Math.sin(time * .8) * .02)
    temple.filaments.rotation.y = -time * .35
    temple.crystalMesh.material.needsUpdate = false
    materials.cyanLamp.emissiveIntensity = p.lampIntensity * (1 + energy * .45 + Math.sin(time * 2.1) * .055)
    materials.amberLamp.emissiveIntensity = p.amberIntensity * (1 + Math.sin(time * 1.9) * .07)
    materials.pinkLamp.emissiveIntensity = p.pinkIntensity * (1 + energy * .35 + Math.sin(time * 2.4) * .07)
    materials.oreCyan.emissiveIntensity = p.oreIntensity * (1 + Math.sin(time * .8) * .12) + energy * .8
    materials.oreGold.emissiveIntensity = p.oreIntensity * .9 * (1 + Math.sin(time * 1.1 + .7) * .12) + energy * .4
    garden.petalMat.emissiveIntensity = p.petalEmissive * (1 + energy * .2)
    temple.crystalLight.intensity = p.crystalLight * (1 + energy * 1.35 + Math.sin(time * 1.75) * .05 + Math.sin(time * 2.95) * .025)
    temple.fillLight.intensity = p.crystalLight * .14 * (1 + energy * .65)
    temple.stairLampA.intensity = p.stairLight * (1 + Math.sin(time * 2.3) * .06 + energy * .4)
    temple.stairLampB.intensity = temple.stairLampA.intensity
    garden.gardenLight.intensity = p.pinkIntensity * (.9 + p.night * 3.4 + energy * .5 * p.night)

    // sequential illumination
    const seq = energy * 1.72
    const denom = Math.max(1, temple.runeMaterials.length - 1)
    for (const entry of temple.runeMaterials) {
      const need = entry.index / denom
      const lit = smoothstep(.02, .14, seq - need)
      const base = entry.altar ? p.runeBase * .72 : p.runeBase
      entry.mat.opacity = clamp(base * (1 - lit * .45) + lit * (.6 + p.night * .26) + energy * .06, 0, 1)
    }
    temple.circleMat.opacity = clamp(p.floorGlow * .54 + energy * .32, 0, 1)
    temple.circleHaloMat.opacity = .12 + energy * .24 + p.night * .12
    temple.sealMat.opacity = clamp(p.floorGlow * .44 + energy * .26, 0, 1)
    for (const ring of temple.energyRings) {
      const phase = ((time * .42 + ring.offset + ring.tier * .17) % 1 + 1) % 1
      ring.mesh.visible = energy > .008
      ring.mesh.scale.setScalar(.22 + phase * .83)
      ring.mat.opacity = clamp(energy * Math.sin(Math.PI * phase) * .86 * (1 - phase * .35), 0, 1)
      ring.mesh.rotation.z = time * .13 + ring.tier * .6
    }
    temple.altarDust.mat.uniforms.uEnergy.value = energy
    temple.crystalLight.color.set('#3bd2ff').lerp(new THREE.Color('#8df3ff'), energy * .5)
    for (const s of windShaders) s.uniforms.uTime = uniforms.uTime
  }

  const world = {
    group: scene,
    ready: false,
    landmarks: {
      temple: { label: '天空神殿', sub: 'Sky Temple', eye: [2.0, 12.8, 15.8], target: [0, 15.6, -5.3], fov: 54 },
      tree: { label: '千年古树', sub: 'Elder Tree', eye: [-33.0, 17.0, 23.5], target: [-13.2, 13.2, 2.6], fov: 46 },
      observatory: { label: '残破观测塔', sub: 'Observatory', eye: [-22.6, 12.0, -2.2], target: [-35.4, 10.3, -17.4], fov: 44 },
      altar: { label: '花庭祭坛', sub: 'Altar Garden', eye: [-8.8, 10.7, 36.8], target: [-20.0, 6.9, 28.0], fov: 42 },
    },
    setTime(id, immediate = false) {
      if (!palettes[id]) return false
      timeName = id
      timeTarget = palettes[id]
      if (immediate) {
        copyPalette(cur, timeTarget)
        blendActive = false
        applyPalette(cur)
        if (envMaps && envMaps[timeName]) { scene.environment = envMaps[timeName].texture; scene.environmentIntensity = cur.envIntensity }
        applyDynamics(uniforms.uTime.value)
      } else {
        blendActive = true
      }
      return true
    },
    getTime() { return timeName },
    toggleCrystal(force) {
      energyTarget = force === undefined ? (energyTarget > .5 ? 0 : 1) : (force ? 1 : 0)
      return energyTarget > .5
    },
    isActivated() { return energyTarget > .5 },
    getEnergy() { return energy },
    pick(nx, ny, cam) {
      if (!pickables.length) return null
      raycaster.setFromCamera(ndc.set(nx, ny), cam)
      const hits = raycaster.intersectObjects(pickables, false)
      for (const h of hits) {
        let o = h.object
        while (o) {
          if (o.userData.pickLandmark) return o.userData.pickLandmark
          o = o.parent
        }
      }
      return null
    },
    prepareRenderer(r) {
      rendererRef = r
      if (!envMaps) {
        envMaps = {}
        const pmrem = new THREE.PMREMGenerator(r)
        for (const key of ['afternoon', 'golden', 'night']) {
          const p = palettes[key]
          const envScene = new THREE.Scene()
          const g = new THREE.SphereGeometry(30, 36, 18)
          const pos = g.attributes.position
          const colors = new Float32Array(pos.count * 3)
          const tmp = new THREE.Color(), tmp2 = new THREE.Color(), d = new THREE.Vector3()
          for (let i = 0; i < pos.count; i++) {
            d.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize()
            const y = d.y
            if (y >= 0) {
              if (y < .28) tmp.copy(p.skyHorizon).lerp(p.skyMid, smoothstep(0, .28, y))
              else tmp.copy(p.skyMid).lerp(p.skyTop, smoothstep(.28, .95, y))
            } else tmp.copy(p.skyHorizon).lerp(p.skyBottom, smoothstep(0, -.35, y))
            const sd = Math.max(0, d.dot(p.sunDir))
            tmp.add(tmp2.copy(p.sunColor).multiplyScalar(Math.pow(sd, 18) * .55 + Math.pow(sd, 140) * 2.2))
            colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b
          }
          g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
          const envMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })
          envScene.add(new THREE.Mesh(g, envMat))
          const sunBall = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 8), new THREE.MeshBasicMaterial({ color: p.sunColor.clone().multiplyScalar(8) }))
          sunBall.position.copy(p.sunDir).multiplyScalar(19)
          envScene.add(sunBall)
          const rt = pmrem.fromScene(envScene, .03, .1, 100)
          envMaps[key] = rt
          g.dispose(); envMat.dispose(); sunBall.geometry.dispose(); sunBall.material.dispose()
        }
        pmrem.dispose()
      }
      scene.environment = envMaps[timeName].texture
      scene.environmentIntensity = cur.envIntensity
      applyDynamics(uniforms.uTime.value)
      if (bloomPass) {
        bloomPass.strength = cur.bloomStrength; bloomPass.radius = cur.bloomRadius; bloomPass.threshold = cur.bloomThreshold
      }
    },
    createComposer(r, sc, cam) {
      rendererRef = r
      const rt = new THREE.WebGLRenderTarget(r.domElement.width || innerWidth, r.domElement.height || innerHeight, {
        type: THREE.HalfFloatType, samples: Math.min(4, r.capabilities.maxSamples || 4),
      })
      const comp = new EffectComposer(r, rt)
      comp.addPass(new RenderPass(sc, cam))
      bloomPass = new UnrealBloomPass(new THREE.Vector2(r.domElement.clientWidth || innerWidth, r.domElement.clientHeight || innerHeight), cur.bloomStrength, cur.bloomRadius, cur.bloomThreshold)
      comp.addPass(bloomPass)
      comp.addPass(new OutputPass())
      composerRef = comp
      return comp
    },
    update(dt, time, cam) {
      const d = Math.min(.05, Math.max(0, dt))
      uniforms.uTime.value = time
      if (energy !== energyTarget) energy += (energyTarget - energy) * (1 - Math.exp(-d * 1.85))
      if (blendActive) {
        const k = 1 - Math.exp(-d * 1.5)
        lerpPalette(cur, timeTarget, k)
        const keys = Object.keys(cur)
        let maxDiff = 0
        for (const key of keys) {
          const v = timeTarget[key], o = cur[key]
          if (typeof v === 'number') maxDiff = Math.max(maxDiff, Math.abs(v - o))
        }
        if (maxDiff < .002) { copyPalette(cur, timeTarget); blendActive = false }
        applyPalette(cur)
      }
      applyDynamics(time)

      // floating islands drift out of phase, taking every child with them
      mainGroup.position.y = Math.sin(time * .47) * .085
      for (const s of subState) s.group.position.y = s.baseY + Math.sin(time * .44 + s.phase) * s.amp + Math.sin(time * .9 + s.phase * 1.7) * .015
      for (const it of floatItems) {
        it.object.position.y = it.baseY + Math.sin(time * .46 + it.phase) * it.amp + Math.sin(time * .91 + it.phase * 1.4) * .025 + it.rise * energy
        it.object.rotation.y = time * it.rotSpeed + it.phase
        it.object.rotation.x = Math.sin(time * .22 + it.phase) * .06
      }

      // crystal ascends slightly and its rings accelerate while awake
      temple.crystalGroup.position.y = TEMPLE.crystal.y + Math.sin(time * .92) * .15 + Math.sin(time * 1.9) * .025 + energy * .24
      temple.crystalGroup.rotation.y = time * .14 + energy * .18
      const ringSpeed = 1 + energy * 2.85
      for (let i = 0; i < temple.ringPivots.length; i++) {
        const rp = temple.ringPivots[i]
        rp.spinner.rotation.z = rp.phase + time * rp.speed * ringSpeed
        rp.pivot.rotation.x = rp.tilt[0] + Math.sin(time * .21 + rp.phase) * .03
        rp.pivot.rotation.z = rp.tilt[2] + Math.cos(time * .17 + rp.phase) * .025
      }
      fallingLeaves.update(time)
      tree.update(time)
      water.update(time)
      sky.update(time, cam || camera || { position: new THREE.Vector3(0, 20, 60) })
      observatory.update(time)
      archRuin.update(time)
      garden.update(time)
      links.update(time)
      butterflies.update(time)
      pollen.update(time)
      world.energy = energy
    },
    getState() {
      return { time: timeName, activated: energyTarget > .5, energy, crystals: true }
    },
  }

  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()

  world.setTime(defaultTime, true)
  world.update(0, 0, camera)
  world.ready = true

  // handy debug handle for performance / review tooling
  world.debug = {
    mainGroup, temple, tree, water, sky, observatory, archRuin, garden, links, floatItems,
    textures, materials, palettes, cur, get energy() { return energy },
    cameraViews: null,
    stats() {
      let meshes = 0, tris = 0, instanced = 0
      scene.traverse(o => {
        if (!o.isMesh) return
        meshes++
        const g = o.geometry
        const tri = g?.index ? g.index.count / 3 : (g?.attributes?.position?.count || 0) / 3
        const n = o.isInstancedMesh ? o.count : 1
        if (o.isInstancedMesh) instanced++
        tris += tri * n
      })
      return { meshes, instancedMeshes: instanced, triangles: Math.round(tris), drawCalls: rendererRef?.info?.render?.calls, pickables: pickables.length }
    },
  }

  return world
}
