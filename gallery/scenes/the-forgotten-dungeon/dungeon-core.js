// Shared materials, procedural textures and tiny modeling helpers for The Forgotten Dungeon.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const TAU = Math.PI * 2
export const DEG = Math.PI / 180

export function rng(seed = 1) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (t) => t * t * (3 - 2 * t)
export const easeInOutCubic = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
export const easeOutBack = (t) => {
  const c1 = 1.70158, c3 = c1 + 1
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}
export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt))
}

let _seed = 12345
export function random01() {
  _seed = (Math.imul(_seed, 1664525) + 1013904223) >>> 0
  return _seed / 4294967296
}

export function makeCanvasTexture(width, height, draw, { srgb = true, repeat = null, clamp: clampEdge = false } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  draw(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(repeat[0], repeat[1])
  } else if (clampEdge) {
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  } else {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  }
  tex.needsUpdate = true
  return tex
}

function hash2(ix, iy, seed) {
  const h = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123
  return h - Math.floor(h)
}
function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed)
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}
function fbm(x, y, seed, oct = 4) {
  let v = 0, amp = 0.55, f = 1
  for (let i = 0; i < oct; i++) { v += vnoise(x * f, y * f, seed + i * 13.1) * amp; f *= 2.03; amp *= 0.5 }
  return v
}

export function makeRockTextures(seed = 7) {
  const size = 256
  const albedo = document.createElement('canvas'); albedo.width = albedo.height = size
  const bump = document.createElement('canvas'); bump.width = bump.height = size
  const ac = albedo.getContext('2d'), bc = bump.getContext('2d')
  const ai = ac.createImageData(size, size), bi = bc.createImageData(size, size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size
    const n = fbm(u * 5.5, v * 5.5, seed, 4)
    const n2 = fbm(u * 22, v * 22, seed + 4, 3)
    const crack = Math.pow(1 - Math.abs(vnoise(u * 8 + 3, v * 3, seed + 9) - 0.5) * 2, 16)
    const pit = Math.max(0, n2 - 0.68) * 3
    const val = clamp(0.84 + (n - 0.5) * 0.42 + (n2 - 0.5) * 0.18 - pit * 0.22 - crack * 0.12)
    const i = (y * size + x) * 4
    const g = Math.round(val * 210)
    ai.data[i] = g; ai.data[i + 1] = g; ai.data[i + 2] = Math.min(255, g + 4); ai.data[i + 3] = 255
    const b = Math.round(clamp(0.5 + (n - 0.5) * 0.7 + (n2 - 0.5) * 0.5 - pit * 0.5 - crack * 0.35) * 255)
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = b; bi.data[i + 3] = 255
  }
  ac.putImageData(ai, 0, 0); bc.putImageData(bi, 0, 0)
  const makeTex = (canvas, srgb) => {
    const t = new THREE.CanvasTexture(canvas)
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 8
    t.needsUpdate = true
    return t
  }
  return { map: makeTex(albedo, true), bump: makeTex(bump, false) }
}

export function makeWoodTexture(base = '#8b5c35', seed = 3) {
  const w = 256, h = 128
  return makeCanvasTexture(w, h, (g) => {
    const col = new THREE.Color(base)
    g.fillStyle = base; g.fillRect(0, 0, w, h)
    for (let i = 0; i < 70; i++) {
      const y0 = (i / 70) * h + Math.sin(i * 2.7 + seed) * 3
      const light = 0.08 + 0.18 * hash2(i, seed, 4)
      g.strokeStyle = hash2(i, seed, 9) > 0.5
        ? `rgba(255,225,180,${light})`
        : `rgba(25,12,6,${light + 0.05})`
      g.lineWidth = 0.6 + hash2(i, seed, 13) * 2
      g.beginPath()
      for (let x = -8; x <= w + 8; x += 8) {
        const y = y0 + Math.sin(x * 0.035 + i * 0.64 + seed) * 3.5 + Math.sin(x * 0.11 + i) * 1.2
        if (x === -8) g.moveTo(x, y); else g.lineTo(x, y)
      }
      g.stroke()
    }
    for (let k = 0; k < 3; k++) {
      const kx = 30 + hash2(k, seed, 21) * (w - 60), ky = 20 + hash2(k, seed, 24) * (h - 40)
      for (let r = 12; r > 1; r -= 2.5) {
        g.strokeStyle = `rgba(35,18,8,${0.12 + 0.04 * r})`
        g.lineWidth = 1.4
        g.beginPath(); g.ellipse(kx, ky, r * 1.6, r, 0.2, 0, TAU); g.stroke()
      }
      g.fillStyle = 'rgba(35,18,8,.28)'; g.beginPath(); g.ellipse(kx, ky, 4, 2.4, 0.2, 0, TAU); g.fill()
    }
    const gr = g.createLinearGradient(0, 0, w, 0)
    gr.addColorStop(0, 'rgba(0,0,0,.14)'); gr.addColorStop(0.4, 'rgba(255,255,255,.04)'); gr.addColorStop(1, 'rgba(0,0,0,.12)')
    g.fillStyle = gr; g.fillRect(0, 0, w, h)
  }, { repeat: [1, 1] })
}

function glyphPath(g, idx, cx, cy, s) {
  const r = rng(900 + idx * 73)
  g.save(); g.translate(cx, cy); g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = s * 0.085
  g.beginPath()
  const style = idx % 6
  if (style === 0) {
    g.moveTo(0, -s * .44); g.lineTo(0, s * .44)
    g.moveTo(0, -s * .3); g.lineTo(-s * .27, -s * .05); g.lineTo(0, s * .08)
    g.moveTo(0, s * .05); g.lineTo(s * .28, s * .28)
  } else if (style === 1) {
    g.moveTo(-s * .24, -s * .4); g.lineTo(0, -s * .05); g.lineTo(s * .24, -s * .4)
    g.moveTo(-s * .20, s * .3); g.lineTo(s * .2, s * .3)
    g.moveTo(0, -s * .05); g.lineTo(0, s * .42)
  } else if (style === 2) {
    g.moveTo(-s * .3, s * .35); g.lineTo(0, -s * .4); g.lineTo(s * .3, s * .35)
    g.moveTo(-s * .20, s * .12); g.lineTo(s * .2, s * .12)
    g.moveTo(-s * .12, -s * .12); g.lineTo(s * .12, -s * .12)
  } else if (style === 3) {
    g.arc(0, 0, s * .25, -Math.PI * .78, Math.PI * .8)
    g.moveTo(0, -s * .42); g.lineTo(0, s * .42)
    g.moveTo(-s * .3, 0); g.lineTo(s * .3, 0)
  } else if (style === 4) {
    g.moveTo(-s * .28, -s * .38); g.lineTo(-s * .28, s * .38); g.lineTo(s * .24, s * .1)
    g.moveTo(-s * .28, -s * .05); g.lineTo(s * .3, -s * .34)
    g.moveTo(s * .22, -s * .05); g.lineTo(s * .22, s * .4)
  } else {
    g.moveTo(0, -s * .43); g.lineTo(s * .26, 0); g.lineTo(0, s * .43); g.lineTo(-s * .26, 0); g.closePath()
    g.moveTo(0, -s * .2); g.lineTo(0, s * .2)
    g.moveTo(-s * .23, -s * .22); g.lineTo(s * .23, s * .22)
  }
  g.stroke()
  const count = 1 + Math.floor(r() * 2.4)
  for (let i = 0; i < count; i++) { g.beginPath(); g.arc((r() - .5) * s * .55, (r() - .5) * s * .55, s * .035, 0, TAU); g.fill() }
  g.restore()
}

export function makeRuneTexture(index = 0, variant = 0) {
  return makeCanvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h)
    g.strokeStyle = 'rgba(255,255,255,1)'; g.fillStyle = 'rgba(255,255,255,1)'
    glyphPath(g, index + variant * 31, 64, 64, 78)
    if (variant % 2 === 0) {
      g.globalAlpha = 0.55; g.lineWidth = 2.5; g.beginPath(); g.arc(64, 64, 53, 0, TAU); g.stroke()
      g.globalAlpha = 1
    }
  }, { clamp: true })
}

export function makeMagicCircleTexture({ seed = 4, violet = true } = {}) {
  return makeCanvasTexture(1024, 1024, (g, w, h) => {
    g.clearRect(0, 0, w, h)
    const cx = w / 2, cy = h / 2
    const rgb = violet ? '190,155,255' : '255,205,120'
    const r = rng(seed)
    g.strokeStyle = `rgba(${rgb},1)`; g.fillStyle = `rgba(${rgb},1)`
    g.shadowColor = `rgba(${rgb},.9)`; g.shadowBlur = 16
    const rings = [0.465, 0.43, 0.345, 0.235, 0.12]
    rings.forEach((rad, i) => { g.lineWidth = i < 2 ? 5 : 3; g.beginPath(); g.arc(cx, cy, rad * w, 0, TAU); g.stroke() })
    for (const rad of [0.437, 0.36]) {
      g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, rad * w, 0, TAU); g.stroke()
      for (let i = 0; i < 48; i++) {
        const a = i / 48 * TAU
        g.beginPath(); g.moveTo(cx + Math.cos(a) * rad * w * .965, cy + Math.sin(a) * rad * w * .965); g.lineTo(cx + Math.cos(a) * rad * w, cy + Math.sin(a) * rad * w); g.stroke()
      }
    }
    // eight-point star and interlocking triangles
    g.lineWidth = 4
    for (let k = 0; k < 2; k++) {
      g.beginPath()
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + k * Math.PI / 3 + i * TAU / 3; const x = cx + Math.cos(a) * .345 * w, y = cy + Math.sin(a) * .345 * w; if (!i) g.moveTo(x, y); else g.lineTo(x, y) }
      g.closePath(); g.stroke()
    }
    g.save(); g.translate(cx, cy)
    for (let i = 0; i < 20; i++) { g.save(); g.rotate(i / 20 * TAU); glyphPath(g, 200 + i, 0, -.397 * w, 56); g.restore() }
    for (let i = 0; i < 8; i++) {
      g.save(); g.rotate(i / 8 * TAU + Math.PI / 8)
      g.beginPath(); g.arc(0, -.278 * w, 18, 0, TAU); g.stroke()
      g.beginPath(); g.moveTo(0, -.32 * w); g.lineTo(0, -.24 * w); g.stroke()
      g.restore()
    }
    g.restore()
    for (let i = 0; i < 36; i++) { const a = r() * TAU, d = (0.05 + r() * .38) * w; g.globalAlpha = .3 + r() * .5; g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.2 + r() * 2.2, 0, TAU); g.fill() }
    g.globalAlpha = 1; g.shadowBlur = 0
  }, { clamp: true })
}

export function makeParchmentTexture(lines = 7, { title = true, seed = 1, magic = false } = {}) {
  return makeCanvasTexture(512, 640, (g, w, h) => {
    const r = rng(seed * 77 + 5)
    const grad = g.createRadialGradient(w * .5, h * .45, 40, w * .5, h * .5, w * .75)
    grad.addColorStop(0, magic ? '#cbb5e8' : '#f0dfba'); grad.addColorStop(.7, magic ? '#a58cc7' : '#dcc598'); grad.addColorStop(1, magic ? '#725a91' : '#b79565')
    g.fillStyle = grad; g.fillRect(0, 0, w, h)
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(74,46,20,${.015 + r() * .045})`; g.beginPath(); g.arc(r() * w, r() * h, 4 + r() * 28, 0, TAU); g.fill() }
    g.strokeStyle = magic ? '#34215e' : '#5b3c24'; g.fillStyle = magic ? '#2f1e59' : '#4b3120'
    if (title) { g.font = 'bold 36px Georgia'; g.textAlign = 'center'; g.fillText(magic ? 'ARCANA · CLAVIS' : 'THE SLEEPING DEPTHS', w / 2, 68) }
    g.lineWidth = 3; g.strokeRect(28, 28, w - 56, h - 56)
    const start = title ? 112 : 70
    const rows = lines
    for (let i = 0; i < rows; i++) {
      const y = start + i * ((h - start - 58) / rows)
      if (magic && i === rows - 1) {
        g.save(); g.translate(w / 2, y + 26); g.strokeStyle = '#4f2c9f'; g.lineWidth = 4
        g.beginPath(); g.arc(0, 0, 38, 0, TAU); g.stroke()
        for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * TAU / 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 36, Math.sin(a) * 36); g.stroke() }
        g.restore(); continue
      }
      g.globalAlpha = .82
      let x = 68
      const end = w - 70 - r() * 70
      while (x < end) {
        const len = 8 + r() * 26
        if (r() > .13) { g.fillRect(x, y + Math.sin(i + x * .07) * 1.5, len, 4.2) }
        x += len + 6 + r() * 6
      }
      if (i % 4 === 0) { g.beginPath(); g.arc(48, y + 4, 6, 0, TAU); g.fill() }
      g.globalAlpha = 1
    }
  }, { clamp: true })
}

export function makeBannerTexture(kind = 'flame') {
  return makeCanvasTexture(256, 512, (g, w, h) => {
    const r = rng(kind === 'flame' ? 34 : 88)
    const grd = g.createLinearGradient(0, 0, w, h)
    if (kind === 'flame') { grd.addColorStop(0, '#7b2b2a'); grd.addColorStop(.55, '#4c1720'); grd.addColorStop(1, '#260d19') }
    else if (kind === 'violet') { grd.addColorStop(0, '#452e84'); grd.addColorStop(.55, '#2b1c5d'); grd.addColorStop(1, '#160f37') }
    else { grd.addColorStop(0, '#315066'); grd.addColorStop(.55, '#1c2e45'); grd.addColorStop(1, '#0c1728') }
    g.fillStyle = grd; g.fillRect(0, 0, w, h)
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,235,200,${.015 + r() * .03})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 6 + r() * 40) }
    g.strokeStyle = '#d6ad64'; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28)
    g.strokeStyle = 'rgba(220,178,96,.65)'; g.lineWidth = 2; g.strokeRect(26, 26, w - 52, h - 52)
    g.save(); g.translate(w / 2, h * .48)
    g.strokeStyle = '#e0b86d'; g.fillStyle = '#e0b86d'; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round'
    if (kind === 'flame') {
      g.beginPath(); g.moveTo(0, -92); g.bezierCurveTo(60, -34, 58, 22, 0, 78); g.bezierCurveTo(-55, 26, -40, -22, -14, -44); g.bezierCurveTo(-14, -4, 12, 2, 0, -92); g.stroke()
      g.beginPath(); g.moveTo(-92, -6); g.lineTo(0, -40); g.lineTo(92, -6); g.moveTo(-58, 22); g.lineTo(0, 94); g.lineTo(58, 22); g.stroke()
    } else if (kind === 'violet') {
      g.beginPath(); g.arc(0, -8, 86, 0, TAU); g.stroke()
      g.beginPath(); g.moveTo(0, -86); g.lineTo(74, 34); g.lineTo(-74, 34); g.closePath(); g.stroke()
      g.beginPath(); g.ellipse(0, 4, 28, 46, 0, 0, TAU); g.stroke()
      g.beginPath(); g.arc(0, -8, 10, 0, TAU); g.fill()
    } else {
      g.beginPath(); g.moveTo(0, -94); g.lineTo(72, -22); g.lineTo(42, 72); g.lineTo(0, 96); g.lineTo(-42, 72); g.lineTo(-72, -22); g.closePath(); g.stroke()
      g.beginPath(); g.moveTo(-42, -42); g.lineTo(0, 18); g.lineTo(42, -42); g.moveTo(0, 18); g.lineTo(0, 72); g.stroke()
    }
    g.restore()
    // swallowtail cut at the bottom drawn as dark border triangles
    g.fillStyle = 'rgba(8,6,15,.95)'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h - 54); g.lineTo(52, h); g.closePath(); g.fill()
    g.beginPath(); g.moveTo(w, h); g.lineTo(w, h - 54); g.lineTo(w - 52, h); g.closePath(); g.fill()
    g.fillStyle = '#d3aa62'; for (const y of [40, h - 62]) { g.beginPath(); g.arc(29, y, 7, 0, TAU); g.fill(); g.beginPath(); g.arc(w - 29, y, 7, 0, TAU); g.fill() }
  }, { clamp: true })
}

export function makeRugTexture() {
  return makeCanvasTexture(512, 768, (g, w, h) => {
    g.fillStyle = '#2d244d'; g.fillRect(0, 0, w, h)
    g.strokeStyle = '#c0964b'; g.lineWidth = 18; g.strokeRect(20, 20, w - 40, h - 40)
    g.strokeStyle = '#79404f'; g.lineWidth = 22; g.strokeRect(46, 46, w - 92, h - 92)
    g.strokeStyle = 'rgba(230,196,124,.8)'; g.lineWidth = 5; g.strokeRect(72, 72, w - 144, h - 144)
    g.save(); g.translate(w / 2, h / 2)
    for (let k = 0; k < 4; k++) { g.save(); g.rotate(k * Math.PI / 4); g.strokeStyle = 'rgba(207,167,93,.65)'; g.lineWidth = 5; g.beginPath(); g.ellipse(0, 0, 72, 190, 0, 0, TAU); g.stroke(); g.restore() }
    g.rotate(Math.PI / 4); g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; if (!i) g.moveTo(Math.cos(a) * 160, Math.sin(a) * 160); else g.lineTo(Math.cos(a) * 160, Math.sin(a) * 160) } g.closePath(); g.strokeStyle = 'rgba(207,167,93,.55)'; g.stroke()
    g.restore()
    for (let i = 0; i < 14; i++) { g.fillStyle = '#d9b56e'; g.beginPath(); g.arc(30, 95 + i * 42, 4, 0, TAU); g.fill(); g.beginPath(); g.arc(w - 30, 95 + i * 42, 4, 0, TAU); g.fill() }
  }, { clamp: true })
}

export function makePlaqueTexture(title = 'THE FORGOTTEN DUNGEON') {
  return makeCanvasTexture(1024, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#c5a266'); grd.addColorStop(.45, '#8d6a3e'); grd.addColorStop(1, '#5b4227')
    g.fillStyle = grd; g.fillRect(0, 0, w, h)
    g.strokeStyle = '#332318'; g.lineWidth = 12; g.strokeRect(10, 10, w - 20, h - 20)
    g.strokeStyle = '#e2c78c'; g.lineWidth = 3; g.strokeRect(25, 25, w - 50, h - 50)
    g.fillStyle = '#2b1c12'; g.textAlign = 'center'; g.font = 'bold 62px Georgia'; g.fillText(title, w / 2, 112)
    g.font = '26px Georgia'; g.fillText('A  C U R I O U S  D U N G E O N  D I O R A M A  ·  M M X X V I', w / 2, 168)
    for (const x of [90, w - 90]) { g.beginPath(); g.arc(x, h / 2, 28, 0, TAU); g.strokeStyle = '#3a281a'; g.lineWidth = 6; g.stroke(); g.beginPath(); g.arc(x, h / 2, 12, 0, TAU); g.fillStyle = '#3a281a'; g.fill() }
  }, { clamp: true })
}

const geoCache = new Map()
export function cachedGeometry(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make())
  return geoCache.get(key)
}

export const UNIT_BOX = new RoundedBoxGeometry(1, 1, 1, 2, 0.055)
export const SHARP_BOX = new THREE.BoxGeometry(1, 1, 1)
export const UNIT_SPHERE = new THREE.SphereGeometry(0.5, 14, 10)
export const UNIT_SPHERE_HI = new THREE.SphereGeometry(0.5, 24, 16)
export const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 16)
export const UNIT_CYL_HI = new THREE.CylinderGeometry(0.5, 0.5, 1, 28)
export const UNIT_TORUS = new THREE.TorusGeometry(0.5, 0.08, 8, 28)
export const UNIT_OCTA = new THREE.OctahedronGeometry(0.6, 0)

export function createCore(T = THREE) {
  const rock = makeRockTextures(11)
  const woodTex = {
    oak: makeWoodTexture('#a27249', 3), walnut: makeWoodTexture('#6f4a32', 9),
    dark: makeWoodTexture('#412f2a', 15), pale: makeWoodTexture('#bd9766', 21),
    red: makeWoodTexture('#7c332d', 27), drift: makeWoodTexture('#7d7b70', 33),
  }
  const std = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.02, ...o })
  const stoneMat = (color, o = {}) => std(color, { map: rock.map, bumpMap: rock.bump, bumpScale: 0.035, roughness: 0.93, ...o })
  const woodMat = (key, o = {}) => std('#ffffff', { map: woodTex[key], bumpMap: woodTex[key], bumpScale: 0.015, roughness: 0.72, ...o })
  const glow = (hex, intensity = 2.0, o = {}) => new T.MeshBasicMaterial({ color: new T.Color(hex).multiplyScalar(intensity), toneMapped: false, ...o })
  const metal = (color, o = {}) => new T.MeshStandardMaterial({ color, metalness: 0.82, roughness: 0.3, ...o })
  const cloth = (color, o = {}) => std(color, { roughness: 0.96, ...o })
  const glass = (color, emissive, intensity = 0.6) => new T.MeshStandardMaterial({ color, roughness: 0.18, metalness: 0.05, emissive, emissiveIntensity: intensity, transparent: true, opacity: 0.72 })
  const M = {
    stone: stoneMat('#8793a5'), stoneLight: stoneMat('#a3adba'), stoneDark: stoneMat('#424d60'),
    stoneWarm: stoneMat('#8c7c6d'), stoneCold: stoneMat('#526981'), stonePurple: stoneMat('#706b90'),
    stoneGold: stoneMat('#8e8068'), foundation: stoneMat('#34384a'), rockDeep: stoneMat('#262938'),
    rockWarm: stoneMat('#4d423c'), rockBlue: stoneMat('#303b4e'), bed: stoneMat('#243d43'),
    woodOak: woodMat('oak'), woodWalnut: woodMat('walnut'), woodDark: woodMat('dark'),
    woodPale: woodMat('pale'), woodRed: woodMat('red'), driftwood: woodMat('drift', { roughness: 0.86 }),
    iron: metal('#4d5665', { roughness: 0.46 }), ironDark: metal('#262e3b', { roughness: 0.58 }),
    steel: metal('#aeb8c5', { roughness: 0.24 }), silver: metal('#c8cfd8', { roughness: 0.2 }),
    brass: metal('#c0924d', { roughness: 0.33 }), gold: metal('#e5b953', { roughness: 0.24 }),
    goldDark: metal('#9c732d', { roughness: 0.38 }), copper: metal('#b36c44', { roughness: 0.38 }),
    leather: std('#573a27', { roughness: 0.8 }), leatherDark: std('#2f241e', { roughness: 0.86 }),
    leatherTan: std('#9a744c', { roughness: 0.85 }), rope: std('#b49a6b', { roughness: 1 }),
    clothRed: cloth('#963d3c'), clothBlue: cloth('#39577f'), clothCream: cloth('#d8c7a2'),
    clothPurple: cloth('#533d86'), clothGreen: cloth('#416c55'), clothTeal: cloth('#2d7478'),
    clothOchre: cloth('#b6893d'), bone: std('#d9cfb4', { roughness: 0.86 }), boneDark: std('#857b67', { roughness: 0.9 }),
    hay: std('#b79749', { roughness: 1 }), hayDark: std('#7e6535', { roughness: 1 }),
    moss: std('#3d634d', { roughness: 1 }), mossBright: std('#5a8860', { roughness: 1 }),
    wax: std('#e6d2a1', { roughness: 0.62, emissive: '#ffb74e', emissiveIntensity: 0.08 }),
    paper: std('#e4d0a7', { roughness: 0.96 }), paperDark: std('#a48a61', { roughness: 1 }),
    parchment: std('#efdbb2', { roughness: 0.92 }), ink: std('#221a24', { roughness: 0.3 }),
    glassBottle: glass('#dfeaf4', '#b9d9ff', 0.15), glassViolet: glass('#a782f0', '#7347ee', 0.85),
    glassTeal: glass('#72d6cf', '#27bfb7', 0.75), glassRed: glass('#dc776b', '#e44340', 0.7),
    glassGold: glass('#efd188', '#f2b640', 0.7), glassGreen: glass('#7dbb8c', '#3bad6b', 0.55),
    coal: std('#20232c', { roughness: 0.97 }), ash: std('#77746f', { roughness: 1 }),
    ember: glow('#ff7a1c', 2.2), flame: glow('#ffd576', 3.3), flameBlue: glow('#8a88ff', 2.7, { transparent: true, opacity: 0.85 }),
    runeViolet: glow('#8b6aff', 1.2), runeBlue: glow('#65a6ff', 1.2), runeGold: glow('#ffcf68', 1.2),
    runeRed: glow('#ff5a52', 1.3), magic: glow('#a27dff', 1.6), cyanGlow: glow('#62e3e0', 1.4),
    portalBase: std('#393357', { roughness: 0.55, metalness: 0.25 }),
    invisibleHit: new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
    darkVoid: new T.MeshBasicMaterial({ color: '#070a10' }),
  }
  M.glassViolet.side = T.DoubleSide; M.glassTeal.side = T.DoubleSide
  return { M, rock, woodTex, glow }
}

export function addBox(parent, w, h, d, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(o.sharp ? SHARP_BOX : UNIT_BOX, mat)
  m.position.set(x, y, z); m.scale.set(w, h, d)
  if (o.rot) m.rotation.set(o.rot[0] || 0, o.rot[1] || 0, o.rot[2] || 0)
  m.castShadow = o.cast ?? true; m.receiveShadow = o.receive ?? true
  if (o.name) m.name = o.name
  parent.add(m); return m
}
export function addCyl(parent, rt, rb, h, mat, x = 0, y = 0, z = 0, o = {}) {
  const seg = o.seg || 14
  const geo = cachedGeometry(`cyl:${rt}:${rb}:${h}:${seg}:${o.open ? 1 : 0}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!o.open))
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z)
  if (o.rot) m.rotation.set(o.rot[0] || 0, o.rot[1] || 0, o.rot[2] || 0)
  m.castShadow = o.cast ?? true; m.receiveShadow = o.receive ?? true
  if (o.name) m.name = o.name
  parent.add(m); return m
}
export function addSphere(parent, r, mat, x = 0, y = 0, z = 0, o = {}) {
  const geo = o.hi ? UNIT_SPHERE_HI : UNIT_SPHERE
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.setScalar(r * 2)
  if (o.scale) m.scale.set(r * 2 * o.scale[0], r * 2 * o.scale[1], r * 2 * o.scale[2])
  if (o.rot) m.rotation.set(o.rot[0] || 0, o.rot[1] || 0, o.rot[2] || 0)
  m.castShadow = o.cast ?? true; m.receiveShadow = o.receive ?? true; parent.add(m); return m
}
export function addTorus(parent, R, tube, mat, x = 0, y = 0, z = 0, o = {}) {
  const geo = cachedGeometry(`torus:${R}:${tube}:${o.seg || 28}:${o.tubeSeg || 9}:${o.arc || TAU}`, () => new THREE.TorusGeometry(R, tube, o.tubeSeg || 9, o.seg || 28, o.arc || TAU))
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z)
  if (o.rot) m.rotation.set(o.rot[0] || 0, o.rot[1] || 0, o.rot[2] || 0)
  m.castShadow = o.cast ?? true; m.receiveShadow = o.receive ?? true; parent.add(m); return m
}
export function addPlane(parent, w, h, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(cachedGeometry(`plane:${w}:${h}`, () => new THREE.PlaneGeometry(w, h)), mat)
  m.position.set(x, y, z); if (o.rot) m.rotation.set(o.rot[0] || 0, o.rot[1] || 0, o.rot[2] || 0)
  m.castShadow = false; m.receiveShadow = false; parent.add(m); return m
}
export function addBeam(parent, a, b, radius, mat, seg = 8) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b)
  const dir = vb.clone().sub(va), len = dir.length()
  const m = addCyl(parent, radius, radius, len, mat, 0, 0, 0, { seg })
  m.position.copy(va).add(vb).multiplyScalar(0.5)
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  return m
}
export function addGroup(parent, name, x = 0, y = 0, z = 0, rotY = 0) {
  const g = new THREE.Group(); g.name = name || ''; g.position.set(x, y, z); g.rotation.y = rotY; parent.add(g); return g
}
export function addHit(parent, w, h, d, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = addBox(parent, w, h, d, mat, x, y, z, { ...o, sharp: true, cast: false, receive: false })
  m.userData.pick = true; m.userData.noBatch = true
  return m
}

export function makeInstanced(parent, geometry, material, items, name = '', { cast = true, receive = true } = {}) {
  if (!items.length) return null
  const mesh = new THREE.InstancedMesh(geometry, material, items.length)
  mesh.name = name; mesh.castShadow = cast; mesh.receiveShadow = receive
  const dummy = new THREE.Object3D(); const color = new THREE.Color()
  items.forEach((it, i) => {
    dummy.position.set(it.x || 0, it.y || 0, it.z || 0)
    dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0)
    const s = it.s
    if (s === undefined) dummy.scale.set(1, 1, 1)
    else if (Array.isArray(s)) dummy.scale.set(s[0], s[1], s[2])
    else dummy.scale.setScalar(s)
    dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix)
    if (it.c !== undefined) { color.set(it.c); mesh.setColorAt(i, color) }
  })
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  parent.add(mesh); return mesh
}

// Collapse non-interactive, non-dynamic single-material meshes into one mesh per material.
// This keeps hand-built miniature detail but cuts draw calls drastically.
export function batchStatic(root, shouldSkip = null) {
  root.updateMatrixWorld(true)
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const buckets = new Map()
  const candidates = []
  function eligible(o, blocked) {
    if (blocked || shouldSkip?.(o)) return false
    const d = o.userData
    if (o.isInstancedMesh || o.isSkinnedMesh || o.isLine || o.isPoints || o.isSprite) return false
    if (d.noBatch || d.dynamic || d.pick || d.interact || d.wallRoot || d.sceneRoot || d.keepSeparate) return false
    if (Array.isArray(o.material)) return false
    if (!o.material || !o.geometry || o.material.isShaderMaterial || o.material.isMeshBasicMaterial && o.material.transparent) return false
    if (o.renderOrder) return false
    const g = o.geometry
    if (!g.attributes.position || !g.attributes.normal || !g.attributes.uv) return false
    return true
  }
  function walk(o, blocked) {
    const block = o === root ? false : (blocked || o.userData.noBatch || o.userData.dynamic || o.userData.keepSeparate || o.userData.pick)
    if (o !== root && eligible(o, blocked) && !o.children.length) candidates.push(o)
    for (const c of o.children) walk(c, block)
  }
  walk(root, false)
  for (const o of candidates) {
    const key = [o.material.uuid, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, o.geometry.index ? 1 : 0,
      Object.keys(o.geometry.attributes).sort().join(',')].join('|')
    let b = buckets.get(key)
    if (!b) { b = { material: o.material, cast: o.castShadow, receive: o.receiveShadow, meshes: [] }; buckets.set(key, b) }
    b.meshes.push(o)
  }
  let before = 0, after = 0, removed = 0
  for (const b of buckets.values()) {
    before += b.meshes.length
    if (b.meshes.length < 2) { after++; continue }
    const geos = []
    const world = new THREE.Matrix4()
    for (const o of b.meshes) {
      world.multiplyMatrices(inverse, o.matrixWorld)
      const g = o.geometry.clone()
      // Some geometry attributes (e.g. uv1) would make mergeGeometries reject mismatched layouts.
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name)
      g.applyMatrix4(world)
      if (g.index) { const non = g.toNonIndexed(); non.applyMatrix4(new THREE.Matrix4()); geos.push(non); g.dispose() } else geos.push(g)
    }
    const merged = mergeGeometries(geos, false)
    geos.forEach(g => g.dispose())
    if (!merged) { after += b.meshes.length; continue }
    merged.computeBoundingBox(); merged.computeBoundingSphere()
    const mesh = new THREE.Mesh(merged, b.material)
    mesh.castShadow = b.cast; mesh.receiveShadow = b.receive; mesh.userData.batched = true; mesh.name = 'static_batch'
    root.add(mesh); after++
    for (const o of b.meshes) { o.parent.remove(o); removed++ }
  }
  return { before, after, removed }
}

export function addStatBlob(mesh, v) { mesh.userData.staticExtra = v }
