import * as T from 'three'

export const TAU = Math.PI * 2
export const PI = Math.PI

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

export function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashInt(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export function hash2(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
  const a = hashInt(ix, iy, seed), b = hashInt(ix + 1, iy, seed)
  const c = hashInt(ix, iy + 1, seed), d = hashInt(ix + 1, iy + 1, seed)
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy)
}

export function noise2(x, y, seed = 0) {
  return hash2(x, y, seed)
}

export function fbm2(x, y, seed = 0, octaves = 4, gain = 0.5, lacunarity = 2) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq, y * freq, seed + i * 97)
    norm += amp
    amp *= gain
    freq *= lacunarity
  }
  return sum / norm
}

function pnoise2(x, y, px, py, seed) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
  const w = (i, p) => ((i % p) + p) % p
  const x0 = w(ix, px), x1 = w(ix + 1, px), y0 = w(iy, py), y1 = w(iy + 1, py)
  const a = hashInt(x0, y0, seed), b = hashInt(x1, y0, seed)
  const c = hashInt(x0, y1, seed), d = hashInt(x1, y1, seed)
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy)
}

export function pfbm(u, v, freqX, freqY, seed = 0, octaves = 4, gain = 0.5) {
  let amp = 0.5, sum = 0, norm = 0
  let fx = freqX, fy = freqY
  for (let i = 0; i < octaves; i++) {
    sum += amp * pnoise2(u * fx, v * fy, fx, fy, seed + i * 67)
    norm += amp
    amp *= gain
    fx *= 2
    fy *= 2
  }
  return sum / norm
}

function makeTexture(THREE, size, { repeat = true, colorSpace = THREE.SRGBColorSpace, wrapT = true } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  return { canvas, ctx, finish() {
    const tex = new THREE.CanvasTexture(canvas)
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping
      tex.wrapT = wrapT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
    } else {
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
    }
    tex.colorSpace = colorSpace
    tex.anisotropy = 8
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.magFilter = THREE.LinearFilter
    tex.needsUpdate = true
    return tex
  } }
}

function fillPixels(ctx, size, fn) {
  const img = ctx.createImageData(size, size)
  const d = img.data
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const c = fn(x / size, v, x, y)
      const i = (y * size + x) * 4
      d[i] = clamp(c[0], 0, 255)
      d[i + 1] = clamp(c[1], 0, 255)
      d[i + 2] = clamp(c[2], 0, 255)
      d[i + 3] = c[3] === undefined ? 255 : clamp(c[3], 0, 255)
    }
  }
  ctx.putImageData(img, 0, 0)
}

function makeStoneTexture(THREE, size = 512, seed = 10) {
  const t = makeTexture(THREE, size)
  fillPixels(t.ctx, size, (u, v) => {
    const n1 = pfbm(u, v, 4, 4, seed, 4)
    const n2 = pfbm(u, v, 12, 12, seed + 4, 3)
    const n3 = pfbm(u, v, 28, 28, seed + 9, 2)
    const ridge = Math.abs(pfbm(u, v, 3, 3, seed + 31, 3) - 0.5)
    const crack = 1 - smoothstep(0.007, 0.028, ridge)
    const blotch = smoothstep(0.52, 0.78, pfbm(u, v, 7, 7, seed + 53, 3))
    let lum = 0.8 + 0.14 * (n1 - 0.5) + 0.12 * (n2 - 0.5) + 0.06 * (n3 - 0.5) - 0.24 * crack
    luminanceMix: {
      const warm = [228, 214, 193], cool = [201, 195, 185], green = [162, 174, 144]
      const base = warm.map((w, i) => lerp(w, cool[i], 0.35 + 0.2 * (n1 - 0.5)))
      for (let i = 0; i < 3; i++) base[i] = lerp(base[i], green[i], blotch * 0.28)
      return [base[0] * lum, base[1] * lum, base[2] * lum]
    }
  })
  return t.finish()
}

function makeCliffTexture(THREE, size = 512, seed = 44) {
  const t = makeTexture(THREE, size)
  fillPixels(t.ctx, size, (u, v) => {
    const n1 = pfbm(u, v, 3, 5, seed, 4)
    const n2 = pfbm(u, v, 10, 16, seed + 7, 3)
    const bands = 0.5 + 0.5 * Math.sin(v * TAU * 4 + pfbm(u, v, 2, 3, seed + 20, 3) * 7.5)
    const ridges = Math.abs(pfbm(u, v, 5, 12, seed + 40, 3) - 0.5)
    const cracks = 1 - smoothstep(0.01, 0.034, ridges)
    const lum = 0.76 + 0.1 * bands + 0.12 * (n1 - 0.5) + 0.1 * (n2 - 0.5) - 0.2 * cracks
    const warm = [228, 201, 170], cool = [188, 178, 170]
    const c = warm.map((w, i) => lerp(w, cool[i], clamp(0.26 + (n2 - 0.5) * 0.9 + (1 - v) * 0.18)))
    const ochre = 0.28 * smoothstep(0.54, 0.78, pfbm(u, v, 4, 6, seed + 88, 3))
    c[0] = (c[0] + 45 * ochre) * lum
    c[1] = (c[1] + 22 * ochre) * lum
    c[2] = (c[2] + 2 * ochre) * lum
    return c
  })
  return t.finish()
}

function makeGrassTexture(THREE, size = 512, seed = 12) {
  const t = makeTexture(THREE, size)
  fillPixels(t.ctx, size, (u, v) => {
    const n1 = pfbm(u, v, 4, 4, seed, 4)
    const n2 = pfbm(u, v, 12, 12, seed + 5, 3)
    const n3 = pfbm(u, v, 40, 40, seed + 9, 2)
    const blades = smoothstep(0.6, 0.78, n3)
    const lum = 0.78 + 0.2 * (n1 - 0.5) + 0.16 * (n2 - 0.5) + 0.18 * (n3 - 0.5) + 0.07 * blades
    const warm = 0.42 * smoothstep(0.55, 0.78, pfbm(u, v, 5, 5, seed + 51, 3))
    return [
      204 * lum + 16 * warm,
      220 * lum + 8 * warm,
      184 * lum - 20 * warm,
    ]
  })
  return t.finish()
}

function makeBarkTexture(THREE, size = 512, seed = 77) {
  const t = makeTexture(THREE, size)
  fillPixels(t.ctx, size, (u, v) => {
    const n1 = pfbm(u, v, 6, 2, seed, 4)
    const n2 = pfbm(u, v, 20, 5, seed + 8, 3)
    const ridges = 0.5 + 0.5 * Math.sin(u * TAU * 11 + pfbm(u, v, 3, 2, seed + 18, 3) * 8)
    const furrow = Math.pow(1 - ridges, 2.2)
    const l = 0.85 + 0.18 * (n1 - 0.5) + 0.14 * (n2 - 0.5) - 0.34 * furrow
    const moss = smoothstep(0.58, 0.78, pfbm(u, v, 5, 3, seed + 70, 3))
    return [
      lerp(214, 153, moss) * l,
      lerp(193, 176, moss) * l,
      lerp(163, 125, moss) * l,
    ]
  })
  return t.finish()
}

function makeWoodTexture(THREE, size = 256, seed = 21) {
  const t = makeTexture(THREE, size)
  fillPixels(t.ctx, size, (u, v) => {
    const n = pfbm(u, v, 2, 10, seed, 4)
    const rings = 0.5 + 0.5 * Math.sin(u * TAU * 7 + pfbm(u, v, 2, 5, seed + 2, 3) * 9)
    const l = 0.78 + 0.18 * (n - 0.5) + 0.16 * (rings - 0.5)
    const candle = smoothstep(0.12, 0.0, Math.abs(u - 0.48)) * 0.07
    return [205 * l + 30 * candle, 176 * l + 20 * candle, 137 * l + 6 * candle]
  })
  return t.finish()
}

function makeBump(THREE, seed = 3, size = 256, vertical = false) {
  const t = makeTexture(THREE, size, { colorSpace: THREE.NoColorSpace })
  fillPixels(t.ctx, size, (u, v) => {
    const n = vertical
      ? pfbm(u, v, 18, 4, seed, 4)
      : pfbm(u, v, 10, 10, seed, 4)
    const n2 = vertical ? pfbm(u, v, 40, 12, seed + 9, 2) : pfbm(u, v, 32, 32, seed + 9, 2)
    const r = clamp(128 + (n - 0.5) * 210 + (n2 - 0.5) * 70, 0, 255)
    return [r, r, r]
  })
  return t.finish()
}

function setupCanvas(THREE, w, h) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  return { c, ctx, finish(clamp = true) {
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    tex.wrapS = tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.magFilter = THREE.LinearFilter
    tex.needsUpdate = true
    return tex
  } }
}

function glyph(ctx, cx, cy, r, variant, line = 7, glow = true) {
  ctx.save()
  ctx.translate(cx, cy)
  if (glow) {
    ctx.shadowColor = 'rgba(95,230,255,.95)'
    ctx.shadowBlur = 16
  }
  ctx.strokeStyle = 'rgba(205,250,255,.96)'
  ctx.lineWidth = line
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  const s = r
  switch (variant % 8) {
    case 0: ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.moveTo(0, -s * .2); ctx.lineTo(s * .72, -s * .62); ctx.moveTo(0, s * .3); ctx.lineTo(s * .62, s * .72); break
    case 1: ctx.moveTo(-s * .7, -s); ctx.lineTo(0, -s * .15); ctx.lineTo(s * .7, -s); ctx.moveTo(-s * .45, s * .45); ctx.lineTo(s * .45, s * .45); ctx.moveTo(0, -s * .15); ctx.lineTo(0, s); break
    case 2: ctx.arc(0, -s * .32, s * .6, 0, TAU); ctx.moveTo(0, s * .28); ctx.lineTo(0, s); ctx.moveTo(-s * .55, s); ctx.lineTo(s * .55, s); break
    case 3: ctx.moveTo(-s * .7, -s * .8); ctx.lineTo(0, s * .1); ctx.lineTo(s * .7, -s * .8); ctx.moveTo(-s * .55, s * .15); ctx.lineTo(0, s); ctx.lineTo(s * .55, s * .15); break
    case 4: ctx.moveTo(-s * .6, -s); ctx.lineTo(s * .6, s); ctx.moveTo(s * .6, -s); ctx.lineTo(-s * .6, s); ctx.moveTo(0, -s); ctx.lineTo(0, s); break
    case 5: ctx.moveTo(-s * .6, -s * .8); ctx.lineTo(s * .55, -s * .8); ctx.lineTo(-s * .55, s * .8); ctx.lineTo(s * .6, s * .8); ctx.moveTo(0, -s * .2); ctx.lineTo(0, s * .3); break
    case 6: ctx.arc(0, 0, s * .7, 0, TAU); ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.moveTo(-s * .42, -s * .25); ctx.lineTo(s * .42, s * .25); break
    default: ctx.moveTo(-s * .65, -s * .85); ctx.lineTo(0, -s * .25); ctx.lineTo(s * .65, -s * .85); ctx.moveTo(0, -s * .25); ctx.lineTo(0, s); ctx.moveTo(-s * .5, s * .2); ctx.lineTo(0, s * .72); ctx.lineTo(s * .5, s * .2)
  }
  ctx.stroke()
  ctx.restore()
}

function makeRuneCircleTexture(THREE) {
  const { ctx, finish } = setupCanvas(THREE, 1024, 1024)
  const c = 512, R = 486
  ctx.clearRect(0, 0, 1024, 1024)
  ctx.save()
  ctx.translate(c, c)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.shadowColor = 'rgba(40,200,255,.75)'
  ctx.shadowBlur = 12

  const ring = (r, w, a = 0.86) => {
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU)
    ctx.lineWidth = w; ctx.strokeStyle = `rgba(170,244,255,${a})`; ctx.stroke()
  }
  ring(R - 12, 10, 0.62)
  ring(R - 37, 6, 0.92)
  ring(R - 125, 4, 0.56)
  ring(296, 5, 0.88)
  ring(278, 11, 0.82)
  ring(178, 4, 0.66)
  ring(86, 4, 0.8)
  ring(42, 3, 0.9)

  // ticks around the outer band
  for (let i = 0; i < 96; i++) {
    const a = i / 96 * TAU
    const long = i % 4 === 0
    const r0 = R - 48, r1 = R - (long ? 108 : 77)
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1)
    ctx.lineWidth = long ? 6 : 3
    ctx.strokeStyle = `rgba(148,232,255,${long ? 0.88 : 0.55})`
    ctx.stroke()
  }
  // glyphs in the outer ring
  for (let i = 0; i < 16; i++) {
    const a = (i + 0.5) / 16 * TAU
    ctx.save()
    ctx.rotate(a)
    ctx.translate(0, -(R - 93))
    glyph(ctx, 0, 0, 24, i, 5)
    ctx.restore()
  }
  // double heptagram / octagram geometry
  const star = (count, radius, skip, width, alpha) => {
    ctx.beginPath()
    for (let i = 0; i <= count; i++) {
      const a = (i * skip / count) * TAU - PI / 2
      const x = Math.cos(a) * radius, y = Math.sin(a) * radius
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.lineWidth = width; ctx.strokeStyle = `rgba(170,240,255,${alpha})`; ctx.stroke()
  }
  star(8, 268, 3, 4.5, 0.72)
  star(8, 268, 2, 3, 0.32)
  star(6, 168, 2, 4, 0.72)
  star(12, 124, 5, 3, 0.36)
  star(3, 150, 1, 6, 0.55)

  // nodes
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU - PI / 2
    const x = Math.cos(a) * 296, y = Math.sin(a) * 296
    ctx.beginPath(); ctx.arc(x, y, 17, 0, TAU); ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(195,248,255,.9)'; ctx.stroke()
    ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fillStyle = 'rgba(215,250,255,.95)'; ctx.fill()
    ctx.save(); ctx.rotate(a + PI / 2); ctx.translate(0, -338); glyph(ctx, 0, 0, 22, i + 3, 4.5); ctx.restore()
  }
  // center eye / compass
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 64, Math.sin(a) * 64); ctx.lineTo(Math.cos(a + PI / 2) * 64, Math.sin(a + PI / 2) * 64); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(160,232,255,.66)'; ctx.stroke()
  }
  ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(210,250,255,.92)'; ctx.stroke()
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fillStyle = 'rgba(230,253,255,.98)'; ctx.fill()
  // small diamonds on spokes
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU + PI / 16
    const r = i % 2 ? 394 : 240
    ctx.save(); ctx.translate(Math.cos(a) * r, Math.sin(a) * r); ctx.rotate(a + PI / 4)
    ctx.rect(-7, -7, 14, 14); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(165,238,255,.74)'; ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
  return finish(true)
}

function makeRuneGlyphs(THREE) {
  return Array.from({ length: 8 }, (_, i) => {
    const { ctx, finish } = setupCanvas(THREE, 256, 256)
    ctx.clearRect(0, 0, 256, 256)
    // faint stone carving border
    ctx.strokeStyle = 'rgba(150,226,255,.28)'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(128, 128, 108, 0, TAU); ctx.stroke()
    glyph(ctx, 128, 128, 62, i + 1, 13)
    return finish(true)
  })
}

function makeEnergyRingTexture(THREE) {
  const { ctx, finish } = setupCanvas(THREE, 512, 512)
  ctx.clearRect(0, 0, 512, 512)
  ctx.translate(256, 256)
  ctx.shadowColor = 'rgba(48,208,255,.95)'
  ctx.shadowBlur = 18
  const arcs = [
    [244, 7, 0.92, 0, TAU],
    [231, 2.5, 0.62, 0, TAU],
    [214, 3, 0.44, 0.3, 2.4],
  ]
  for (const [r, w, a, s, e] of arcs) {
    ctx.beginPath(); ctx.arc(0, 0, r, s, e)
    ctx.lineWidth = w; ctx.strokeStyle = `rgba(165,244,255,${a})`; ctx.stroke()
  }
  for (let i = 0; i < 42; i++) {
    const a = i / 42 * TAU
    const len = i % 3 === 0 ? 22 : 9
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 203, Math.sin(a) * 203); ctx.lineTo(Math.cos(a) * (203 + len), Math.sin(a) * (203 + len))
    ctx.lineWidth = i % 3 === 0 ? 4 : 2; ctx.strokeStyle = `rgba(155,235,255,${i % 3 === 0 ? 0.72 : 0.4})`; ctx.stroke()
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + .3
    ctx.save(); ctx.rotate(a); ctx.translate(0, -226); ctx.rotate(PI / 4)
    ctx.strokeStyle = 'rgba(200,248,255,.8)'; ctx.lineWidth = 3; ctx.strokeRect(-9, -9, 18, 18)
    ctx.restore()
  }
  return finish(true)
}

function makeSoftDiscTexture(THREE, size = 128, hard = false) {
  const { c, ctx, finish } = setupCanvas(THREE, size, size)
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  if (hard) {
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.95)')
    g.addColorStop(.5, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  } else {
    g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.22, 'rgba(255,255,255,.6)')
    g.addColorStop(.55, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  }
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size)
  const tex = finish(true)
  tex.colorSpace = THREE.NoColorSpace
  return tex
}

function makeCloudPuffTexture(THREE) {
  const { ctx, finish } = setupCanvas(THREE, 512, 512)
  ctx.clearRect(0, 0, 512, 512)
  const rand = mulberry32(903)
  const blobs = []
  for (let i = 0; i < 28; i++) {
    const t = rand() * TAU, r = Math.sqrt(rand()) * 118
    blobs.push({ x: 256 + Math.cos(t) * r * 1.35, y: 278 + Math.sin(t) * r * .62, r: 62 + rand() * 58 })
  }
  for (const b of blobs) {
    const g = ctx.createRadialGradient(b.x, b.y - b.r * .22, b.r * .05, b.x, b.y, b.r)
    g.addColorStop(0, 'rgba(255,255,255,.46)')
    g.addColorStop(.52, 'rgba(255,255,255,.25)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill()
  }
  const tex = finish(true)
  tex.colorSpace = THREE.NoColorSpace
  return tex
}

export function createTextures(THREE) {
  return {
    stone: makeStoneTexture(THREE, 512, 10),
    stoneBump: makeBump(THREE, 3, 256, false),
    cliff: makeCliffTexture(THREE, 512, 44),
    cliffBump: makeBump(THREE, 17, 256, false),
    grass: makeGrassTexture(THREE, 512, 12),
    bark: makeBarkTexture(THREE, 512, 77),
    barkBump: makeBump(THREE, 25, 256, true),
    wood: makeWoodTexture(THREE, 256, 21),
    runeCircle: makeRuneCircleTexture(THREE),
    runeGlyphs: makeRuneGlyphs(THREE),
    energyRing: makeEnergyRingTexture(THREE),
    softDisc: makeSoftDiscTexture(THREE),
    hardDisc: makeSoftDiscTexture(THREE, 128, true),
    cloudPuff: makeCloudPuffTexture(THREE),
  }
}
