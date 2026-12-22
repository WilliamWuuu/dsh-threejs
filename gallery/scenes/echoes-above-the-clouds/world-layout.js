import * as T from 'three'
import { TAU, PI, clamp, lerp, smoothstep, fbm2, fbm2 as fbm, mulberry32 } from './procedural.js'

export function makeOutline(seed, amp = 1) {
  return theta => (
    1
    + amp * 0.070 * Math.sin(3 * theta + seed * 1.17)
    + amp * 0.044 * Math.sin(5 * theta - seed * 0.73 + 0.6)
    + amp * 0.028 * Math.cos(2 * theta + seed * 0.31)
    + amp * 0.018 * Math.sin(8 * theta + seed * 1.9)
  )
}

export const mainOutline = makeOutline(1.7, 1.05)

export function mainRN(x, z) {
  const rx = 26.8, rz = 17.8
  const phi = Math.atan2(z / rz, x / rx)
  return Math.hypot(x / rx, z / rz) / mainOutline(phi)
}
export function inMain(x, z, margin = 0) {
  return mainRN(x, z) <= 1 - margin
}

// ---------------------------------------------------------------------------
// Stream centreline: spring east of the temple -> two cascades -> cliff lip
// ---------------------------------------------------------------------------
export const RIVER_CTRL = [
  [8.65, 7.83, 1.85], [10.9, 7.37, 3.45], [13.05, 6.86, 5.62], [15.45, 6.28, 7.05],
  [17.65, 5.66, 6.78], [19.5, 4.52, 7.25], [21.7, 3.7, 7.95], [24.0, 3.08, 8.32],
  [26.25, 2.68, 8.56], [27.85, 2.5, 8.82],
]
export const riverCurve = new T.CatmullRomCurve3(
  RIVER_CTRL.map(p => new T.Vector3(...p)), false, 'centripetal', 0.35
)
export const riverCurve2D = new T.CatmullRomCurve3(
  RIVER_CTRL.map(p => new T.Vector3(p[0], 0, p[2])), false, 'centripetal', 0.35
)
export const riverSamples = (() => {
  const n = 104
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const p = riverCurve.getPoint(t)
    const p2 = riverCurve2D.getPoint(t)
    const tan = riverCurve2D.getTangent(t).normalize()
    return { x: p.x, y: p.y, z: p.z, t, px: p2.x, pz: p2.z, tx: tan.x, tz: tan.z }
  })
})()

export function riverWidthAt(t) {
  return 0.95 + 0.28 * Math.sin(t * 15.5 + 0.6) + 0.78 * smoothstep(0.78, 0.95, t)
}

export function nearestRiver(x, z) {
  let best = null, bestD = Infinity
  for (let i = 0; i <= riverSamples.length - 2; i++) {
    const a = riverSamples[i], b = riverSamples[i + 1]
    const vx = b.x - a.x, vz = b.z - a.z
    const l2 = vx * vx + vz * vz || 1e-6
    let t = ((x - a.x) * vx + (z - a.z) * vz) / l2
    t = clamp(t, 0, 1)
    const px = a.x + vx * t, pz = a.z + vz * t
    const dx = x - px, dz = z - pz
    const d = dx * dx + dz * dz
    if (d < bestD) {
      bestD = d
      const tt = lerp(a.t, b.t, t)
      let cross = (b.x - a.x) * dz - (b.z - a.z) * dx
      best = { dist: Math.sqrt(d), x: px, z: pz, y: lerp(a.y, b.y, t), t: tt, side: cross >= 0 ? 1 : -1, tangentX: b.tx, tangentZ: b.tz }
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Main island top surface
// ---------------------------------------------------------------------------
export function mainHeightAt(x, z) {
  const hill = 4.22 + (fbm(x * 0.095 + 1.4, z * 0.095 - 2.2, 21, 4) - 0.5) * 1.75
  const soft = 0.35 * Math.sin(x * 0.26 + z * 0.11) + 0.22 * Math.cos(z * 0.34 - x * 0.13)
  const treeMound = 0.88 * Math.exp(-(((x + 13.7) / 6.3) ** 2 + ((z - 2.6) / 5.5) ** 2))
  const backRidge = 0.95 * Math.exp(-(((z + 12.6) / 4.3) ** 2)) * (0.55 + 0.45 * Math.cos(x * 0.12))
  let h = hill + soft + treeMound + backRidge
  const q = Math.hypot(x / 14.3, (z + 4.25) / 11.1)
  const plateauW = 1 - smoothstep(0.72, 1.14, q)
  const plateau = 8.18 + 0.12 * (fbm(x * 0.32, z * 0.32, 33, 2) - 0.5)
  h = lerp(h, plateau, plateauW)
  const rn = mainRN(x, z)
  const edgeW = smoothstep(0.78, 1.015, rn)
  h -= 1.25 * Math.pow(edgeW, 1.45)
  h += 0.2 * (fbm(x * 0.42 + 10, z * 0.42, 44, 2) - 0.5) * smoothstep(0.5, 0.95, rn)

  const r = nearestRiver(x, z)
  if (r.dist < 3.05) {
    const w = riverWidthAt(r.t)
    const bank = r.y + 0.16 + Math.max(0, r.dist - w) * 0.19
    const outer = 1 - smoothstep(w + 0.5, w + 2.15, r.dist)
    h = lerp(h, Math.min(h, bank), outer * 0.78)
    const channel = 1 - smoothstep(w * 0.35, w * 1.15, r.dist)
    const bed = r.y - 0.34 - 0.34 * channel
    h = lerp(h, bed, channel)
  }
  return h
}

export function mainSlopeAt(x, z) {
  const e = 0.42
  const dx = (mainHeightAt(x + e, z) - mainHeightAt(x - e, z)) / (2 * e)
  const dz = (mainHeightAt(x, z + e) - mainHeightAt(x, z - e)) / (2 * e)
  return Math.hypot(dx, dz)
}

export function onTempleFootprint(x, z) {
  return x > -10.2 && x < 10.2 && z > -12.2 && z < 5.25
}

// ---------------------------------------------------------------------------
// Sub-islands
// ---------------------------------------------------------------------------
export const OBS = {
  name: 'observatory_island', pos: [-35.5, 5.7, -17.5], rx: 8.3, rz: 7.2, depth: 10.8,
  seed: 11, outline: makeOutline(4.3, 1.0), twistX: 2.2, twistZ: -1.1,
}
export const ARCH = {
  name: 'arch_island', pos: [36.0, 3.7, -13.2], rx: 8.5, rz: 6.9, depth: 11.8,
  seed: 29, outline: makeOutline(2.25, 1.05), twistX: -1.8, twistZ: 1.8,
}
export const GARDEN = {
  name: 'garden_island', pos: [-20.0, 2.4, 28.0], rx: 7.7, rz: 6.6, depth: 9.6,
  seed: 43, outline: makeOutline(3.7, 1.0), twistX: -2.0, twistZ: -1.4,
}

function subBase(x, z, cfg, kind) {
  const phi = Math.atan2(z / cfg.rz, x / cfg.rx)
  const rn = Math.hypot(x / cfg.rx, z / cfg.rz) / cfg.outline(phi)
  let h = 1.34 + 0.5 * (fbm(x * 0.18 + cfg.seed, z * 0.18 - 1.3, cfg.seed + 50, 3) - 0.5)
  if (kind === 'obs') h += 0.32 * Math.exp(-(((x + 2.1) ** 2 + (z + 0.6) ** 2) / 8))
  if (kind === 'arch') h += 0.28 * Math.exp(-((x * x + (z - 0.2) ** 2) / 13))
  if (kind === 'garden') h += 0.28 * Math.exp(-((x * x + z * z) / 15)) - 0.14 * Math.sin(rn * 14)
  h -= 0.72 * Math.pow(smoothstep(0.7, 1.0, rn), 1.3)
  return h
}
export function obsHeightAt(x, z) { return subBase(x, z, OBS, 'obs') }
export function archHeightAt(x, z) { return subBase(x, z, ARCH, 'arch') }
export function gardenHeightAt(x, z) { return subBase(x, z, GARDEN, 'garden') }

export function insideSub(x, z, cfg, margin = 0) {
  const phi = Math.atan2(z / cfg.rz, x / cfg.rx)
  return Math.hypot(x / cfg.rx, z / cfg.rz) / cfg.outline(phi) <= 1 - margin
}

const heightFns = { [OBS.name]: obsHeightAt, [ARCH.name]: archHeightAt, [GARDEN.name]: gardenHeightAt }
export function allIslands() {
  return [OBS, ARCH, GARDEN]
}

// Combined top-surface height (world space) used for placement and vegetation.
export function worldTopHeight(x, z) {
  if (inMain(x, z, 0.004)) return mainHeightAt(x, z)
  for (const cfg of allIslands()) {
    const lx = x - cfg.pos[0], lz = z - cfg.pos[2]
    if (insideSub(lx, lz, cfg, 0.004)) return cfg.pos[1] + heightFns[cfg.name](lx, lz)
  }
  return NaN
}

// ---------------------------------------------------------------------------
// Key landmark anchors (computed once, world space)
// ---------------------------------------------------------------------------
export const TREE_ANCHOR = { x: -13.7, z: 2.6, y: mainHeightAt(-13.7, 2.6) }

export const TEMPLE = {
  cx: 0, cz: -4.95,
  top1: 9.05, top2: 9.85, top3: 10.65,
  crystal: new T.Vector3(0, 14.82, -5.7),
  circle: new T.Vector3(0, 10.72, -5.7),
  portalZ: -1.95,
  spring: new T.Vector3(8.65, 7.92, 1.85),
}

export const WATERFALL = {
  lip: new T.Vector3(26.35, 2.66, 8.56),
  points: [
    [26.15, 2.78, 8.56], [26.8, 2.66, 8.66], [27.55, 2.05, 8.8], [28.35, 0.55, 9.0],
    [29.15, -1.8, 9.25], [29.85, -4.6, 9.5], [30.35, -7.6, 9.75], [30.7, -10.9, 10.0],
    [30.95, -14.4, 10.25], [31.18, -18.1, 10.5], [31.38, -22.1, 10.72],
  ],
}
