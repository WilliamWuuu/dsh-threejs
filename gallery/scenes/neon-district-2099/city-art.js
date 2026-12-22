// Procedural art department for Neon District 2099.
// Everything here is drawn locally on canvas and packed into GPU textures:
// no remote fonts, images, models or network requests at runtime.

const FONT_CN = '"Hiragino Sans GB","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif'
const FONT_JP = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","PingFang SC",sans-serif'
const FONT_DISPLAY = '"Avenir Next Condensed","DIN Condensed","Arial Narrow","Arial Black",sans-serif'
const FONT_SERIF = '"Songti SC","STSong","Hiragino Mincho ProN","Times New Roman",serif'

export function rng(seed = 1) {
  let s = (Math.floor(seed * 9973) + 918273) % 2147483646
  if (s <= 0) s += 2147483645
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function canvasOf(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function textureOf(T, canvas, { srgb = true, repeat = null, anisotropy = 8, flipY = true } = {}) {
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  if (repeat) t.repeat.set(repeat[0], repeat[1])
  t.anisotropy = anisotropy
  t.flipY = flipY
  t.needsUpdate = true
  return t
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h)
  ctx.lineTo(x + rr, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr)
  ctx.lineTo(x, y + rr)
  ctx.quadraticCurveTo(x, y, x + rr, y)
  ctx.closePath()
}

function polygon(ctx, pts) {
  ctx.beginPath()
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
  ctx.closePath()
}

function softNoise(ctx, w, h, seed, count = 900, alpha = 0.1, light = true) {
  const r = rng(seed)
  for (let i = 0; i < count; i++) {
    const x = r() * w, y = r() * h
    const rad = 1 + r() * (w / 90)
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    const c = light ? '190,215,235' : '3,6,12'
    g.addColorStop(0, `rgba(${c},${alpha * (0.3 + r() * 0.7)})`)
    g.addColorStop(1, `rgba(${c},0)`)
    ctx.fillStyle = g
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
}

// ---------------------------------------------------------------------------
// Street surfaces
// ---------------------------------------------------------------------------
export function makeAsphaltTextures(T) {
  const W = 1024, H = 1024
  const c = canvasOf(W, H), x = c.getContext('2d')
  const r = rng(17)
  x.fillStyle = '#0b0e13'
  x.fillRect(0, 0, W, H)
  // Blue-black damp patches and old repair tarmac.
  for (let i = 0; i < 42; i++) {
    const px = r() * W, py = r() * H, rad = 30 + r() * 150
    const g = x.createRadialGradient(px, py, 0, px, py, rad)
    const blue = r() > 0.5
    g.addColorStop(0, blue ? `rgba(17,29,44,${0.24 + r() * 0.24})` : `rgba(3,5,8,${0.25 + r() * 0.25})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = g
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2)
  }
  // Aggregate speckles.
  for (let i = 0; i < 34000; i++) {
    const v = 35 + Math.floor(r() * 75)
    x.fillStyle = `rgba(${v},${v + 5},${v + 13},${0.12 + r() * 0.35})`
    const s = 0.5 + r() * 1.5
    x.fillRect(r() * W, r() * H, s, s)
  }
  // Fine cracks: branching jagged polylines.
  x.lineCap = 'round'
  for (let i = 0; i < 18; i++) {
    let px = r() * W, py = r() * H
    const steps = 7 + Math.floor(r() * 16)
    x.strokeStyle = `rgba(1,3,6,${0.48 + r() * 0.3})`
    x.lineWidth = 0.7 + r() * 1.8
    x.beginPath()
    x.moveTo(px, py)
    for (let j = 0; j < steps; j++) {
      px += (r() - 0.5) * 46; py += 12 + r() * 32
      x.lineTo(px, py)
    }
    x.stroke()
  }
  // Sealed tar seams.
  for (let i = 0; i < 7; i++) {
    x.strokeStyle = 'rgba(2,3,5,.72)'
    x.lineWidth = 4 + r() * 6
    x.beginPath()
    let px = r() * W, py = r() * H
    x.moveTo(px, py)
    for (let j = 0; j < 5; j++) {
      x.quadraticCurveTo(px + 22, py + 18 + r() * 24, px += 45 + r() * 60, py += 30 + r() * 40)
    }
    x.stroke()
    x.strokeStyle = 'rgba(66,75,84,.18)'
    x.lineWidth = 1
    x.stroke()
  }
  softNoise(x, W, H, 91, 120, 0.045, true)

  // Roughness map: mostly damp with mirror-smooth run-off streaks.
  const rc = canvasOf(512, 512), rx = rc.getContext('2d')
  rx.fillStyle = '#a0a0a0'
  rx.fillRect(0, 0, 512, 512)
  const rr = rng(43)
  for (let i = 0; i < 70; i++) {
    const px = rr() * 512, py = rr() * 512, rad = 12 + rr() * 92
    const g = rx.createRadialGradient(px, py, 0, px, py, rad)
    const dark = 25 + Math.floor(rr() * 54)
    g.addColorStop(0, `rgba(${dark},${dark},${dark},.8)`)
    g.addColorStop(1, 'rgba(120,120,120,0)')
    rx.fillStyle = g
    rx.fillRect(px - rad, py - rad, rad * 2, rad * 2)
  }
  for (let i = 0; i < 3000; i++) {
    const v = 40 + Math.floor(rr() * 170)
    rx.fillStyle = `rgba(${v},${v},${v},.22)`
    rx.fillRect(rr() * 512, rr() * 512, 1 + rr() * 4, 1 + rr() * 2)
  }
  // Bump map: aggregate relief and crack grooves.
  const bc = canvasOf(512, 512), bx = bc.getContext('2d')
  bx.fillStyle = '#808080'
  bx.fillRect(0, 0, 512, 512)
  const rb = rng(7)
  for (let i = 0; i < 16000; i++) {
    const v = 70 + Math.floor(rb() * 110)
    bx.fillStyle = `rgba(${v},${v},${v},.35)`
    bx.fillRect(rb() * 512, rb() * 512, 1 + rb() * 2.5, 1 + rb() * 2.5)
  }
  return {
    map: textureOf(T, c, { repeat: [9, 15] }),
    roughnessMap: textureOf(T, rc, { srgb: false, repeat: [4.5, 7.5] }),
    bumpMap: textureOf(T, bc, { srgb: false, repeat: [8, 8] })
  }
}

export function makePavementTexture(T) {
  const S = 512, c = canvasOf(S, S), x = c.getContext('2d'), r = rng(302)
  x.fillStyle = '#111923'
  x.fillRect(0, 0, S, S)
  const cols = 4, rows = 8, cw = S / cols, ch = S / rows
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const off = (j % 2) * cw * 0.5
      const px = i * cw + off, py = j * ch
      const v = 30 + Math.floor(r() * 26)
      x.fillStyle = `rgb(${v},${v + 8},${v + 19})`
      x.fillRect(px + 2, py + 2, cw - 4, ch - 4)
      x.fillStyle = 'rgba(160,195,220,.07)'
      x.fillRect(px + 3, py + 3, cw - 6, 2)
      x.fillStyle = 'rgba(2,4,7,.24)'
      x.fillRect(px + 2, py + ch - 4, cw - 4, 2)
      if (r() > 0.68) {
        x.fillStyle = `rgba(5,8,12,${0.12 + r() * 0.16})`
        x.fillRect(px + 4 + r() * 20, py + 4, 10 + r() * 20, ch - 8)
      }
    }
  }
  softNoise(x, S, S, 19, 45, 0.07, true)
  x.strokeStyle = 'rgba(3,5,8,.86)'
  x.lineWidth = 4
  for (let j = 0; j <= rows; j++) { x.beginPath(); x.moveTo(0, j * ch); x.lineTo(S, j * ch); x.stroke() }
  const map = textureOf(T, c, { repeat: [1.2, 18] })
  return { map, bumpMap: map.clone() }
}

export function makeConcreteTexture(T, { base = '#1a2634', seed = 11, repeat = [1, 1], streaks = true, panel = 0 } = {}) {
  const S = 512, c = canvasOf(S, S), x = c.getContext('2d'), r = rng(seed)
  x.fillStyle = base
  x.fillRect(0, 0, S, S)
  for (let i = 0; i < 130; i++) {
    const px = r() * S, py = r() * S, rad = 12 + r() * 90
    const g = x.createRadialGradient(px, py, 0, px, py, rad)
    const light = r() > 0.52
    g.addColorStop(0, light ? `rgba(120,155,180,${r() * 0.1})` : `rgba(0,3,8,${0.08 + r() * 0.18})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = g
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2)
  }
  for (let i = 0; i < 7000; i++) {
    const v = 90 + Math.floor(r() * 90)
    x.fillStyle = `rgba(${v},${v + 8},${v + 15},${0.025 + r() * 0.055})`
    x.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 3)
  }
  if (streaks) {
    for (let i = 0; i < 34; i++) {
      const px = r() * S, py = r() * S * 0.45, len = 50 + r() * 300, w = 1 + r() * 9
      const g = x.createLinearGradient(0, py, 0, py + len)
      g.addColorStop(0, `rgba(2,5,9,${0.12 + r() * 0.28})`)
      g.addColorStop(0.5, `rgba(4,8,12,${r() * 0.2})`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      x.fillStyle = g
      x.fillRect(px, py, w, len)
    }
  }
  if (panel) {
    x.strokeStyle = 'rgba(2,5,9,.62)'
    x.lineWidth = 3
    for (let i = 0; i <= panel; i++) {
      x.beginPath(); x.moveTo((i / panel) * S, 0); x.lineTo((i / panel) * S, S); x.stroke()
    }
    x.beginPath(); x.moveTo(0, S * 0.5); x.lineTo(S, S * 0.5); x.stroke()
  }
  softNoise(x, S, S, seed + 1, 35, 0.04, false)
  return textureOf(T, c, { repeat })
}

export function makeMetalTexture(T, { base = '#273541', seed = 21, repeat = [1, 1], rust = 0.4, brushed = true } = {}) {
  const S = 512, c = canvasOf(S, S), x = c.getContext('2d'), r = rng(seed)
  x.fillStyle = base
  x.fillRect(0, 0, S, S)
  if (brushed) {
    for (let i = 0; i < 1800; i++) {
      const y = r() * S, len = 20 + r() * 220
      x.fillStyle = r() > 0.5 ? `rgba(190,220,240,${r() * 0.09})` : `rgba(0,0,0,${r() * 0.15})`
      x.fillRect(r() * S, y, len, 0.6 + r() * 1.4)
    }
  }
  for (let i = 0; i < 55 * rust; i++) {
    const px = r() * S, py = r() * S, rad = 4 + r() * 38
    const g = x.createRadialGradient(px, py, 0, px, py, rad)
    g.addColorStop(0, `rgba(${90 + r() * 50},${42 + r() * 28},18,${0.25 + r() * 0.3})`)
    g.addColorStop(0.55, `rgba(52,25,12,${0.12 + r() * 0.16})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = g
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2)
  }
  // Seams and weathered streaks.
  x.strokeStyle = 'rgba(3,7,11,.6)'
  x.lineWidth = 3
  for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(0, i * S / 4); x.lineTo(S, i * S / 4); x.stroke() }
  // rivets
  x.fillStyle = 'rgba(170,200,215,.38)'
  for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) {
    x.beginPath(); x.arc(24 + i * 66, 14 + j * S / 4, 2.7, 0, 7); x.fill()
  }
  for (let i = 0; i < 22; i++) {
    const px = r() * S, len = 50 + r() * 360
    const g = x.createLinearGradient(0, 0, 0, len)
    g.addColorStop(0, `rgba(3,6,10,${0.14 + r() * 0.26})`); g.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = g; x.fillRect(px, r() * 100, 2 + r() * 8, len)
  }
  softNoise(x, S, S, seed + 4, 50, 0.05, true)
  return textureOf(T, c, { repeat })
}

export function makeHazardTexture(T) {
  const c = canvasOf(256, 64), x = c.getContext('2d')
  x.fillStyle = '#d8a221'; x.fillRect(0, 0, 256, 64)
  x.fillStyle = '#0c1118'
  for (let i = -2; i < 12; i++) { polygon(x, [[i * 32, 0], [i * 32 + 16, 0], [i * 32 + 48, 64], [i * 32 + 32, 64]]); x.fill() }
  x.fillStyle = 'rgba(10,12,16,.36)'
  for (let i = 0; i < 14; i++) x.fillRect(Math.random() * 256, Math.random() * 64, 16, 1)
  return textureOf(T, c, { repeat: [1, 1] })
}

export function makeStripeTexture(T, color = '#cbd6e2', bg = '#0b1018') {
  const c = canvasOf(128, 256), x = c.getContext('2d')
  x.fillStyle = bg; x.fillRect(0, 0, 128, 256)
  x.fillStyle = color
  for (let i = -1; i < 5; i++) { x.save(); x.translate(0, i * 72); x.transform(1, -0.52, 0, 1, 0, 0); x.fillRect(0, 0, 128, 32); x.restore() }
  x.fillStyle = 'rgba(8,12,18,.35)'
  for (let i = 0; i < 30; i++) x.fillRect(Math.random() * 128, Math.random() * 256, 2 + Math.random() * 12, 1 + Math.random() * 4)
  return textureOf(T, c)
}

export function makeGrateTexture(T, warm = false) {
  const c = canvasOf(256, 256), x = c.getContext('2d')
  x.fillStyle = '#070b10'; x.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 9; i++) {
    const px = 12 + i * 28
    const g = x.createLinearGradient(px, 0, px + 13, 0)
    g.addColorStop(0, '#28333d'); g.addColorStop(0.45, '#697786'); g.addColorStop(1, '#18222b')
    x.fillStyle = g; x.fillRect(px, 8, 13, 240)
  }
  if (warm) {
    const g = x.createLinearGradient(0, 256, 0, 0)
    g.addColorStop(0, 'rgba(255,116,36,.35)'); g.addColorStop(1, 'rgba(255,170,70,0)')
    x.fillStyle = g; x.fillRect(0, 0, 256, 256)
  }
  return textureOf(T, c)
}

// ---------------------------------------------------------------------------
// Facade window atlases
// ---------------------------------------------------------------------------
export function makeWindowTextures(T, { seed = 1, style = 'office', cols = 8, rows = 14, repeat = [1, 1] } = {}) {
  const W = 512, H = 1024
  const base = canvasOf(W, H), bx = base.getContext('2d')
  const emis = canvasOf(W, H), ex = emis.getContext('2d')
  const r = rng(seed)
  const palettes = {
    office: ['#172b3a', '#213d50', '#19232f', '#0c131d'],
    residential: ['#27303a', '#1e2935', '#2f2523', '#141920'],
    megablock: ['#142133', '#1b2941', '#22213a', '#0b101b'],
    industrial: ['#18232a', '#1f3035', '#252e2f', '#10161b'],
    hotel: ['#201f35', '#25233e', '#192638', '#101321']
  }
  const walls = { office: '#0d1621', residential: '#151a23', megablock: '#0c1322', industrial: '#121b21', hotel: '#141426' }
  bx.fillStyle = walls[style] || walls.office
  bx.fillRect(0, 0, W, H)
  ex.fillStyle = '#000'
  ex.fillRect(0, 0, W, H)

  const lightSet = {
    office: ['#a6d5ed', '#77b6dc', '#e6d6aa', '#5f8ab5', '#aac9df'],
    residential: ['#ffd096', '#ffb563', '#e4e0c6', '#7fc7d9', '#ffc07f'],
    megablock: ['#73dcf3', '#ef5dad', '#9a91ff', '#dce9ff', '#64e0d8'],
    industrial: ['#a2c7c5', '#d5dfba', '#6ba5b8', '#e1a36d'],
    hotel: ['#ffbb87', '#80d6ef', '#d8b6ff', '#d7dff0', '#f66b9f']
  }
  const lights = lightSet[style] || lightSet.office
  const cellW = W / cols, cellH = H / rows

  // subtle facade panels, weathering and seams
  for (let i = 0; i < 60; i++) {
    bx.fillStyle = r() > 0.5 ? `rgba(125,160,190,${r() * 0.05})` : `rgba(0,0,0,${r() * 0.16})`
    bx.fillRect(r() * W, r() * H, 10 + r() * 70, 30 + r() * 180)
  }
  bx.strokeStyle = 'rgba(2,5,10,.45)'
  bx.lineWidth = 2
  for (let i = 1; i < cols; i++) { bx.beginPath(); bx.moveTo(i * cellW, 0); bx.lineTo(i * cellW, H); bx.stroke() }
  for (let j = 0; j < rows; j++) {
    const lineY = j * cellH
    bx.fillStyle = 'rgba(80,115,146,.14)'; bx.fillRect(0, lineY, W, 2)
    bx.fillStyle = 'rgba(0,0,0,.38)'; bx.fillRect(0, lineY + 2, W, 3)
  }

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const px = i * cellW, py = j * cellH
      let wx, wy, ww, wh
      if (style === 'office') { wx = px + cellW * 0.14; wy = py + cellH * 0.16; ww = cellW * 0.72; wh = cellH * 0.68 }
      else if (style === 'residential') { wx = px + cellW * 0.22; wy = py + cellH * 0.2; ww = cellW * 0.56; wh = cellH * 0.58 }
      else if (style === 'megablock') { wx = px + 3; wy = py + cellH * 0.12; ww = cellW - 6; wh = cellH * 0.74 }
      else if (style === 'industrial') { wx = px + cellW * 0.08; wy = py + cellH * 0.26; ww = cellW * 0.84; wh = cellH * 0.44 }
      else { wx = px + cellW * 0.16; wy = py + cellH * 0.14; ww = cellW * 0.68; wh = cellH * 0.72 }
      const litChance = style === 'office' ? 0.44 : style === 'residential' ? 0.36 : style === 'megablock' ? 0.5 : style === 'hotel' ? 0.4 : 0.28
      const lit = r() < litChance
      // dark glass
      const glassGrad = bx.createLinearGradient(wx, wy, wx + ww, wy + wh)
      glassGrad.addColorStop(0, '#0c1722'); glassGrad.addColorStop(0.5, '#192a3a'); glassGrad.addColorStop(1, '#070c13')
      bx.fillStyle = glassGrad
      bx.fillRect(wx, wy, ww, wh)
      // window frame
      bx.strokeStyle = 'rgba(5,9,14,.95)'; bx.lineWidth = 3
      bx.strokeRect(wx, wy, ww, wh)
      bx.fillStyle = 'rgba(113,155,186,.2)'
      bx.fillRect(wx - 2, wy + wh + 1, ww + 4, 3)
      // interior hints in the dark panes
      if (r() > 0.25) {
        bx.fillStyle = 'rgba(85,114,142,.1)'
        bx.fillRect(wx + ww * 0.08, wy + wh * (0.3 + r() * 0.4), ww * 0.7, 2)
      }
      if (lit) {
        const col = lights[Math.floor(r() * lights.length)]
        const power = 0.45 + r() * 0.55
        const g = ex.createLinearGradient(wx, wy, wx, wy + wh)
        g.addColorStop(0, col); g.addColorStop(1, '#272017')
        ex.globalAlpha = power; ex.fillStyle = g; ex.fillRect(wx + 2, wy + 2, ww - 4, wh - 4); ex.globalAlpha = 1
        // brighter at window top like a blind catching interior light
        ex.fillStyle = 'rgba(255,255,255,.22)'; ex.fillRect(wx + ww * 0.1, wy + wh * 0.09, ww * 0.6, 3)
        // blinds, curtains or silhouette
        const kind = r()
        if (kind < 0.26) {
          ex.fillStyle = 'rgba(0,0,0,.34)'
          for (let k = 0; k < 6; k++) ex.fillRect(wx + 3, wy + 4 + k * (wh - 8) / 6, ww - 6, 2)
        } else if (kind < 0.5) {
          ex.fillStyle = 'rgba(0,0,0,.35)'
          ex.fillRect(wx + ww * 0.58, wy + 3, ww * 0.4, wh - 5)
          ex.fillStyle = 'rgba(5,8,15,.55)'
          ex.beginPath(); ex.arc(wx + ww * 0.3, wy + wh * 0.66, Math.min(ww, wh) * 0.12, 0, 7); ex.fill()
          ex.fillRect(wx + ww * 0.21, wy + wh * 0.76, ww * 0.2, wh * 0.24)
        }
        bx.globalAlpha = 0.42; bx.fillStyle = col; bx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4); bx.globalAlpha = 1
        // mullions
        ex.fillStyle = '#03070c'; ex.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh)
        bx.fillStyle = '#03070c'; bx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh)
      } else {
        // faint cold reflection
        bx.fillStyle = 'rgba(45,82,110,.12)'
        polygon(bx, [[wx + 3, wy + wh * 0.7], [wx + ww - 3, wy + 10], [wx + ww - 3, wy + wh * 0.4], [wx + 3, wy + wh * 0.9]])
        bx.fill()
      }
    }
  }
  // Grime run-off
  for (let i = 0; i < 22; i++) {
    const px = r() * W, py = r() * H * 0.5, len = 80 + r() * 360
    const g = bx.createLinearGradient(0, py, 0, py + len)
    g.addColorStop(0, `rgba(2,5,8,${0.1 + r() * 0.22})`); g.addColorStop(1, 'rgba(0,0,0,0)')
    bx.fillStyle = g; bx.fillRect(px, py, 2 + r() * 12, len)
  }
  // occasional neon accretion on facade edges (very subtle)
  if (style === 'megablock' || style === 'hotel') {
    const c = style === 'megablock' ? '70,220,245' : '240,85,175'
    bx.fillStyle = `rgba(${c},.16)`; ex.fillStyle = `rgba(${c},.6)`
    bx.fillRect(W - 6, 0, 6, H); ex.fillRect(W - 4, 0, 4, H)
  }
  return {
    map: textureOf(T, base, { repeat }),
    emissiveMap: textureOf(T, emis, { repeat })
  }
}

// ---------------------------------------------------------------------------
// Signage
// ---------------------------------------------------------------------------
function fitFont(x, text, maxWidth, size, family, weight = 900) {
  let s = size
  for (let i = 0; i < 16; i++) {
    x.font = `${weight} ${Math.round(s)}px ${family}`
    if (x.measureText(text).width <= maxWidth) break
    s *= 0.93
  }
  return Math.round(s)
}

function glowText(x, text, cx, cy, size, color, { family = FONT_DISPLAY, glow = true, weight = 900, stroke = null, maxWidth = 9999, align = 'center' } = {}) {
  const s = fitFont(x, text, maxWidth, size, family, weight)
  x.font = `${weight} ${s}px ${family}`
  x.textAlign = align; x.textBaseline = 'middle'
  if (glow) {
    x.shadowColor = color; x.shadowBlur = s * 0.32
    x.fillStyle = color; x.fillText(text, cx, cy)
    x.shadowBlur = s * 0.12; x.fillText(text, cx, cy)
  }
  x.shadowBlur = 0
  x.fillStyle = color; x.fillText(text, cx, cy)
  if (stroke) { x.lineWidth = Math.max(1, s * 0.022); x.strokeStyle = stroke; x.strokeText(text, cx, cy) }
  if (glow) { x.fillStyle = 'rgba(255,255,255,.45)'; x.fillText(text, cx, cy - s * 0.012) }
  return s
}

export function makeSignTexture(T, opts = {}) {
  const {
    width = 1024, height = 320, lines = ['NEON'], sub = '', color = '#ffc46b', color2 = null,
    subColor = null, bg = '#07101a', border = null, vertical = false, fontSize = null, subSize = null,
    font = 'display', glow = true, seal = null, transparent = false, bg2 = null, wear = 0.6,
    align = 'center', lineGap = 0.92, sideMarks = true, scan = false, subFamily = null, latinShadow = null
  } = opts
  const fam = font === 'jp' ? FONT_JP : font === 'cn' ? FONT_CN : font === 'serif' ? FONT_SERIF : FONT_DISPLAY
  const sfam = subFamily || (font === 'jp' ? FONT_JP : font === 'cn' ? FONT_CN : FONT_DISPLAY)
  const c = canvasOf(width, height), x = c.getContext('2d'), r = rng(width + height + (lines[0] || '').length * 7)
  if (!transparent) {
    const g = x.createLinearGradient(0, 0, 0, height)
    g.addColorStop(0, bg2 || bg); g.addColorStop(1, bg)
    x.fillStyle = g; x.fillRect(0, 0, width, height)
    // dark acrylic vignette + faint inner glow
    const vg = x.createRadialGradient(width * 0.5, height * 0.48, 0, width * 0.5, height * 0.48, Math.max(width, height) * 0.72)
    vg.addColorStop(0, 'rgba(50,72,92,.14)'); vg.addColorStop(1, 'rgba(0,0,0,.3)')
    x.fillStyle = vg; x.fillRect(0, 0, width, height)
    if (border) {
      x.strokeStyle = border; x.lineWidth = Math.max(3, Math.min(width, height) * 0.022)
      roundRect(x, 8, 8, width - 16, height - 16, Math.min(width, height) * 0.07); x.stroke()
      x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 2
      roundRect(x, 16, 16, width - 32, height - 32, Math.min(width, height) * 0.05); x.stroke()
    }
    if (sideMarks) {
      x.strokeStyle = color; x.globalAlpha = 0.55; x.lineWidth = 3
      const m = Math.min(width, height) * 0.075
      for (const [sx, sy] of [[20, 20], [width - 20, 20], [20, height - 20], [width - 20, height - 20]]) {
        x.beginPath(); x.moveTo(sx, sy + (sy < height / 2 ? m : -m)); x.lineTo(sx, sy); x.lineTo(sx + (sx < width / 2 ? m : -m), sy); x.stroke()
      }
      x.globalAlpha = 1
    }
    if (wear > 0) {
      // rain streaks, grime at the bottom edge and salt bloom
      for (let i = 0; i < Math.round(14 * wear); i++) {
        const px = r() * width, py = r() * height * 0.5, len = 20 + r() * height * 0.5
        const sg = x.createLinearGradient(0, py, 0, py + len)
        sg.addColorStop(0, `rgba(2,5,9,${0.08 + r() * 0.22})`); sg.addColorStop(1, 'rgba(0,0,0,0)')
        x.fillStyle = sg; x.fillRect(px, py, 1 + r() * 5, len)
      }
      const bgGrad = x.createLinearGradient(0, height * 0.76, 0, height)
      bgGrad.addColorStop(0, 'rgba(0,0,0,0)'); bgGrad.addColorStop(1, 'rgba(0,0,0,.42)')
      x.fillStyle = bgGrad; x.fillRect(0, 0, width, height)
    }
  }
  if (scan) {
    x.fillStyle = 'rgba(180,230,255,.055)'
    for (let yy = 0; yy < height; yy += 8) x.fillRect(0, yy, width, 2)
  }

  const padX = width * 0.075
  const usableW = width - padX * 2
  const sealW = seal ? Math.min(width * 0.16, height * 0.42) : 0
  if (seal) {
    const sx = width - padX - sealW * 0.8, sy = height * 0.62, sw = sealW * 0.74, sh = height * 0.25
    x.fillStyle = '#b8271f'; roundRect(x, sx, sy, sw, sh, 5); x.fill()
    x.strokeStyle = 'rgba(255,220,180,.45)'; x.lineWidth = 2; roundRect(x, sx + 4, sy + 4, sw - 8, sh - 8, 3); x.stroke()
    glowText(x, seal, sx + sw / 2, sy + sh / 2, Math.min(sw * 0.72, sh * 0.72), '#ffe9c5', { family: FONT_CN, glow: false })
  }

  if (vertical) {
    const text = lines[0] || ''
    const chars = [...text]
    const subH = sub ? height * 0.13 : 0
    const top = height * 0.075
    const cellH = (height - top - height * 0.07 - subH) / Math.max(1, chars.length)
    const size = fontSize || Math.min(width * 0.68, cellH * 0.94)
    chars.forEach((ch, i) => {
      glowText(x, ch, width / 2, top + cellH * (i + 0.5), size, i === chars.length - 1 && color2 ? color2 : color, { family: fam, glow, maxWidth: usableW })
    })
    if (sub) {
      glowText(x, sub, width / 2, height - subH * 0.7, subSize || Math.min(subH * 0.58, width * 0.13), subColor || color, { family: sfam, glow: false, weight: 700, maxWidth: usableW })
    }
  } else {
    const all = lines.filter(Boolean)
    const subH = sub ? height * 0.19 : 0
    const usableH = height * 0.87 - subH
    const rowH = usableH / all.length
    const mainSize = fontSize || Math.min(height * 0.62, rowH * 0.94 / 0.9)
    all.forEach((line, i) => {
      const cy = height * 0.065 + rowH * (i + 0.5) - (sub ? subH * 0.05 : 0)
      glowText(x, line, align === 'left' ? padX + usableW * 0.25 : width / 2, cy, mainSize, i === 0 ? color : (color2 || color), { family: fam, glow, maxWidth: usableW - sealW, weight: 900 })
    })
    if (sub) {
      glowText(x, sub, width / 2, height * 0.84, subSize || Math.min(height * 0.135, usableH * 0.27), subColor || color, { family: sfam, glow: false, weight: 600, maxWidth: usableW })
    }
  }
  if (latinShadow) {
    x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(0, height - 5, width, 5)
  }
  return textureOf(T, c, { anisotropy: 8 })
}

// ---------------------------------------------------------------------------
// Hologram / billboard artwork
// ---------------------------------------------------------------------------
export function makeHoloTexture(T, kind = 'idol') {
  const transparent = true
  let W = 640, H = 1024
  if (kind === 'brand') { W = 1024; H = 512 }
  if (kind === 'koi') { W = 640; H = 640 }
  if (kind === 'hotel') { W = 512; H = 1024 }
  if (kind === 'ramen') { W = 768; H = 384 }
  if (kind === 'orbit') { W = 640; H = 640 }
  const c = canvasOf(W, H), x = c.getContext('2d')
  x.clearRect(0, 0, W, H)
  const cyan = '#74e8ff', pink = '#ff5fab', orange = '#ffb35f', pale = '#d9f5ff'

  const scanlines = (alpha = 0.09) => {
    x.fillStyle = `rgba(125,220,255,${alpha})`
    for (let yy = 0; yy < H; yy += 6) x.fillRect(0, yy, W, 1.5)
  }
  const brackets = () => {
    x.strokeStyle = cyan; x.lineWidth = 3; x.globalAlpha = 0.7
    const m = 34
    for (const [px, py, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
      x.beginPath(); x.moveTo(px, py + sy * 34); x.lineTo(px, py); x.lineTo(px + sx * 34, py); x.stroke()
    }
    x.globalAlpha = 1
  }

  if (kind === 'idol') {
    // a geometric "digital geisha" transmission — original vector artwork
    x.save()
    const g = x.createRadialGradient(W / 2, H * 0.31, 10, W / 2, H * 0.33, 320)
    g.addColorStop(0, 'rgba(73,214,255,.17)'); g.addColorStop(0.56, 'rgba(255,70,165,.09)'); g.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = g; x.fillRect(0, 0, W, H)
    // halo rings
    for (let k = 0; k < 3; k++) {
      x.strokeStyle = k === 1 ? pink : cyan; x.globalAlpha = [0.75, 0.38, 0.22][k]; x.lineWidth = [4, 2, 1.5][k]
      x.beginPath(); x.arc(W / 2, 286, 206 + k * 13, 0.35 + k * 0.5, Math.PI * 1.68 + k * 0.2); x.stroke()
    }
    x.globalAlpha = 1
    // shoulders / kimono collar
    x.fillStyle = 'rgba(13,29,56,.76)'; x.strokeStyle = cyan; x.lineWidth = 4
    polygon(x, [[60, 720], [175, 560], [246, 505], [394, 505], [468, 560], [590, 720], [520, 880], [120, 880]]); x.fill(); x.stroke()
    x.strokeStyle = pink; x.lineWidth = 5
    x.beginPath(); x.moveTo(225, 522); x.lineTo(322, 672); x.lineTo(422, 522); x.stroke()
    x.beginPath(); x.moveTo(284, 610); x.lineTo(352, 610); x.lineTo(352, 880); x.stroke()
    x.fillStyle = 'rgba(255,74,147,.28)'; polygon(x, [[318, 672], [404, 600], [452, 705], [330, 830]]); x.fill()
    // neck
    x.fillStyle = 'rgba(217,235,250,.8)'; polygon(x, [[276, 448], [362, 448], [384, 535], [256, 535]]); x.fill()
    // face
    x.fillStyle = 'rgba(230,240,252,.93)'; x.strokeStyle = cyan; x.lineWidth = 4
    x.beginPath(); x.ellipse(W / 2, 292, 132, 174, 0, 0, Math.PI * 2); x.fill(); x.stroke()
    // hair silhouette
    x.fillStyle = '#0b1f39'; x.strokeStyle = cyan; x.lineWidth = 5
    x.beginPath(); x.moveTo(188, 280); x.bezierCurveTo(142, 95, 262, 48, 326, 68); x.bezierCurveTo(456, 30, 528, 180, 450, 302)
    x.bezierCurveTo(448, 220, 413, 160, 352, 140); x.bezierCurveTo(288, 178, 240, 190, 188, 280); x.closePath(); x.fill(); x.stroke()
    // side hair locks
    for (const s of [-1, 1]) {
      x.save(); x.translate(W / 2 + s * 148, 368); x.rotate(s * 0.18)
      x.fillStyle = '#0b1f39'; x.strokeStyle = cyan; x.lineWidth = 4
      roundRect(x, -24, -30, 48, 185, 24); x.fill(); x.stroke()
      x.strokeStyle = pink; x.lineWidth = 3
      for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(-12, i * 36 + 8); x.lineTo(10, i * 36 + 22); x.stroke() }
      x.restore()
    }
    // eyes: fine angle, luminous iris
    for (const s of [-1, 1]) {
      const cx = W / 2 + s * 52
      x.strokeStyle = '#0a1c35'; x.lineWidth = 6; x.lineCap = 'round'
      x.beginPath(); x.moveTo(cx - 30, 276); x.quadraticCurveTo(cx, 258, cx + 30, 272); x.stroke()
      x.fillStyle = '#061428'; x.beginPath(); x.ellipse(cx, 307, 29, 13, s * 0.1, 0, 7); x.fill()
      x.fillStyle = s < 0 ? cyan : pink; x.shadowColor = x.fillStyle; x.shadowBlur = 12
      x.beginPath(); x.ellipse(cx + s * 2, 307, 13, 11, 0, 0, 7); x.fill(); x.shadowBlur = 0
      x.fillStyle = '#f3fbff'; x.beginPath(); x.arc(cx - 4, 302, 3, 0, 7); x.fill()
      x.strokeStyle = '#163b63'; x.lineWidth = 4
      x.beginPath(); x.moveTo(cx - 34, 270); x.quadraticCurveTo(cx, 250, cx + 36, 268); x.stroke()
    }
    x.strokeStyle = '#43648a'; x.lineWidth = 3; x.beginPath(); x.moveTo(W / 2 - 7, 330); x.lineTo(W / 2 - 14, 354); x.lineTo(W / 2 + 5, 357); x.stroke()
    x.fillStyle = '#c93258'; x.shadowColor = pink; x.shadowBlur = 12
    x.beginPath(); x.moveTo(W / 2 - 26, 390); x.quadraticCurveTo(W / 2, 374, W / 2 + 26, 390); x.quadraticCurveTo(W / 2, 412, W / 2 - 26, 390); x.fill(); x.shadowBlur = 0
    // cyber cheek circuitry
    for (const s of [-1, 1]) {
      x.strokeStyle = s < 0 ? pink : cyan; x.lineWidth = 3
      for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(W / 2 + s * (76 + i * 10), 350 + i * 10); x.lineTo(W / 2 + s * (98 + i * 10), 350 + i * 10); x.stroke() }
      x.fillStyle = s < 0 ? pink : cyan; x.beginPath(); x.arc(W / 2 + s * 112, 372, 4, 0, 7); x.fill()
    }
    // headset and antenna ornaments
    x.strokeStyle = cyan; x.lineWidth = 4; x.beginPath(); x.arc(W / 2, 298, 180, 0.25, 0.92); x.stroke()
    for (const [px, py] of [[W / 2 - 158, 218], [W / 2 + 158, 218]]) { x.fillStyle = orange; x.shadowColor = orange; x.shadowBlur = 16; x.beginPath(); x.arc(px, py, 9, 0, 7); x.fill() }
    x.shadowBlur = 0
    // typography block
    glowText(x, 'NEO TOKYO', W / 2, 626, 68, cyan, { family: FONT_DISPLAY, glow: true, maxWidth: W * 0.78 })
    glowText(x, '2099', W / 2, 760, 156, pink, { family: FONT_DISPLAY, glow: true, maxWidth: W * 0.83 })
    x.fillStyle = 'rgba(220,245,255,.8)'; x.fillRect(W * 0.17, 842, W * 0.66, 2)
    glowText(x, '電 脳 歌 姫  /  D I G I T A L   S O U L', W / 2, 878, 23, pale, { family: FONT_CN, glow: false, weight: 600, maxWidth: W * 0.8 })
    // barcode
    const rb = rng(8)
    for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(185,235,255,.65)'; x.fillRect(W * 0.28 + i * 9, 916, 2 + rb() * 4, 38) }
    glowText(x, '2 0 9 9 - 0 2 1 7', W / 2, 976, 20, cyan, { family: FONT_DISPLAY, glow: false, weight: 600 })
    x.restore()
  } else if (kind === 'brand') {
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, 'rgba(20,69,112,.16)'); g.addColorStop(1, 'rgba(97,20,79,.18)')
    x.fillStyle = g; x.fillRect(0, 0, W, H)
    x.strokeStyle = cyan; x.lineWidth = 4; x.beginPath(); x.arc(150, 190, 104, 0, 7); x.stroke()
    x.strokeStyle = pink; x.lineWidth = 8; x.beginPath(); x.arc(150, 190, 73, 0.45, 4.8); x.stroke()
    glowText(x, 'N', 150, 192, 120, pale, { family: FONT_DISPLAY, glow: true })
    glowText(x, 'NEON DISTRICT', 138, 350, 54, cyan, { family: FONT_DISPLAY, glow: true, maxWidth: 720 })
    glowText(x, '2099', 800, 200, 260, pink, { family: FONT_DISPLAY, glow: true, maxWidth: 600 })
    glowText(x, '新東京  /  夜の街  /  OPEN FOREVER', 625, 380, 32, pale, { family: FONT_CN, glow: false, weight: 600, maxWidth: 980 })
    x.fillStyle = 'rgba(115,225,255,.55)'; x.fillRect(304, 82, 660, 2); x.fillRect(304, 430, 660, 2)
  } else if (kind === 'koi') {
    // an original stylised koi hologram, drawn with bezier ribbons
    x.save(); x.translate(W / 2, H / 2)
    x.strokeStyle = 'rgba(112,229,255,.42)'; x.lineWidth = 3
    for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse(0, 0, 120 + i * 42, 86 + i * 34, -0.32, 0.3, Math.PI * 1.72); x.stroke() }
    x.rotate(-0.35)
    const koiGrad = x.createLinearGradient(-200, 0, 220, 0)
    koiGrad.addColorStop(0, 'rgba(255,102,76,.92)'); koiGrad.addColorStop(0.5, 'rgba(255,178,80,.9)'); koiGrad.addColorStop(1, 'rgba(255,235,215,.8)')
    x.fillStyle = koiGrad; x.shadowColor = orange; x.shadowBlur = 28
    x.beginPath(); x.moveTo(-260, 40)
    x.bezierCurveTo(-190, -110, -36, -154, 122, -92); x.bezierCurveTo(190, -64, 240, -40, 286, -90)
    x.bezierCurveTo(266, -38, 244, 6, 206, 32); x.bezierCurveTo(258, 38, 288, 76, 300, 120)
    x.bezierCurveTo(236, 98, 180, 72, 116, 86); x.bezierCurveTo(-24, 134, -174, 108, -260, 40); x.closePath(); x.fill()
    x.shadowBlur = 0
    // white/ink patches
    x.fillStyle = 'rgba(232,251,255,.88)'
    x.beginPath(); x.ellipse(36, -50, 66, 42, 0.1, 0, 7); x.fill()
    x.beginPath(); x.ellipse(-112, 28, 48, 54, -0.25, 0, 7); x.fill()
    x.fillStyle = 'rgba(14,26,53,.9)'; x.beginPath(); x.ellipse(112, 18, 39, 50, 0.2, 0, 7); x.fill(); x.beginPath(); x.ellipse(-174, 16, 26, 36, 0.1, 0, 7); x.fill()
    // fins
    x.strokeStyle = cyan; x.lineWidth = 5; x.fillStyle = 'rgba(80,198,236,.34)'
    x.beginPath(); x.moveTo(12, -62); x.quadraticCurveTo(88, -168, 142, -136); x.quadraticCurveTo(110, -62, 74, -36); x.closePath(); x.fill(); x.stroke()
    x.beginPath(); x.moveTo(-18, 76); x.quadraticCurveTo(22, 154, 74, 170); x.quadraticCurveTo(72, 96, 46, 58); x.closePath(); x.fill(); x.stroke()
    x.strokeStyle = 'rgba(255,235,218,.62)'; x.lineWidth = 3
    for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(64, -10 + i * 14, 36 - i * 2, -0.9, 0.7); x.stroke() }
    x.fillStyle = '#071124'; x.beginPath(); x.arc(208, -14, 16, 0, 7); x.fill()
    x.fillStyle = cyan; x.shadowColor = cyan; x.shadowBlur = 12; x.beginPath(); x.arc(211, -14, 9, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(213, -18, 3, 0, 7); x.fill(); x.shadowBlur = 0
    x.strokeStyle = cyan; x.lineWidth = 4; x.beginPath(); x.moveTo(286, -90); x.quadraticCurveTo(322, -128, 346, -96); x.stroke()
    x.restore()
    glowText(x, '錦 鯉', W / 2, H - 82, 56, cyan, { family: FONT_JP, glow: true })
    glowText(x, 'LUCKY DATA STREAM  /  K O I - 0 7', W / 2, H - 32, 21, pale, { family: FONT_DISPLAY, glow: false, weight: 600 })
  } else if (kind === 'hotel') {
    x.strokeStyle = cyan; x.lineWidth = 3; x.strokeRect(28, 28, W - 56, H - 56)
    x.strokeStyle = pink; x.lineWidth = 2; x.strokeRect(42, 42, W - 84, H - 84)
    x.strokeStyle = cyan; x.lineWidth = 5
    x.beginPath(); x.moveTo(W / 2, 86); x.lineTo(W / 2 + 46, 142); x.lineTo(W / 2, 198); x.lineTo(W / 2 - 46, 142); x.closePath(); x.stroke()
    x.fillStyle = 'rgba(255,88,170,.35)'; x.fill()
    glowText(x, 'N', W / 2, 143, 64, pale, { family: FONT_DISPLAY, glow: false })
    ;['N', 'O', 'V', 'A'].forEach((ch, i) => glowText(x, ch, W / 2, 286 + i * 142, 144, i % 2 ? pink : cyan, { family: FONT_DISPLAY, glow: true, maxWidth: W * 0.7 }))
    glowText(x, 'H O T E L', W / 2, 868, 32, pale, { family: FONT_DISPLAY, glow: false, weight: 600 })
    x.fillStyle = 'rgba(111,228,255,.5)'; x.fillRect(92, 900, W - 184, 2)
    glowText(x, '空室あり  /  VACANCY', W / 2, 936, 31, orange, { family: FONT_CN, glow: true, weight: 700, maxWidth: W * 0.8 })
    glowText(x, '24F — SKY LOBBY — 02:17', W / 2, 976, 19, pale, { family: FONT_DISPLAY, glow: false, weight: 600 })
  } else if (kind === 'ramen') {
    glowText(x, '夜鳴拉麺', W / 2, 110, 98, orange, { family: FONT_CN, glow: true, maxWidth: W * 0.85 })
    glowText(x, 'NIGHTINGALE RAMEN', W / 2, 202, 43, pale, { family: FONT_DISPLAY, glow: true, maxWidth: W * 0.82 })
    x.strokeStyle = pink; x.lineWidth = 4; x.beginPath(); x.moveTo(120, 244); x.lineTo(W - 120, 244); x.stroke()
    glowText(x, '深夜営業  /  OPEN UNTIL 04:00', W / 2, 306, 31, cyan, { family: FONT_CN, glow: false, weight: 600, maxWidth: W * 0.85 })
  } else if (kind === 'orbit') {
    x.save(); x.translate(W / 2, H / 2)
    for (let i = 0; i < 5; i++) {
      x.strokeStyle = i % 2 ? pink : cyan; x.globalAlpha = 0.7 - i * 0.07; x.lineWidth = 3
      x.beginPath(); x.ellipse(0, 0, 84 + i * 42, 48 + i * 16, i * 0.35, 0, Math.PI * 2); x.stroke()
    }
    x.globalAlpha = 1
    const bg = x.createRadialGradient(-20, -20, 5, 0, 0, 82); bg.addColorStop(0, pale); bg.addColorStop(0.55, cyan); bg.addColorStop(1, '#133a7e')
    x.fillStyle = bg; x.shadowColor = cyan; x.shadowBlur = 26; x.beginPath(); x.arc(0, 0, 72, 0, 7); x.fill(); x.shadowBlur = 0
    x.strokeStyle = 'rgba(6,22,58,.6)'; x.lineWidth = 4
    for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(0, -18 + i * 18, 70, 15, 0.12, 0, 7); x.stroke() }
    for (let i = 0; i < 3; i++) { x.fillStyle = i === 0 ? orange : pink; x.beginPath(); x.arc(290 * Math.cos(i * 2.1 + 0.4), 96 * Math.sin(i * 2.1 + 0.4), 13, 0, 7); x.fill() }
    x.restore()
    glowText(x, 'ORBITAL', W / 2, 46, 48, cyan, { family: FONT_DISPLAY, glow: true })
    glowText(x, 'A NEW DAY AT 02:17', W / 2, H - 48, 25, pale, { family: FONT_DISPLAY, glow: false, weight: 600 })
  }
  scanlines()
  brackets()
  return textureOf(T, c, { anisotropy: 8 })
}

// ---------------------------------------------------------------------------
// Shop paper, food and product art
// ---------------------------------------------------------------------------
export function makeVendingTexture(T) {
  const W = 512, H = 1024, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(79)
  x.fillStyle = '#07111c'; x.fillRect(0, 0, W, H)
  const hg = x.createLinearGradient(0, 0, W, 140); hg.addColorStop(0, '#0d92a8'); hg.addColorStop(0.55, '#154568'); hg.addColorStop(1, '#d63482')
  x.fillStyle = hg; x.fillRect(18, 18, W - 36, 124)
  glowText(x, 'SYNTH', 30 + 150, 68, 76, '#e9faff', { family: FONT_DISPLAY, glow: false, maxWidth: 250 })
  glowText(x, 'DRINKS // 2099', W - 34, 88, 26, '#ffdc9d', { family: FONT_DISPLAY, glow: false, align: 'left', maxWidth: 210 })
  x.fillStyle = 'rgba(230,249,255,.24)'; x.fillRect(18, 142, W - 36, 4)
  // glass in front of products
  const glassG = x.createLinearGradient(40, 160, 430, 650); glassG.addColorStop(0, '#18354c'); glassG.addColorStop(0.5, '#0d2032'); glassG.addColorStop(1, '#07121e')
  x.fillStyle = glassG; x.fillRect(28, 168, W - 56, 525)
  const products = ['#ef5f8f', '#f4b650', '#5cd8e1', '#d9f5ff', '#8f77f2', '#f1543d', '#64d69e', '#ffd77d']
  const rows = 4, cols = 5
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const px = 48 + i * 85, py = 196 + j * 125, col = products[Math.floor(r() * products.length)]
    const can = r() > 0.35
    const g = x.createLinearGradient(px, py, px + 52, py + 96)
    g.addColorStop(0, '#f7fdff'); g.addColorStop(0.16, col); g.addColorStop(0.72, col); g.addColorStop(1, '#06101a')
    x.fillStyle = g
    if (can) { roundRect(x, px + 6, py + 18, 48, 80, 8); x.fill() } else { roundRect(x, px + 10, py + 16, 38, 78, 13); x.fill(); x.fillStyle = col; x.fillRect(px + 20, py + 2, 18, 22) }
    x.fillStyle = 'rgba(2,8,14,.6)'; x.fillRect(px + (can ? 12 : 16), py + (can ? 42 : 48), can ? 36 : 26, 18)
    x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(px + (can ? 12 : 16), py + (can ? 30 : 35), 4, 50)
    glowText(x, can ? 'SYNTH' : 'AOI', px + 30, py + 52, 11, '#ecfbff', { family: FONT_DISPLAY, glow: false })
    x.fillStyle = '#9cecff'; x.fillRect(px + 8, py + 103, 44, 4)
    glowText(x, ['120', '150', '180', '200', '220'][i], px + 30, py + 118, 14, '#bfe6f6', { family: FONT_DISPLAY, glow: false })
  }
  // reflections over the glass
  x.save(); x.globalCompositeOperation = 'lighter'
  const rg = x.createLinearGradient(0, 180, W, 660); rg.addColorStop(0, 'rgba(125,220,255,.14)'); rg.addColorStop(0.4, 'rgba(255,255,255,.02)'); rg.addColorStop(1, 'rgba(255,90,175,.09)')
  x.fillStyle = rg; polygon(x, [[30, 170], [180, 170], [82, 690], [30, 690]]); x.fill()
  x.restore()
  // control strip
  x.fillStyle = '#0d1d2b'; x.fillRect(26, 706, W - 52, 132)
  glowText(x, 'SELECT', 92, 733, 20, '#91e9f6', { family: FONT_DISPLAY, glow: false })
  for (let i = 0; i < 6; i++) { x.fillStyle = i === 2 ? '#ffd485' : '#1c4e62'; roundRect(x, 46 + i * 70, 752, 52, 34, 5); x.fill(); glowText(x, String(i + 1), 72 + i * 70, 770, 20, '#dff7ff', { family: FONT_DISPLAY, glow: false }) }
  x.fillStyle = '#ffbc5f'; roundRect(x, 52, 800, 190, 26, 4); x.fill(); x.fillStyle = '#08111a'; glowText(x, 'IC CARD  /  TAP', 147, 813, 16, '#08111a', { family: FONT_DISPLAY, glow: false })
  x.fillStyle = '#182836'; roundRect(x, 360, 746, 114, 72, 8); x.fill(); x.fillStyle = '#5ff0c0'; x.fillRect(372, 758, 90, 24); x.fillStyle = '#071018'; x.fillRect(404, 787, 26, 5)
  x.fillStyle = '#050c14'; roundRect(x, 48, 862, W - 96, 112, 12); x.fill()
  x.strokeStyle = 'rgba(130,220,240,.3)'; x.lineWidth = 3; roundRect(x, 48, 862, W - 96, 112, 12); x.stroke()
  glowText(x, 'PUSH', W / 2, 916, 26, '#82c8dc', { family: FONT_DISPLAY, glow: false })
  // grime at base
  const bg = x.createLinearGradient(0, 900, 0, H); bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(1, 'rgba(0,0,0,.55)')
  x.fillStyle = bg; x.fillRect(0, 900, W, 124)
  return textureOf(T, c)
}

export function makeMenuTexture(T) {
  const W = 1024, H = 512, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(140)
  // dark cedar board
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2a1a13'); bg.addColorStop(1, '#160f0c')
  x.fillStyle = bg; x.fillRect(0, 0, W, H)
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '130,83,45' : '5,3,2'},${r() * 0.14})`; x.fillRect(0, r() * H, W, 1 + r() * 4) }
  const items = [
    ['醤油拉麺', '950円', '#f1dfb9'], ['味噌拉麺', '1050円', '#f4d49c'], ['塩拉麺', '900円', '#f6ead0'], ['豚骨拉麺', '1050円', '#eed5a9'],
    ['替玉', '150円', '#f1dfb9'], ['焼餃子', '450円', '#f4d49c'], ['瓶ビール', '650円', '#e9efcc'], ['烏龍茶', '300円', '#e8e0c8']
  ]
  const sw = (W - 80) / 8
  items.forEach(([name, price, paper], i) => {
    const px = 40 + i * sw + 6, py = 28, w = sw - 12, h = H - 56
    x.save()
    x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 12; x.shadowOffsetY = 5
    x.fillStyle = paper; x.fillRect(px, py, w, h)
    x.restore()
    x.fillStyle = 'rgba(98,62,32,.18)'; x.fillRect(px, py, w, 8); x.fillRect(px, py + h - 8, w, 8)
    x.strokeStyle = 'rgba(77,42,22,.25)'; x.lineWidth = 2; x.strokeRect(px + 12, py + 14, w - 24, h - 28)
    // vertical dish name
    const chars = [...name]
    const cellH = Math.min(68, (h - 150) / chars.length)
    chars.forEach((ch, j) => glowText(x, ch, px + w / 2, py + 58 + j * cellH, Math.min(58, cellH * 0.9), '#241711', { family: FONT_JP, glow: false, weight: 800 }))
    // red seal + price
    x.fillStyle = '#a83125'; x.beginPath(); x.arc(px + w / 2, py + h - 118, 25, 0, 7); x.fill()
    glowText(x, i < 4 ? '麺' : i < 6 ? '肴' : '飲', px + w / 2, py + h - 118, 30, '#ffe8c6', { family: FONT_JP, glow: false, weight: 800 })
    glowText(x, price, px + w / 2, py + h - 54, 26, '#2b1810', { family: FONT_JP, glow: false, weight: 800, maxWidth: w - 22 })
  })
  // warm edge lighting baked subtly
  const eg = x.createLinearGradient(0, 0, W, 0); eg.addColorStop(0, 'rgba(255,156,66,.15)'); eg.addColorStop(0.5, 'rgba(255,200,120,.03)'); eg.addColorStop(1, 'rgba(255,156,66,.12)')
  x.fillStyle = eg; x.fillRect(0, 0, W, H)
  return textureOf(T, c)
}

export function makeNorenTexture(T, char, { color = '#d44620', ink = '#fff1d6', seed = 1 } = {}) {
  const W = 256, H = 512, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(seed + 11)
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#e55a24'); g.addColorStop(0.5, color); g.addColorStop(1, '#9e2b19')
  x.fillStyle = g; x.fillRect(0, 0, W, H)
  // woven noise
  for (let i = 0; i < 2500; i++) { x.fillStyle = r() > 0.5 ? 'rgba(255,190,135,.08)' : 'rgba(48,7,2,.09)'; x.fillRect(r() * W, r() * H, 1 + r() * 4, 1 + r() * 2) }
  // rod sleeve
  x.fillStyle = 'rgba(62,18,10,.5)'; x.fillRect(0, 0, W, 36)
  x.fillStyle = 'rgba(255,208,150,.25)'; x.fillRect(0, 35, W, 3)
  x.fillStyle = 'rgba(30,8,5,.42)'; x.fillRect(0, H - 42, W, 42)
  // small crest top-left
  x.strokeStyle = ink; x.lineWidth = 5; x.globalAlpha = 0.8
  x.beginPath(); x.arc(W / 2, 82, 25, 0, 7); x.stroke(); x.beginPath(); x.moveTo(W / 2 - 25, 82); x.lineTo(W / 2 + 25, 82); x.stroke(); x.globalAlpha = 1
  glowText(x, char, W / 2, H * 0.54, 172, ink, { family: FONT_JP, glow: false, weight: 900, maxWidth: W * 0.8 })
  // water stain near the hem
  const wg = x.createLinearGradient(0, H - 100, 0, H); wg.addColorStop(0, 'rgba(30,6,4,0)'); wg.addColorStop(1, 'rgba(30,6,4,.4)')
  x.fillStyle = wg; x.fillRect(0, H - 100, W, 100)
  return textureOf(T, c)
}

export function makeLanternTexture(T, text = '夜鳴') {
  const W = 512, H = 256, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(31)
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#a72917'); g.addColorStop(0.25, '#f06125'); g.addColorStop(0.55, '#ff8a3e'); g.addColorStop(0.8, '#d2391b'); g.addColorStop(1, '#7a1d13')
  x.fillStyle = g; x.fillRect(0, 0, W, H)
  for (let yy = 12; yy < H; yy += 26) { x.strokeStyle = 'rgba(63,15,8,.28)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, yy); x.quadraticCurveTo(W / 2, yy + 5, W, yy); x.stroke() }
  for (let i = 0; i < 80; i++) { x.fillStyle = `rgba(${r() > .5 ? '255,215,160' : '64,15,8'},${r() * .07})`; x.fillRect(r() * W, r() * H, 2 + r() * 20, 2 + r() * 8) }
  x.fillStyle = '#160b0a'; x.fillRect(0, 0, W, 18); x.fillRect(0, H - 18, W, 18)
  for (const cx of [128, 384]) glowText(x, text, cx, H * 0.52, 88, '#2a130e', { family: FONT_JP, glow: false, weight: 900, maxWidth: 220 })
  for (const cx of [128, 384]) glowText(x, text, cx, H * 0.52, 88, '#2a130e', { family: FONT_JP, glow: false, weight: 900, maxWidth: 220 })
  return textureOf(T, c)
}

export function makeAframeTexture(T) {
  const W = 512, H = 768, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(55)
  x.fillStyle = '#0c1b1c'; x.fillRect(0, 0, W, H)
  for (let i = 0; i < 350; i++) { x.fillStyle = r() > .5 ? 'rgba(180,215,205,.035)' : 'rgba(0,0,0,.12)'; x.fillRect(r() * W, r() * H, 2 + r() * 28, 1 + r() * 2) }
  x.strokeStyle = '#b47a3b'; x.lineWidth = 12; x.strokeRect(18, 18, W - 36, H - 36)
  glowText(x, '夜 鳴', W / 2, 126, 100, '#ffd188', { family: FONT_CN, glow: true, maxWidth: 420 })
  glowText(x, 'NIGHTINGALE RAMEN', W / 2, 210, 33, '#aee9ee', { family: FONT_DISPLAY, glow: false })
  x.fillStyle = 'rgba(255,193,103,.55)'; x.fillRect(96, 242, W - 192, 2)
  // hand-drawn bowl
  x.strokeStyle = '#ffe2b6'; x.lineWidth = 7; x.beginPath(); x.arc(W / 2, 378, 102, 0.1, Math.PI - 0.1); x.stroke()
  x.beginPath(); x.moveTo(W / 2 - 102, 384); x.lineTo(W / 2 + 102, 384); x.stroke()
  x.lineWidth = 4; x.globalAlpha = 0.65
  for (let i = -1; i <= 1; i++) { x.beginPath(); x.moveTo(W / 2 + i * 45, 358); x.bezierCurveTo(W / 2 + i * 45 - 16, 332, W / 2 + i * 45 + 18, 310, W / 2 + i * 45, 284); x.stroke() }
  x.globalAlpha = 1
  glowText(x, '深夜営業  /  OPEN', W / 2, 496, 48, '#ffd188', { family: FONT_JP, glow: true, maxWidth: 400 })
  glowText(x, '02:17 — 04:00', W / 2, 558, 44, '#d7f5ff', { family: FONT_DISPLAY, glow: false })
  glowText(x, '醤油 950  ·  味噌 1050  ·  塩 900', W / 2, 644, 27, '#e3d4b5', { family: FONT_JP, glow: false, maxWidth: 430 })
  glowText(x, '本日も一杯、温かい。', W / 2, 704, 28, '#b9a17d', { family: FONT_JP, glow: false, weight: 500 })
  return textureOf(T, c)
}

export function makeGlowTexture(T) {
  const S = 128, c = canvasOf(S, S), x = c.getContext('2d')
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.75)'); g.addColorStop(0.48, 'rgba(185,225,255,.23)'); g.addColorStop(1, 'rgba(100,170,255,0)')
  x.fillStyle = g; x.fillRect(0, 0, S, S)
  return textureOf(T, c, { anisotropy: 2 })
}

export function makeBillboardTexture(T, kind = 'noodle') {
  const W = 1024, H = 512, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(kind.length * 17 + 3)
  if (kind === 'noodle') {
    // giant rooftop advertisement: a steaming bowl and a bold brand promise
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#140d18'); g.addColorStop(0.6, '#271020'); g.addColorStop(1, '#071524')
    x.fillStyle = g; x.fillRect(0, 0, W, H)
    x.strokeStyle = '#ff7d3c'; x.lineWidth = 5; x.strokeRect(24, 24, W - 48, H - 48)
    // bowl graphic
    x.save(); x.translate(300, 322)
    x.fillStyle = '#0f1722'; x.strokeStyle = '#ffb35e'; x.lineWidth = 10
    x.beginPath(); x.arc(0, 0, 165, 0, Math.PI); x.closePath(); x.fill(); x.stroke()
    x.fillStyle = '#f26a2d'; x.beginPath(); x.ellipse(0, 0, 165, 36, 0, 0, 7); x.fill(); x.strokeStyle = '#ffd49a'; x.lineWidth = 5; x.stroke()
    x.strokeStyle = '#ffe4b5'; x.lineWidth = 10; x.lineCap = 'round'
    for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(i * 44, -50); x.bezierCurveTo(i * 44 - 28, -94, i * 44 + 34, -132, i * 44, -178); x.stroke() }
    x.fillStyle = 'rgba(255,225,190,.36)'; x.beginPath(); x.ellipse(0, -18, 106, 23, 0, 0, 7); x.fill()
    for (let i = 0; i < 9; i++) { x.strokeStyle = 'rgba(255,239,187,.72)'; x.lineWidth = 4; x.beginPath(); x.ellipse(-80 + i * 20, -12 + (i % 3) * 4, 28, 7, i * 0.2, 0, 7); x.stroke() }
    x.restore()
    glowText(x, '夜鳴', 688, 170, 164, '#ffd28a', { family: FONT_CN, glow: true, maxWidth: 520 })
    glowText(x, '一杯で、夜が変わる。', 684, 320, 52, '#fff0d6', { family: FONT_JP, glow: true, maxWidth: 580 })
    glowText(x, 'NIGHTINGALE RAMEN  ·  深夜二時十七分', 684, 406, 28, '#ff8c7a', { family: FONT_JP, glow: false })
    // little holographic wisps baked into the poster
    x.globalAlpha = 0.15; x.strokeStyle = '#ffad68'; x.lineWidth = 4
    for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(390 + i * 22, 70); x.bezierCurveTo(350 + i * 29, 110, 440 + i * 20, 150, 395 + i * 22, 180); x.stroke() }
    x.globalAlpha = 1
  } else if (kind === 'noodleAlt') {
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#061a26'); g.addColorStop(1, '#130e24')
    x.fillStyle = g; x.fillRect(0, 0, W, H)
    glowText(x, '新東京', 60, 140, 172, '#7ee7f5', { family: FONT_JP, glow: true, align: 'left', maxWidth: 540 })
    glowText(x, '2099', W - 44, 130, 146, '#ff6ba9', { family: FONT_DISPLAY, glow: true, align: 'right', maxWidth: 530 })
    glowText(x, 'NEON DISTRICT  /  THE CITY NEVER SLEEPS', W / 2, 280, 36, '#d7f5ff', { family: FONT_DISPLAY, glow: false, maxWidth: 920 })
    x.strokeStyle = '#ffb35f'; x.lineWidth = 4; x.beginPath(); x.moveTo(60, 326); x.lineTo(W - 60, 326); x.stroke()
    glowText(x, '夜を、走れ。', W / 2, 408, 86, '#ffcf8a', { family: FONT_JP, glow: true, maxWidth: 700 })
  } else {
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#06141e'); g.addColorStop(1, '#1c0d20')
    x.fillStyle = g; x.fillRect(0, 0, W, H)
    glowText(x, 'KIRIN', 80, 180, 186, '#ffd388', { family: FONT_DISPLAY, glow: true, align: 'left', maxWidth: 540 })
    glowText(x, '生ビール', W - 54, 174, 126, '#fff0d6', { family: FONT_JP, glow: true, align: 'right', maxWidth: 460 })
    glowText(x, '冷えてる。  /  ICE COLD SINCE 2084', W / 2, 346, 42, '#ff6a7e', { family: FONT_JP, glow: true, maxWidth: 900 })
    glowText(x, '24H  ·  NEON DISTRICT  ·  2099', W / 2, 438, 29, '#b3efff', { family: FONT_DISPLAY, glow: false })
  }
  // grime + scanning
  x.fillStyle = 'rgba(0,0,0,.22)'
  for (let yy = 0; yy < H; yy += 6) x.fillRect(0, yy, W, 1.5)
  for (let i = 0; i < 20; i++) { x.fillStyle = `rgba(0,0,0,${r() * .15})`; x.fillRect(r() * W, r() * H * .5, 2 + r() * 9, 50 + r() * 200) }
  return textureOf(T, c)
}

export function makeTextPlate(T, lines, { w = 512, h = 256, bg = '#0a111a', color = '#f5e8c6', sub = '', border = null } = {}) {
  return makeSignTexture(T, { width: w, height: h, lines, color, sub, bg, border, wear: 0.25, glow: false, sideMarks: false })
}

export function makePosterTexture(T, index = 0) {
  const W = 384, H = 512, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(index * 17 + 4)
  const palettes = [
    ['#071b2b', '#54dff2', '#ff5ca8', 'NEON', '夢を買え'],
    ['#1c0c1d', '#ffca70', '#f15a3e', '夜鳴', '深夜二時十七分'],
    ['#071b1a', '#7ae6be', '#e9fbff', 'SYNTH', 'NEW FLESH'],
    ['#10162b', '#8f92ff', '#ffdc92', 'NOVA', '空室あり'],
    ['#14100e', '#ffb15e', '#e84926', 'ラーメン', '深夜営業']
  ]
  const [bg, a, b, top, sub] = palettes[index % palettes.length]
  x.fillStyle = bg; x.fillRect(0, 0, W, H)
  for (let i = 0; i < 6; i++) { x.strokeStyle = i % 2 ? b : a; x.globalAlpha = 0.24; x.lineWidth = 2; x.beginPath(); x.arc(W * 0.5, H * 0.44, 70 + i * 22, i * 0.6, 4.6 + i * 0.3); x.stroke() }
  x.globalAlpha = 1
  glowText(x, top, W / 2, 96, 88, a, { family: FONT_DISPLAY, glow: true, maxWidth: W * 0.82 })
  glowText(x, sub, W / 2, 360, 44, b, { family: FONT_JP, glow: true, maxWidth: W * 0.85 })
  glowText(x, 'NEON DISTRICT 2099', W / 2, 452, 20, '#e8f7ff', { family: FONT_DISPLAY, glow: false })
  x.strokeStyle = 'rgba(235,250,255,.34)'; x.lineWidth = 3; x.strokeRect(12, 12, W - 24, H - 24)
  for (let i = 0; i < 12; i++) { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(r() * W, r() * H, 3 + r() * 20, 1 + r() * 2) }
  return textureOf(T, c)
}

// ---------------------------------------------------------------------------
//  Street-front illustrations painted as shallow, emissive glass shops
// ---------------------------------------------------------------------------
export function makeConvenienceTexture(T) {
  const W = 2048, H = 512, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(503)
  const bg = x.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#7bb6bb'); bg.addColorStop(0.16, '#b9dcda'); bg.addColorStop(0.7, '#73aeb0'); bg.addColorStop(1, '#3b676d')
  x.fillStyle = bg; x.fillRect(0, 0, W, H)
  // luminous ceiling panels and a reflective vinyl floor
  for (let i = 0; i < 9; i++) {
    x.fillStyle = 'rgba(232,252,255,.92)'; x.shadowColor = '#c5f4ff'; x.shadowBlur = 18
    x.fillRect(70 + i * 225, 18, 150, 14)
  }
  x.shadowBlur = 0
  const floor = x.createLinearGradient(0, H - 100, 0, H); floor.addColorStop(0, 'rgba(210,238,233,.5)'); floor.addColorStop(1, 'rgba(26,67,76,.9)')
  x.fillStyle = floor; x.fillRect(0, H - 100, W, 100)
  const products = ['#ee7d74', '#f8c56c', '#58c4d1', '#dfece5', '#9f8be3', '#5cb98a', '#f58dc1', '#f1d381', '#61a3ee']
  function productShelf(x0, x1, y0, y1, bays, levels) {
    const bw = (x1 - x0) / bays
    for (let b = 0; b < bays; b++) {
      const bx = x0 + b * bw
      x.fillStyle = '#223b46'; x.fillRect(bx, y0, bw - 8, y1 - y0)
      x.fillStyle = 'rgba(147,210,214,.18)'; x.fillRect(bx + 5, y0 + 5, bw - 18, y1 - y0 - 10)
      for (let l = 0; l < levels; l++) {
        const sy = y0 + 20 + l * ((y1 - y0 - 30) / levels), sh = (y1 - y0 - 30) / levels
        x.fillStyle = '#ecf0df'; x.fillRect(bx + 4, sy + sh - 9, bw - 16, 5)
        const n = 5 + Math.floor(r() * 3)
        for (let k = 0; k < n; k++) {
          const px = bx + 10 + k * ((bw - 30) / n), py = sy + sh * 0.22 + r() * 8, pw = (bw - 30) / n - 4, ph = sh * (0.38 + r() * 0.28)
          x.fillStyle = products[Math.floor(r() * products.length)]
          roundRect(x, px, py, pw, ph, 3); x.fill()
          x.fillStyle = 'rgba(255,255,255,.46)'; x.fillRect(px + 2, py + 3, 2, Math.max(4, ph - 8))
          x.fillStyle = 'rgba(12,27,34,.55)'; x.fillRect(px + pw * 0.16, py + ph * 0.38, pw * 0.68, Math.max(3, ph * 0.18))
        }
        // price strip
        x.fillStyle = '#ffe9a3'; x.fillRect(bx + 10, sy + sh - 15, bw - 26, 4)
      }
      x.fillStyle = '#dceceb'; roundRect(x, bx + bw * 0.28, y0 + 3, bw * 0.44, 17, 3); x.fill()
      glowText(x, ['DRINK', 'おにぎり', 'HOT FOOD', 'SNACK'][Math.floor(r() * 4)], bx + bw / 2, y0 + 12, 12, '#25424d', { family: FONT_DISPLAY, glow: false, weight: 800 })
    }
  }
  // left window bays
  productShelf(38, 504, 78, 424, 3, 4)
  productShelf(530, 810, 78, 424, 2, 4)
  // automatic sliding doors, centre-right
  const dx = 836, dw = 332, dy = 72, dh = 398
  x.fillStyle = '#0c2831'; x.fillRect(dx - 8, dy - 4, dw + 16, dh + 4)
  const doorBg = x.createLinearGradient(dx, dy, dx + dw, dy + dh); doorBg.addColorStop(0, '#cbece8'); doorBg.addColorStop(0.55, '#7fb2b7'); doorBg.addColorStop(1, '#4d7e87')
  x.fillStyle = doorBg; x.fillRect(dx, dy, dw, dh)
  x.fillStyle = 'rgba(18,54,64,.7)'; x.fillRect(dx + dw / 2 - 3, dy, 6, dh)
  x.fillStyle = 'rgba(231,250,248,.22)'; x.fillRect(dx + 24, dy + 40, dw * 0.35, dh)
  for (let i = 0; i < 2; i++) {
    const sx = dx + 26 + i * (dw / 2 + 6), sw = dw / 2 - 46
    x.fillStyle = 'rgba(17,50,61,.5)'; x.fillRect(sx, dy + 70, sw, 9)
    for (let k = 0; k < 3; k++) { x.fillStyle = products[(i * 3 + k * 2) % products.length]; roundRect(x, sx + k * sw / 3 + 3, dy + 82, sw / 3 - 6, 30 + (k % 2) * 12, 3); x.fill() }
    x.fillStyle = '#09222e'; roundRect(x, dx + (i ? dw - 44 : 24), dy + 182, 20, 92, 7); x.fill()
    x.fillStyle = 'rgba(246,255,255,.85)'; glowText(x, i ? '自動ドア' : 'OPEN 24H', dx + dw / 4 + i * dw / 2, dy + 332, 16, '#e4fbff', { family: FONT_JP, glow: false })
  }
  // right window: hot-food counter, check-out screen and an ATM
  productShelf(1175, 1458, 78, 424, 2, 4)
  x.fillStyle = '#1f3942'; x.fillRect(1475, 68, 522, 410)
  x.fillStyle = '#f0c983'; x.fillRect(1488, 86, 496, 70)
  glowText(x, 'HOT FOOD  ·  あたたかい', 1736, 122, 32, '#3a2415', { family: FONT_JP, glow: false, weight: 800 })
  // warm food warmer display with buns / skewers
  x.fillStyle = '#382929'; roundRect(x, 1502, 174, 190, 128, 10); x.fill()
  x.fillStyle = 'rgba(255,165,75,.65)'; roundRect(x, 1512, 185, 170, 106, 8); x.fill()
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f7d099' : '#ef9b54'; x.beginPath(); x.arc(1532 + (i % 4) * 38, 219 + Math.floor(i / 4) * 37, 13, 0, 7); x.fill() }
  // register and clerk silhouette
  x.fillStyle = '#172a31'; x.fillRect(1720, 248, 152, 12); x.fillStyle = '#9fe8f0'; roundRect(x, 1740, 190, 70, 58, 6); x.fill(); x.fillStyle = '#15333d'; x.fillRect(1750, 200, 50, 34)
  x.fillStyle = '#213b42'; x.beginPath(); x.arc(1832, 208, 22, 0, 7); x.fill(); x.fillRect(1800, 227, 64, 66)
  x.fillStyle = '#bf5f4b'; x.fillRect(1802, 250, 60, 40); x.fillStyle = '#e5d4be'; x.fillRect(1822, 248, 20, 44)
  // ATM column
  x.fillStyle = '#1a3038'; x.fillRect(1874, 180, 114, 296); x.fillStyle = '#f35c55'; roundRect(x, 1888, 198, 86, 42, 5); x.fill()
  glowText(x, 'ATM', 1931, 220, 30, '#fff1d8', { family: FONT_DISPLAY, glow: false })
  x.fillStyle = '#77d7d7'; x.fillRect(1900, 262, 62, 42); x.fillStyle = '#21343b'; x.fillRect(1906, 320, 50, 72)
  // glass dust, condensation streaks and a cool reflected neon highlight
  x.save(); x.globalCompositeOperation = 'lighter'
  const ref = x.createLinearGradient(0, 0, W, H); ref.addColorStop(0, 'rgba(120,230,255,.14)'); ref.addColorStop(0.45, 'rgba(255,255,255,0)'); ref.addColorStop(1, 'rgba(255,90,180,.1)')
  x.fillStyle = ref; polygon(x, [[0, 50], [520, 50], [300, H], [0, H]]); x.fill(); polygon(x, [[1230, 50], [1470, 50], [1260, H], [1060, H]]); x.fill()
  x.restore()
  for (let i = 0; i < 190; i++) {
    const px = r() * W, py = r() * H, rr = 0.6 + r() * 2.2
    x.fillStyle = `rgba(220,245,250,${0.05 + r() * 0.12})`; x.beginPath(); x.arc(px, py, rr, 0, 7); x.fill()
    if (r() > 0.72) { x.fillStyle = 'rgba(220,245,250,.08)'; x.fillRect(px - 0.5, py, 1, 8 + r() * 44) }
  }
  x.strokeStyle = 'rgba(3,17,24,.9)'; x.lineWidth = 10
  for (const px of [22, 514, 822, 1170, 1462, W - 20]) { x.beginPath(); x.moveTo(px, 0); x.lineTo(px, H); x.stroke() }
  x.strokeStyle = 'rgba(3,17,24,.86)'; x.lineWidth = 8; x.beginPath(); x.moveTo(0, 54); x.lineTo(W, 54); x.stroke(); x.beginPath(); x.moveTo(0, H - 40); x.lineTo(W, H - 40); x.stroke()
  return textureOf(T, c)
}

export function makeArcadeTexture(T) {
  const W = 2048, H = 560, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(933)
  const bg = x.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#08101f'); bg.addColorStop(0.5, '#140b25'); bg.addColorStop(1, '#061725')
  x.fillStyle = bg; x.fillRect(0, 0, W, H)
  // tiled carpet
  x.fillStyle = '#080b16'; x.fillRect(0, H - 92, W, 92)
  for (let i = 0; i < 30; i++) { x.fillStyle = i % 3 === 0 ? 'rgba(255,80,160,.28)' : 'rgba(80,230,250,.2)'; x.fillRect(i * 72, H - 65, 42, 5); x.fillRect(i * 72 + 19, H - 80, 5, 34) }
  // neon side band frames
  for (const [x0, x1, col] of [[26, 60, '#58e8ff'], [W - 60, W - 26, '#ff5aaf']]) {
    x.fillStyle = col; x.shadowColor = col; x.shadowBlur = 26; x.fillRect(x0, 20, x1 - x0, H - 42); x.shadowBlur = 0
    x.fillStyle = 'rgba(3,8,15,.8)'; x.fillRect(x0 + 8, 28, x1 - x0 - 16, H - 58)
  }
  // arcade cabinet wall on the left: row of glowing CRT / holographic cabinets
  for (let i = 0; i < 5; i++) {
    const px = 120 + i * 176, py = 156 + (i % 2) * 12, cw = 134, ch = 326
    x.fillStyle = i % 2 ? '#242047' : '#182f48'; roundRect(x, px, py, cw, ch, 10); x.fill()
    x.fillStyle = '#070e18'; roundRect(x, px + 12, py + 26, cw - 24, 160, 8); x.fill()
    const col = ['#58e7ff', '#ff5aae', '#f6d16c', '#9a85ff', '#5be5c0'][i]
    const sg = x.createLinearGradient(px, py + 26, px + cw, py + 186); sg.addColorStop(0, col); sg.addColorStop(1, '#131c50')
    x.globalAlpha = 0.8; x.fillStyle = sg; roundRect(x, px + 18, py + 32, cw - 36, 148, 4); x.fill(); x.globalAlpha = 1
    // pixel starfield + simple 3D grid shapes
    for (let k = 0; k < 15; k++) { x.fillStyle = 'rgba(255,255,255,.7)'; x.fillRect(px + 22 + r() * (cw - 50), py + 38 + r() * 76, 2 + r() * 3, 2 + r() * 3) }
    x.fillStyle = '#09111d'; x.beginPath(); x.moveTo(px + cw / 2, py + 64); x.lineTo(px + cw - 26, py + 154); x.lineTo(px + 26, py + 154); x.closePath(); x.fill()
    x.strokeStyle = col; x.lineWidth = 2
    for (let k = 1; k < 5; k++) { x.beginPath(); x.moveTo(px + 20, py + 154); x.lineTo(px + cw / 2 + (k - 2.5) * 22, py + 56); x.stroke() }
    x.fillStyle = '#ffbd68'; x.fillRect(px + cw / 2 - 15, py + 105, 30, 8)
    // control deck and marquee
    x.fillStyle = '#10283a'; roundRect(x, px + 5, py + 192, cw - 10, 58, 8); x.fill()
    x.fillStyle = '#ff5bae'; x.shadowColor = '#ff5bae'; x.shadowBlur = 10; x.beginPath(); x.arc(px + 44, py + 215, 10, 0, 7); x.fill(); x.shadowBlur = 0
    x.fillStyle = '#63e9ff'; x.beginPath(); x.arc(px + 82, py + 214, 8, 0, 7); x.fill(); x.fillStyle = '#e9fbff'; x.fillRect(px + 28, py + 235, 78, 4)
    x.fillStyle = col; x.fillRect(px + 20, py + 8, cw - 40, 18); x.fillStyle = '#06101c'; glowText(x, ['RACER', 'FIGHT', 'RHYTHM', 'QUEST', 'PRIZE'][i], px + cw / 2, py + 17, 13, '#06101c', { family: FONT_DISPLAY, glow: false })
    x.fillStyle = 'rgba(15,35,50,.92)'; roundRect(x, px + 6, py + 264, cw - 12, 48, 5); x.fill(); x.fillStyle = 'rgba(130,230,248,.25)'; x.fillRect(px + 16, py + 275, cw - 32, 8); x.fillRect(px + 16, py + 290, cw - 50, 5)
  }
  // central entrance: black glass portal, sliding door with magenta light leak
  const gx = 1070, gw = 492
  x.fillStyle = '#050912'; x.fillRect(gx, 62, gw, 450)
  x.strokeStyle = '#61e8ff'; x.shadowColor = '#61e8ff'; x.shadowBlur = 22; x.lineWidth = 6; x.strokeRect(gx + 10, 72, gw - 20, 430); x.shadowBlur = 0
  const dg = x.createLinearGradient(gx, 80, gx + gw, 500); dg.addColorStop(0, '#39143e'); dg.addColorStop(0.5, '#0e2541'); dg.addColorStop(1, '#171336')
  x.fillStyle = dg; x.fillRect(gx + 30, 94, gw - 60, 394)
  x.fillStyle = 'rgba(97,226,255,.13)'; x.beginPath(); x.moveTo(gx + 46, 94); x.lineTo(gx + 190, 94); x.lineTo(gx + 92, 488); x.lineTo(gx + 30, 488); x.closePath(); x.fill()
  x.fillStyle = 'rgba(4,9,19,.8)'; x.fillRect(gx + gw / 2 - 4, 94, 8, 394)
  x.fillStyle = 'rgba(231,250,255,.75)'; x.fillRect(gx + 46, 260, 8, 76); x.fillRect(gx + gw - 54, 260, 8, 76)
  // a silhouetted player at a dance pad, tiny and atmospheric
  x.fillStyle = 'rgba(1,4,10,.86)'; x.beginPath(); x.arc(gx + gw / 2 + 58, 290, 21, 0, 7); x.fill(); x.fillRect(gx + gw / 2 + 34, 314, 48, 98); x.fillRect(gx + gw / 2 + 36, 405, 18, 70); x.fillRect(gx + gw / 2 + 62, 405, 18, 70)
  x.strokeStyle = '#ff65b5'; x.lineWidth = 9; x.shadowColor = '#ff65b5'; x.shadowBlur = 20; x.beginPath(); x.moveTo(gx + gw / 2 + 72, 340); x.lineTo(gx + gw / 2 + 162, 310); x.stroke(); x.shadowBlur = 0
  // marquee above the door
  x.fillStyle = '#160b22'; x.fillRect(gx - 28, 12, gw + 56, 70)
  glowText(x, 'CYBER  RACER  //  NEXUS', gx + gw / 2, 49, 50, '#ff70c0', { family: FONT_DISPLAY, glow: true, maxWidth: gw - 30 })
  // bunny / cyber mask neon logo
  x.strokeStyle = '#7cecff'; x.shadowColor = '#7cecff'; x.shadowBlur = 20; x.lineWidth = 7
  x.beginPath(); x.moveTo(954, 132); x.lineTo(924, 66); x.lineTo(994, 108); x.closePath(); x.stroke()
  x.beginPath(); x.moveTo(1038, 132); x.lineTo(1068, 66); x.lineTo(998, 108); x.closePath(); x.stroke()
  x.beginPath(); x.ellipse(996, 158, 52, 40, 0, 0, 7); x.stroke(); x.shadowBlur = 0
  x.fillStyle = '#ff69b7'; x.beginPath(); x.arc(978, 154, 7, 0, 7); x.fill(); x.beginPath(); x.arc(1014, 154, 7, 0, 7); x.fill()
  // prize counter and crane machines on the right
  for (let i = 0; i < 2; i++) {
    const px = 1624 + i * 190, py = 172, cw = 160, ch = 310
    x.fillStyle = i ? '#1b2148' : '#271c46'; roundRect(x, px, py, cw, ch, 10); x.fill()
    x.fillStyle = '#93ddeb'; roundRect(x, px + 14, py + 18, cw - 28, 162, 7); x.fill()
    x.fillStyle = 'rgba(255,255,255,.32)'; x.fillRect(px + 24, py + 28, 22, 142)
    const toys = ['#ff7ab4', '#ffd36d', '#75e1ec', '#bd99ff']
    for (let k = 0; k < 14; k++) { x.fillStyle = toys[k % 4]; x.beginPath(); x.arc(px + 36 + (k % 5) * 22, py + 150 - Math.floor(k / 5) * 20, 13 + (k % 2) * 3, 0, 7); x.fill() }
    x.strokeStyle = '#e6f9ff'; x.lineWidth = 3; x.beginPath(); x.moveTo(px + cw * 0.6, py + 30); x.lineTo(px + cw * 0.6, py + 88); x.stroke(); x.strokeStyle = '#f1ae55'; x.beginPath(); x.arc(px + cw * 0.6, py + 99, 12, 0, 7); x.stroke()
    x.fillStyle = '#f777c8'; x.fillRect(px + 14, py + 196, cw - 28, 46); x.fillStyle = '#0a1020'; glowText(x, 'UFO CATCHER', px + cw / 2, py + 219, 20, '#0a1020', { family: FONT_DISPLAY, glow: false })
    x.fillStyle = '#0b1928'; roundRect(x, px + 36, py + 258, cw - 72, 38, 5); x.fill(); x.fillStyle = '#6de7fa'; x.beginPath(); x.arc(px + 64, py + 277, 6, 0, 7); x.fill()
  }
  // hanging ticket / poster strips
  for (const [px, py, col, txt] of [[740, 88, '#ff6fb5', 'NEW!! 2099'], [846, 118, '#70e8ff', '2F  VR  ARENA'], [1560, 104, '#ffd37b', 'TOKEN  100 = ¥300']]) {
    x.fillStyle = 'rgba(7,14,27,.88)'; roundRect(x, px, py, 100, 40, 4); x.fill(); x.strokeStyle = col; x.lineWidth = 3; roundRect(x, px, py, 100, 40, 4); x.stroke()
    glowText(x, txt, px + 50, py + 21, 15, col, { family: FONT_DISPLAY, glow: false, maxWidth: 92 })
  }
  // glass rain streaks
  for (let i = 0; i < 130; i++) { x.fillStyle = `rgba(200,240,255,${0.025 + r() * 0.07})`; x.fillRect(r() * W, r() * H, 1, 10 + r() * 60) }
  return textureOf(T, c)
}

export function makeLobbyTexture(T) {
  const W = 1024, H = 480, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(241)
  const bg = x.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b2233'); bg.addColorStop(0.45, '#1c3140'); bg.addColorStop(1, '#291c30')
  x.fillStyle = bg; x.fillRect(0, 0, W, H)
  // marble floor perspective
  x.fillStyle = '#182a37'; x.beginPath(); x.moveTo(0, H); x.lineTo(W, H); x.lineTo(W * 0.82, H - 115); x.lineTo(W * 0.18, H - 115); x.closePath(); x.fill()
  for (let i = 0; i < 7; i++) { x.strokeStyle = 'rgba(170,225,240,.14)'; x.lineWidth = 2; x.beginPath(); x.moveTo(W * 0.18 + i * W * 0.64 / 6, H - 115); x.lineTo(i * W / 6, H); x.stroke() }
  // back wall with warm vertical timber fins and reception desk
  const wg = x.createLinearGradient(0, 60, 0, 360); wg.addColorStop(0, '#5c3525'); wg.addColorStop(1, '#2f211d')
  x.fillStyle = wg; x.fillRect(110, 72, W - 220, 285)
  for (let i = 0; i < 28; i++) { x.fillStyle = i % 2 ? 'rgba(255,180,102,.1)' : 'rgba(20,10,8,.26)'; x.fillRect(118 + i * 28, 78, 12, 274) }
  x.fillStyle = '#f3b467'; x.shadowColor = '#ffb25c'; x.shadowBlur = 20
  x.fillRect(128, 112, 14, 232); x.fillRect(W - 142, 112, 14, 232); x.shadowBlur = 0
  // reception desk / console
  x.fillStyle = '#1d3341'; x.fillRect(286, 292, 452, 76)
  x.fillStyle = '#ddc193'; x.fillRect(270, 284, 484, 12)
  x.fillStyle = '#0b1a25'; x.fillRect(330, 316, 366, 36)
  glowText(x, 'NOVA  ·  CHECK IN  ·  24H', 514, 335, 26, '#9be8f5', { family: FONT_DISPLAY, glow: false })
  // green-wall, elevator and holo directory to the right
  x.fillStyle = '#163e36'; x.fillRect(774, 124, 118, 194)
  for (let i = 0; i < 22; i++) { x.fillStyle = `rgba(${50 + r() * 50},${125 + r() * 75},${76 + r() * 50},.6)`; x.beginPath(); x.ellipse(790 + r() * 86, 140 + r() * 160, 12 + r() * 18, 6 + r() * 12, r() * 3, 0, 7); x.fill() }
  x.fillStyle = '#14222c'; x.fillRect(54, 110, 96, 256); x.strokeStyle = '#74e7f5'; x.lineWidth = 4; x.strokeRect(62, 118, 80, 242)
  x.fillStyle = '#3b5868'; x.fillRect(68, 126, 68, 100)
  x.fillStyle = '#f5c371'; x.beginPath(); x.arc(102, 172, 9, 0, 7); x.fill()
  glowText(x, 'NOVA', W / 2, 48, 52, '#ff83c4', { family: FONT_DISPLAY, glow: true })
  glowText(x, 'HOTEL  ·  20F  SKY  LOBBY', W / 2, 86, 18, '#d8f8ff', { family: FONT_DISPLAY, glow: false })
  // reflections and rain droplets
  x.fillStyle = 'rgba(120,230,255,.08)'; x.beginPath(); x.moveTo(150, 0); x.lineTo(340, 0); x.lineTo(230, H); x.lineTo(40, H); x.closePath(); x.fill()
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(205,244,255,${0.04 + r() * 0.1})`; x.fillRect(r() * W, r() * H, 1, 8 + r() * 50) }
  x.strokeStyle = 'rgba(3,12,18,.94)'; x.lineWidth = 8
  for (const px of [22, 250, 512, 774, W - 22]) { x.beginPath(); x.moveTo(px, 0); x.lineTo(px, H); x.stroke() }
  x.beginPath(); x.moveTo(0, 64); x.lineTo(W, 64); x.stroke(); x.beginPath(); x.moveTo(0, H - 30); x.lineTo(W, H - 30); x.stroke()
  return textureOf(T, c)
}

export function makeWorkshopTexture(T) {
  const W = 896, H = 560, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(607)
  const bg = x.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#241a16'); bg.addColorStop(0.55, '#3d2a1d'); bg.addColorStop(1, '#16222b')
  x.fillStyle = bg; x.fillRect(0, 0, W, H)
  // pegboard tool wall
  x.fillStyle = '#534032'; x.fillRect(26, 28, 536, 340)
  for (let yy = 46; yy < 360; yy += 24) for (let xx = 42; xx < 548; xx += 24) { x.fillStyle = 'rgba(12,9,8,.45)'; x.fillRect(xx, yy, 3, 3) }
  // hung wrench / pliers / screwdriver silhouettes
  for (let i = 0; i < 7; i++) {
    const px = 62 + i * 68, py = 70 + (i % 3) * 12, len = 76 + (i % 4) * 22
    x.strokeStyle = i % 2 ? '#b9a184' : '#826b55'; x.lineWidth = i % 3 === 0 ? 10 : 6; x.lineCap = 'round'
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + (i % 2 ? 10 : -6), py + len); x.stroke()
    if (i % 3 === 0) { x.strokeStyle = '#a38c73'; x.lineWidth = 5; x.beginPath(); x.arc(px, py, 13, 0.4, 3.9); x.stroke() }
  }
  // monitor and oscilloscope showing cyan traces
  x.fillStyle = '#0b141c'; roundRect(x, 590, 58, 230, 166, 8); x.fill(); x.fillStyle = '#5bd9e8'; x.fillRect(602, 72, 206, 128)
  x.fillStyle = '#0c2938'; x.fillRect(606, 76, 198, 120)
  x.strokeStyle = '#76f4ff'; x.lineWidth = 3; x.beginPath()
  for (let i = 0; i <= 40; i++) { const px = 610 + i * 4.8, py = 142 + Math.sin(i * 0.6) * 22 * Math.sin(i * 0.14) + Math.sin(i * 1.7) * 5; if (i === 0) x.moveTo(px, py); else x.lineTo(px, py) }
  x.stroke(); glowText(x, 'K-09 // DIAG', 700, 194, 16, '#a5f6ff', { family: FONT_DISPLAY, glow: false, align: 'left' })
  // shelves with boxes of parts, green & amber accents
  for (let s = 0; s < 3; s++) {
    const sy = 282 + s * 62; x.fillStyle = '#2d2620'; x.fillRect(566, sy, 304, 9)
    for (let k = 0; k < 7; k++) { const bx = 576 + k * 41, bw = 27 + r() * 10, bh = 24 + r() * 22; x.fillStyle = ['#7e5a36', '#375b66', '#8d4d39', '#74716a', '#5b7146'][Math.floor(r() * 5)]; x.fillRect(bx, sy - bh, bw, bh); x.fillStyle = 'rgba(255,230,180,.35)'; x.fillRect(bx + 3, sy - bh + 4, bw - 6, 3) }
  }
  // workbench and an industrial robot arm being repaired
  x.fillStyle = '#121920'; x.fillRect(24, 390, W - 48, 154); x.fillStyle = '#24333d'; x.fillRect(24, 390, W - 48, 13)
  x.fillStyle = 'rgba(255,171,84,.18)'; x.fillRect(30, 412, W - 60, 134)
  x.save(); x.translate(252, 392)
  const armG = x.createLinearGradient(-60, -240, 90, 0); armG.addColorStop(0, '#e3b24d'); armG.addColorStop(1, '#8b5c22')
  x.strokeStyle = '#0e171d'; x.lineWidth = 46; x.lineCap = 'round'; x.beginPath(); x.moveTo(0, -8); x.lineTo(30, -118); x.lineTo(-62, -170); x.lineTo(-18, -232); x.stroke()
  x.strokeStyle = armG; x.lineWidth = 34; x.beginPath(); x.moveTo(0, -8); x.lineTo(30, -118); x.lineTo(-62, -170); x.lineTo(-18, -232); x.stroke()
  x.fillStyle = '#17252e'; for (const [jx, jy] of [[30, -118], [-62, -170], [-18, -232]]) { x.beginPath(); x.arc(jx, jy, 22, 0, 7); x.fill(); x.fillStyle = '#d3a14a'; x.beginPath(); x.arc(jx, jy, 10, 0, 7); x.fill(); x.fillStyle = '#17252e' }
  x.strokeStyle = '#aebac3'; x.lineWidth = 8; x.beginPath(); x.moveTo(-18, -232); x.lineTo(26, -268); x.stroke(); x.beginPath(); x.moveTo(26, -268); x.lineTo(4, -292); x.stroke(); x.beginPath(); x.moveTo(26, -268); x.lineTo(52, -282); x.stroke()
  x.restore()
  // cyan sparks from the arm tip
  for (let i = 0; i < 24; i++) { const a = r() * 6.28, d = 10 + r() * 70; x.fillStyle = i % 3 ? 'rgba(126,240,255,.8)' : 'rgba(255,217,130,.9)'; x.fillRect(240 + Math.cos(a) * d - 1, 124 + Math.sin(a) * d * 0.5, 2 + r() * 4, 2 + r() * 4) }
  // bench test instrument + hand tools
  x.fillStyle = '#13242e'; roundRect(x, 600, 412, 150, 88, 7); x.fill(); x.fillStyle = '#71e7f3'; x.fillRect(614, 424, 84, 34); x.fillStyle = '#ffb35f'; x.fillRect(716, 428, 18, 18)
  x.fillStyle = '#c9d4db'; x.fillRect(798, 434, 62, 7); x.fillRect(842, 424, 12, 32)
  // water drips and glass reflection
  for (let i = 0; i < 28; i++) { x.fillStyle = 'rgba(210,236,248,.08)'; x.fillRect(r() * W, r() * H * 0.7, 1, 16 + r() * 66) }
  return textureOf(T, c)
}

export function makeTrainWindowTexture(T) {
  const W = 1024, H = 160, c = canvasOf(W, H), x = c.getContext('2d'), r = rng(611)
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#162b3b'); bg.addColorStop(0.45, '#0a1622'); bg.addColorStop(1, '#0a121a')
  x.fillStyle = bg; x.fillRect(0, 0, W, H)
  x.fillStyle = '#6ce9ff'; x.shadowColor = '#6ce9ff'; x.shadowBlur = 12; x.fillRect(0, 14, W, 5); x.shadowBlur = 0
  // fine panel seams and lower pinstripe
  x.fillStyle = 'rgba(185,222,238,.32)'; x.fillRect(0, 137, W, 3)
  x.fillStyle = 'rgba(4,10,16,.68)'
  for (const px of [54, 250, 300, 470, 520, 690, 740, 964]) x.fillRect(px, 22, 3, 112)
  // six passenger windows, three doors
  for (let i = 0; i < 6; i++) {
    const wx = 78 + i * 151, wy = 38, ww = 116, wh = 62
    const col = i % 3 === 0 ? '#8be8ff' : i % 3 === 1 ? '#ffd49b' : '#9cdff5'
    const g = x.createLinearGradient(wx, wy, wx, wy + wh); g.addColorStop(0, col); g.addColorStop(0.55, '#dcf8ff'); g.addColorStop(1, '#4d7f99')
    x.fillStyle = g; x.shadowColor = col; x.shadowBlur = 15; roundRect(x, wx, wy, ww, wh, 12); x.fill(); x.shadowBlur = 0
    x.fillStyle = 'rgba(7,19,30,.58)'; roundRect(x, wx + 7, wy + 5, ww - 14, 11, 5); x.fill()
    x.fillStyle = 'rgba(9,22,34,.8)'; x.fillRect(wx + 12, wy + 29, 33, 34); x.fillStyle = 'rgba(14,35,47,.7)'; x.beginPath(); x.arc(wx + 28, wy + 27, 11, 0, 7); x.fill()
    x.fillStyle = 'rgba(245,252,255,.35)'; x.fillRect(wx + 23, wy + 22, 4, 20)
    x.strokeStyle = 'rgba(6,14,22,.75)'; x.lineWidth = 3; x.strokeRect(wx, wy, ww, wh)
  }
  // sliding door outlines
  for (const dx of [20, 670]) {
    x.strokeStyle = 'rgba(150,206,226,.4)'; x.lineWidth = 3; roundRect(x, dx, 29, 112, 103, 7); x.stroke()
    x.fillStyle = 'rgba(112,223,246,.5)'; x.fillRect(dx + 52, 85, 6, 26); x.fillRect(dx + 58, 85, 6, 26)
  }
  glowText(x, 'L-09', 298, 126, 18, '#89e5f5', { family: FONT_DISPLAY, glow: false })
  glowText(x, 'MAGLEV // 2099', 950, 126, 15, '#89e5f5', { family: FONT_DISPLAY, glow: false, align: 'right' })
  // faint soot & rain film
  for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(4,11,18,${0.06 + r() * 0.03})`; x.fillRect(r() * W, 0, 2 + r() * 9, H) }
  return textureOf(T, c)
}

export const FONT_STACKS = { FONT_CN, FONT_JP, FONT_DISPLAY, FONT_SERIF }
