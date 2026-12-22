import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  TAU, PI, clamp, lerp, smoothstep, mulberry32, hash2,
} from './procedural.js'
import {
  addBox, addMesh, mergeMesh, flutedCylinderGeometry, brokenDrumGeometry,
  makeArchPiecesGeometry, arcTorusGeometry, createLeafClusterGeometry,
  taperedTubeGeometry, displacedRockGeometry,
} from './geometry-kit.js'
import { TEMPLE } from './world-layout.js'
import { addVines } from './world-vines.js'

const F1 = 9.05, F2 = 9.85, F3 = 10.65
const TIER1 = { cx: 0, cz: -4.95, w: 18.8, d: 13.4, bottom: 8.05, top: F1 }
const TIER2 = { cx: 0, cz: -5.25, w: 14.4, d: 10.2, bottom: F1, top: F2 }
const TIER3 = { cx: 0, cz: -5.65, w: 10.6, d: 7.2, bottom: F2, top: F3 }

function makeCrystalShardGeometry(THREE, h, r, sides = 6, seed = 1) {
  const rand = mulberry32(seed * 53 + 9)
  const levels = [
    { y: -h * .5, rad: 0.02 },
    { y: -h * .30, rad: r * .74 },
    { y: h * .18, rad: r * .90 },
    { y: h * .28, rad: r },
    { y: h * .5, rad: 0.015 },
  ]
  const rings = []
  for (let l = 0; l < levels.length; l++) {
    const ring = []
    for (let j = 0; j < sides; j++) {
      const a = j / sides * TAU + (l === 0 || l === 4 ? 0 : (rand() - .5) * .13 + l * .045)
      const rr = levels[l].rad * (l >= 1 && l <= 3 ? (0.88 + rand() * 0.22) : 1)
      const yy = levels[l].y + (l >= 1 && l <= 3 ? (rand() - .5) * h * .055 : 0)
      ring.push([Math.cos(a) * rr, yy, Math.sin(a) * rr])
    }
    rings.push(ring)
  }
  const P = []
  const tri = (a, b, c) => { P.push(...a, ...b, ...c) }
  for (let j = 0; j < sides; j++) {
    const j1 = (j + 1) % sides
    tri(rings[0][j], rings[1][j], rings[1][j1])
    tri(rings[0][j], rings[1][j1], rings[0][j1])
    for (let l = 1; l < 3; l++) {
      tri(rings[l][j], rings[l + 1][j], rings[l + 1][j1])
      tri(rings[l][j], rings[l + 1][j1], rings[l][j1])
    }
    tri(rings[3][j], rings[4][j], rings[3][j1])
    tri(rings[4][j], rings[4][j1], rings[3][j1])
    // lower tip fan
    tri(rings[0][j1], rings[0][j], rings[1][j1])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.computeVertexNormals()
  return g
}

function makeHeroCrystalGeometry(THREE) {
  const rand = mulberry32(9007)
  const parts = []
  const add = (h, r, seed, pos, rot) => {
    const g = makeCrystalShardGeometry(THREE, h, r, 6, seed)
    if (rot || pos) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(...(pos || [0, 0, 0])),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))),
        new THREE.Vector3(1, 1, 1)
      )
      g.applyMatrix4(m)
    }
    parts.push(g)
  }
  add(4.1, 1.02, 11, [0, 0, 0], [0, .24, 0.015])
  add(2.55, .56, 21, [-.58, -.55, .12], [.14, .5, .36])
  add(2.2, .47, 31, [.55, -.72, -.16], [.12, .7, -.33])
  add(2.85, .52, 41, [.08, .02, -.58], [.24, .15, -.05])
  add(1.9, .43, 51, [.06, -.95, .6], [-.26, .4, .16])
  add(1.55, .34, 61, [-.35, -.98, -.35], [.2, .3, .45])
  const merged = mergeGeometries(parts, false)
  merged.computeVertexNormals()
  return merged
}

function hdrBasic(T, map, color = '#66e1ff', hdr = 2.1, opacity = .5) {
  return new T.MeshBasicMaterial({
    map, color: new T.Color(color).multiplyScalar(hdr), transparent: true, opacity,
    blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  })
}

function addColumn(T, parent, materials, { x, z, shaftH, broken = false, seed = 1, floorY = F3, radius = 0.62, drumGeo, brokenDrumGeo }) {
  const rand = mulberry32(seed * 133 + 7)
  const cg = new T.Group()
  cg.position.set(x, floorY, z)
  parent.add(cg)
  addBox(cg, materials.stoneWarm, 1.78, .3, 1.78, 0, .15, 0, { bevel: .07 })
  addBox(cg, materials.stone, 1.48, .17, 1.48, 0, .385, 0, { bevel: .055 })
  // dark inset panel on the front of the plinth
  addBox(cg, materials.stoneDark, .78, .12, .035, 0, .18, .9, { bevel: .025, cast: false })
  addBox(cg, materials.bronze, .54, .035, .02, 0, .18, .925, { bevel: .01, cast: false })
  for (const [r, tube, yy] of [[.9, .115, .56], [.77, .07, .675]]) {
    const tor = new T.Mesh(new T.TorusGeometry(r, tube, 8, 30), materials.stoneLight)
    tor.rotation.x = PI / 2; tor.position.y = yy; tor.castShadow = true; tor.receiveShadow = true
    cg.add(tor)
  }
  const startY = .62
  const nDrums = Math.max(2, Math.ceil(shaftH / 1.18))
  const dh = shaftH / nDrums
  let topY = startY + shaftH
  for (let i = 0; i < nDrums; i++) {
    const isTop = i === nDrums - 1
    const isBrokenTop = broken && isTop
    const scale = (1 + (rand() - .5) * .045) * (i === 0 ? 1.03 : 1)
    const m = new T.Mesh(isBrokenTop ? brokenDrumGeo : drumGeo, isBrokenTop ? materials.stoneWarm : materials.stone)
    m.position.set((rand() - .5) * .055 + (isBrokenTop ? .02 : 0), startY + dh * (i + .5), (rand() - .5) * .055)
    m.scale.set(radius * scale, isBrokenTop ? dh * 1.06 : dh - .026, radius * scale)
    m.rotation.y = rand() * TAU
    m.castShadow = true; m.receiveShadow = true
    cg.add(m)
    if (i > 0 && i % 3 === 1 && !isBrokenTop) {
      const band = new T.Mesh(new T.TorusGeometry(radius * .99, .035, 6, 28), materials.bronzeDark)
      band.rotation.x = PI / 2; band.position.y = startY + dh * i - .01
      band.castShadow = false; cg.add(band)
    }
  }
  if (!broken) {
    const neck = new T.Mesh(new T.TorusGeometry(radius * .94, .092, 8, 28), materials.stoneLight)
    neck.rotation.x = PI / 2; neck.position.y = startY + shaftH + .065; neck.castShadow = true; neck.receiveShadow = true; cg.add(neck)
    addBox(cg, materials.stoneWarm, 1.44, .2, 1.44, 0, startY + shaftH + .21, 0, { bevel: .075 })
    addBox(cg, materials.gold, 1.18, .05, 1.18, 0, startY + shaftH + .325, 0, { bevel: .018, cast: false })
    addBox(cg, materials.stoneLight, 1.68, .28, 1.68, 0, startY + shaftH + .5, 0, { bevel: .085 })
    topY += .64
  } else {
    // fractured crown shards
    const rockGeo = displacedRockGeometry(seed + 31, 1, [1, .9, 1], .42)
    for (let k = 0; k < 4; k++) {
      const m = new T.Mesh(rockGeo, k % 2 ? materials.stoneWarm : materials.stone)
      const a = k / 4 * TAU + .4
      m.position.set(Math.cos(a) * radius * .44, startY + shaftH + .12 + k * .04, Math.sin(a) * radius * .44)
      m.scale.set(.34 + rand() * .16, .28 + rand() * .3, .32 + rand() * .14)
      m.rotation.set(rand() * .7, rand() * TAU, rand() * .6)
      m.castShadow = true; m.receiveShadow = true
      cg.add(m)
    }
    topY += .16
  }
  // creeping moss around the foot
  for (let k = 0; k < 3; k++) {
    const a = rand() * TAU, rr = 1.02 + rand() * .1
    const m = new T.Mesh(new T.IcosahedronGeometry(1, 1), k % 2 ? materials.moss : materials.mossDeep)
    m.position.set(Math.cos(a) * rr, .25 + rand() * .14, Math.sin(a) * rr)
    m.scale.set(lerp(.28, .5, rand()), lerp(.14, .25, rand()), lerp(.25, .42, rand()))
    m.rotation.y = rand() * TAU; m.castShadow = false; m.receiveShadow = true
    cg.add(m)
  }
  return { group: cg, topY: floorY + topY }
}

function addArcTrim(T, parent, material, radius, tube, a0, a1, x, y, z, segs = 40) {
  const g = new T.TorusGeometry(radius, tube, 7, segs, a1 - a0)
  const m = new T.Mesh(g, material)
  m.position.set(x, y, z); m.rotation.z = a0
  m.castShadow = true; m.receiveShadow = true
  parent.add(m)
  return m
}

function addFloorTiles(T, parent, materials, { x0, x1, z0, z1, cols, rows, topY, seed = 1, skip }) {
  const rand = mulberry32(seed * 47 + 13)
  const w = (x1 - x0) / cols, d = (z1 - z0) / rows
  const mats = [materials.stoneLight, materials.stoneWarm, materials.stone, materials.stoneWarm]
  let n = 0
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const cx = x0 + w * (c + .5), cz = z0 + d * (r + .5)
    if (skip && skip(cx, cz)) continue
    const mat = rand() < .14 ? materials.stoneDark : mats[Math.floor(rand() * mats.length)]
    const m = addBox(parent, mat, w - .07, .055, d - .07, cx, topY + .0275 + (rand() - .5) * .008, cz, { bevel: .035, ry: (rand() - .5) * .012, cast: false })
    m.receiveShadow = true
    n++
  }
  return n
}

function addRoof(T, parent, materials) {
  // Cross beams rest directly on column capitals (capital tops at y=18.11).
  const capY = 18.11
  const beamMat = materials.stoneDark
  const trimmedBeam = materials.stoneDark
  // mid cross-beams: left span complete, right span with a broken end
  addBox(parent, trimmedBeam, 5.25, .62, .9, -2.95, capY + .31, -5.5, { bevel: .075 })
  addBox(parent, trimmedBeam, 4.35, .62, .9, 3.5, capY + .31, -5.5, { bevel: .075 })
  addBox(parent, materials.bronze, 5.3, .07, .08, -2.95, capY + .58, -5.02, { bevel: .02, cast: false })
  addBox(parent, materials.bronze, 4.4, .07, .08, 3.5, capY + .58, -5.02, { bevel: .02, cast: false })
  // front (arch) to mid longitudinal beam on the left, broken stub on the right
  addBox(parent, beamMat, .78, .46, 3.35, -4.55, capY + .64, -3.75, { bevel: .065 })
  addBox(parent, beamMat, .78, .46, 1.25, 4.55, capY + .64, -2.95, { bevel: .065, rz: .04 })
  // back left cross beam and longitudinal beam
  addBox(parent, trimmedBeam, 3.45, .55, .86, -3.65, capY + .305, -8.65, { bevel: .07 })
  addBox(parent, beamMat, .76, .44, 3.35, -4.55, capY + .72, -7.05, { bevel: .06 })
  // heavy roof slabs, slightly tilted, leaving an open oculus above the crystal
  const slabMat = materials.stone
  const slabs = [
    { w: 3.7, h: .28, d: 2.55, x: -3.33, y: 19.07, z: -7.35, rx: .02, ry: .015, rz: .055 },
    { w: 3.15, h: .28, d: 1.9, x: -3.38, y: 19.27, z: -5.08, rx: -.055, ry: -.025, rz: -.045 },
    { w: 2.55, h: .26, d: 2.25, x: 3.38, y: 18.98, z: -5.72, rx: .035, ry: .022, rz: -.085 },
    { w: 1.75, h: .26, d: 1.6, x: -3.5, y: 19.22, z: -3.55, rx: .04, ry: .04, rz: .08 },
  ]
  for (const s of slabs) addBox(parent, slabMat, s.w, s.h, s.d, s.x, s.y, s.z, { bevel: .07, rx: s.rx, ry: s.ry, rz: s.rz })
  // small outer edge mouldings (gold/bronze) that catch sunlight
  addBox(parent, materials.bronze, 3.55, .06, .09, -3.33, 19.25, -6.1, { bevel: .02, rz: .055, cast: false })
  addBox(parent, materials.bronze, 2.55, .055, .08, 3.38, 19.145, -4.62, { bevel: .02, rz: -.085, cast: false })
  // exposed broken rafters at the right-hand fracture
  addBox(parent, beamMat, 1.1, .16, .18, 1.6, capY + .36, -5.5, { bevel: .03, rz: -.12 })
  addBox(parent, beamMat, .75, .15, .16, 5.55, capY + .25, -4.95, { bevel: .03, rz: .44, ry: .5 })
  addBox(parent, beamMat, .6, .14, .15, -1.6, capY + .2, -6.1, { bevel: .03, rz: -.3, ry: .2 })
}

function makePickable(T, name, geometry, x, y, z, landmarks) {
  const mat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false, colorWrite: false, side: T.DoubleSide })
  const mesh = new T.Mesh(geometry, mat)
  mesh.position.set(x, y, z)
  mesh.userData.pick = true
  mesh.userData.pickLandmark = landmarks
  mesh.raycast = T.Mesh.prototype.raycast
  mesh.renderOrder = -5
  return mesh
}

export function buildTemple({ T, parent, materials, textures, uniforms }) {
  const rand = mulberry32(8088)
  const group = new T.Group()
  group.name = 'sky_temple'
  group.userData.landmark = 'temple'
  group.userData.sceneRole = 'temple'
  parent.add(group)

  const { stone, stoneLight, stoneDark, stoneWarm, stoneMoss, bronze, bronzeDark, gold, darkMetal,
    cyanLamp, amberLamp, moss, mossDeep, crystal, crystalInner, crystalRim, oreCyan } = materials

  // ============================================================== BASE TIERS
  addBox(group, stone, TIER1.w, TIER1.top - TIER1.bottom, TIER1.d, TIER1.cx, (TIER1.top + TIER1.bottom) / 2, TIER1.cz, { bevel: .13, uvScale: .22 })
  addBox(group, stoneLight, TIER2.w, TIER2.top - TIER2.bottom, TIER2.d, TIER2.cx, (TIER2.top + TIER2.bottom) / 2, TIER2.cz, { bevel: .11, uvScale: .23 })
  addBox(group, stoneWarm, TIER3.w, TIER3.top - TIER3.bottom, TIER3.d, TIER3.cx, (TIER3.top + TIER3.bottom) / 2, TIER3.cz, { bevel: .1, uvScale: .24 })
  // dark stepped footing reveals construction thickness and age
  addBox(group, stoneDark, TIER1.w + .35, .34, TIER1.d + .35, TIER1.cx, TIER1.bottom + .15, TIER1.cz, { bevel: .1 })
  const footingStones = 21
  for (let i = 0; i < footingStones; i++) {
    const bx = lerp(-9.2, 9.2, i / (footingStones - 1))
    addBox(group, i % 3 === 0 ? stoneDark : stone, .9, .52, .42, bx, 8.22 + (i % 2) * .035, 1.91, { bevel: .075, ry: (rand() - .5) * .05 })
  }
  for (const sx of [-9.2, 9.2]) {
    for (let i = 0; i < 12; i++) {
      if (i > 3 && i < 8 && sx > 0) continue
      addBox(group, i % 3 === 0 ? stoneDark : stone, .42, .52, .86, sx + Math.sign(sx) * .08, 8.22 + (i % 2) * .04, lerp(1.3, -10.8, i / 11), { bevel: .07 })
    }
  }
  // thin horizontal mouldings and inset bronze glyph bars
  addBox(group, stoneLight, TIER1.w + .12, .12, .12, 0, F1 - .14, 1.68, { bevel: .035, cast: false })
  addBox(group, stoneLight, TIER2.w + .12, .1, .1, 0, F2 - .12, -.12, { bevel: .03, cast: false })
  addBox(group, gold, TIER3.w + .08, .08, .08, 0, F3 - .1, -2.02, { bevel: .025, cast: false })
  for (let i = 0; i < 9; i++) {
    const xx = lerp(-7.7, 7.7, i / 8)
    addBox(group, bronze, .72, .065, .065, xx, F1 - .27, 1.74, { bevel: .02, cast: false })
    if (i > 0 && i < 8) addBox(group, bronzeDark, .34, .3, .055, xx, F1 - .46, 1.74, { bevel: .025, cast: false })
  }
  for (let i = 0; i < 6; i++) {
    const xx = lerp(-5.5, 5.5, i / 5)
    addBox(group, bronze, .52, .05, .05, xx, F2 - .26, .21, { bevel: .018, cast: false })
  }
  // cracks / inset slabs on the vertical faces
  for (let i = 0; i < 5; i++) {
    addBox(group, stoneDark, lerp(.8, 2.4, rand()), .035, .035, lerp(-8.8, 8.8, rand()), lerp(8.62, 8.78, rand()), 1.705, { bevel: .012, rz: (rand() - .5) * .18, cast: false })
  }

  // steps at the three thresholds
  function stairFlight({ frontZ, width, topY, bottomY, lowY, rise, run, mat }) {
    const risers = Math.round((topY - bottomY) / rise)
    const boxes = risers - 1
    for (let i = 0; i < boxes; i++) {
      const ty = topY - (i + 1) * rise
      const z = frontZ + (i + .5) * run
      addBox(group, i % 2 ? mat : stoneLight, width, ty - lowY, run + .015, 0, (ty + lowY) / 2, z, { bevel: .045 })
      addBox(group, stoneDark, width + .05, .055, .06, 0, ty - .04, z + run * .5 - .02, { bevel: .015, cast: false })
    }
    return { endZ: frontZ + boxes * run, drop: boxes * rise }
  }
  const s1 = stairFlight({ frontZ: TIER1.cz + TIER1.d / 2, width: 6.7, topY: F1, bottomY: 7.9, lowY: 7.58, rise: .165, run: .42, mat: stoneWarm })
  const s2 = stairFlight({ frontZ: TIER2.cz + TIER2.d / 2, width: 4.9, topY: F2, bottomY: F1, lowY: F1 - .03, rise: .16, run: .33, mat: stone })
  const s3 = stairFlight({ frontZ: TIER3.cz + TIER3.d / 2, width: 3.6, topY: F3, bottomY: F2, lowY: F2 - .03, rise: .16, run: .34, mat: stoneWarm })
  // tier-1 sloped cheek walls
  for (const sx of [-3.74, 3.74]) {
    const L = s1.endZ - (TIER1.cz + TIER1.d / 2)
    const drop = s1.drop
    const ang = Math.atan2(drop, L)
    const length = Math.hypot(L, drop) + .28
    const mesh = addBox(group, stone, .58, .52, length, sx, F1 + .16 - drop / 2, TIER1.cz + TIER1.d / 2 + L / 2, { bevel: .07 })
    mesh.rotation.order = 'YXZ'; mesh.rotation.x = ang
    // newel block at the foot of the stairs
    const nz = s1.endZ + .12
    addBox(group, stoneWarm, .82, .86, .82, sx, F1 - drop + .34, nz, { bevel: .085 })
    addBox(group, stoneDark, .95, .15, .95, sx, F1 - drop + .81, nz, { bevel: .05 })
    // bronze fire-bowl with a cyan lamp
    const bowl = new T.Mesh(new T.CylinderGeometry(.3, .17, .22, 12, 1, true), bronze)
    bowl.position.set(sx, F1 - drop + 1.02, nz); bowl.castShadow = true; group.add(bowl)
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * TAU + .5
      addBox(group, bronzeDark, .07, .42, .07, sx + Math.cos(a) * .27, F1 - drop + .88, nz + Math.sin(a) * .27, { bevel: .02, rx: Math.sin(a) * .3, rz: -Math.cos(a) * .3 })
    }
    const orb = new T.Mesh(new T.IcosahedronGeometry(.19, 1), cyanLamp)
    orb.position.set(sx, F1 - drop + 1.23, nz); orb.castShadow = false; group.add(orb)
  }
  const stairLampA = new T.PointLight('#42d7ff', 0, 10, 2); stairLampA.position.set(-3.74, 9.7, 4.7); group.add(stairLampA)
  const stairLampB = stairLampA.clone(); stairLampB.position.x = 3.74; group.add(stairLampB)

  // ============================================================= MIDDLE FLOOR TILES
  addFloorTiles(T, group, materials, { x0: -9.1, x1: 9.1, z0: -11.35, z1: 1.42, cols: 7, rows: 5, topY: F1, seed: 11, skip: (x, z) => x > -7.32 && x < 7.32 && z > -10.47 && z < -.03 })
  addFloorTiles(T, group, materials, { x0: -6.95, x1: 6.95, z0: -10.1, z1: -.24, cols: 5, rows: 4, topY: F2, seed: 23, skip: (x, z) => x > -5.42 && x < 5.42 && z > -9.37 && z < -1.93 })
  addFloorTiles(T, group, materials, { x0: -5.05, x1: 5.05, z0: -9.05, z1: -2.24, cols: 4, rows: 3, topY: F3, seed: 37 })
  // larger apron slabs around the entrance
  for (let i = 0; i < 3; i++) {
    addBox(group, i === 1 ? stoneWarm : stoneLight, 3.05, .062, .86, -3.15 + i * 3.15, F3 + .031, -2.46, { bevel: .035, ry: (rand() - .5) * .015, cast: false })
  }

  // ============================================================== COLUMNS
  const drumGeo = flutedCylinderGeometry(30, 15, .032)
  const brokenDrumGeo = brokenDrumGeometry(7, 28, 14)
  const portalsZ = -2.45, midZ = -5.5, rearZ = -8.65
  const shaftH = 6.2
  const colDefs = [
    { x: -4.55, z: portalsZ, h: shaftH, broken: false, seed: 11 },
    { x: 4.55, z: portalsZ, h: shaftH, broken: false, seed: 12 },
    { x: -4.55, z: midZ, h: shaftH, broken: false, seed: 13 },
    { x: 4.55, z: midZ, h: shaftH, broken: false, seed: 14 },
    { x: -4.55, z: rearZ, h: shaftH, broken: false, seed: 15 },
    { x: 4.55, z: rearZ, h: 4.25, broken: true, seed: 16 },
  ]
  const columns = colDefs.map(def => addColumn(T, group, materials, { ...def, shaftH: def.h, drumGeo, brokenDrumGeo }))
  const springY = F3 + .62 + shaftH + .64 // 17.97
  // small bronze votive ribbons on the two front columns
  for (const sx of [-4.55, 4.55]) {
    for (let k = 0; k < 2; k++) {
      addBox(group, bronze, .66, .07, .08, sx + (sx < 0 ? .1 : -.1), F3 + 2.44 + k * .5, portalsZ + .64, { bevel: .02, rz: (k ? .07 : -.06), cast: false })
    }
  }

  // =============================================================== ARCHES
  const mainArchGeos = makeArchPiecesGeometry({ innerR: 4.5, outerR: 5.36, depth: 1.04, count: 13, start: 0, end: PI, skip: [8], gap: .014, bevel: .045, irregular: .12, seed: 3 })
  mergeMesh(group, mainArchGeos, stone, { name: '', cast: true, receive: true }).position.set(0, springY, portalsZ)
  // arch trims are split around the broken shoulder
  addArcTrim(T, group, gold, 4.57, .065, .06, Math.PI * .59, 0, springY, portalsZ + .575)
  addArcTrim(T, group, bronze, 5.28, .085, .08, Math.PI * .58, 0, springY, portalsZ + .575)
  addArcTrim(T, group, gold, 4.57, .065, Math.PI * .83, Math.PI * .985, 0, springY, portalsZ + .575)
  addArcTrim(T, group, gold, 4.57, .065, .06, Math.PI * .58, 0, springY, portalsZ - .575)
  addArcTrim(T, group, bronze, 5.28, .085, .08, Math.PI * .56, 0, springY, portalsZ - .575)
  addArcTrim(T, group, gold, 4.57, .065, Math.PI * .84, Math.PI * .985, 0, springY, portalsZ - .575)
  // keystone
  addBox(group, stoneLight, .96, 1.25, 1.3, 0, springY + 4.95, portalsZ, { bevel: .09 })
  addBox(group, gold, 1.04, .1, 1.36, 0, springY + 4.36, portalsZ, { bevel: .025, cast: false })
  addBox(group, bronzeDark, .74, .44, .06, 0, springY + 4.98, portalsZ + .665, { bevel: .04, cast: false })

  // side arches rotated into the ZY plane
  function addSideArch(x, seed, skip) {
    const sg = new T.Group(); sg.position.set(x, springY, (midZ + rearZ) / 2); sg.rotation.y = PI / 2; group.add(sg)
    const geos = makeArchPiecesGeometry({ innerR: 1.64, outerR: 2.2, depth: .95, count: 8, start: 0, end: PI, skip, gap: .014, bevel: .038, irregular: .1, seed })
    mergeMesh(sg, geos, stoneWarm, { cast: true, receive: true })
    addArcTrim(T, sg, bronze, 1.68, .05, .08, Math.PI * .82, 0, 0, .51, 24)
    addArcTrim(T, sg, bronze, 1.68, .05, .08, Math.PI * .82, 0, 0, -.51, 24)
    return sg
  }
  addSideArch(-4.55, 41, [])
  addSideArch(4.55, 43, [5])

  addRoof(T, group, materials)

  // ============================================================== BACK APSE
  addBox(group, stone, 3.5, 5.25, .7, 0, F3 + 2.625, -9.05, { bevel: .1, uvScale: .22 })
  addBox(group, stoneWarm, 2.2, .66, .76, -.25, F3 + 5.62, -9.05, { bevel: .08 })
  addBox(group, stone, .9, .55, .8, 1.06, F3 + 5.58, -9.05, { bevel: .08, rx: .04 })
  addBox(group, stoneDark, 1.9, 2.65, .62, -3.0, F3 + 1.325, -9.05, { bevel: .09 })
  addBox(group, stoneWarm, 1.95, 4.15, .66, 2.95, F3 + 2.075, -9.05, { bevel: .09 })
  addBox(group, stoneLight, 1.1, .56, .72, 3.1, F3 + 4.44, -9.05, { bevel: .07, rz: -.08 })
  // apse rim pillars
  for (const sx of [-1.78, 1.78]) addBox(group, stoneDark, .24, 5.45, .86, sx, F3 + 2.725, -9.02, { bevel: .04 })
  // solar seal (concentric bronze rings, spokes, rune disc)
  const sealY = F3 + 3.45
  for (const [r, tube, mat] of [[1.48, .095, gold], [1.15, .06, bronze], [.82, .045, gold], [1.74, .04, bronzeDark]]) {
    const tor = new T.Mesh(new T.TorusGeometry(r, tube, 8, 44), mat)
    tor.position.set(0, sealY, -8.67); tor.castShadow = true; group.add(tor)
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + .2
    addBox(group, bronzeDark, .09, .36, .08, Math.cos(a) * 1.34, sealY + Math.sin(a) * 1.34, -8.69, { bevel: .025, rz: a - PI / 2 })
  }
  const sealDisc = new T.Mesh(new T.CircleGeometry(1.62, 48), hdrBasic(T, textures.runeCircle, '#5ce1ff', 1.8, .62))
  sealDisc.position.set(0, sealY, -8.655); group.add(sealDisc)
  const solarCore = new T.Mesh(new T.IcosahedronGeometry(.16, 1), cyanLamp)
  solarCore.position.set(0, sealY, -8.57); group.add(solarCore)
  const sealMat = sealDisc.material

  // ======================================================= MAGIC CIRCLE & RUNES
  const circleMat = hdrBasic(T, textures.runeCircle, '#5de3ff', 1.75, .64)
  const circleDisc = new T.Mesh(new T.CircleGeometry(3.1, 64), circleMat)
  circleDisc.rotation.x = -PI / 2
  circleDisc.position.set(0, F3 + .092, -5.65)
  circleDisc.renderOrder = 4
  group.add(circleDisc)
  const circleHaloMat = hdrBasic(T, textures.energyRing, '#74e5ff', 1.35, .3)
  const circleHalo = new T.Mesh(new T.CircleGeometry(3.45, 48), circleHaloMat)
  circleHalo.rotation.x = -PI / 2
  circleHalo.position.set(0, F3 + .086, -5.65)
  circleHalo.renderOrder = 3
  group.add(circleHalo)

  const runeMaterials = []
  function makeRune(texture, w, h, x, y, z, rx, ry, rz, hdr = 2.15) {
    const mat = hdrBasic(T, texture, '#63e4ff', hdr, .22)
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), mat)
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.renderOrder = 6
    group.add(mesh)
    const entry = { mesh, mat, index: runeMaterials.length }
    runeMaterials.push(entry)
    return entry
  }
  // 12 floor glyph stones: these are lit one after the next
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU + .24
    const x = Math.cos(a) * 4.12, z = -5.65 + Math.sin(a) * 2.92
    makeRune(textures.runeGlyphs[i % 8], .62, .62, x, F3 + .1 + (i % 2) * .002, z, -PI / 2, 0, -a + PI * .5, 2.3)
  }
  // runes on the main arch
  ;[Math.PI * .24, Math.PI * .43, Math.PI * .61, Math.PI * .93].forEach((a, k) => {
    const R = 4.93
    makeRune(textures.runeGlyphs[(k * 2 + 1) % 8], .43, .43, Math.cos(a) * R, springY + Math.sin(a) * R, portalsZ + .58, 0, 0, a - PI * .5, 2.15)
  })
  makeRune(textures.runeGlyphs[4], .4, .4, 0, springY + 4.98, portalsZ + .71, 0, 0, 0, 2.3)
  // back wall runes
  for (let i = 0; i < 4; i++) {
    makeRune(textures.runeGlyphs[(i + 2) % 8], .3, .3, -1.15 + i * .76, F3 + 5.35, -8.69, 0, 0, 0, 2.0)
  }
  // glyphs on the portal columns
  makeRune(textures.runeGlyphs[5], .3, .44, -4.05, F3 + 3.72, portalsZ + .605, 0, 0, 0, 1.85)
  makeRune(textures.runeGlyphs[2], .3, .44, 4.05, F3 + 3.72, portalsZ + .605, 0, 0, 0, 1.85)

  // expanding energy rings on all three tiers (activated state)
  const energyRings = []
  const ringDefs = [
    { cx: 0, cz: TIER1.cz, y: F1 + .085, base: 10.2, max: 1.00 },
    { cx: 0, cz: TIER2.cz, y: F2 + .085, base: 7.8, max: 1.00 },
    { cx: 0, cz: TIER3.cz, y: F3 + .085, base: 5.5, max: 1.00 },
  ]
  ringDefs.forEach((d, tier) => {
    for (let j = 0; j < 2; j++) {
      const mat = hdrBasic(T, textures.energyRing, '#69e3ff', 2.25, 0)
      const mesh = new T.Mesh(new T.PlaneGeometry(d.base * 2, d.base * 2), mat)
      mesh.rotation.x = -PI / 2
      mesh.position.set(d.cx, d.y + j * .004, d.cz)
      mesh.renderOrder = 5
      mesh.visible = false
      group.add(mesh)
      energyRings.push({ mesh, mat, tier, base: d.base, offset: j * .5 })
    }
  })

  // ============================================================== ALTAR
  const altar = new T.Group()
  altar.userData.role = 'decor'
  group.add(altar)
  const addCyl = (rTop, rBot, h, y, mat, segs = 32) => {
    const m = new T.Mesh(new T.CylinderGeometry(rTop, rBot, h, segs, 1, false), mat)
    m.position.set(0, y, -5.65); m.castShadow = true; m.receiveShadow = true; altar.add(m); return m
  }
  addCyl(2.62, 2.72, .18, F3 + .1, stoneDark, 40)
  addCyl(2.26, 2.48, .2, F3 + .28, stoneLight, 40)
  addCyl(1.08, 1.3, .7, F3 + .73, stone, 28)
  addCyl(1.36, 1.03, .16, F3 + 1.16, stoneWarm, 32)
  addCyl(.93, .93, .1, F3 + 1.285, stoneDark, 32)
  for (const [r, tube, y, mat] of [[1.3, .085, F3 + 1.23, bronze], [1.08, .045, F3 + .5, gold], [2.11, .055, F3 + .385, bronzeDark]]) {
    const t = new T.Mesh(new T.TorusGeometry(r, tube, 7, 44), mat)
    t.rotation.x = PI / 2; t.position.set(0, y, -5.65); t.castShadow = true; altar.add(t)
  }
  // four levitation pylons around the altar
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + PI * .25
    const px = Math.cos(a) * 1.68, pz = -5.65 + Math.sin(a) * 1.68
    const py = F3 + .4
    addBox(altar, stoneWarm, .36, .52, .36, px, py, pz, { bevel: .07, ry: a })
    addBox(altar, bronze, .15, .95, .15, px, py + .7, pz, { bevel: .035, ry: a })
    addBox(altar, gold, .46, .11, .22, px, py + 1.22, pz, { bevel: .035, ry: a })
    addBox(altar, bronze, .09, .42, .11, px + Math.cos(a + PI / 2) * .16, py + 1.45, pz + Math.sin(a + PI / 2) * .16, { bevel: .025, rz: -.3, ry: a })
    addBox(altar, bronze, .09, .42, .11, px - Math.cos(a + PI / 2) * .16, py + 1.45, pz - Math.sin(a + PI / 2) * .16, { bevel: .025, rz: .3, ry: a })
    const tip = new T.Mesh(new T.OctahedronGeometry(.11, 0), cyanLamp)
    tip.position.set(px, py + 1.62, pz); tip.scale.y = 1.5; tip.castShadow = false; altar.add(tip)
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + .1
    const mat = hdrBasic(T, textures.runeGlyphs[i % 8], '#6ce6ff', 2.2, .45)
    const m = new T.Mesh(new T.PlaneGeometry(.26, .34), mat)
    m.position.set(Math.cos(a) * 1.14, F3 + .97, -5.65 + Math.sin(a) * 1.14); m.rotation.y = a + PI * .5; m.renderOrder = 6
    altar.add(m)
    runeMaterials.push({ mesh: m, mat, index: runeMaterials.length, altar: true })
  }

  // ============================================================== CORE CRYSTAL
  const crystalGroup = new T.Group()
  crystalGroup.name = 'core_crystal'
  crystalGroup.userData.landmark = 'crystal'
  crystalGroup.userData.sceneRole = 'crystal'
  crystalGroup.position.copy(TEMPLE.crystal)
  group.add(crystalGroup)

  const crystalHalo = new T.Sprite(new T.SpriteMaterial({
    map: textures.softDisc, color: new T.Color('#36c8ff').multiplyScalar(.95),
    transparent: true, opacity: .18, blending: T.AdditiveBlending, depthWrite: false, depthTest: true,
  }))
  crystalHalo.scale.set(6.4, 6.4, 1)
  crystalHalo.position.set(0, 0, -.2)
  crystalHalo.renderOrder = 3
  crystalGroup.add(crystalHalo)

  const crystalGeo = makeHeroCrystalGeometry(T)
  crystal.transparent = true
  crystal.opacity = .95
  crystal.depthWrite = false
  crystalRim.depthWrite = false
  crystalInner.depthWrite = false
  const crystalMesh = new T.Mesh(crystalGeo, crystal)
  crystalMesh.renderOrder = 5
  crystalMesh.castShadow = false; crystalMesh.receiveShadow = false
  crystalGroup.add(crystalMesh)

  const innerMesh = new T.Mesh(crystalGeo, crystalInner)
  innerMesh.scale.set(.46, .6, .46)
  innerMesh.renderOrder = 4
  crystalGroup.add(innerMesh)
  const coreGlow = new T.Mesh(new T.IcosahedronGeometry(.34, 2), new T.MeshBasicMaterial({
    color: new T.Color('#7fe4ff').multiplyScalar(.9), transparent: true, opacity: .2, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false,
  }))
  coreGlow.renderOrder = 4; crystalGroup.add(coreGlow)
  const rimMesh = new T.Mesh(crystalGeo, crystalRim)
  rimMesh.scale.setScalar(1.035); rimMesh.renderOrder = 6
  crystalGroup.add(rimMesh)
  const edgeGeo = new T.EdgesGeometry(crystalGeo, 18)
  const edgeMesh = new T.LineSegments(edgeGeo, new T.LineBasicMaterial({ color: new T.Color('#a8edff').multiplyScalar(.95), transparent: true, opacity: .35, blending: T.AdditiveBlending, depthWrite: false }))
  edgeMesh.scale.setScalar(1.008); edgeMesh.renderOrder = 7
  crystalGroup.add(edgeMesh)
  // a few energy filaments threading through the crystal
  const filamentMat = new T.MeshBasicMaterial({ color: new T.Color('#aef4ff').multiplyScalar(1.5), transparent: true, opacity: .3, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })
  const filaments = new T.Group()
  for (let i = 0; i < 5; i++) {
    const fg = new T.Mesh(new T.CylinderGeometry(.032, .06, 2.3 + (i % 3) * .3, 5, 1, false), filamentMat)
    fg.position.set((rand() - .5) * .5, (rand() - .5) * .5, (rand() - .5) * .45)
    fg.rotation.set((rand() - .5) * .7, rand() * TAU, (rand() - .5) * .8)
    filaments.add(fg)
  }
  crystalGroup.add(filaments)

  // ------------------------------------------------------- mechanical rings
  const ringPivots = []
  function buildRing({ radius, tube = .085, tilt, speed, kind = 0, seed = 1 }) {
    const pivot = new T.Group()
    pivot.rotation.set(tilt[0], tilt[1], tilt[2])
    crystalGroup.add(pivot)
    const spinner = new T.Group()
    pivot.add(spinner)
    const rng = mulberry32(seed * 173 + 1)
    if (kind === 0) {
      // continuous inner hoop with a dark groove and gold edge strips
      const t1 = new T.Mesh(new T.TorusGeometry(radius, tube, 8, 96), bronze)
      const t2 = new T.Mesh(new T.TorusGeometry(radius + .025, .026, 6, 96), gold)
      t2.position.z = .075
      const t3 = t2.clone(); t3.position.z = -.075
      spinner.add(t1, t2, t3)
    } else {
      // broken-segment outer hoops built from arcs
      const segCount = kind === 1 ? 8 : 10
      const arc = TAU / segCount * .84
      const pieces = []
      for (let i = 0; i < segCount; i++) {
        const g = new T.TorusGeometry(radius, tube, 8, 14, arc)
        g.rotateZ(i / segCount * TAU + .06)
        pieces.push(g)
      }
      const merged = mergeGeometries(pieces, false)
      const mesh = new T.Mesh(merged, kind === 1 ? bronzeDark : darkMetal)
      mesh.castShadow = true; mesh.receiveShadow = true
      spinner.add(mesh)
      const accent = new T.Mesh(new T.TorusGeometry(radius - .16, .03, 6, 96), gold)
      spinner.add(accent)
    }
    // radial tick marks (longer every fourth mark)
    const tickCount = kind === 0 ? 28 : kind === 1 ? 24 : 32
    for (let i = 0; i < tickCount; i++) {
      const a = i / tickCount * TAU
      const long = i % 4 === 0
      const len = long ? .31 : .15
      const rr = radius + .11 + len * .5
      const tick = addBox(spinner, long ? gold : bronze, .062, len, .16, Math.cos(a) * rr, Math.sin(a) * rr, 0, { bevel: .015, rz: a - PI / 2, cast: true, receive: true })
      tick.castShadow = true
    }
    // heavier clamps / carved bearing blocks
    const clampCount = kind === 0 ? 6 : kind === 1 ? 8 : 10
    for (let i = 0; i < clampCount; i++) {
      const a = i / clampCount * TAU + (kind === 2 ? .16 : 0)
      const block = addBox(spinner, kind === 1 ? bronze : bronzeDark, .46, .31, .3, Math.cos(a) * radius, Math.sin(a) * radius, 0, { bevel: .085, rz: a - PI / 2 })
      block.castShadow = true
      addBox(spinner, gold, .22, .12, .34, Math.cos(a) * radius, Math.sin(a) * radius, .02, { bevel: .035, rz: a - PI / 2, cast: false })
      if (i % 2 === 0) {
        const lamp = new T.Mesh(new T.OctahedronGeometry(.08, 0), cyanLamp)
        lamp.position.set(Math.cos(a) * radius, Math.sin(a) * radius, .2); lamp.scale.z = .55; spinner.add(lamp)
      }
    }
    // engraved rune plates, placed tangentially between clamps
    for (let i = 0; i < 6; i++) {
      const a = (i + .5) / 6 * TAU + .15
      const plate = addBox(spinner, darkMetal, .36, .2, .18, Math.cos(a) * (radius + .04), Math.sin(a) * (radius + .04), 0, { bevel: .035, rz: a - PI / 2, cast: false })
      plate.receiveShadow = true
      const plateRune = new T.Mesh(new T.PlaneGeometry(.25, .15), hdrBasic(T, textures.runeGlyphs[(i + kind * 2) % 8], '#73e8ff', 2.0, .74))
      plateRune.position.set(Math.cos(a) * (radius + .04), Math.sin(a) * (radius + .04), .115)
      plateRune.rotation.z = a - PI / 2
      spinner.add(plateRune)
    }
    const baseTilt = [...tilt]
    ringPivots.push({ pivot, spinner, speed, phase: rng() * TAU, tilt: baseTilt, kind })
    return pivot
  }
  buildRing({ radius: 2.52, tube: .085, tilt: [1.18, .12, .24], speed: .44, kind: 0, seed: 1 })
  buildRing({ radius: 3.04, tube: .09, tilt: [.4, .22, -.55], speed: -.34, kind: 1, seed: 2 })
  buildRing({ radius: 3.58, tube: .078, tilt: [1.03, -.12, .62], speed: .24, kind: 2, seed: 3 })

  // ----------------------------------------------------- crystal light & dust
  const crystalLight = new T.PointLight('#3bd2ff', 30, 26, 2)
  crystalLight.position.set(0, 14.9, -5.65)
  crystalLight.castShadow = false
  group.add(crystalLight)
  const fillLight = new T.PointLight('#68a7ff', 6, 14, 2)
  fillLight.position.set(0, 12.6, -4.8); group.add(fillLight)

  function makeAltarDust() {
    const count = 96
    const r2 = mulberry32(775)
    const pos = new Float32Array(count * 3), seed = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      pos[i * 3] = 0; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = 0
      seed[i * 3] = r2(); seed[i * 3 + 1] = r2(); seed[i * 3 + 2] = r2()
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new T.BufferAttribute(seed, 3))
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uTime: uniforms.uTime, uEnergy: { value: 0 }, uColor: { value: new T.Color('#9aeeff') }, uScale: { value: 980 } },
      vertexShader: `
        attribute vec3 aSeed; uniform float uTime; uniform float uScale; uniform float uEnergy; varying float vA; varying float vS;
        void main() {
          float life = fract(aSeed.x + uTime * (0.055 + aSeed.y * 0.065));
          float ang = aSeed.z * 6.2831853 + life * (2.2 + aSeed.x * 2.2) + uTime * (0.22 + uEnergy * 0.6);
          float rad = mix(2.25, 0.70, smoothstep(0.0, 0.95, life)) + 0.12 * sin(life * 13.0 + aSeed.y * 20.0);
          vec3 p = vec3(cos(ang) * rad, 0.75 + life * 2.35 + 0.16 * sin(life * 9.0 + aSeed.z * 15.0), -5.65 + sin(ang) * rad);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vA = sin(clamp(life, 0.0, 1.0) * 3.14159) * (0.42 + uEnergy * 0.58);
          vS = aSeed.y;
          gl_PointSize = (0.055 + aSeed.z * 0.085) * (1.0 + uEnergy * .55) * uScale / max(3.0, -mv.z);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor; uniform float uEnergy; varying float vA; varying float vS;
        void main() {
          vec2 q = gl_PointCoord - .5; float d = length(q) * 2.0;
          float a = smoothstep(1.0, 0.05, d) * vA;
          if (a < 0.008) discard;
          vec3 c = mix(uColor, vec3(1.0, 0.96, 0.8), step(0.86, vS));
          gl_FragColor = vec4(c * (1.45 + uEnergy * .9), a);
        }
      `,
    })
    const points = new T.Points(geo, mat)
    points.frustumCulled = false; points.renderOrder = 12
    group.add(points)
    return { points, mat }
  }
  const altarDust = makeAltarDust()

  // ================================================================ VINES
  const vinePaths = []
  const wig = (x0, y0, z0, y1, amp, steps, seed, xzDrift = .1) => {
    const r = mulberry32(seed * 31 + 5)
    const pts = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const w = Math.sin(t * PI * 2.2 + seed) * amp * (0.4 + t) + (r() - .5) * amp * .35
      pts.push([x0 + w, lerp(y0, y1, t), z0 + Math.sin(t * 5 + seed) * xzDrift + (r() - .5) * xzDrift * .5])
    }
    return pts
  }
  // hanging from broken arch shoulder (front right)
  vinePaths.push([[3.2, 20.65, portalsZ + .45], [3.7, 19.9, portalsZ + .6], [3.5, 18.5, portalsZ + .65], [3.92, 17.1, portalsZ + .62], [3.62, 15.6, portalsZ + .56]])
  vinePaths.push([[2.55, 21.15, portalsZ + .54], [2.95, 20.4, portalsZ + .66], [2.68, 19.2, portalsZ + .67], [2.95, 18.15, portalsZ + .64]])
  // roof edge curtains (sheltered side and exposed side)
  vinePaths.push([[-2.25, 19.32, -5.05], [-2.45, 18.2, -5.07], [-2.85, 16.8, -5.05], [-2.55, 15.45, -5.05]])
  vinePaths.push([[-1.2, 19.6, -4.2], [-.9, 19.1, -4.22], [-1.25, 18.0, -4.25], [-.95, 17.2, -4.23]])
  vinePaths.push([[-4.15, 19.1, -6.75], [-4.55, 18.1, -6.65], [-4.22, 17.05, -6.62], [-4.45, 15.95, -6.6]])
  vinePaths.push([[1.55, 19.05, -4.6], [1.25, 18.4, -4.68], [1.65, 17.7, -4.67]])
  // climbing on mid-left & front-left columns
  vinePaths.push(wig(-4.2, 17.45, portalsZ + .55, 12.2, .2, 12, 4, .08))
  vinePaths.push(wig(-3.92, 16.6, portalsZ + .58, 15.1, .3, 5, 8, .06))
  // back apse creeper
  vinePaths.push([[-1.48, 16.05, -8.79], [-1.15, 15.2, -8.66], [-1.75, 14.0, -8.66], [-1.25, 12.6, -8.67], [-1.6, 11.4, -8.69]])
  vinePaths.push([[1.45, 15.0, -8.72], [1.05, 14.1, -8.68], [1.42, 12.9, -8.67], [1.08, 11.7, -8.68]])
  // ground-running creepers over the lip of tier-2 and down to tier-1 side
  vinePaths.push([[-7.0, 9.92, -9.9], [-7.15, 9.7, -8.9], [-7.22, 9.1, -8.75], [-7.18, 8.45, -8.82]])
  vinePaths.push([[6.75, 9.86, -8.8], [7.08, 9.55, -8.95], [7.23, 9.0, -8.8], [7.2, 8.4, -8.84]])
  addVines(group, vinePaths, { materials, leafMaterial: materials.leaf, seed: 17, tubeRadius: .036, leafScale: [.28, .48], leafCountPerMeter: 4.2 })

  // moss cushions on arch, roof edge, apse and broken column
  const mossGeo = new T.IcosahedronGeometry(1, 1)
  const mossSpots = [
    [-3.9, 20.35, portalsZ + .42, .55, .2, .35], [-4.8, 19.9, portalsZ + .38, .5, .18, .38], [2.7, 21.1, portalsZ + .3, .44, .18, .36],
    [-4.9, 19.15, -7.3, .62, .17, .5], [-1.55, 19.25, -5.9, .5, .16, .42], [3.3, 19.22, -4.85, .46, .17, .42],
    [-2.8, 16.0, -8.76, .42, .2, .28], [1.45, 15.7, -8.74, .36, .2, .28],
    [-4.55, 14.1, -8.5, .2, .32, .26], [4.12, 15.01, -8.45, .34, .22, .32],
    [6.25, 9.89, -7.4, .55, .16, .42], [-1.9, 10.72, -2.3, .46, .15, .38],
  ]
  mossSpots.forEach((s, i) => {
    const m = new T.Mesh(mossGeo, i % 3 === 0 ? mossDeep : moss)
    m.position.set(s[0], s[1], s[2]); m.scale.set(s[3], s[4], s[5]); m.rotation.y = i * .73
    m.receiveShadow = true; group.add(m)
  })

  // small rubble blocks scattered at the right shoulder and back of the upper platform
  const rubbleGeos = [displacedRockGeometry(110, 1, [1, .8, .85], .34), displacedRockGeometry(111, 1, [1.1, .7, .9], .34)]
  for (let i = 0; i < 7; i++) {
    const a = lerp(.3, 2.9, rand())
    const m = new T.Mesh(rubbleGeos[i % 2], i % 2 ? stone : stoneWarm)
    if (i < 3) { m.position.set(4.9 + rand() * .5, F3 + .18, -8.4 + rand() * 1.0); m.scale.set(.35, .28, .3) }
    else { m.position.set(Math.cos(a) * 4.75, F3 + .13, -5.65 + Math.sin(a) * 3.05); m.scale.set(.24 + rand() * .18, .18, .24 + rand() * .1) }
    m.rotation.set(rand(), rand() * TAU, rand()); m.castShadow = true; m.receiveShadow = true
    group.add(m)
  }

  // ============================================================ PICK VOLUMES
  // These invisible, raycast-only solids make the landmarks easy to click.
  const crystalHit = makePickable(T, '', new T.SphereGeometry(2.25, 12, 8), TEMPLE.crystal.x, TEMPLE.crystal.y, TEMPLE.crystal.z, 'crystal')
  group.add(crystalHit)
  const hitMat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false, colorWrite: false, side: T.DoubleSide })
  const templeHits = [
    { w: 2.4, h: 10.5, d: 8.4, x: -4.55, y: 15.6, z: -5.55 },
    { w: 2.4, h: 10.5, d: 8.4, x: 4.55, y: 15.6, z: -5.55 },
    { w: 6.5, h: 8.0, d: 1.4, x: 0, y: 14.9, z: -9.05 },
    { w: 19, h: 2.2, d: 13.8, x: 0, y: 9.55, z: -4.95 },
    { w: 8.4, h: 2.2, d: 3.2, x: 0, y: 8.7, z: 3.0 },
  ]
  for (const h of templeHits) {
    const hit = new T.Mesh(new T.BoxGeometry(h.w, h.h, h.d), hitMat)
    hit.position.set(h.x, h.y, h.z); hit.userData.pick = true; hit.userData.pickLandmark = 'temple'
    group.add(hit)
  }
  crystalHit.userData.pickLandmark = 'crystal'

  return {
    group, crystalGroup, crystalHalo, crystalMesh, innerMesh, coreGlow, rimMesh, filaments, ringPivots,
    crystalLight, fillLight, stairLampA, stairLampB, runeMaterials, circleMat, circleHaloMat, sealMat,
    energyRings, altarDust, spring: TEMPLE.spring, columns,
    update(time) {},
  }
}
