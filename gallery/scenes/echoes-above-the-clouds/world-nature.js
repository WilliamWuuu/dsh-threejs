import * as T from 'three'
import {
  TAU, PI, clamp, lerp, smoothstep, fbm2, mulberry32, hash2,
} from './procedural.js'
import {
  addBox, addMesh, mergeMesh, taperedTubeGeometry, flutedCylinderGeometry,
  displacedRockGeometry, createLeafClusterGeometry, createGrassTuftGeometry,
  createFlowerHeadGeometry, createSingleLeafGeometry,
} from './geometry-kit.js'
import {
  mainRN, nearestRiver, riverWidthAt, riverCurve, riverSamples, WATERFALL,
  TREE_ANCHOR, mainHeightAt, mainSlopeAt, onTempleFootprint, inMain,
} from './world-layout.js'

// ===========================================================================
// FLOATING ISLAND MESH
// ===========================================================================
function mainTopColor(T, x, z, y, slope, rn) {
  const n = fbm2(x * 0.16 + 1.3, z * 0.16 - 2.1, 13, 4)
  const n2 = fbm2(x * 0.52 + 4, z * 0.52, 37, 2)
  const grass = new T.Color('#4c7730').lerp(new T.Color('#87a24a'), clamp(0.42 + 0.62 * n + (y - 4) * 0.032, 0, 1))
  if (n2 > 0.57) grass.lerp(new T.Color('#a8b35b'), smoothstep(0.57, 0.82, n2) * 0.55)
  if (n < 0.43) grass.lerp(new T.Color('#3e6835'), smoothstep(0.43, 0.25, n) * 0.45)
  let rockW = smoothstep(0.55, 0.95, slope)
  rockW = Math.max(rockW, smoothstep(0.88, 1.01, rn) * 0.5)
  if (onTempleFootprint(x, z)) rockW = Math.max(rockW, 0.84)
  const river = nearestRiver(x, z)
  const w = riverWidthAt(river.t)
  const bankW = 1 - smoothstep(w + 0.15, w + 1.65, river.dist)
  grass.lerp(new T.Color('#b3a386'), bankW * 0.82)
  if (river.dist < w + 0.28) grass.lerp(new T.Color('#686c63'), 1 - smoothstep(w - 0.22, w + 0.28, river.dist))
  const rock = new T.Color('#a99780').lerp(new T.Color('#cbb697'), clamp(n2 * 0.9 + 0.05, 0, 1))
  if (slope > 0.95) rock.lerp(new T.Color('#736e68'), smoothstep(0.95, 1.7, slope) * 0.55)
  grass.lerp(rock, clamp(rockW, 0, 1))
  return grass.multiplyScalar(0.93 + 0.14 * n)
}

function subTopColor(T, x, z, y, slope, rn, kind, seed) {
  const n = fbm2(x * 0.22 + seed, z * 0.22 - 2, seed + 5, 4)
  const n2 = fbm2(x * 0.6, z * 0.6 + seed, seed + 17, 2)
  const grass = new T.Color(kind === 'garden' ? '#5a8b3a' : '#4d7a34').lerp(new T.Color(kind === 'garden' ? '#93ae53' : '#85a24b'), clamp(0.42 + 0.58 * n, 0, 1))
  if (n2 > 0.6) grass.lerp(new T.Color('#b1b960'), smoothstep(0.6, 0.85, n2) * 0.42)
  let rockW = smoothstep(0.5, 0.9, slope)
  rockW = Math.max(rockW, smoothstep(0.84, 1.0, rn) * 0.55)
  if (kind === 'garden') rockW *= 0.72
  if (kind === 'arch' && Math.abs(x) < 4.5 && Math.abs(z) < 2.8) rockW = Math.max(rockW, 0.72)
  if (kind === 'obs' && Math.hypot(x + 2.2, z + 0.6) < 5.4) rockW = Math.max(rockW, 0.6)
  const rock = new T.Color('#aa9880').lerp(new T.Color('#c8b494'), clamp(n2 * 0.9 + 0.1, 0, 1))
  if (slope > 0.85) rock.lerp(new T.Color('#77716a'), smoothstep(0.85, 1.55, slope) * 0.5)
  grass.lerp(rock, clamp(rockW, 0, 1))
  return grass.multiplyScalar(0.94 + 0.12 * n)
}

function islandSideColor(T, theta, t, seed, isMain) {
  const n = fbm2(Math.sin(theta) * 1.6 + seed, t * 3.4 + Math.cos(theta) * 0.7, seed + 71, 3)
  const n2 = fbm2(theta * 0.9 + seed, t * 7.5, seed + 13, 3)
  const band = 0.5 + 0.5 * Math.sin(t * TAU * (isMain ? 3.4 : 2.6) + n * 5)
  const c = new T.Color('#c1a580').lerp(new T.Color('#927c69'), clamp(t * 0.52 + (n - 0.5) * 0.72, 0, 1))
  c.lerp(new T.Color('#c99e69'), smoothstep(0.5, 0.82, n2) * 0.3)
  c.lerp(new T.Color('#696a77'), smoothstep(0.42, 0.98, t) * 0.6)
  if (t < 0.38) c.lerp(new T.Color('#758854'), smoothstep(0.55, 0.8, n) * (1 - smoothstep(0.08, 0.38, t)) * 0.7)
  if (t > 0.78) c.lerp(new T.Color('#4d5569'), (t - 0.78) * 1.3)
  return c.multiplyScalar(0.86 + 0.2 * band + 0.13 * (n - 0.5))
}

export function createIsland(T, cfg, heightFn, materials, opts = {}) {
  const {
    kind = 'main', segments = kind === 'main' ? 96 : 56, topRings = kind === 'main' ? 15 : 10,
    cliffRings = kind === 'main' ? 8 : 6, name = '', pos = [0, 0, 0],
  } = opts
  const { rx, rz, depth, outline, seed } = cfg
  const isMain = kind === 'main'
  const group = new T.Group()
  group.name = name
  group.position.set(...pos)
  group.userData.island = true
  group.userData.heightFn = heightFn
  group.userData.cfg = cfg

  const slopeAt = (x, z) => {
    const e = 0.38
    const dx = (heightFn(x + e, z) - heightFn(x - e, z)) / (2 * e)
    const dz = (heightFn(x, z + e) - heightFn(x, z - e)) / (2 * e)
    return Math.hypot(dx, dz)
  }
  const topFn = (x, z) => heightFn(x, z)

  // ------------------------------------------------------------------ top
  const topPos = [], topUv = [], topCol = [], topIdx = []
  const centerH = topFn(0, 0)
  const centerCol = isMain ? mainTopColor(T, 0, 0, centerH, 0, 0) : subTopColor(T, 0, 0, centerH, 0, 0, kind, seed)
  topPos.push(0, centerH, 0); topUv.push(0, 0); topCol.push(centerCol.r, centerCol.g, centerCol.b)
  for (let i = 1; i <= topRings; i++) {
    const r = Math.pow(i / topRings, 0.92)
    for (let j = 0; j < segments; j++) {
      const th = j / segments * TAU
      const edge = outline(th)
      const x = rx * edge * r * Math.cos(th)
      const z = rz * edge * r * Math.sin(th)
      const y = topFn(x, z)
      const slope = slopeAt(x, z)
      const rn = isMain ? mainRN(x, z) : r
      const c = isMain ? mainTopColor(T, x, z, y, slope, rn) : subTopColor(T, x, z, y, slope, rn, kind, seed)
      topPos.push(x, y, z)
      topUv.push(x / 8.2 + 0.37, z / 8.2 + 0.21)
      topCol.push(c.r, c.g, c.b)
    }
  }
  for (let j = 0; j < segments; j++) {
    const a = 1 + (j + 1) % segments, b = 1 + j
    topIdx.push(0, a, b)
  }
  for (let i = 1; i < topRings; i++) {
    const inner = 1 + (i - 1) * segments, outer = 1 + i * segments
    for (let j = 0; j < segments; j++) {
      const j1 = (j + 1) % segments
      const a = inner + j, b = outer + j, c = outer + j1, d = inner + j1
      topIdx.push(a, c, b, a, d, c)
    }
  }
  const topGeo = new T.BufferGeometry()
  topGeo.setAttribute('position', new T.Float32BufferAttribute(topPos, 3))
  topGeo.setAttribute('uv', new T.Float32BufferAttribute(topUv, 2))
  topGeo.setAttribute('color', new T.Float32BufferAttribute(topCol, 3))
  topGeo.setIndex(topIdx)
  topGeo.computeVertexNormals()
  const topMesh = new T.Mesh(topGeo, materials.islandTop)
  topMesh.castShadow = true
  topMesh.receiveShadow = true
  topMesh.userData.role = 'terrain'
  group.add(topMesh)

  // --------------------------------------------------------------- cliff
  const edgeOutline = theta => outline(theta)
  const edgeX = [], edgeZ = [], edgeY = []
  for (let j = 0; j <= segments; j++) {
    const th = j / segments * TAU
    const e = edgeOutline(th)
    const x = rx * e * Math.cos(th), z = rz * e * Math.sin(th)
    edgeX.push(x); edgeZ.push(z); edgeY.push(topFn(x, z))
  }
  const sidePos = [], sideUv = [], sideCol = [], sideIdx = []
  const cols = segments + 1
  const circRepeat = Math.max(3, Math.round((rx + rz) * 2.2 / 4.4))
  const depthRepeat = Math.max(1.8, depth / 5.2)
  for (let j = 0; j <= cliffRings; j++) {
    const t = j / cliffRings
    for (let k = 0; k <= segments; k++) {
      const th = k / segments * TAU
      const e = edgeOutline(th)
      let x, y, z
      if (j === 0) {
        x = edgeX[k]; z = edgeZ[k]; y = edgeY[k]
      } else {
        const topH = edgeY[k]
        const tt = Math.min(1, t * 1.65)
        const vertical = 3.2 * tt + (depth - 3.2) * Math.pow(Math.max(0, (t - 0.26) / 0.74), 1.55)
        const rad = 1 - 0.085 * t - 0.37 * Math.pow(t, 2.1)
        const wobble = 1 + Math.sin(t * 9 + th * 3 + seed) * 0.034 * Math.sin(Math.min(1, t * 1.25) * PI)
          + (fbm2(th * 1.7 + seed, t * 3.1, seed + 9, 3) - 0.5) * 0.2 * Math.sin(Math.min(1, t * 1.3) * PI)
        const bulge = (fbm2(th * 2.4 + 7, t * 4.2 - seed, seed + 23, 3) - 0.5) * 0.7 * Math.sin(Math.min(1, t * 1.2) * PI)
        const kk = k % segments
        const faceJag = (hash2(kk * 1.71 + seed, j * 2.31 + seed, seed + 19) - .5) * 0.062 * Math.sin(Math.min(1, t * 1.1) * PI)
        x = rx * e * Math.cos(th) * rad * wobble * (1 + faceJag) + cfg.twistX * Math.pow(t, 1.35) + Math.sin(th * 3 + seed) * 0.25 * t
        z = rz * e * Math.sin(th) * rad * wobble * (1 + faceJag) + cfg.twistZ * Math.pow(t, 1.35) + Math.cos(th * 2 + seed) * 0.3 * t
        y = topH - vertical + bulge + Math.sin(th * 4 + seed + t * 6) * 0.16 * Math.sin(Math.min(1, t * 1.1) * PI)
          + (hash2(kk * 2.73 + seed, j * 1.77 + 8, seed + 37) - .5) * 0.33 * Math.sin(Math.min(1, t * 1.1) * PI)
      }
      sidePos.push(x, y, z)
      sideUv.push(k / segments * circRepeat, t * depthRepeat)
      const c = islandSideColor(T, th, t, seed, isMain)
      sideCol.push(c.r, c.g, c.b)
    }
  }
  for (let j = 0; j < cliffRings; j++) {
    for (let k = 0; k < segments; k++) {
      const a = j * cols + k, b = j * cols + k + 1, c = (j + 1) * cols + k + 1, d = (j + 1) * cols + k
      sideIdx.push(a, b, c, a, c, d)
    }
  }
  // close the bottom with a jagged tip fan
  const tipIndex = sidePos.length / 3
  const tipY = -depth - 0.6 + (fbm2(seed, 3.2, seed + 31, 2) - 0.5) * 1.6
  sidePos.push(cfg.twistX * 1.07, tipY, cfg.twistZ * 1.07)
  sideUv.push(0.5, (cliffRings + 0.5) * depthRepeat / cliffRings)
  const tipCol = new T.Color('#4d5463')
  sideCol.push(tipCol.r, tipCol.g, tipCol.b)
  const lastRow = cliffRings * cols
  for (let k = 0; k < segments; k++) {
    sideIdx.push(lastRow + k, lastRow + k + 1, tipIndex)
  }
  const sideGeo = new T.BufferGeometry()
  sideGeo.setAttribute('position', new T.Float32BufferAttribute(sidePos, 3))
  sideGeo.setAttribute('uv', new T.Float32BufferAttribute(sideUv, 2))
  sideGeo.setAttribute('color', new T.Float32BufferAttribute(sideCol, 3))
  sideGeo.setIndex(sideIdx)
  sideGeo.computeVertexNormals()
  const sideMesh = new T.Mesh(sideGeo, materials.cliffSide)
  sideMesh.castShadow = true
  sideMesh.receiveShadow = true
  sideMesh.userData.role = 'terrain'
  group.add(sideMesh)

  group.userData.slopeAt = slopeAt
  return group
}

// ===========================================================================
// ROCK CLUSTERS, UNDER-SPIRES, VEINS, SMALL FLOATING STONES
// ===========================================================================
export function addIslandRocks(T, parent, cfg, heightFn, materials, opts = {}) {
  const { kind = 'main', seed = 4, count = 16, rng } = opts
  const rand = rng || mulberry32(seed * 131 + 7)
  const rocky = new T.Group()
  rocky.userData.role = 'decor'
  parent.add(rocky)
  const geos = [displacedRockGeometry(seed + 1, 1), displacedRockGeometry(seed + 7, 1), displacedRockGeometry(seed + 13, 2)]
  const mossGeo = new T.IcosahedronGeometry(1, 1)
  for (let i = 0; i < count; i++) {
    const th = rand() * TAU
    const r = kind === 'main' ? lerp(0.83, 1.01, Math.pow(rand(), 0.75)) : lerp(0.38, 0.96, Math.sqrt(rand()))
    if (kind === 'main' && onTempleFootprint(cfg.rx * Math.cos(th) * r, cfg.rz * Math.sin(th) * r)) { i--; continue }
    if (kind === 'garden' && r < 0.55) continue
    const edge = cfg.outline(th)
    const x = cfg.rx * edge * r * Math.cos(th), z = cfg.rz * edge * r * Math.sin(th)
    const y = heightFn(x, z)
    const s = kind === 'main' ? lerp(0.42, 1.38, Math.pow(rand(), 1.4)) : lerp(0.36, 1.05, Math.pow(rand(), 1.3))
    const g = geos[Math.floor(rand() * geos.length)]
    const mesh = new T.Mesh(g, rand() > 0.38 ? materials.rockPlain : materials.rockDark)
    mesh.position.set(x, y + s * 0.23, z)
    mesh.scale.set(s * lerp(0.85, 1.35, rand()), s * lerp(0.55, 0.95, rand()), s * lerp(0.85, 1.3, rand()))
    mesh.rotation.set(rand() * 0.6, rand() * TAU, rand() * 0.6)
    mesh.castShadow = true; mesh.receiveShadow = true
    rocky.add(mesh)
    if (rand() > 0.55) {
      const cap = new T.Mesh(mossGeo, materials.moss)
      cap.position.set(x + (rand() - 0.5) * s * 0.2, y + s * 0.74, z + (rand() - 0.5) * s * 0.2)
      cap.scale.set(s * 0.64, s * 0.19, s * 0.58)
      cap.rotation.y = rand() * TAU
      cap.castShadow = false; cap.receiveShadow = true
      rocky.add(cap)
    }
  }
  return rocky
}

export function addUndersideDetails(T, mainGroup, materials, options = {}) {
  const rand = mulberry32(9501)
  const detail = new T.Group()
  detail.userData.role = 'decor'
  mainGroup.add(detail)
  const rockA = displacedRockGeometry(72, 1, [1, 1.45, 1], 0.42)
  const rockB = displacedRockGeometry(91, 2, [1, 1.5, 1], 0.4)
  // Massive buttresses break the silhouette of the cliff into readable, eroded rock masses.
  const buttressGeos = [
    displacedRockGeometry(201, 2, [1.06, 1.34, 0.96], .44),
    displacedRockGeometry(217, 2, [1.1, 1.25, 1.05], .44),
    displacedRockGeometry(229, 1, [1.1, 1.45, 1.05], .42),
  ]
  const buttressAngles = [.28, 1.05, 1.72, 2.48, 3.25, 4.02, 4.74, 5.48]
  buttressAngles.forEach((a, i) => {
    const rr = .82 + (i % 3) * .025
    const m = new T.Mesh(buttressGeos[i % buttressGeos.length], i % 3 === 1 ? materials.cliffRock : materials.rockDark)
    if (!m.geometry.attributes.color) {
      const col0 = new T.Color(i % 3 === 1 ? '#a48e75' : '#7f766e')
      const count = m.geometry.attributes.position.count
      const arr = new Float32Array(count * 3)
      for (let k = 0; k < count; k++) { arr[k * 3] = col0.r; arr[k * 3 + 1] = col0.g; arr[k * 3 + 2] = col0.b }
      m.geometry.setAttribute('color', new T.BufferAttribute(arr, 3))
    }
    const sx = 2.6 + (i % 3) * .48, sy = 3.2 + (i % 2) * 1.05
    m.position.set(Math.cos(a) * 26.8 * rr, -2.1 - (i % 3) * .55, Math.sin(a) * 17.8 * rr)
    m.scale.set(sx, sy, 2.6 + (i % 2) * .35)
    m.rotation.set((rand() - .5) * .5, -a + (rand() - .5) * .3, (rand() - .5) * .4)
    m.castShadow = true; m.receiveShadow = true
    detail.add(m)
    if (i % 2 === 0) {
      const cap = new T.Mesh(new T.IcosahedronGeometry(1, 1), materials.mossDeep)
      cap.position.set(Math.cos(a) * 26.8 * rr * 1.01, m.position.y + sy * .6, Math.sin(a) * 17.8 * rr * 1.01)
      cap.scale.set(1.35, .36, 1.1); cap.rotation.y = -a
      cap.receiveShadow = true; detail.add(cap)
    }
  })
  const spikes = [
    [-15.5, -8.5, -2.5, 3.3, 7.4, 2.8, 0.2, 0.6, -0.3],
    [-9.5, -10.8, 2.5, 3.0, 8.8, 2.8, -0.15, 1.4, 0.2],
    [-3.0, -11.8, -5.0, 2.8, 8.0, 2.3, 0.2, 0.2, 0.15],
    [4.2, -12.1, 1.5, 2.9, 8.4, 2.6, 0.1, 2.3, -0.2],
    [10.5, -10.3, -3.0, 3.0, 8.1, 2.5, -0.2, 1.1, 0.25],
    [15.2, -8.2, 2.0, 2.3, 6.2, 2.1, 0.15, 0.5, -0.12],
    [-1.0, -9.2, 6.0, 2.3, 6.8, 2.2, -0.2, 0.9, 0.3],
  ]
  spikes.forEach((s, i) => {
    const m = new T.Mesh(i % 2 ? rockA : rockB, i % 3 === 0 ? materials.cliffRock : materials.rockDark)
    if (!m.geometry.attributes.color) {
      const c = new T.Color(i % 3 === 0 ? '#8f8a83' : '#666772')
      const count = m.geometry.attributes.position.count
      const arr = new Float32Array(count * 3)
      for (let k = 0; k < count; k++) { arr[k * 3] = c.r; arr[k * 3 + 1] = c.g; arr[k * 3 + 2] = c.b }
      // rockDark does not use vertex colours; adding the attribute is harmless.
      m.geometry.setAttribute('color', new T.BufferAttribute(arr, 3))
    }
    m.position.set(s[0], s[1], s[2])
    m.scale.set(s[3], s[4], s[5])
    m.rotation.set(s[6], s[7], s[8])
    m.castShadow = true; m.receiveShadow = true
    detail.add(m)
  })

  // Broken foundation slabs and toppled column drums caught in the rock below.
  const lowerRuins = new T.Group()
  lowerRuins.userData.role = 'decor'
  detail.add(lowerRuins)
  const underPoint = (angle, radiusFactor, y) => [
    Math.cos(angle) * 26.8 * radiusFactor, y, Math.sin(angle) * 17.8 * radiusFactor,
  ]
  const slabDefs = [
    { a: .62, rad: .805, y: -6.9, w: 3.7, h: .55, d: 1.5, rx: .2, rz: .22 },
    { a: 1.48, rad: .79, y: -8.4, w: 3.1, h: .5, d: 1.35, rx: -.15, rz: .3 },
    { a: 2.58, rad: .805, y: -7.55, w: 3.25, h: .5, d: 1.45, rx: .08, rz: -.2 },
    { a: 3.62, rad: .79, y: -8.9, w: 2.8, h: .5, d: 1.3, rx: .22, rz: .26 },
    { a: 4.78, rad: .81, y: -6.8, w: 3.0, h: .5, d: 1.25, rx: .16, rz: .3 },
    { a: 5.62, rad: .79, y: -9.0, w: 2.7, h: .48, d: 1.3, rx: -.14, rz: -.22 },
  ]
  for (const s of slabDefs) {
    const [x, y, z] = underPoint(s.a, s.rad, s.y)
    const b = addBox(lowerRuins, materials.stoneDark, s.w, s.h, s.d, x, y, z, { bevel: .085, ry: -s.a - PI * .5 + .24, rx: s.rx, rz: s.rz })
    b.castShadow = true; b.receiveShadow = true
  }
  const drumGeo = flutedCylinderGeometry(26, 13, 0.035)
  const drumDefs = [
    { a: 1.12, rad: .85, y: -8.6, r: .92, len: 2.5, rx: .88, rz: .35 },
    { a: 3.1, rad: .85, y: -9.4, r: .84, len: 2.2, rx: 1.08, rz: -.25 },
    { a: 5.16, rad: .84, y: -7.9, r: .78, len: 2.0, rx: .76, rz: .5 },
  ]
  for (const d of drumDefs) {
    const [x, y, z] = underPoint(d.a, d.rad, d.y)
    const m = new T.Mesh(drumGeo, materials.stoneDark)
    m.position.set(x, y, z); m.scale.set(d.r, d.len, d.r); m.rotation.set(d.rx, -d.a - PI * .5 + .35, d.rz)
    m.castShadow = true; m.receiveShadow = true
    lowerRuins.add(m)
  }

  // Crystals veins glowing from fissures under the island.
  const ores = new T.Group()
  ores.userData.role = 'decor'
  detail.add(ores)
  const oreGeo = new T.OctahedronGeometry(1, 0)
  const cyanPositions = []
  const oreAngles = [.26, .96, 1.7, 2.36, 3.04, 3.78, 4.46, 5.12, 5.82]
  oreAngles.forEach((a, i) => {
    const rad = .78 + (i % 3) * .035
    const y = -6.2 - (i % 4) * 1.0 - (i % 2) * .45
    const [x, yy, z] = underPoint(a, rad, y)
    cyanPositions.push([x, yy, z, .36 + (i % 3) * .06, 1.05 + (i % 2) * .35, .12 + (i % 2) * .3, -a + PI * .5 + .5, .28 * (i % 2 ? 1 : -1)])
  })
  cyanPositions.push([...underPoint(1.05, .57, -12.5), .32, 1.2, .2, .4, .3])
  cyanPositions.push([...underPoint(3.62, .55, -12.9), .3, 1.1, .15, 1.8, -.3])
  cyanPositions.push([...underPoint(5.0, .58, -11.4), .28, 1.0, .25, .8, .4])
  cyanPositions.forEach((p, i) => {
    const m = new T.Mesh(oreGeo, materials.oreCyan)
    m.position.set(p[0], p[1], p[2]); m.scale.set(p[3] * 0.68, p[4], p[3] * 0.68); m.rotation.set(p[5], p[6], p[7])
    m.castShadow = false; m.receiveShadow = false
    m.userData.ore = true
    ores.add(m)
    if (i % 2 === 0) {
      const m2 = new T.Mesh(oreGeo, i % 4 === 0 ? materials.oreGold : materials.oreCyan)
      m2.position.set(p[0] + 0.24, p[1] - 0.28, p[2] - 0.24); m2.scale.set(p[3] * .34, p[4] * .58, p[3] * .34); m2.rotation.set(p[5] + .35, p[6] + 1, p[7] + .3)
      m2.castShadow = false; m2.userData.ore = true
      ores.add(m2)
    }
  })
  return detail
}

export function createFloatingRocks(T, materials, anchors = {}) {
  const rand = mulberry32(4411)
  const group = new T.Group()
  group.userData.role = 'decor'
  const geos = [displacedRockGeometry(11, 1, [1.15, 0.72, 0.95], 0.5), displacedRockGeometry(31, 1, [1.05, 0.8, 1.15], 0.5), displacedRockGeometry(57, 2, [1.1, 0.7, 1.0], 0.44)]
  const items = []
  const anchorsList = anchors.list || []
  // Decorative orbit stones, kept away from camera paths and major silhouettes.
  const placements = [
    [-24, 7.2, 10, 1.0], [-29, 2.2, 5, 0.8], [22, 9.0, 13, 0.95], [28, 6.2, -1, 0.8],
    [14, -2.0, 19, 0.85], [-8, -1.0, 21, 0.75], [-22, -3.2, -10, 0.95], [26, -3.8, -19, 1.15],
    [4, 1.6, 21, 0.65], [-30, 11.5, -6, 0.8], [17, 15.5, 2, 0.55], [-8, 17.8, -14, 0.62],
    [11, 4.0, 17, 0.55], [-36, 1.3, 12, 0.8], [22, 2.1, -24, 0.8], [-17, 3.6, 21, 0.6],
    [33, 10.8, 6, 0.7], [-29, 14.3, -24, 0.65], [1, -6.5, 24, 0.6], [-15, 9.2, -19, 0.55],
  ]
  placements.forEach((p, i) => {
    const [x, y, z, s] = p
    const g = new T.Group()
    g.position.set(x, y, z)
    const mesh = new T.Mesh(geos[i % geos.length], i % 4 === 1 ? materials.rockDark : materials.rockPlain)
    mesh.scale.set(s * .86, s * .72, s * .8)
    mesh.rotation.set(rand() * .8, rand() * TAU, rand() * .6)
    mesh.castShadow = true; mesh.receiveShadow = true
    g.add(mesh)
    if (rand() > 0.36) {
      const cap = new T.Mesh(new T.IcosahedronGeometry(1, 1), materials.moss)
      cap.scale.set(s * 0.54, s * 0.17, s * 0.46); cap.position.y = s * 0.44; cap.rotation.y = rand() * TAU
      cap.castShadow = false; cap.receiveShadow = true
      g.add(cap)
      if (rand() > .45) {
        const tuft = new T.Mesh(new T.ConeGeometry(.1 * s, .45 * s, 6), materials.mossDeep)
        tuft.position.set(s * .2, s * .66, s * .08); tuft.castShadow = false
        g.add(tuft)
      }
    }
    group.add(g)
    items.push({ object: g, baseY: y, baseX: x, baseZ: z, phase: rand() * TAU, amp: .1 + rand() * .15, speed: .12 + rand() * .18, rotSpeed: (rand() - .5) * .16, rise: anchors.rise ? 1.4 + rand() * 1.6 : 0 })
  })
  anchorsList.forEach((a, i) => {
    const [x, y, z, s] = a
    const g = new T.Group()
    g.position.set(x, y, z)
    const mesh = new T.Mesh(geos[(i + 1) % geos.length], i % 3 === 0 ? materials.rockDark : materials.rockPlain)
    mesh.scale.set(s * 1.02, s * 0.76, s * .94)
    mesh.rotation.set(rand() * .5, rand() * TAU, rand() * .5)
    mesh.castShadow = true; mesh.receiveShadow = true
    g.add(mesh)
    const cap = new T.Mesh(new T.IcosahedronGeometry(1, 1), materials.moss)
    cap.scale.set(s * 0.6, s * .18, s * .52); cap.position.y = s * .46
    cap.castShadow = false; cap.receiveShadow = true
    g.add(cap)
    group.add(g)
    items.push({ object: g, baseY: y, baseX: x, baseZ: z, phase: rand() * TAU, amp: .04 + rand() * .07, speed: .25 + rand() * .25, rotSpeed: .08 + rand() * .08, rise: anchors.rise ? 1.8 + rand() * 2.3 : 0 })
  })
  return { group, items }
}

// ===========================================================================
// WATER
// ===========================================================================
const WATER_VERT = `
  attribute float aFoam;
  varying vec2 vUv;
  varying float vFoam;
  uniform float uTime;
  void main() {
    vUv = uv;
    vFoam = aFoam;
    vec3 p = position;
    p.y += sin(uv.y * 64.0 - uTime * 3.8 + uv.x * 9.0) * 0.014 * (1.0 - abs(uv.x - 0.5) * 2.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`
const WATER_FRAG = `
  varying vec2 vUv;
  varying float vFoam;
  uniform float uTime;
  uniform float uNight;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uNightTint;
  float hash21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0, n = 0.0;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); n += a; p = p * 2.03 + vec2(7.3, 1.7); a *= 0.5; }
    return s / n;
  }
  void main() {
    float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
    vec2 flow = vec2(vUv.x * 2.2, vUv.y * 13.0 - uTime * 1.25);
    float n = fbm(flow);
    float n2 = fbm(flow * vec2(2.3, 1.55) + vec2(3.2, 1.5 - uTime * 0.32));
    float streak = smoothstep(0.6, 0.83, n + n2 * 0.25 + vFoam * 0.34);
    vec3 col = mix(uDeep, uShallow, clamp(0.26 + n * 0.6 + n2 * 0.22 + vFoam * 0.3, 0.0, 1.0));
    col = mix(col, uShallow * 1.1, smoothstep(0.35, 0.5, abs(vUv.x - 0.5)) * 0.36);
    col += uNightTint * uNight * 0.10 * (0.5 + n * 0.5);
    float foam = smoothstep(0.64, 0.96, vFoam * 0.94 + streak * 0.8 + (1.0 - across) * 0.36);
    col = mix(col, vec3(0.94, 0.99, 1.0), foam * 0.94);
    col += vec3(0.62, 0.92, 1.0) * pow(max(streak, 0.0), 3.0) * 0.35;
    float alpha = mix(0.82, 0.97, foam);
    alpha *= smoothstep(0.0, 0.20, across);
    gl_FragColor = vec4(col, alpha);
  }
`
const FALL_VERT = `
  varying vec2 vUv;
  uniform float uTime;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.x += sin(uv.y * 24.0 - uTime * 2.6) * 0.08 * uv.y;
    p.z += cos(uv.y * 19.0 + uv.x * 8.0 - uTime * 2.1) * 0.06 * uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`
const FALL_FRAG = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uNight;
  uniform float uOpacity;
  uniform vec3 uNightTint;
  float hash21(vec2 p) { p = fract(p * vec2(127.34, 311.45)); p += dot(p, p + 24.545); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0, n = 0.0;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); n += a; p = p * 2.1 + vec2(3.3, 8.7); a *= 0.5; }
    return s / n;
  }
  void main() {
    float t = vUv.y;
    float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
    float edgeNoise = fbm(vec2(vUv.x * 5.0, t * 7.0));
    float topBreak = smoothstep(0.0, 0.08 + 0.1 * edgeNoise, t + (edgeNoise - 0.5) * 0.13);
    float bottomFade = 1.0 - smoothstep(0.68, 1.0, t + (edgeNoise - 0.5) * 0.2);
    float sideFade = smoothstep(0.0, 0.16 + (1.0 - t) * 0.04, across + (edgeNoise - 0.5) * 0.25);
    vec2 flow = vec2(vUv.x * 9.0, t * 5.2 - uTime * 2.25);
    float n = fbm(flow);
    float n2 = fbm(flow * vec2(1.8, 1.3) + vec2(2.4, -uTime * 0.9));
    float streak = smoothstep(0.45, 0.74, n * 0.68 + n2 * 0.48);
    vec3 shallow = vec3(0.075, 0.43, 0.56);
    vec3 col = mix(shallow, vec3(0.55, 0.9, 0.95), 0.24 + streak * 0.7);
    float glint = smoothstep(0.62, 0.84, n2 + streak * 0.24);
    col = mix(col, vec3(0.96, 0.99, 1.0), glint * 0.56);
    col += uNightTint * uNight * 0.13;
    float holes = smoothstep(0.2 + t * 0.24, 0.4 + t * 0.31, n * 0.66 + n2 * 0.44);
    float alpha = topBreak * bottomFade * sideFade * mix(0.6, 0.95, streak) * mix(0.42, 1.0, holes) * uOpacity;
    gl_FragColor = vec4(col, alpha);
  }
`
export function createWaterSystem({ T, parent, materials, heightAt, springPos, waterfall }) {
  const group = new T.Group()
  group.name = 'waterfall'
  group.userData.sceneRole = 'river'
  parent.add(group)

  const uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 },
    uDeep: { value: new T.Color('#0b6078') }, uShallow: { value: new T.Color('#4fcfd2') },
    uNightTint: { value: new T.Color('#58d7ff') },
  }
  const streamMat = new T.ShaderMaterial({
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, uniforms,
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.NormalBlending,
  })
  const fallUniforms = {
    uTime: uniforms.uTime, uNight: uniforms.uNight, uNightTint: uniforms.uNightTint,
    uOpacity: { value: 0.96 },
  }
  const fallMat = new T.ShaderMaterial({
    vertexShader: FALL_VERT, fragmentShader: FALL_FRAG, uniforms: fallUniforms,
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.NormalBlending,
  })

  // ---- stream ribbon ------------------------------------------------------
  const N = 150, ACROSS = 4
  const pos = [], uv = [], foam = [], idx = []
  for (let i = 0; i <= N; i++) {
    const t = i / N
    const p = riverCurve.getPoint(t)
    const tan = riverCurve.getTangent(t)
    let px = -tan.z, pz = tan.x
    const pl = Math.hypot(px, pz) || 1
    px /= pl; pz /= pl
    const w = riverWidthAt(t) * 1.08
    const yA = riverCurve.getPoint(Math.max(0, t - 0.007)).y
    const yB = riverCurve.getPoint(Math.min(1, t + 0.007)).y
    const drop = yA - yB
    const foamHere = smoothstep(0.085, 0.16, drop) * smoothstep(0.015, 0.06, t) + smoothstep(0.94, 1.0, t) * 0.75
    for (let j = 0; j <= ACROSS; j++) {
      const u = j / ACROSS
      const off = (u - 0.5) * w
      pos.push(p.x + px * off, p.y + 0.095 - Math.pow(Math.abs(u - 0.5) * 2, 2) * 0.035, p.z + pz * off)
      uv.push(u, t)
      foam.push(clamp(foamHere + (1 - Math.abs(u - .5) * 2) * 0.08, 0, 1))
    }
  }
  const row = ACROSS + 1
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < ACROSS; j++) {
      const a = i * row + j, b = (i + 1) * row + j, c = (i + 1) * row + j + 1, d = i * row + j + 1
      idx.push(a, d, b, b, d, c)
    }
  }
  const streamGeo = new T.BufferGeometry()
  streamGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  streamGeo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  streamGeo.setAttribute('aFoam', new T.Float32BufferAttribute(foam, 1))
  streamGeo.setIndex(idx)
  streamGeo.computeVertexNormals()
  const streamMesh = new T.Mesh(streamGeo, streamMat)
  streamMesh.renderOrder = 5; streamMesh.castShadow = false; streamMesh.receiveShadow = false
  group.add(streamMesh)

  // second, slightly narrower ribbon gives thickness and sparkle at glancing angles
  const streamGeo2 = streamGeo.clone()
  const sp2 = streamGeo2.attributes.position
  for (let i = 1; i < sp2.count; i += row) for (let j = 0; j <= ACROSS; j++) sp2.setY(i + j, sp2.getY(i + j) + 0.022)
  const streamMesh2 = new T.Mesh(streamGeo2, streamMat)
  streamMesh2.renderOrder = 6; streamMesh2.receiveShadow = false
  streamMesh2.scale.set(1, 1, 1)
  // Give the second ribbon a slight flow-phase offset by cloning material; avoids static overlap.
  const streamMat2 = streamMat.clone()
  streamMat2.uniforms = { ...uniforms, uTime: { value: 0 } }
  streamMesh2.material = streamMat2
  group.add(streamMesh2)

  // ---- pebbles and wet bank stones ----------------------------------------
  const rand = mulberry32(6671)
  const rockGeos = [displacedRockGeometry(31, 1, [1.2, 0.7, 1], 0.34), displacedRockGeometry(41, 1, [1.1, 0.68, 1.1], 0.34)]
  const bank = new T.InstancedMesh(rockGeos[0], materials.stoneWet, 74)
  bank.receiveShadow = true; bank.castShadow = true
  bank.userData.role = 'decor'
  const bed = new T.InstancedMesh(rockGeos[1], materials.stoneWet, 46)
  bed.receiveShadow = true; bed.userData.role = 'decor'
  const dummy = new T.Object3D()
  const col = new T.Color()
  const bankPalette = ['#8b857b', '#9b8b76', '#6f7975', '#b09a7d', '#80856f']
  for (let i = 0; i < 74; i++) {
    const t = lerp(0.04, 0.985, rand())
    const p = riverCurve.getPoint(t), tan = riverCurve.getTangent(t)
    const nx = -tan.z, nz = tan.x, nl = Math.hypot(nx, nz) || 1
    const side = rand() > .5 ? 1 : -1
    const off = side * (riverWidthAt(t) * lerp(0.82, 1.28, rand()))
    const s = lerp(0.11, 0.42, Math.pow(rand(), 1.5))
    dummy.position.set(p.x + nx / nl * off, p.y + lerp(-0.06, 0.12, rand()), p.z + nz / nl * off)
    dummy.rotation.set(rand() * .8, rand() * TAU, rand() * .7)
    dummy.scale.set(s * lerp(.9, 1.3, rand()), s * lerp(.55, .9, rand()), s)
    dummy.updateMatrix(); bank.setMatrixAt(i, dummy.matrix)
    bank.setColorAt(i, col.set(bankPalette[Math.floor(rand() * bankPalette.length)]))
  }
  for (let i = 0; i < 46; i++) {
    const t = lerp(0.03, 0.97, rand())
    const p = riverCurve.getPoint(t), tan = riverCurve.getTangent(t)
    const nx = -tan.z, nz = tan.x, nl = Math.hypot(nx, nz) || 1
    const off = (rand() - .5) * riverWidthAt(t) * 1.45
    const s = lerp(0.07, 0.24, Math.pow(rand(), 1.7))
    dummy.position.set(p.x + nx / nl * off, p.y - 0.12 + rand() * 0.13, p.z + nz / nl * off)
    dummy.rotation.set(rand() * .9, rand() * TAU, rand() * .8)
    dummy.scale.set(s * 1.25, s * 0.6, s)
    dummy.updateMatrix(); bed.setMatrixAt(i, dummy.matrix)
    bed.setColorAt(i, col.set(bankPalette[Math.floor(rand() * bankPalette.length)]).multiplyScalar(.82))
  }
  bank.instanceMatrix.needsUpdate = true; bank.instanceColor.needsUpdate = true; bank.computeBoundingSphere()
  bed.instanceMatrix.needsUpdate = true; bed.instanceColor.needsUpdate = true; bed.computeBoundingSphere()
  group.add(bank, bed)

  // spring stones + small carved spout at the source
  const springGroup = new T.Group()
  springGroup.userData.role = 'decor'
  group.add(springGroup)
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU + .4
    const r = 1.0 + (i % 2) * .24
    const sx = springPos.x - .2 + Math.cos(a) * r, sz = springPos.z + Math.sin(a) * r
    const m = new T.Mesh(rockGeos[i % 2], i % 3 === 0 ? materials.rockPlain : materials.rockDark)
    m.position.set(sx, heightAt(sx, sz) + 0.2, sz)
    m.scale.set(.44 + (i % 3) * .1, .36 + (i % 2) * .13, .46); m.rotation.set(rand() * .4, rand() * TAU, rand() * .3)
    m.castShadow = true; m.receiveShadow = true
    springGroup.add(m)
  }
  const spout = addBox(springGroup, materials.stoneMoss, 1.2, .8, .9, springPos.x + .55, springPos.y - .1, springPos.z - .05, { bevel: .12, rz: .16 })
  spout.castShadow = true; spout.receiveShadow = true
  const spoutInset = addBox(springGroup, materials.darkMetal, .09, .18, .45, springPos.x - .04, springPos.y + .05, springPos.z, { bevel: .04 })
  spoutInset.castShadow = false
  const springRuneMat = new T.MeshBasicMaterial({ map: null, color: new T.Color('#73eaff').multiplyScalar(1.8), transparent: true, opacity: .8, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })
  const springRune = new T.Mesh(new T.CircleGeometry(.23, 24), springRuneMat)
  springRune.rotation.x = -PI / 2; springRune.rotation.z = 1.1
  springRune.position.set(springPos.x + .55, springPos.y + .32, springPos.z + .02)
  springGroup.add(springRune)

  // ---- waterfall sheets ---------------------------------------------------
  const fallCurve = new T.CatmullRomCurve3(waterfall.points.map(p => new T.Vector3(...p)), false, 'catmullrom', 0.3)
  function makeFallGeometry(offsetX = 0, widthScale = 1, across = 10, rows = 56, driftZ = 0) {
    const P = [], U = [], I = []
    for (let i = 0; i <= rows; i++) {
      const t = i / rows
      const c = fallCurve.getPoint(t)
      const w = lerp(2.15, 4.5, Math.pow(t, 0.85)) * widthScale
      for (let j = 0; j <= across; j++) {
        const u = j / across
        const ux = u * 2 - 1
        const bow = (1 - ux * ux) * (0.22 + t * 0.75)
        const flutter = Math.sin(t * 23 + ux * 6.3) * 0.11 * t
        P.push(c.x + offsetX + bow + flutter, c.y - (ux * ux) * 0.12 + Math.sin(t * 18 + u * 7) * .06 * t, c.z + ux * w * .5 + driftZ)
        U.push(u, t)
      }
    }
    const rowW = across + 1
    for (let i = 0; i < rows; i++) for (let j = 0; j < across; j++) {
      const a = i * rowW + j, b = (i + 1) * rowW + j, c = (i + 1) * rowW + j + 1, d = i * rowW + j + 1
      I.push(a, d, b, b, d, c)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(U, 2))
    g.setIndex(I); g.computeVertexNormals()
    return g
  }
  const fallA = new T.Mesh(makeFallGeometry(0, 1.0, 12, 62, 0), fallMat)
  fallA.renderOrder = 8
  group.add(fallA)
  const fallBMat = fallMat.clone(); fallBMat.uniforms = { ...fallUniforms, uTime: { value: 0 }, uOpacity: { value: .56 } }
  const fallB = new T.Mesh(makeFallGeometry(.38, .76, 8, 48, .12), fallBMat)
  fallB.renderOrder = 7
  group.add(fallB)
  const fallCMat = fallMat.clone(); fallCMat.uniforms = { ...fallUniforms, uTime: { value: 0 }, uOpacity: { value: .42 } }
  const fallC = new T.Mesh(makeFallGeometry(-.28, .62, 8, 44, -.16), fallCMat)
  fallC.renderOrder = 6
  group.add(fallC)

  // ---- waterfall mist particles ------------------------------------------
  const mistCount = 110
  const mPos = new Float32Array(mistCount * 3)
  const mSeed = new Float32Array(mistCount * 3)
  for (let i = 0; i < mistCount; i++) {
    mPos[i * 3] = 30.2 + (rand() - .5) * 2.4
    mPos[i * 3 + 1] = -20.9 + (rand() - .5) * 2.4
    mPos[i * 3 + 2] = 10.2 + (rand() - .5) * 2.0
    mSeed[i * 3] = rand(); mSeed[i * 3 + 1] = rand(); mSeed[i * 3 + 2] = rand()
  }
  const mistGeo = new T.BufferGeometry()
  mistGeo.setAttribute('position', new T.BufferAttribute(mPos, 3))
  mistGeo.setAttribute('aSeed', new T.BufferAttribute(mSeed, 3))
  const mistMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: uniforms.uTime, uNight: uniforms.uNight, uColor: { value: new T.Color('#cfeaf7') }, uScale: { value: 620 } },
    vertexShader: `
      attribute vec3 aSeed; uniform float uTime; uniform float uScale; varying float vLife; varying float vRot;
      void main() {
        float life = fract(aSeed.x + uTime * (0.045 + aSeed.y * 0.05));
        vLife = life;
        vec3 p = position;
        p.y += life * 4.6;
        p.x += (aSeed.z - 0.5) * (0.9 + life * 4.6) - life * 1.15;
        p.z += (aSeed.y - 0.5) * (0.9 + life * 4.1);
        p.y += sin(life * 6.0 + aSeed.x * 15.0) * 0.28;
        vRot = aSeed.z * 6.28 + life * (aSeed.x - 0.5) * 1.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.4 + life * 3.6) * uScale / max(1.0, -mv.z);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor; uniform float uNight;
      varying float vLife; varying float vRot;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float c = cos(vRot), s = sin(vRot);
        q = mat2(c, -s, s, c) * q;
        float d = length(q) * 2.0;
        float a = smoothstep(1.0, 0.15, d) * sin(clamp(vLife, 0.0, 1.0) * 3.14159) * 0.19;
        if (a < 0.005) discard;
        gl_FragColor = vec4(uColor * (1.0 + uNight * 0.3), a);
      }
    `,
  })
  const mist = new T.Points(mistGeo, mistMat)
  mist.frustumCulled = false
  mist.renderOrder = 9
  group.add(mist)

  function update(time) {
    uniforms.uTime.value = time
    streamMat2.uniforms.uTime.value = time * 1.14 + 0.8
    fallBMat.uniforms.uTime.value = time * 1.08 + 1.7
    fallCMat.uniforms.uTime.value = time * 0.94 + 3.1
  }
  function setNight(v) {
    uniforms.uNight.value = v
  }
  return { group, update, setNight, materials: [streamMat, streamMat2, fallMat, fallBMat, fallCMat, mistMat], uniforms }
}

// ===========================================================================
// WIND MATERIAL PATCH
// ===========================================================================
export function patchWind(material, uniforms, shaders, key, bend = 0.13, speed = 1.5, flutter = 0.0) {
  material.customProgramCacheKey = () => 'echoes-wind-' + key
  material.onBeforeCompile = shader => {
    shader.uniforms.uTime = uniforms.uTime
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float windPhase = instanceMatrix[3].x * 0.41 + instanceMatrix[3].z * 0.33;
          float windH = clamp(transformed.y, 0.0, 2.0);
          transformed.x += (sin(uTime * ${speed.toFixed(2)} + windPhase) + 0.35 * sin(uTime * ${(speed * 2.7).toFixed(2)} + windPhase * 2.1)) * windH * ${bend.toFixed(3)};
          transformed.z += cos(uTime * ${(speed * 0.74).toFixed(2)} + windPhase * 1.3) * windH * ${(bend * 0.72).toFixed(3)};
          ${flutter > 0 ? `transformed.x += sin(uTime * 4.3 + windPhase * 3.7 + transformed.y * 8.0) * transformed.y * ${flutter.toFixed(3)};` : ''}
        #endif
      `)
    shaders.push(shader)
  }
  material.needsUpdate = true
}

// ===========================================================================
// VEGETATION SCATTER
// ===========================================================================
function finishInstanceMesh(mesh, count, parent) {
  mesh.count = count
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  mesh.receiveShadow = true
  mesh.frustumCulled = true
  mesh.userData.role = 'decor'
  parent.add(mesh)
}

export function scatterGrass({ T, parent, materials, count, seed, heightLocal, worldOffset = [0, 0, 0], local = true, accept, scaleRange = [0.72, 1.36], colorSet }) {
  const rand = mulberry32(seed * 173 + 11)
  const geo = createGrassTuftGeometry(seed, 4)
  const mesh = new T.InstancedMesh(geo, materials.grassBlade, count)
  mesh.castShadow = false; mesh.receiveShadow = true
  const dummy = new T.Object3D()
  const palette = (colorSet || ['#5f8d39', '#75a042', '#92ad4e', '#a9b95b', '#4c7b38', '#86a548']).map(c => new T.Color(c))
  const c = new T.Color()
  let placed = 0, tries = 0
  while (placed < count && tries < count * 32) {
    tries++
    const s = accept(rand)
    if (!s) continue
    const [x, z, yOverride] = s
    const y = yOverride !== undefined ? yOverride : heightLocal(x, z)
    if (!Number.isFinite(y)) continue
    const scale = lerp(scaleRange[0], scaleRange[1], Math.pow(rand(), 1.15))
    dummy.position.set(x, y + 0.01, z)
    dummy.rotation.set((rand() - .5) * .18, rand() * TAU, (rand() - .5) * .18)
    dummy.scale.set(scale * lerp(.8, 1.2, rand()), scale, scale * lerp(.8, 1.2, rand()))
    dummy.updateMatrix()
    mesh.setMatrixAt(placed, dummy.matrix)
    c.copy(palette[Math.floor(rand() * palette.length)]).multiplyScalar(lerp(.86, 1.08, rand()))
    mesh.setColorAt(placed, c)
    placed++
  }
  finishInstanceMesh(mesh, placed, parent)
  return mesh
}

export function scatterFlowers({ T, parent, materials, count, seed, heightLocal, accept, palette, scaleRange = [0.85, 1.55], lift = 0.34, petals = 5 }) {
  const rand = mulberry32(seed * 211 + 5)
  const geo = createFlowerHeadGeometry(petals)
  const mesh = new T.InstancedMesh(geo, materials.petal, count)
  mesh.castShadow = false; mesh.receiveShadow = false
  const dummy = new T.Object3D()
  const cols = palette.map(c => new T.Color(c))
  const c = new T.Color()
  let placed = 0, tries = 0
  while (placed < count && tries < count * 40) {
    tries++
    const s = accept(rand)
    if (!s) continue
    const [x, z, yOverride] = s
    const y = (yOverride !== undefined ? yOverride : heightLocal(x, z)) + lift + rand() * 0.14
    if (!Number.isFinite(y)) continue
    const sc = lerp(scaleRange[0], scaleRange[1], rand())
    dummy.position.set(x, y, z)
    dummy.rotation.set((rand() - .5) * .35, rand() * TAU, (rand() - .5) * .35)
    dummy.scale.setScalar(sc)
    dummy.updateMatrix(); mesh.setMatrixAt(placed, dummy.matrix)
    c.copy(cols[Math.floor(rand() * cols.length)]).multiplyScalar(lerp(.9, 1.08, rand()))
    mesh.setColorAt(placed, c)
    placed++
  }
  finishInstanceMesh(mesh, placed, parent)
  return mesh
}

export function scatterShrubs({ T, parent, materials, count, seed, heightLocal, accept, scaleRange = [0.55, 1.15], palette, leafGeoOpts = {} }) {
  const rand = mulberry32(seed * 149 + 17)
  const geo = createLeafClusterGeometry(seed + 5, 17, 1, 0.6, 0.42, -0.05)
  const mesh = new T.InstancedMesh(geo, materials.leaf, count)
  mesh.castShadow = true; mesh.receiveShadow = true
  const dummy = new T.Object3D()
  const cols = (palette || ['#3e6b37', '#4e7d3b', '#628f40', '#789e45', '#8aa84b']).map(c => new T.Color(c))
  const c = new T.Color()
  let placed = 0, tries = 0
  while (placed < count && tries < count * 36) {
    tries++
    const s = accept(rand)
    if (!s) continue
    const [x, z, yOverride] = s
    const y0 = yOverride !== undefined ? yOverride : heightLocal(x, z)
    if (!Number.isFinite(y0)) continue
    const sc = lerp(scaleRange[0], scaleRange[1], Math.pow(rand(), 1.1))
    dummy.position.set(x, y0 + sc * 0.5, z)
    dummy.rotation.set((rand() - .5) * .3, rand() * TAU, (rand() - .5) * .3)
    dummy.scale.set(sc * lerp(.86, 1.25, rand()), sc * lerp(.8, 1.08, rand()), sc * lerp(.86, 1.25, rand()))
    dummy.updateMatrix(); mesh.setMatrixAt(placed, dummy.matrix)
    c.copy(cols[Math.floor(rand() * cols.length)]).multiplyScalar(lerp(.84, 1.08, rand()))
    mesh.setColorAt(placed, c)
    placed++
  }
  finishInstanceMesh(mesh, placed, parent)
  return mesh
}

// ===========================================================================
// ANCIENT TREE
// ===========================================================================
const TREE_LOBES = [
  [-3.6, 10.25, -1.2, 0.56, 22], [3.8, 9.95, 0.8, 0.6, 22], [-5.5, 9.1, 1.0, 0.52, 22],
  [5.6, 9.05, -0.7, 0.55, 22], [-2.1, 11.9, 1.9, 0.7, 22], [2.45, 12.25, -1.3, 0.72, 22],
  [0.55, 13.5, 0.0, 0.9, 24], [-1.15, 12.75, -2.55, 0.78, 20], [3.75, 11.35, 2.05, 0.77, 18],
  [-4.15, 11.3, -0.35, 0.69, 20], [5.05, 10.9, -2.25, 0.71, 18], [-3.1, 9.35, 3.45, 0.5, 18],
  [2.7, 9.45, 3.55, 0.5, 18], [-0.55, 10.25, -4.25, 0.58, 18], [1.3, 14.1, 0.55, 0.95, 18],
  [-5.7, 12.0, -1.9, 0.45, 12], [5.9, 12.2, 1.7, 0.42, 12],
]

export function createAncientTree({ T, materials, uniforms, windShaders, heightAt, mainGroup }) {
  const rand = mulberry32(31415)
  const anchor = TREE_ANCHOR
  const group = new T.Group()
  group.name = 'ancient_tree'
  group.position.set(anchor.x, anchor.y, anchor.z)
  group.userData.landmark = 'tree'
  group.userData.sceneRole = 'tree'
  mainGroup.add(group)

  const trunkPts = [
    new T.Vector3(0, -0.7, 0), new T.Vector3(0.28, 1.45, 0.0), new T.Vector3(-0.32, 3.3, 0.22),
    new T.Vector3(0.42, 5.2, -0.18), new T.Vector3(0.14, 6.8, 0.25), new T.Vector3(0.78, 8.5, 0.05),
    new T.Vector3(0.52, 10.6, -0.15),
  ]
  const trunkCurve = new T.CatmullRomCurve3(trunkPts, false, 'centripetal', 0.35)
  const trunkGeo = taperedTubeGeometry(trunkCurve, t => 1.48 - 0.88 * t + 0.07 * Math.sin(t * 10.5), 34, 13, [4.2, 9.5])
  const barkGeos = [trunkGeo]
  const hangGeos = []
  const branchTips = []

  // main limbs reach every canopy lobe
  TREE_LOBES.forEach((lobe, i) => {
    const [lx, ly, lz, startT, n] = lobe
    const p0 = trunkCurve.getPointAt(clamp(startT, 0.2, 0.97))
    const endPos = new T.Vector3(lx, ly - 0.35, lz)
    const dir = endPos.clone().sub(p0)
    const side = new T.Vector3(-dir.z, 0, dir.x).normalize()
    const mid = p0.clone().lerp(endPos, 0.48)
    mid.y += 0.65 + (i % 3) * 0.18
    mid.addScaledVector(side, (i % 2 ? 1 : -1) * 0.62)
    const curve = new T.CatmullRomCurve3([p0, mid, endPos], false, 'centripetal', 0.4)
    const baseR = lerp(0.42, 0.18, clamp(startT, 0, 1))
    const g = taperedTubeGeometry(curve, t => baseR * Math.pow(1 - t, 0.8) + 0.045, 13, 7, [2.2, 4.6])
    barkGeos.push(g)
    // one or two secondary twigs reaching out to give crown depth
    const twigCount = n > 20 ? 2 : 1
    for (let k = 0; k < twigCount; k++) {
      const base = curve.getPointAt(lerp(0.5, 0.8, k * .25 + rand() * .1))
      const a = rand() * TAU
      const tip = endPos.clone().add(new T.Vector3(Math.cos(a) * 1.45, (rand() - .25) * 1.0, Math.sin(a) * 1.35))
      const m = base.clone().lerp(tip, .5); m.y += .35 + rand() * .45
      const tg = taperedTubeGeometry(new T.CatmullRomCurve3([base, m, tip], false, 'centripetal', .35), t => .13 * (1 - t) + .032, 9, 6, [1.4, 3.2])
      barkGeos.push(tg)
      branchTips.push(tip)
    }
    // thin hanging beard-vine from several long limbs
    if (i % 3 === 0 || i === 6) {
      const start = endPos.clone().add(new T.Vector3((rand() - .5) * 1.1, -.4, (rand() - .5) * 1.1))
      const len = 2.6 + rand() * 2.8
      const pts = [start, start.clone().add(new T.Vector3(.18, -len * .35, -.12)), start.clone().add(new T.Vector3(-.22, -len * .72, .15)), start.clone().add(new T.Vector3(.08, -len, .05))]
      hangGeos.push(taperedTubeGeometry(new T.CatmullRomCurve3(pts, false, 'centripetal', .35), t => .035 * (1 - t) + .008, 12, 5, [1, 4]))
    }
  })

  // above-ground roots, hugging the meadow and spilling over the western cliff
  const rootAngles = [-2.9, -2.3, -1.55, -.8, -.1, .62, 1.35, 2.15, 2.75]
  rootAngles.forEach((a, idx) => {
    const len = lerp(4.6, 7.0, rand())
    const pts = [new T.Vector3(Math.cos(a) * 1.15, .48, Math.sin(a) * 1.15)]
    for (let k = 1; k <= 5; k++) {
      const rr = lerp(1.15, len, k / 5)
      const drift = a + Math.sin(k * 1.5 + idx) * .16
      const wx = anchor.x + Math.cos(drift) * rr, wz = anchor.z + Math.sin(drift) * rr
      const inside = inMain(wx, wz)
      const wy = inside ? heightAt(wx, wz) - anchor.y : anchor.y * 0 - 1.2 - (k - 4) * 1.3
      pts.push(new T.Vector3(Math.cos(drift) * rr, wy + .13, Math.sin(drift) * rr))
    }
    barkGeos.push(taperedTubeGeometry(new T.CatmullRomCurve3(pts, false, 'centripetal', .4), t => .55 * Math.pow(1 - t, 1.25) + .055, 17, 8, [2.3, 5.5]))
  })

  // two dramatic cliff roots heading west and southwest
  const spillDirs = [
    { baseAngle: PI + .04, maxR: 12.9, sign: 1 },
    { baseAngle: PI * .74, maxR: 12.4, sign: -1 },
  ]
  spillDirs.forEach((sp, idx) => {
    const pts = [new T.Vector3(Math.cos(sp.baseAngle) * 1.1, .42, Math.sin(sp.baseAngle) * 1.1)]
    const radii = [2.6, 5.0, 7.7, 10.2, 12.1, 13.25, 13.8, 13.5]
    radii.forEach((rr, k) => {
      const ang = sp.baseAngle + Math.sin(k * .8 + idx) * .09
      const wx = anchor.x + Math.cos(ang) * rr, wz = anchor.z + Math.sin(ang) * rr
      const inside = inMain(wx, wz)
      let ly
      if (inside) ly = heightAt(wx, wz) - anchor.y + .13
      else ly = -1.0 - (k - 4) * 1.8 - (k === 5 ? 0 : 0)
      pts.push(new T.Vector3(Math.cos(ang) * rr, ly, Math.sin(ang) * rr))
    })
    barkGeos.push(taperedTubeGeometry(new T.CatmullRomCurve3(pts, false, 'centripetal', .4), t => .62 * Math.pow(1 - t, 1.15) + .06, 24, 8, [2.5, 6.5]))
  })

  const treeBark = mergeMesh(group, barkGeos, materials.bark, { name: '', cast: true, receive: true })
  if (treeBark) treeBark.name = ''

  // hanging roots below the island, plunging from the rock underside
  const hangPts = [
    [1.1, -13.2, -.4, 1.8, -16.4, .8, 1.0, -20.2, .2, 1.4, -23.8, .7],
    [-1.5, -14.0, .6, -2.1, -17.0, 1.6, -1.4, -20.6, 2.0, -2.0, -23.2, 1.6],
    [4.4, -14.8, -.6, 5.1, -17.5, -.9, 4.3, -20.7, -.2, 4.7, -23.5, -.6],
    [-4.6, -13.5, 1.0, -5.5, -17.0, 1.7, -4.8, -20.5, 2.3, -5.4, -22.8, 2.0],
    [.1, -15.0, 3.8, -.3, -18.2, 4.7, .1, -21.0, 4.1, -.2, -24.0, 4.5],
  ]
  hangPts.forEach((p, i) => {
    const pts = [
      new T.Vector3(p[0], p[1], p[2]), new T.Vector3(p[3], p[4], p[5]),
      new T.Vector3(p[6], p[7], p[8]), new T.Vector3(p[9], p[10], p[11]),
    ]
    hangGeos.push(taperedTubeGeometry(new T.CatmullRomCurve3(pts, false, 'centripetal', .35), t => .4 * Math.pow(1 - t, 1.1) + .035, 22, 7, [1.6, 6.5]))
  })
  const hanging = mergeMesh(group, hangGeos, materials.barkDark, { cast: true, receive: true })

  // moss mats on the trunk and root shoulders
  const mossMat = materials.moss
  const mossGeo = new T.IcosahedronGeometry(1, 1)
  for (let i = 0; i < 20; i++) {
    const t = lerp(.06, .6, rand())
    const p = trunkCurve.getPointAt(t)
    const a = rand() * TAU
    const rr = lerp(1.42, .95, t) * 0.92
    const m = new T.Mesh(mossGeo, i % 3 === 0 ? materials.mossDeep : mossMat)
    m.position.set(p.x + Math.cos(a) * rr, p.y + (rand() - .5) * .55, p.z + Math.sin(a) * rr)
    m.scale.set(lerp(.35, .7, rand()), lerp(.2, .46, rand()), lerp(.3, .58, rand()))
    m.rotation.set(rand(), rand() * TAU, rand())
    m.castShadow = false; m.receiveShadow = true
    group.add(m)
  }

  // canopy leaf clusters, grouped into lobes with gaps and color strata
  const lobeGeo = createLeafClusterGeometry(27, 23, 1, 0.55, 0.5, 0.04)
  const total = TREE_LOBES.reduce((s, l) => s + l[4], 0)
  const canopy = new T.InstancedMesh(lobeGeo, materials.leaf, total)
  canopy.castShadow = true; canopy.receiveShadow = true
  canopy.userData.role = 'decor'
  const dummy = new T.Object3D()
  const cols = ['#335c37', '#426d38', '#537e39', '#668f3d', '#7da345', '#96b44d', '#aec058', '#c6b94c', '#d4a646']
    .map(c => new T.Color(c))
  const c = new T.Color()
  let ci = 0
  TREE_LOBES.forEach((lobe, li) => {
    const [lx, ly, lz, , count] = lobe
    for (let k = 0; k < count; k++) {
      const a = rand() * TAU
      const yy = rand() * 2 - 1
      const rr = Math.pow(rand(), 0.48)
      const horiz = Math.sqrt(Math.max(0, 1 - yy * yy)) * rr
      const x = lx + Math.cos(a) * horiz * 2.05 + (rand() - .5) * .4
      const y = ly + yy * 1.02 + (rand() - .5) * .3
      const z = lz + Math.sin(a) * horiz * 1.78 + (rand() - .5) * .4
      const sc = lerp(1.02, 1.62, Math.pow(rand(), .85)) * (1 + (li === 14 ? .15 : 0))
      dummy.position.set(x, y, z)
      dummy.rotation.set((rand() - .5) * .75, rand() * TAU, (rand() - .5) * .55)
      dummy.scale.set(sc * lerp(.9, 1.16, rand()), sc * lerp(.82, 1.08, rand()), sc * lerp(.9, 1.16, rand()))
      dummy.updateMatrix(); canopy.setMatrixAt(ci, dummy.matrix)
      const heightT = clamp((y - 8.2) / 6.2, 0, 1)
      const outward = clamp(.5 + (x / 7) * .19 + (z / 6) * .1, 0, 1)
      let tcol = clamp(heightT * .62 + outward * .32 + (rand() - .5) * .34 + (k % 9 === 0 ? .24 : 0), 0, 1)
      const idxF = tcol * (cols.length - 1)
      const i0 = Math.floor(idxF), i1 = Math.min(cols.length - 1, i0 + 1)
      c.copy(cols[i0]).lerp(cols[i1], idxF - i0).multiplyScalar(lerp(.83, 1.08, rand()))
      canopy.setColorAt(ci, c)
      ci++
    }
  })
  finishInstanceMesh(canopy, ci, group)
  // top-level styling for the canopy mesh
  canopy.name = 'tree_canopy'

  // leaf garlands hanging from branches
  const vineLeafGeo = createSingleLeafGeometry()
  const vineLeaves = new T.InstancedMesh(vineLeafGeo, materials.leaf, 110)
  vineLeaves.castShadow = true; vineLeaves.receiveShadow = false
  vineLeaves.userData.role = 'decor'
  let vl = 0
  const vinePts = []
  TREE_LOBES.forEach((lobe, i) => {
    if (!(i % 3 === 0 || i === 6 || i === 14)) return
    const [lx, ly, lz] = lobe
    const start = new T.Vector3(lx + (rand() - .5) * 1.2, ly - 1.0, lz + (rand() - .5) * 1.2)
    const len = 2.4 + rand() * 2.5
    const pts = [start, start.clone().add(new T.Vector3(.2, -len * .34, -.15)), start.clone().add(new T.Vector3(-.2, -len * .7, .12)), start.clone().add(new T.Vector3(.05, -len, .04))]
    vinePts.push(pts)
    for (let q = 0; q < 12 && vl < 110; q++) {
      const tt = (q + 1) / 13
      const cur = new T.CatmullRomCurve3(pts, false, 'centripetal', .35)
      const p = cur.getPointAt(tt)
      dummy.position.copy(p); dummy.rotation.set(rand() * 1.2 - .6, rand() * TAU, rand() * 1.0 - .5)
      dummy.scale.setScalar(lerp(.8, 1.3, rand()))
      dummy.updateMatrix(); vineLeaves.setMatrixAt(vl, dummy.matrix)
      c.set(i % 2 ? '#6a9443' : '#517c3b').multiplyScalar(lerp(.8, 1.05, rand()))
      vineLeaves.setColorAt(vl, c); vl++
    }
  })
  finishInstanceMesh(vineLeaves, vl, group)
  vineLeaves.castShadow = true
  // actual vine strands
  const vineStrands = vinePts.map(pts => taperedTubeGeometry(new T.CatmullRomCurve3(pts, false, 'centripetal', .35), t => .026 * (1 - t) + .008, 10, 5, [1, 3]))
  if (vineStrands.length) mergeMesh(group, vineStrands, materials.vine, { cast: false, receive: false })

  const worldCanopy = new T.Vector3(anchor.x + 0.4, anchor.y + 11.2, anchor.z + 0.1)

  return {
    group,
    canopy,
    lobeCount: TREE_LOBES.length,
    canopyCenter: worldCanopy,
    canopyRadius: 7.0,
    trunkBase: new T.Vector3(anchor.x, anchor.y, anchor.z),
    branchTips,
    update(time) {
      // extra canopy breathing is done in the shared wind shader.
      group.rotation.z = Math.sin(time * 0.37) * 0.0035
    },
  }
}

// ===========================================================================
// FIREFLIES / POLLEN / FALLING LEAVES / BUTTERFLIES
// ===========================================================================
export function createPollenAndFireflies({ T, parent, treeCenter }) {
  const count = 220
  const rand = mulberry32(731)
  const pos = new Float32Array(count * 3), seed = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(rand()) * 27, a = rand() * TAU
    pos[i * 3] = Math.cos(a) * r + (rand() - .5) * 5
    pos[i * 3 + 1] = 3.5 + rand() * 17
    pos[i * 3 + 2] = Math.sin(a) * r * .72
    seed[i * 3] = rand(); seed[i * 3 + 1] = rand(); seed[i * 3 + 2] = rand()
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(pos, 3))
  geo.setAttribute('aSeed', new T.BufferAttribute(seed, 3))
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 }, uNight: { value: 0 }, uPixelScale: { value: 78 },
      uDayColor: { value: new T.Color('#ffe7aa') }, uNightColor: { value: new T.Color('#b8ffbd') },
    },
    vertexShader: `
      attribute vec3 aSeed; uniform float uTime; uniform float uPixelScale; uniform float uNight; varying float vAlpha; varying float vMode;
      void main() {
        vec3 p = position;
        float t = uTime * (0.18 + aSeed.x * 0.22);
        p.x += sin(t * 2.1 + aSeed.y * 11.0) * 1.6 + sin(t * .7 + aSeed.z * 20.0) * 2.0;
        p.y += sin(t * 1.7 + aSeed.z * 13.0) * 1.1 + cos(t * .5 + aSeed.x * 12.0) * .8;
        p.z += cos(t * 1.8 + aSeed.x * 17.0) * 1.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float blink = mix(0.55 + 0.35 * sin(uTime * 1.6 + aSeed.y * 35.0), pow(0.5 + 0.5 * sin(uTime * 2.3 + aSeed.x * 40.0), 2.0), uNight);
        vAlpha = blink;
        vMode = step(.56, aSeed.z) * uNight;
        gl_PointSize = (1.25 + uNight * 2.3) * uPixelScale / max(2.0, -mv.z);
      }
    `,
    fragmentShader: `
      uniform vec3 uDayColor; uniform vec3 uNightColor; uniform float uNight; varying float vAlpha; varying float vMode;
      void main() {
        vec2 q = gl_PointCoord - .5; float d = length(q) * 2.0;
        float a = smoothstep(1.0, 0.05, d);
        vec3 c = mix(uDayColor, mix(vec3(1.0, .82, .42), uNightColor, vMode), uNight);
        float alpha = a * vAlpha * mix(.34, .92, uNight);
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(c * (1.0 + uNight * 1.4), alpha);
      }
    `,
  })
  const points = new T.Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = 12
  parent.add(points)
  return { points, mat, update(t) { mat.uniforms.uTime.value = t } , setNight(v) { mat.uniforms.uNight.value = v } }
}

export function createFallingLeaves({ T, parent, treeCenter, materials, uniforms, windShaders }) {
  const count = 14
  const geo = createSingleLeafGeometry()
  const mat = materials.leaf.clone()
  mat.onBeforeCompile = () => {}
  mat.vertexColors = false
  mat.customProgramCacheKey = () => 'echoes-falling-leaf'
  mat.needsUpdate = true
  const mesh = new T.InstancedMesh(geo, mat, count)
  mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false
  mesh.userData.role = 'decor'
  const rand = mulberry32(8701)
  const cols = ['#9dbb59', '#b9c165', '#d0b04d', '#7fa248', '#c38c3f'].map(c => new T.Color(c))
  const items = []
  for (let i = 0; i < count; i++) {
    const item = {
      x: treeCenter.x + (rand() - .5) * 9, y: treeCenter.y + lerp(-3.5, 5.5, rand()), z: treeCenter.z + (rand() - .5) * 8,
      seed: rand() * 10, phase: rand() * TAU, speed: lerp(.40, .78, rand()), sway: lerp(.6, 1.4, rand()), spin: lerp(.7, 1.8, rand()),
      scale: lerp(.2, .36, rand()),
    }
    item.baseX = item.x; item.baseZ = item.z
    items.push(item)
    mesh.setColorAt(i, cols[i % cols.length].clone().multiplyScalar(lerp(.86, 1.05, rand())))
  }
  mesh.instanceColor.needsUpdate = true
  parent.add(mesh)
  const dummy = new T.Object3D()
  function update(time) {
    for (let i = 0; i < count; i++) {
      const it = items[i]
      const cycle = 13 + (it.seed % 5)
      const fall = ((time * it.speed + it.seed) % cycle) / cycle
      const y = treeCenter.y + 5.0 - fall * (treeCenter.y + 5.0 - 5.2)
      const drift = fall * 3.2 * it.sway
      const x = it.baseX + Math.sin(time * .85 + it.phase) * 1.1 + Math.sin(it.phase) * drift - drift * .55
      const z = it.baseZ + Math.cos(time * .72 + it.phase * 1.2) * .9 + Math.cos(it.phase) * drift * .38
      dummy.position.set(x + fall * 1.2, y, z)
      dummy.rotation.set(time * it.spin + it.phase, time * it.spin * .7, Math.sin(time * 1.8 + it.phase) * 1.1)
      dummy.scale.setScalar(it.scale)
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  return { mesh, update }
}

export function createButterflies({ T, parent, center, colors = ['#ffd67a', '#ff9dc5', '#b9a3ff', '#8fe8ff'] }) {
  const group = new T.Group()
  group.userData.role = 'decor'
  parent.add(group)
  const wingGeo = new T.BufferGeometry()
  wingGeo.setAttribute('position', new T.Float32BufferAttribute([
    0, 0, 0, -.16, .08, -.03, -.12, .02, .18,
    0, 0, 0, -.12, .02, .18, -.03, -.03, .07,
    0, 0, 0, .16, .08, .03, .12, .02, -.18,
    0, 0, 0, .12, .02, -.18, .03, -.03, -.07,
  ], 3))
  wingGeo.computeVertexNormals()
  const items = []
  colors.forEach((color, i) => {
    const mat = new T.MeshBasicMaterial({ color, side: T.DoubleSide, transparent: true, opacity: .92 })
    const mesh = new T.Mesh(wingGeo, mat)
    mesh.scale.setScalar(1.25)
    group.add(mesh)
    items.push({ mesh, phase: i * 1.71 + .4, radius: 1.8 + (i % 2) * .8, y: .95 + (i % 3) * .3, speed: .42 + i * .07 })
  })
  function update(time) {
    items.forEach((it, i) => {
      const a = time * it.speed + it.phase
      it.mesh.position.set(center.x + Math.cos(a) * it.radius + Math.sin(a * 2.3) * .35, center.y + it.y + Math.sin(time * 1.9 + it.phase) * .35, center.z + Math.sin(a * 1.2) * it.radius * .7)
      it.mesh.rotation.y = -a + PI * .5
      const flap = .28 + Math.abs(Math.sin(time * 9 + it.phase)) * 1.1
      it.mesh.scale.set(1.25, 1.4 * flap, 1.25)
    })
  }
  return { group, update }
}
