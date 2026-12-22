// Shell, sculpted plinth, floors, cutaway walls and masonry details.
import * as THREE from 'three'
import {
  addBox, addCyl, addSphere, addTorus, addPlane, addGroup, addHit,
  makeInstanced, makeCanvasTexture, makePlaqueTexture, makeRuneTexture,
  rng, TAU, DEG, UNIT_BOX, SHARP_BOX, cachedGeometry, clamp,
} from './dungeon-core.js'
import { ZONES, CIRCULATION, RIVER, TREASURE, ROOM } from './dungeon-layout.js'

const FLOOR_UNIT = new THREE.BoxGeometry(1, 1, 1)
const ROCK_UNIT = new THREE.DodecahedronGeometry(1, 1)
const ROCK_LOW = new THREE.DodecahedronGeometry(1, 0)
const OCTA_UNIT = new THREE.OctahedronGeometry(1, 0)

export const PLINTH_OUTLINE = [
  [-14.0, 10.9], [-13.2, 11.72], [-10.6, 11.96], [-7.1, 11.82], [-3.4, 11.99], [0.8, 11.82], [4.3, 11.42],
  [5.25, 11.6], [7.3, 11.86], [9.6, 11.66], [12.2, 11.78], [13.62, 10.88], [14.26, 8.3], [14.14, 5.3],
  [14.38, 2.2], [14.2, -1.4], [14.34, -4.5], [14.08, -7.9], [13.46, -10.75], [11.66, -11.86], [8.5, -11.96],
  [5.1, -11.82], [3.84, -12.04], [-0.5, -11.9], [-4.6, -12.06], [-8.4, -11.86], [-11.9, -12.0],
  [-13.52, -10.55], [-14.14, -8.2], [-14.02, -5.0], [-14.24, -1.5], [-14.08, 1.8], [-14.3, 5.1], [-14.02, 8.0],
]
export const WEST_LAND_OUTLINE = [
  [-12.92, 10.75], [-11.85, 11.2], [-9.0, 11.26], [-6.1, 11.18], [-2.9, 11.31], [0.4, 11.16], [3.16, 10.8],
  [3.6, 9.3], [3.66, 7.8], [3.58, 6.1], [3.7, 4.3], [3.64, 2.2], [3.6, -0.4], [3.57, -3.3], [3.64, -6.0],
  [3.6, -8.5], [3.22, -10.5], [2.0, -11.08], [-1.0, -11.14], [-4.4, -11.22], [-7.6, -11.14], [-10.5, -11.22],
  [-12.15, -10.56], [-13.25, -8.85], [-13.15, -5.4], [-13.35, -2.3], [-13.15, 0.8], [-13.38, 3.5],
  [-13.08, 6.4], [-13.4, 8.6],
]
export const EAST_LAND_OUTLINE = [
  [5.72, -11.18], [9.0, -11.27], [11.9, -11.18], [13.0, -10.55], [13.74, -8.85], [13.7, -5.6], [13.88, -2.5],
  [13.7, 0.3], [13.92, 3.2], [13.78, 5.9], [13.86, 7.5], [13.2, 9.15], [11.85, 10.1], [10.2, 10.36],
  [8.46, 10.0], [7.05, 9.15], [6.2, 7.82], [5.98, 6.4], [6.02, 4.7], [5.88, 2.8], [5.76, 0.4],
  [5.88, -2.2], [5.68, -4.7], [5.76, -7.3],
]

function prism(points, topY, thickness, material, bevel = 0, name = '') {
  const shape = new THREE.Shape()
  points.forEach(([x, z], i) => i === 0 ? shape.moveTo(x, z) : shape.lineTo(x, z))
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, steps: 1, bevelEnabled: bevel > 0,
    bevelSegments: 2, bevelSize: bevel, bevelThickness: bevel, curveSegments: 1,
  })
  geo.rotateX(Math.PI / 2)
  const mesh = new THREE.Mesh(geo, material)
  mesh.position.y = topY; mesh.castShadow = true; mesh.receiveShadow = true
  if (name) mesh.name = name
  return mesh
}

function buildFoundation(root, M) {
  const g = new THREE.Group(); g.name = 'foundation'; g.userData.sceneRole = 'rock'
  root.add(g)
  // Four stepped, topographical layers create a chiselled collector's plinth.
  const layers = [
    { s: 0.992, top: -0.8, depth: 0.3, mat: M.foundation, bevel: 0.06 },
    { s: 0.985, top: -1.02, depth: 0.3, mat: M.rockBlue, bevel: 0.05 },
    { s: 0.962, top: -1.28, depth: 0.3, mat: M.rockWarm, bevel: 0.05 },
    { s: 0.925, top: -1.54, depth: 0.32, mat: M.rockDeep, bevel: 0.05 },
  ]
  layers.forEach((l) => {
    const pts = PLINTH_OUTLINE.map(([x, z]) => [x * l.s, z * l.s])
    const m = prism(pts, l.top, l.depth, l.mat, l.bevel, 'foundation_layer')
    g.add(m)
  })
  // Sculpted land shelves on either side of the sunken river.
  const west = prism(WEST_LAND_OUTLINE, -0.02, 0.79, M.foundation, 0.045, 'west_shelf'); g.add(west)
  const east = prism(EAST_LAND_OUTLINE, -0.02, 0.79, M.foundation, 0.045, 'east_shelf'); g.add(east)
  // River bed slab.
  addBox(g, 2.34, 0.2, 22.7, M.bed, 4.5, -0.9, -0.05, { sharp: true })

  // Jagged rock teeth and broken strata along the visible perimeter.
  const r = rng(871)
  const rockDeep = [], rockBlue = [], rockWarm = []
  const sampleOutline = (pts, step) => {
    const out = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length]
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz)
      const n = Math.max(1, Math.round(len / step))
      for (let k = 0; k < n; k++) {
        const t = (k + r()) / n
        out.push({ x: a[0] + dx * t, z: a[1] + dz * t, nx: dz / len, nz: -dx / len, tx: dx / len, tz: dz / len })
      }
    }
    return out
  }
  const edge = sampleOutline(PLINTH_OUTLINE.map(([x, z]) => [x * 0.985, z * 0.985]), 0.8)
  for (const p of edge) {
    // Outward normal = (dz, -dx), automatically points away from CCW outline.
    const n = 1 + r() * 2
    const isFront = p.nx > 0.15 || p.nz > 0.15
    const chunkCount = isFront ? n + 1 : n
    for (let k = 0; k < chunkCount; k++) {
      const y = -0.88 - r() * 0.8
      const outward = 0.12 + r() * 0.25
      const sx = 0.28 + r() * 0.48, sy = 0.22 + r() * 0.42, sz = 0.25 + r() * 0.45
      const item = {
        x: p.x + p.nx * outward + (r() - .5) * 0.35, y, z: p.z + p.nz * outward + (r() - .5) * 0.35,
        rx: r() * 1.2, ry: r() * TAU, rz: r() * 1.2, s: [sx, sy, sz],
      }
      const list = r() < 0.42 ? rockDeep : r() < 0.7 ? rockBlue : rockWarm
      list.push(item)
    }
  }
  // Hanging teeth under the corners.
  const corners = [[-12.5, 9.9], [-12.1, -9.8], [13.0, 9.8], [12.7, -9.6], [3.9, 10.6], [5.5, -10.7], [8.8, 10.6], [8.4, -11.1]]
  for (const [cx, cz] of corners) for (let k = 0; k < 4; k++) {
    rockDeep.push({ x: cx + (r() - .5) * 1.3, y: -1.58 - r() * .25, z: cz + (r() - .5) * 1.2, rx: r(), ry: r() * TAU, rz: r(), s: [0.55 + r() * .45, 0.42 + r() * .5, 0.55 + r() * .45] })
  }
  makeInstanced(g, ROCK_UNIT, M.rockDeep, rockDeep, 'rocks_deep')
  makeInstanced(g, ROCK_UNIT, M.rockBlue, rockBlue, 'rocks_blue')
  makeInstanced(g, ROCK_UNIT, M.rockWarm, rockWarm, 'rocks_warm')

  // Glowing ore veins tucked into the outer rock face.
  const oreSpecs = [
    { mat: M.cyanGlow, color: '#7ff8f2', pts: [[12.8, -0.95, 10.0], [12.3, -1.2, 10.25], [11.9, -1.42, 10.15], [13.5, -1.15, 6.4], [13.75, -1.45, 3.1], [5.0, -1.06, 11.44], [2.3, -1.2, 11.2], [-12.8, -1.05, 9.2], [4.1, -1.1, -10.9], [12.8, -0.92, -10.0]] },
    { mat: M.runeViolet, color: '#aa8dff', pts: [[13.2, -1.22, 7.8], [13.45, -1.0, 5.0], [9.4, -1.14, 11.28], [0.2, -1.25, 11.1], [-11.7, -1.02, 10.2], [3.84, -1.0, 9.5], [9.2, -1.12, -11.2]] },
    { mat: M.runeGold, color: '#ffd278', pts: [[13.0, -1.3, 1.2], [12.2, -1.13, 10.1], [-12.4, -1.3, 2.3], [-11.6, -1.15, 9.4], [6.2, -1.32, 11.22], [-1.4, -1.08, 11.45], [11.6, -1.05, -10.7]] },
  ]
  for (const spec of oreSpecs) {
    const items = []
    for (const [x, y, z] of spec.pts) {
      const n = 2 + Math.floor(r() * 3)
      for (let k = 0; k < n; k++) {
        items.push({
          x: x + (r() - .5) * .55, y: y + (r() - .5) * .3, z: z + (r() - .5) * .36,
          rx: (r() - .5) * .9, ry: r() * TAU, rz: (r() - .5) * .9,
          s: [.07 + r() * .11, .2 + r() * .28, .07 + r() * .11],
        })
      }
    }
    makeInstanced(g, OCTA_UNIT, spec.mat, items, 'ore_crystals', { cast: false, receive: false })
  }
  // Patches of soft moss on the outward shoulders.
  const moss = []
  for (let i = 0; i < 26; i++) {
    const front = i < 15
    const x = front ? -13.2 + r() * 26.4 : [-13.3, 3.3, 13.6, 6.1][i % 4] + (r() - .5) * .5
    const z = front ? [11.35, 11.1, 10.9][i % 3] + (r() - .5) * .4 : -10 + r() * 21
    moss.push({ x, y: 0.0, z, ry: r() * TAU, s: [0.35 + r() * .6, 0.06 + r() * .04, 0.28 + r() * .45] })
  }
  makeInstanced(g, ROCK_LOW, M.moss, moss, 'rim_moss', { cast: false })

  // Occasional pebbles and shards in the unbuilt margins.
  const pebbles = []
  for (let i = 0; i < 70; i++) {
    const x = -13.5 + r() * 27.2, z = -11.35 + r() * 22.8
    // Keep stones mostly out of rooms and river.
    if (x > -12.8 && x < 2.9 && z > -10.3 && z < 10.7) continue
    if (x > 3.2 && x < 5.8) continue
    if (Math.hypot(x - TREASURE.cx, z - TREASURE.cz) < 4.45) continue
    pebbles.push({ x, y: 0.07, z, ry: r() * TAU, rx: r(), s: [.12 + r() * .22, .08 + r() * .16, .1 + r() * .22] })
  }
  makeInstanced(g, ROCK_LOW, M.rockBlue, pebbles, 'margin_pebbles')

  // Brass maker's plaque on the front apron of the plinth.
  const plaque = new THREE.Group(); plaque.name = 'plinth_plaque'; plaque.position.set(8.25, -1.02, 11.74); plaque.rotation.x = -0.10
  const backing = addBox(plaque, 3.05, 0.76, 0.10, M.woodDark, 0, 0, 0.0)
  const tex = makePlaqueTexture()
  const pmat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.36, metalness: 0.55, color: '#e6caa0' })
  addPlane(plaque, 2.82, 0.64, pmat, 0, 0, 0.056)
  for (const x of [-1.37, 1.37]) for (const y of [-.28, .28]) addSphere(plaque, 0.035, M.brass, x, y, 0.075)
  g.add(plaque)
  g.userData.plaque = plaque
  return g
}

export function addTileFloor(parent, {
  x0, x1, z0, z1, y, baseY = 0, mat, alt = null, tile = 0.92, seed = 1,
  missing = 0.025, sink = 0.025, thickness = 0.10, name = 'floor', edge = 0.035,
}) {
  const g = new THREE.Group(); g.name = name
  parent.add(g)
  const r = rng(seed * 977 + 31)
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
  // Solid dark bed under each floor, also carries the room terrace height.
  const bedBottom = Math.min(baseY, y - 0.14)
  addBox(g, w, Math.max(0.03, y - 0.035 - bedBottom), d, M_REF.foundation, cx, (y - 0.035 + bedBottom) / 2, cz, { sharp: true, cast: false })
  const items = []
  const rough = 0.88 + r() * 0.16
  let z = z0
  let row = 0
  while (z < z1 - 0.05) {
    const tileD = Math.min(z1 - z, tile * (0.86 + r() * 0.24))
    let x = x0 - (row % 2 ? tile * 0.3 : 0) + (r() - .5) * tile * .18
    while (x < x1 - 0.04) {
      const tileW = tile * (0.78 + r() * 0.42)
      const a = Math.max(x0 + 0.02, x), b = Math.min(x1 - 0.02, x + tileW)
      if (b - a > 0.16) {
        const skip = r() < missing && b - a < tileW - .05
        if (!skip) {
          const jy = (r() - 0.42) * sink
          const tone = (r() - .5) * 0.16
          const cc = new THREE.Color(Math.max(0.7, 1 + tone), Math.max(0.7, 1 + tone + (r() - .5) * .04), Math.max(0.7, 1 + tone + (r() - .5) * .04))
          if (r() < .07) cc.multiplyScalar(.84)
          items.push({
            x: (a + b) / 2 + (r() - .5) * .015, y: y - thickness / 2 - Math.abs(jy) * .5, z: z + tileD / 2 + (r() - .5) * .012,
            rx: (r() - .5) * .012, ry: (r() - .5) * .035, rz: (r() - .5) * .012,
            s: [Math.max(.08, b - a - edge - r() * .02), thickness, Math.max(.08, tileD - edge - r() * .02)], c: cc,
          })
        }
      }
      x += tileW
    }
    z += tileD; row++
  }
  makeInstanced(g, FLOOR_UNIT, mat, items, name + '_tiles', { cast: false, receive: true })
  return g
}
const M_REF = {}

export function addWall(parent, spec, M) {
  const {
    name = 'wall', x1, z1, x2, z2, baseY, height, thickness = 0.4, mat = M.stone, openings = [],
    seed = 1, tall = height > 1.15, capMat = null, palette = null, capHeight = 0.12,
  } = spec
  const g = new THREE.Group(); g.name = name
  g.position.set(x1, baseY, z1)
  const dx = x2 - x1, dz = z2 - z1, length = Math.hypot(dx, dz)
  g.rotation.y = Math.atan2(-dz, dx)
  g.userData.wallRoot = true; g.userData.tallWall = tall; g.userData.baseHeight = height
  g.userData.wallBaseY = baseY; g.userData.wallLength = length; g.userData.thickness = thickness; g.userData.start = [x1, z1]
  parent.add(g)
  const r = rng(seed * 417 + 11)
  const items = [], caps = []
  const courseH = 0.44
  const rows = Math.ceil(height / courseH)
  for (let row = 0; row < rows; row++) {
    const y0 = row * courseH, y1 = Math.min(height, y0 + courseH), cy = (y0 + y1) / 2, hh = y1 - y0
    const gaps = []
    for (const op of openings) if (y1 > (op.bottom || 0) + 0.012 && y0 < op.top - 0.02) gaps.push([Math.max(0, op.x0), Math.min(length, op.x1)])
    gaps.sort((a, b) => a[0] - b[0])
    let cursor = 0
    const segs = []
    for (const [a, b] of gaps) { if (a > cursor + 0.01) segs.push([cursor, a]); cursor = Math.max(cursor, b) }
    if (cursor < length - 0.01) segs.push([cursor, length])
    // Every row crossing an opening edge gets a cut so doorway reveals read cleanly.
    for (const [sa, sb] of segs) {
      let u = sa
      while (u < sb - 0.02) {
        const nominal = 0.56 + r() * 0.42
        // Keep the remaining block at least .28 by shrinking if needed.
        let bw = nominal
        if (sb - (u + nominal) < 0.28) bw = sb - u
        bw = Math.min(bw, sb - u)
        if (bw > 0.2) {
          const inner = Math.max(0.02, bw - 0.035)
          const tone = 0.86 + r() * 0.23
          const hue = (r() - .5) * 0.08
          const c = palette ? new THREE.Color(palette[Math.floor(r() * palette.length)]) : new THREE.Color(tone + hue, tone, tone - hue * .5)
          items.push({
            x: u + bw / 2, y: cy, z: (r() - .5) * 0.045,
            rx: (r() - .5) * .025, ry: (r() - .5) * .035, rz: (r() - .5) * .014,
            s: [inner, Math.max(.08, hh - 0.035), thickness * (0.88 + r() * 0.16)], c,
          })
        }
        u += bw
      }
    }
  }
  makeInstanced(g, UNIT_BOX, mat, items, name + '_blocks')
  // Beveled capstones.
  let u = 0
  while (u < length - .04) {
    const bw = Math.min(length - u, .68 + r() * .34)
    const c = palette ? new THREE.Color(palette[Math.floor(r() * palette.length)]).multiplyScalar(.82) : new THREE.Color(.84, .85, .88)
    caps.push({ x: u + bw / 2, y: height + capHeight / 2, z: 0, ry: (r() - .5) * .02, s: [bw - .035, capHeight, thickness + .06], c })
    u += bw
  }
  makeInstanced(g, UNIT_BOX, capMat || mat, caps, name + '_capstones')
  // A dark base course anchors the wall visually to its terrace/plinth.
  const foot = addBox(g, length + .02, .12, thickness + .08, mat, length / 2, -0.045, 0, { sharp: false })
  foot.userData.keepSeparate = true
  return g
}

export function addArch(parent, {
  name = 'arch', x, y, z, rotY = 0, width = 1.8, spring = 1.3, thickness = 0.3,
  depth = 0.55, mat, keystoneMat, seed = 1, pillars = true, pillarWidth = null, cap = true,
}) {
  const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); g.rotation.y = rotY
  parent.add(g)
  const r = rng(seed * 193 + 7)
  const radius = width / 2
  const count = Math.max(7, Math.round(Math.PI * radius / 0.3))
  const blocks = []
  for (let i = 0; i < count; i++) {
    const a = (i + .5) / count * Math.PI
    const rr = radius + thickness / 2
    const arc = Math.PI * (radius + thickness / 2) / count
    const c = .88 + r() * .18
    blocks.push({
      x: Math.cos(a) * rr, y: spring + Math.sin(a) * rr, z: 0,
      rz: a - Math.PI / 2, rx: (r() - .5) * .02, ry: (r() - .5) * .025,
      s: [Math.max(.19, arc - .03), thickness * (0.96 + (i === Math.floor(count / 2) ? .28 : r() * .08)), depth * (0.94 + r() * .08)],
      c: new THREE.Color(c, c, c + .02),
    })
  }
  makeInstanced(g, UNIT_BOX, mat, blocks, name + '_voussoirs')
  if (keystoneMat) {
    const key = addBox(g, thickness * .86, thickness * 1.22, depth + .08, keystoneMat, 0, spring + radius + thickness * .5, 0, { cast: true })
    key.rotation.z = 0
  }
  if (pillars) {
    const pw = pillarWidth || thickness * 1.2
    for (const s of [-1, 1]) {
      const px = s * (width / 2 + pw / 2 - 0.015)
      addBox(g, pw, spring, depth * (0.94 + r() * .06), mat, px, spring / 2, 0)
      // plinth + capital + a second trim ring
      addBox(g, pw + .14, .20, depth + .10, mat, px, .1, 0)
      addBox(g, pw + .12, .15, depth + .09, mat, px, spring - .10, 0)
      if (cap) addBox(g, pw + .22, .11, depth + .15, mat, px, spring + .045, 0)
      // rusticated block seams on the pillars
      for (let k = 1; k < 3; k++) addBox(g, pw + .015, .028, depth + .015, mat, px, (spring / 3) * k, 0, { cast: false })
    }
  }
  return g
}

function addStairs(parent, { name, x, z, baseY, width, steps, rise, run, rotY = 0, mat, trimMat }) {
  const g = new THREE.Group(); g.name = name; g.position.set(x, baseY, z); g.rotation.y = rotY
  parent.add(g)
  for (let i = 0; i < steps; i++) {
    const h = rise * (i + 1)
    addBox(g, width, h, run, mat, 0, h / 2, run * (i + .5), { sharp: false })
    addBox(g, width + .12, .055, run + .035, trimMat || mat, 0, h + .012, run * (i + .5), { sharp: false })
  }
  for (const s of [-1, 1]) addBox(g, .16, .13, run * steps + .08, trimMat || mat, s * (width / 2 + .07), .065, run * steps / 2)
  return g
}

function buildOctagonFloors(root, M) {
  const g = new THREE.Group(); g.name = 'treasure_floor'; root.add(g)
  const { cx, cz, outerRadius, radius, y, ledgeY } = TREASURE
  const oct = (R, phase = Math.PI / 8) => Array.from({ length: 8 }, (_, i) => {
    const a = phase + i * Math.PI / 4
    return [cx + Math.cos(a) * R, cz + Math.sin(a) * R]
  })
  // Outer dais ring, top y=.47, bottom from base.
  const outer = prism(oct(outerRadius), ledgeY, ledgeY, M.stoneGold, .045, 'octagon_outer_tier'); g.add(outer)
  // Decorative dark step profile just outside.
  const skirt = prism(oct(outerRadius + .22), .24, .32, M.stoneDark, .04, 'octagon_skirt'); g.add(skirt)
  // Main floor, inner octagon.
  const inner = prism(oct(radius), y, .34, M.stonePurple, .035, 'octagon_inner_tier'); g.add(inner)
  // Radial gold/stone inlay spokes, flush on top.
  const lineMat = M.brass
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + Math.PI / 8
    const r0 = 1.55, r1 = radius * Math.cos(Math.PI / 8) - .12
    const m = addBox(g, r1 - r0, .018, .05, lineMat, cx + Math.cos(a) * (r0 + r1) / 2, y + .006, cz + Math.sin(a) * (r0 + r1) / 2, { rot: [0, -a, 0], cast: false })
    m.receiveShadow = true
  }
  // Concentric flush inlay rings: octagonal outlines as thin straight strips.
  for (const [rad, thick, mat] of [[radius * .78, .055, M.brass], [radius * .52, .045, M.brass], [radius * .77 + .12, .025, M.stoneDark]]) {
    for (let i = 0; i < 8; i++) {
      const a0 = i * Math.PI / 4, a1 = (i + 1) * Math.PI / 4
      const ax = cx + Math.cos(a0) * rad, az = cz + Math.sin(a0) * rad
      const bx = cx + Math.cos(a1) * rad, bz = cz + Math.sin(a1) * rad
      const len = Math.hypot(bx - ax, bz - az)
      const ang = Math.atan2(bz - az, bx - ax)
      addBox(g, len, .016, thick, mat, (ax + bx) / 2, y + .006, (az + bz) / 2, { rot: [0, -ang, 0], cast: false })
    }
  }
  // Outer ring buttress blocks at the corners.
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + Math.PI / 8
    const rr = outerRadius - .02
    addBox(g, .48, .34, .42, M.stoneGold, cx + Math.cos(a) * rr, .29, cz + Math.sin(a) * rr, { rot: [0, -a + Math.PI / 8, 0] })
  }
  // Subtle marbling tiles overlaying the inner floor (radial wedge seams via thin slabs).
  const r = rng(782)
  const rimTiles = []
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 2; k++) {
      const a0 = i * Math.PI / 4 + (k * 0.47 + .11) * Math.PI / 4
      const a1 = a0 + 0.35 * Math.PI / 4
      const r0 = 2.15 + r() * .15, r1 = 2.95 + r() * .22
      const x = cx + Math.cos((a0 + a1) / 2) * (r0 + r1) / 2
      const z = cz + Math.sin((a0 + a1) / 2) * (r0 + r1) / 2
      rimTiles.push({ x, y: y + .021, z, ry: -(a0 + a1) / 2, s: [(r1 - r0) * .96, .045, .34 + r() * .08], c: new THREE.Color(.88, .86, .94) })
    }
  }
  makeInstanced(g, FLOOR_UNIT, matForInst(M.stoneLight), rimTiles, 'hall_rim_tiles', { cast: false })
  // A glow-inlay disc under the portal, to be lit by interaction.
  return g
}
function matForInst(m) { return m }

function buildWalls(root, M) {
  const walls = new THREE.Group(); walls.name = 'cutaway_walls'; root.add(walls)
  const wallRoots = []
  const add = (s) => { const w = addWall(walls, s, M); wallRoots.push(w); return w }
  // ---- Camp ----
  add({ name: 'wall_camp_west', x1: -12.7, z1: 10.6, x2: -12.7, z2: 3.4, baseY: .15, height: 2.75, thickness: .48, mat: M.stoneWarm, seed: 11, openings: [{ x0: 2.5, x1: 4.3, top: 2.24 }] })
  add({ name: 'wall_camp_north', x1: -12.7, z1: 3.4, x2: -5.3, z2: 3.4, baseY: .15, height: 2.48, thickness: .46, mat: M.stoneWarm, seed: 12 })
  add({ name: 'wall_camp_east_low', x1: -5.3, z1: 3.4, x2: -5.3, z2: 10.6, baseY: .15, height: .52, thickness: .42, mat: M.stoneWarm, seed: 13, tall: false, openings: [{ x0: 2.32, x1: 3.98, top: .52 }] })
  add({ name: 'wall_camp_south_low', x1: -12.7, z1: 10.6, x2: -5.3, z2: 10.6, baseY: .15, height: .46, thickness: .4, mat: M.stoneWarm, seed: 14, tall: false })
  // ---- Armory ----
  add({ name: 'wall_armory_west', x1: -12.6, z1: -3.2, x2: -12.6, z2: -9.8, baseY: .28, height: 3.0, thickness: .48, mat: M.stoneWarm, seed: 21 })
  add({ name: 'wall_armory_north', x1: -12.6, z1: -9.8, x2: -6.2, z2: -9.8, baseY: .28, height: 3.0, thickness: .48, mat: M.stoneWarm, seed: 22 })
  add({ name: 'wall_armory_south_low', x1: -12.6, z1: -3.2, x2: -6.2, z2: -3.2, baseY: .28, height: .52, thickness: .4, mat: M.stoneWarm, seed: 23, tall: false })
  add({ name: 'wall_armory_east_low', x1: -6.2, z1: -3.2, x2: -6.2, z2: -9.8, baseY: .28, height: .52, thickness: .4, mat: M.stoneWarm, seed: 24, tall: false, openings: [{ x0: 2.0, x1: 3.8, top: .52 }] })
  // ---- Prison ----
  add({ name: 'wall_prison_west', x1: -3.5, z1: -4.25, x2: -3.5, z2: -10.2, baseY: .1, height: 2.85, thickness: .48, mat: M.stoneCold, seed: 31 })
  add({ name: 'wall_prison_north', x1: -3.5, z1: -10.2, x2: 3.15, z2: -10.2, baseY: .1, height: 2.85, thickness: .48, mat: M.stoneCold, seed: 32 })
  add({ name: 'wall_prison_east_low', x1: 3.15, z1: -10.2, x2: 3.15, z2: -4.25, baseY: .1, height: .55, thickness: .4, mat: M.stoneCold, seed: 33, tall: false })
  add({ name: 'wall_prison_south_low', x1: -3.5, z1: -4.25, x2: -0.82, z2: -4.25, baseY: .1, height: .48, thickness: .38, mat: M.stoneCold, seed: 34, tall: false })
  // Secret niche shell (the sliding slab closes the opening in the facade, built by interactions).
  add({ name: 'wall_niche_back', x1: 1.28, z1: -4.25, x2: 3.16, z2: -4.25, baseY: .1, height: 2.18, thickness: .36, mat: M.stoneCold, seed: 35 })
  add({ name: 'wall_niche_side_w', x1: 1.38, z1: -4.25, x2: 1.38, z2: -2.8, baseY: .1, height: 1.3, thickness: .24, mat: M.stoneCold, seed: 36, tall: true })
  add({ name: 'wall_niche_side_e', x1: 3.22, z1: -2.8, x2: 3.22, z2: -4.25, baseY: .1, height: 1.25, thickness: .24, mat: M.stoneCold, seed: 37, tall: true })
  // The facade wall with its pocket doorway. Opening measured in local meters from x=.8.
  add({ name: 'wall_secret_facade', x1: .8, z1: -2.8, x2: 3.33, z2: -2.8, baseY: .1, height: 2.3, thickness: .3, mat: M.stoneCold, seed: 38, tall: true, openings: [{ x0: .98, x1: 2.28, top: 2.1 }] })
  // cell partitions
  add({ name: 'wall_cell_partition_a', x1: -1.18, z1: -10.2, x2: -1.18, z2: -7.02, baseY: .1, height: 1.72, thickness: .26, mat: M.stoneCold, seed: 39, tall: true })
  add({ name: 'wall_cell_partition_b', x1: .92, z1: -10.2, x2: .92, z2: -7.02, baseY: .1, height: 1.72, thickness: .26, mat: M.stoneCold, seed: 40, tall: true })
  // ---- Corridor frame: a tall end wall visible through the arcade, with low side parapets for the cutaway.
  add({ name: 'wall_corridor_end', x1: -5.45, z1: .72, x2: -5.45, z2: -.95, baseY: .11, height: 2.55, thickness: .36, mat: M.stone, capMat: M.stoneGold, seed: 57 })
  add({ name: 'wall_corridor_west_low', x1: -5.45, z1: -.95, x2: -5.45, z2: -9.25, baseY: .11, height: .42, thickness: .30, mat: M.stoneDark, seed: 58, tall: false })
  add({ name: 'wall_corridor_east_low', x1: -4.15, z1: -.95, x2: -4.15, z2: -9.25, baseY: .11, height: .42, thickness: .30, mat: M.stoneDark, seed: 59, tall: false })
  add({ name: 'wall_corridor_turn', x1: -5.45, z1: -.95, x2: -4.15, z2: -.95, baseY: .11, height: 2.52, thickness: .36, mat: M.stone, capMat: M.stoneGold, seed: 60, openings: [{ x0: .17, x1: 1.13, top: 2.02 }] })
  // ---- Library ----
  add({ name: 'wall_library_west', x1: -3.35, z1: 9.4, x2: -3.35, z2: 1.35, baseY: .36, height: 3.05, thickness: .46, mat: M.stonePurple, seed: 51 })
  add({ name: 'wall_library_north', x1: -3.35, z1: 1.35, x2: 2.85, z2: 1.35, baseY: .36, height: 2.78, thickness: .46, mat: M.stonePurple, seed: 52, openings: [{ x0: 2.5, x1: 4.2, top: 2.16 }] })
  add({ name: 'wall_library_east_low', x1: 2.85, z1: 1.35, x2: 2.85, z2: 9.4, baseY: .36, height: .52, thickness: .38, mat: M.stonePurple, seed: 53, tall: false, openings: [{ x0: 3.8, x1: 6.6, top: .52 }] })
  add({ name: 'wall_library_south_low', x1: -3.35, z1: 9.4, x2: 2.85, z2: 9.4, baseY: .36, height: .43, thickness: .36, mat: M.stonePurple, seed: 54, tall: false })
  return { walls, wallRoots }
}

function buildArches(root, M) {
  const g = new THREE.Group(); g.name = 'arches_and_stairs'; root.add(g)
  addArch(g, { name: 'arch_camp_entrance', x: -12.7, y: .15, z: 7.2, rotY: 90 * DEG, width: 1.8, spring: 1.24, thickness: .34, depth: .7, mat: M.stoneWarm, keystoneMat: M.stoneLight, seed: 1 })
  addArch(g, { name: 'arch_armory_entry', x: -6.2, y: .28, z: -6.1, rotY: 90 * DEG, width: 1.78, spring: 1.42, thickness: .32, depth: .66, mat: M.stoneWarm, keystoneMat: M.brass, seed: 2 })
  addArch(g, { name: 'arch_prison_entry', x: 0, y: .1, z: -4.25, rotY: 0, width: 1.64, spring: 1.44, thickness: .3, depth: .55, mat: M.stoneCold, keystoneMat: M.iron, seed: 3 })
  addArch(g, { name: 'arch_library_north', x: 0, y: .36, z: 1.35, rotY: 0, width: 1.7, spring: 1.4, thickness: .32, depth: .64, mat: M.stonePurple, keystoneMat: M.brass, seed: 4 })
  addArch(g, { name: 'arch_camp_link', x: -3.35, y: .25, z: 6.55, rotY: 90 * DEG, width: 1.52, spring: 1.18, thickness: .27, depth: .56, mat: M.stoneWarm, keystoneMat: M.stoneLight, seed: 5 })
  addArch(g, { name: 'arch_bridge_gate', x: 2.85, y: .32, z: 6.55, rotY: 90 * DEG, width: 2.25, spring: 1.42, thickness: .32, depth: .58, mat: M.stonePurple, keystoneMat: M.brass, seed: 6 })
  addArch(g, { name: 'arch_corridor_turn', x: -4.8, y: .11, z: -.95, rotY: 0, width: .94, spring: 1.3, thickness: .23, depth: .52, mat: M.stoneWarm, keystoneMat: M.brass, seed: 7, pillarWidth: .21 })
  // Decorative wall arch emblems over shelves (non-load bearing).
  // Steps.
  addStairs(g, { name: 'steps_library_north', x: 0, z: .72, baseY: .1, width: 1.55, steps: 3, rise: .0866, run: .21, rotY: 0, mat: M.stonePurple, trimMat: M.stoneLight })
  addStairs(g, { name: 'steps_camp_to_library', x: -4.05, z: 6.55, baseY: .25, width: 1.46, steps: 2, rise: .055, run: .34, rotY: 90 * DEG, mat: M.stoneWarm, trimMat: M.stoneLight })
  // Camp entrance outside stair to the void edge.
  for (let i = 0; i < 2; i++) addBox(g, .42, .11, 2.1 - i * .15, M.stoneWarm, -13.15 - i * .37, .11 - i * .055, 7.2, { sharp: false })
  // Armory threshold stones.
  addBox(g, .46, .2, 2.05, M.stoneWarm, -5.68, .115, -6.1)
  addBox(g, .36, .27, 1.9, M.stoneWarm, -5.36, .135, -6.1)
  addBox(g, .55, .14, 1.52, M.stoneWarm, -5.12, .28, 6.55)
  // Bridge sill on the quay, hinge bracket base.
  addBox(g, .32, .46, 2.45, M.stoneWarm, 3.34, .28, 6.56)
  // Secret facade's small iron ring/bracket details will live with the mechanism.
  return g
}

export function buildArchitecture(root, M) {
  Object.keys(M_REF).forEach(k => delete M_REF[k]); Object.assign(M_REF, M)
  const foundation = buildFoundation(root, M)
  const floors = new THREE.Group(); floors.name = 'zone_floors'; root.add(floors)
  // Room tile floors.
  addTileFloor(floors, { name: 'floor_camp', x0: ZONES.camp.x0, x1: ZONES.camp.x1, z0: ZONES.camp.z0, z1: ZONES.camp.z1, y: ZONES.camp.y, mat: M.stoneWarm, tile: 1.02, seed: 101, missing: .022, sink: .035 })
  addTileFloor(floors, { name: 'floor_armory', x0: ZONES.armory.x0, x1: ZONES.armory.x1, z0: ZONES.armory.z0, z1: ZONES.armory.z1, y: ZONES.armory.y, mat: M.stoneDark, tile: .96, seed: 102, missing: .03, sink: .02 })
  addTileFloor(floors, { name: 'floor_prison', x0: ZONES.prison.x0, x1: ZONES.prison.x1, z0: ZONES.prison.z0, z1: ZONES.prison.z1, y: ZONES.prison.y, mat: M.stoneCold, tile: .82, seed: 103, missing: .07, sink: .045 })
  addTileFloor(floors, { name: 'floor_library', x0: ZONES.library.x0, x1: ZONES.library.x1, z0: ZONES.library.z0, z1: ZONES.library.z1, y: ZONES.library.y, mat: M.stoneDark, tile: .94, seed: 104, missing: .018, sink: .025 })
  // Circulation zones.
  const circ = [
    ['armoryCorridor', 201, M.stone, .8, .28], ['armoryEntry', 202, M.stoneWarm, .64, .15],
    ['central', 203, M.stone, .82, .25], ['prisonEntry', 204, M.stoneCold, .74, .30],
    ['antechamber', 205, M.stoneCold, .8, .24], ['campLink', 206, M.stoneWarm, .76, .2],
    ['quayLanding', 207, M.stoneWarm, .62, .2],
  ]
  for (const [id, seed, mat, tile, missing] of circ) {
    const c = CIRCULATION[id]
    addTileFloor(floors, { name: 'floor_' + id, x0: c.x0, x1: c.x1, z0: c.z0, z1: c.z1, y: c.y, mat, tile, seed, missing, sink: .025 })
  }
  const treasureFloor = buildOctagonFloors(floors, M)
  const { walls, wallRoots } = buildWalls(root, M)
  const arches = buildArches(root, M)
  // Inner octagon gateway threshold steps and rails.
  const gate = TREASURE.gate
  for (let i = 0; i < 2; i++) {
    const zLocal = -.18 - i * .24
    const step = addBox(root, 2.05 - i * .06, .085, .26, M.stoneGold, gate.x + Math.sin(gate.rotY) * zLocal, TREASURE.ledgeY + .065 + i * .072, gate.z + Math.cos(gate.rotY) * zLocal, { rot: [0, gate.rotY, 0] })
    step.receiveShadow = true
  }
  return { foundation, floors, walls, wallRoots, arches, treasureFloor }
}
