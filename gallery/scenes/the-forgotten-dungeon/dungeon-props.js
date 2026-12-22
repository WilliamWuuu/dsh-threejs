// Reusable miniature props: chests, barrels, candles, weapons, shields, books and potions.
import * as THREE from 'three'
import {
  addBox, addCyl, addSphere, addTorus, addPlane, addBeam, addGroup,
  makeInstanced, makeCanvasTexture, makeRuneTexture, rng, TAU, DEG, clamp, smooth, lerp,
  UNIT_BOX, SHARP_BOX, cachedGeometry,
} from './dungeon-core.js'
import { makeGlowSprite, createFire } from './dungeon-fx.js'
const T = THREE

const CHEST_HIT = new Map()

export function createChest(T, M, {
  w = 0.82, h = 0.58, d = 0.6, action = 'chest', label = '宝箱', hero = false,
  bodyMat = null, lidMat = null, trimMat = null, loot = 'gold', y = 0,
} = {}) {
  const g = new T.Group(); g.name = 'chest_' + action; g.position.y = y
  g.userData.interactiveRoot = true; g.userData.noBatch = true
  const woodBody = bodyMat || (hero ? M.woodDark : M.woodOak)
  const woodLid = lidMat || (hero ? M.woodRed : M.woodWalnut)
  const metal = trimMat || (hero ? M.gold : M.iron)
  const feetH = 0.06, baseH = h * 0.55, lidH = h * 0.35, y0 = feetH + baseH
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, .11, feetH, .11, M.ironDark, sx * (w / 2 - .085), feetH / 2, sz * (d / 2 - .075))
  addBox(g, w, baseH, d, woodBody, 0, feetH + baseH / 2, 0)
  // Darker bottom board and decorative metal bands.
  addBox(g, w + .015, .07, d + .015, metal, 0, feetH + .02, 0)
  addBox(g, w + .025, .065, d + .025, metal, 0, y0 - .025, 0)
  for (const sx of [-1, 1]) {
    addBox(g, .075, baseH - .02, d + .03, metal, sx * w * .30, feetH + baseH / 2, 0)
    // rivets on the iron straps
    for (const yy of [.25, .72]) addSphere(g, .018, metal, sx * w * .30, feetH + baseH * yy, d / 2 + .023, { cast: false })
  }
  // Corner brackets add a chunky toy-like silhouette.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(g, .105, baseH * .94, .055, metal, sx * (w / 2 - .028), feetH + baseH / 2, sz * (d / 2 + .012))
    addBox(g, .055, baseH * .94, .105, metal, sx * (w / 2 + .012), feetH + baseH / 2, sz * (d / 2 - .028))
  }
  // Front lock plate and keyhole.
  const lock = new T.Group(); lock.name = 'chest_lock'; lock.position.set(0, y0 - .13, d / 2 + .025); g.add(lock)
  addBox(lock, .19, .23, .045, metal, 0, 0, 0)
  addSphere(lock, .045, M.ink, 0, .035, .03, { cast: false, scale: [1, 1, .25] })
  addBox(lock, .036, .085, .02, M.ink, 0, -.045, .038, { cast: false })
  addTorus(lock, .073, .012, M.brass, 0, 0, .036, { seg: 18, tubeSeg: 6, rot: [0, 0, 0], cast: false })
  // Hinged lid. Pivot origin = back top edge of the box.
  const lidPivot = new T.Group(); lidPivot.name = 'chest_lid_hinge'; lidPivot.position.set(0, y0 + .035, -d / 2); lidPivot.userData.dynamic = true; g.add(lidPivot)
  const lid = addBox(lidPivot, w + .035, lidH, d + .035, woodLid, 0, lidH / 2, d / 2)
  // dark velvet-lined underside: becomes the visible inner face when the lid swings open
  addBox(lidPivot, w * .84, .03, d * .86, hero ? M.clothPurple : M.leatherDark, 0, -.018, d / 2, { cast: false })
  for (const sx of [-1, 1]) addBox(lidPivot, .05, .034, d * .8, hero ? M.gold : M.brass, sx * w * .32, -.024, d / 2, { cast: false })
  addBox(lidPivot, w * .8, .034, .055, hero ? M.gold : M.brass, 0, -.024, d / 2, { cast: false })
  // top boards, front lip, iron straps and a gold rim
  addBox(lidPivot, w + .07, .055, d + .075, metal, 0, .02, d / 2)
  addBox(lidPivot, w + .07, .05, .06, metal, 0, lidH - .015, .03)
  addBox(lidPivot, w + .07, .05, .06, metal, 0, lidH - .015, d - .01)
  for (const sx of [-1, 1]) {
    addBox(lidPivot, .075, lidH + .035, d + .075, metal, sx * w * .30, lidH / 2, d / 2)
    addCyl(lidPivot, .045, .045, .17, metal, sx * w * .30, 0, .005, { rot: [0, 0, Math.PI / 2], seg: 10 })
  }
  // Latch tongue hanging from lid front.
  const latch = addBox(lidPivot, .145, .18, .04, metal, 0, lidH * .38, d + .028)
  addSphere(latch, .032, M.ink, 0, 0, .022, { cast: false, scale: [1, 1, .3] })
  if (hero) {
    // Crown-like crest, jewels and filigree corners.
    const crestY = lidH * .62, fz = d + .038
    addTorus(lidPivot, .14, .028, M.gold, 0, crestY, fz, { seg: 24, tubeSeg: 8 })
    addSphere(lidPivot, .075, M.glassViolet, 0, crestY, fz + .028, { cast: false, hi: true, scale: [.9, 1, .42] })
    addSphere(lidPivot, .033, M.gold, 0, crestY + .17, fz, { cast: false })
    for (const sx of [-1, 1]) {
      addBox(lidPivot, .085, .19, .065, M.gold, sx * (w / 2 + .005), lidH * .42, d / 2, { rot: [0, 0, sx * .12] })
      addSphere(lidPivot, .038, M.gold, sx * (w / 2 + .025), lidH * .86, d / 2, { cast: false })
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addSphere(g, .04, M.gold, sx * (w / 2 - .03), y0 - .02, sz * (d / 2 - .01), { cast: false })
    // guardian-styled corner feet
    for (const sx of [-1, 1]) {
      addCyl(g, .06, .085, feetH, M.gold, sx * (w / 2 - .085), feetH / 2, d / 2 - .075, { seg: 8 })
      addCyl(g, .06, .085, feetH, M.gold, sx * (w / 2 - .085), feetH / 2, -d / 2 + .075, { seg: 8 })
    }
  }
  // Inner velvet, rim and loot — these stay with the box while the lid swings.
  addBox(g, w - .10, .028, d - .10, M.clothRed, 0, y0 + .012, 0, { cast: false })
  for (const sx of [-1, 1]) addBox(g, .055, .065, d - .04, woodBody, sx * (w / 2 - .062), y0 + .03, 0)
  for (const sz of [-1, 1]) addBox(g, w - .10, .065, .055, woodBody, 0, y0 + .03, sz * (d / 2 - .062))
  const contents = new T.Group(); contents.name = 'chest_contents'; contents.position.set(0, y0 + .03, 0); g.add(contents)
  const r = rng(Math.round(w * 600) + (hero ? 71 : 17))
  const coinItems = []
  const coinCount = hero ? 28 : 14
  for (let i = 0; i < coinCount; i++) {
    coinItems.push({
      x: (r() - .5) * (w - .30), y: .02 + r() * .08, z: (r() - .5) * (d - .26),
      rx: (r() - .5) * .5, ry: r() * TAU, rz: (r() - .5) * .5, s: [.09 + r() * .025, .022, .09 + r() * .025],
    })
  }
  const coinGeo = new THREE.CylinderGeometry(.5, .5, .24, 12)
  makeInstanced(contents, coinGeo, M.gold, coinItems, 'chest_coins', { cast: false })
  const gemColors = hero ? [M.glassViolet, M.runeBlue, M.glassTeal] : [M.glassRed, M.glassTeal, M.glassViolet]
  for (let i = 0; i < (hero ? 5 : 3); i++) {
    const gem = addSphere(contents, .055 + r() * .025, gemColors[i % gemColors.length], (r() - .5) * (w * .45), .11 + r() * .04, (r() - .5) * (d * .3), { cast: false })
    gem.geometry = cachedGeometry('chestGem', () => new THREE.OctahedronGeometry(1, 0)); gem.scale.set(.085, .12, .085)
  }
  if (loot === 'camp') {
    addBox(contents, .16, .11, .19, M.leatherTan, -.20, .12, .02, { rot: [0, .2, 0] })
    addBox(contents, .12, .15, .12, M.clothRed, .22, .12, 0, { rot: [0, -.2, .1] })
  } else if (loot === 'armory') {
    addCyl(contents, .045, .05, .2, M.steel, -.2, .14, .02, { rot: [0, 0, 1.0], seg: 8 })
    addBox(contents, .14, .12, .16, M.leatherDark, .2, .12, 0, { rot: [0, .2, 0] })
  } else if (loot === 'relic') {
    addCyl(contents, .06, .075, .19, M.brass, -.17, .14, 0, { seg: 14 })
    addTorus(contents, .075, .015, M.gold, .16, .14, 0, { rot: [Math.PI / 2, 0, .25], seg: 20, tubeSeg: 6 })
  } else if (hero) {
    // A golden cradle where the energy gem will appear.
    addTorus(contents, .19, .035, M.gold, 0, .105, 0, { rot: [Math.PI / 2, 0, 0], seg: 28 })
    addCyl(contents, .15, .19, .07, M.stonePurple, 0, .06, 0, { seg: 16 })
  }
  // Soft glow that wakes when the lid opens.
  const glow = makeGlowSprite(hero ? '#aa8bff' : '#ffcf7c', hero ? 2.4 : 1.15, 0)
  glow.position.set(0, y0 + .23, 0); g.add(glow)
  // Big invisible hit volume so the chest is comfortable to click and touch.
  const hit = addBox(g, w + .32, h + .3, d + .3, M.invisibleHit, 0, h * .56, .02, { sharp: true, cast: false, receive: false })
  hit.name = 'hit_' + action; hit.userData.interact = action; hit.userData.pick = true; hit.userData.noBatch = true
  const rig = {
    group: g, lidPivot, latch, lock, glow, contents, hit, action, label, open: 0, maxOpen: hero ? 1.92 : 1.8,
    setOpen(amount, { lidOverride = null } = {}) {
      rig.open = clamp(amount)
      const k = lidOverride === null ? (rig.open < .5 ? 2 * rig.open * rig.open : 1 - Math.pow(-2 * rig.open + 2, 2) / 2) : lidOverride
      lidPivot.rotation.x = -rig.maxOpen * k
      glow.visible = rig.open > .02
      glow.material.opacity = Math.min(.62, rig.open * .64)
    },
    update(dt, t) { if (rig.open > .02) glow.material.opacity = Math.min(.62, rig.open * .64) * (0.88 + 0.12 * Math.sin(t * 3.1 + w)) },
  }
  g.userData.rig = rig
  return rig
}

export function createBarrel(T, M, { r = .29, h = .72, mat = M.woodOak, lid = true, band = M.iron } = {}) {
  const g = new T.Group()
  const geo = cachedGeometry(`barrel:${r}:${h}`, () => {
    const pts = [new THREE.Vector2(r * .78, 0), new THREE.Vector2(r * .93, h * .18), new THREE.Vector2(r, h * .48), new THREE.Vector2(r * .92, h * .8), new THREE.Vector2(r * .78, h)]
    return new THREE.LatheGeometry(pts, 14)
  })
  const body = new THREE.Mesh(geo, mat); body.castShadow = true; body.receiveShadow = true; g.add(body)
  for (const y of [h * .13, h * .38, h * .64, h * .9]) addTorus(g, r * (y < h * .3 || y > h * .86 ? .86 : 1.0) + .006, .018, band, 0, y, 0, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 6 })
  if (lid) addCyl(g, r * .77, r * .77, .04, mat, 0, h + .01, 0, { seg: 14 })
  return g
}

export function createCrate(T, M, { w = .58, h = .48, d = .52, mat = M.woodOak, band = M.iron } = {}) {
  const g = new T.Group()
  addBox(g, w, h, d, mat, 0, h / 2, 0)
  // corner battens + diagonal plank
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, .07, h + .025, .07, M.woodDark, sx * (w / 2 - .015), h / 2, sz * (d / 2 - .015))
  for (const sz of [-1, 1]) {
    addBox(g, w - .12, .055, .025, M.woodWalnut, 0, h * .68, sz * (d / 2 + .012))
    addBox(g, w - .12, .055, .025, M.woodWalnut, 0, h * .3, sz * (d / 2 + .012))
    addBox(g, .045, h - .15, .028, band, 0, h / 2, sz * (d / 2 + .016), { rot: [0, 0, .66] })
  }
  for (const sx of [-1, 1]) {
    addBox(g, .026, .05, d - .14, band, sx * (w / 2 + .014), h * .62, 0)
    addBox(g, .026, .05, d - .14, band, sx * (w / 2 + .014), h * .3, 0)
  }
  return g
}

export function createSack(T, M, { r = .25, h = .44, mat = M.leatherTan } = {}) {
  const g = new T.Group()
  const pts = [new THREE.Vector2(r * .55, 0), new THREE.Vector2(r * .94, h * .18), new THREE.Vector2(r, h * .45), new THREE.Vector2(r * .70, h * .74), new THREE.Vector2(r * .3, h * .86), new THREE.Vector2(r * .42, h * .96), new THREE.Vector2(r * .28, h), new THREE.Vector2(0, h * .98)]
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 10), mat); body.castShadow = true; body.receiveShadow = true; g.add(body)
  addTorus(g, r * .34, .022, M.rope, 0, h * .9, 0, { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 6 })
  return g
}

export function createCandle(T, M, { height = .27, radius = .045, lit = true, withFire = true, phase = 0 } = {}) {
  const g = new T.Group()
  addCyl(g, radius * 1.02, radius, height, M.wax, 0, height / 2, 0, { seg: 12 })
  addCyl(g, radius * .92, radius * .82, .02, M.wax, 0, height + .008, 0, { seg: 12 })
  // wax drips
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + height * 3; addSphere(g, radius * .24, M.wax, Math.cos(a) * radius * .96, height * (.68 + i * .09), Math.sin(a) * radius * .96, { cast: false, scale: [1, 1.9, 1] }) }
  addCyl(g, .009, .012, .055, M.ink, 0, height + .035, 0, { seg: 6 })
  let fire = null
  if (withFire) {
    fire = createFire({ scale: .18 + radius * 2.2, phase, lightIntensity: 0, sparks: 0, smoke: false, kind: 'candle' })
    fire.group.position.set(0, height + .055, 0); g.add(fire.group)
  }
  return { group: g, fire }
}

export function createPotion(T, M, { variant = 0, scale = 1 } = {}) {
  const g = new T.Group()
  const glasses = [M.glassViolet, M.glassTeal, M.glassRed, M.glassGold, M.glassGreen]
  const gm = glasses[variant % glasses.length]
  const r = .085 + (variant % 2) * .018
  // round or square-bottomed flask, with inner liquid and cork
  if (variant % 3 === 0) {
    addSphere(g, r * 1.3, gm, 0, r * 1.25, 0, { scale: [1, 1.05, 1] })
    addCyl(g, r * .42, r * .58, r * 1.6, gm, 0, r * 2.45, 0, { seg: 12 })
    addCyl(g, r * .5, r * .5, r * .33, M.leatherTan, 0, r * 3.3, 0, { seg: 10 })
  } else if (variant % 3 === 1) {
    addBox(g, r * 1.8, r * 2.1, r * 1.8, gm, 0, r * 1.25, 0)
    addCyl(g, r * .42, r * .54, r * 1.2, gm, 0, r * 2.72, 0, { seg: 12 })
    addCyl(g, r * .5, r * .5, r * .3, M.leatherDark, 0, r * 3.42, 0, { seg: 10 })
  } else {
    addCyl(g, r * .95, r * 1.18, r * 2.5, gm, 0, r * 1.5, 0, { seg: 14 })
    addSphere(g, r * .95, gm, 0, r * 2.64, 0, { scale: [1, .7, 1] })
    addCyl(g, r * .4, r * .42, r * 1.05, gm, 0, r * 3.4, 0, { seg: 12 })
    addCyl(g, r * .46, r * .46, r * .3, M.leatherTan, 0, r * 4.03, 0, { seg: 10 })
  }
  // bright liquid core and cork string
  addCyl(g, r * .62, r * .7, .03, M.brass, 0, r * 3.15, 0, { seg: 12 })
  g.scale.setScalar(scale)
  return g
}

export function createScroll(T, M, { length = .44, radius = .05, ribbon = M.clothRed } = {}) {
  const g = new T.Group()
  addCyl(g, radius, radius, length, M.parchment, 0, 0, 0, { rot: [0, 0, Math.PI / 2], seg: 10 })
  for (const sx of [-1, 1]) addTorus(g, radius * 1.05, .018, M.parchment, sx * length * .46, 0, 0, { rot: [0, Math.PI / 2, 0], seg: 14, tubeSeg: 6 })
  addTorus(g, radius * 1.08, .019, ribbon, 0, 0, 0, { rot: [0, Math.PI / 2, 0], seg: 14, tubeSeg: 6 })
  return g
}

function bladeGeometry(T, length, width, thick, taper = .77) {
  return cachedGeometry(`blade:${length}:${width}:${thick}:${taper}`, () => {
    const s = new T.Shape()
    s.moveTo(-width / 2, 0); s.lineTo(width / 2, 0); s.lineTo(width / 2, length * taper); s.lineTo(width * .16, length * .915); s.lineTo(0, length); s.lineTo(-width * .16, length * .915); s.lineTo(-width / 2, length * taper); s.closePath()
    const geo = new T.ExtrudeGeometry(s, { depth: thick, steps: 1, bevelEnabled: true, bevelSegments: 1, bevelSize: thick * .32, bevelThickness: thick * .28 })
    geo.translate(0, 0, -thick / 2)
    return geo
  })
}

export function createSword(T, M, { length = 1.05, width = .115, kind = 'sword', hilt = M.brass, grip = M.leatherDark, blade = M.steel } = {}) {
  const g = new T.Group()
  const guardY = .02
  if (kind === 'sword') {
    const b = new T.Mesh(bladeGeometry(T, length, width, .038), blade); b.position.y = .07; b.castShadow = b.receiveShadow = true; g.add(b)
    addBox(g, .035, length * .82, .012, M.silver, 0, .07 + length * .43, .022, { cast: false })
    addBox(g, width * 2.55, .075, .085, hilt, 0, guardY + .035, 0)
    for (const sx of [-1, 1]) addSphere(g, .054, hilt, sx * width * 1.3, guardY + .035, 0, { scale: [1, .72, .82] })
    addCyl(g, .043, .048, .27, grip, 0, guardY - .13, 0, { seg: 10 })
    for (let i = 0; i < 3; i++) addTorus(g, .047, .012, M.brass, 0, guardY - .04 - i * .07, 0, { rot: [Math.PI / 2, 0, 0], seg: 12, tubeSeg: 6 })
    addSphere(g, .066, hilt, 0, guardY - .3, 0, { scale: [1, .9, 1] })
  } else {
    // dagger
    const b = new T.Mesh(bladeGeometry(T, length, width * 1.15, .04, .72), blade); b.position.y = .05; b.castShadow = b.receiveShadow = true; g.add(b)
    addBox(g, width * 2.3, .06, .075, hilt, 0, .065, 0)
    addCyl(g, .036, .042, .165, grip, 0, -.05, 0, { seg: 10 })
    addSphere(g, .052, hilt, 0, -.155, 0)
  }
  return g
}

export function createAxe(T, M, { length = 1.1, head = 'axe', beard = true } = {}) {
  const g = new T.Group()
  addCyl(g, .037, .043, length, M.woodDark, 0, length * .5 - .18, 0, { seg: 10 })
  addSphere(g, .056, M.brass, 0, length - .2, 0, { scale: [1, .8, 1] })
  const s = new T.Shape()
  s.moveTo(0, 0); s.lineTo(.18, 0); s.quadraticCurveTo(.36, .06, .38, .2); s.quadraticCurveTo(.3, .34, .07, .34); s.lineTo(0, .23); s.closePath()
  const geo = new T.ExtrudeGeometry(s, { depth: .075, bevelEnabled: true, bevelSegments: 1, bevelSize: .018, bevelThickness: .015 })
  geo.translate(0, 0, -.0375)
  const hy = length * .68
  const a = new T.Mesh(geo, M.steel); a.position.set(.02, hy, 0); a.castShadow = a.receiveShadow = true; g.add(a)
  const m = new T.Mesh(geo, M.steel); m.position.set(.02, hy + .34, 0); m.scale.set(-1, 1, 1); m.castShadow = m.receiveShadow = true; g.add(m)
  addBox(g, .12, .38, .10, M.ironDark, .04, hy + .17, 0)
  addBox(g, .04, .12, .018, M.gold, .1, hy + .17, .044, { cast: false })
  addBox(g, .04, .12, .018, M.gold, .1, hy + .17, -.044, { cast: false })
  addTorus(g, .046, .012, M.leather, 0, hy - .32, 0, { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 6 })
  addTorus(g, .049, .012, M.leather, 0, hy - .44, 0, { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 6 })
  return g
}

export function createSpear(T, M, { length = 1.95, halberd = false } = {}) {
  const g = new T.Group()
  addCyl(g, .034, .042, length, M.woodWalnut, 0, length * .5 - .25, 0, { seg: 10 })
  addCyl(g, .045, .045, .16, M.iron, 0, length - .28, 0, { seg: 10 })
  const tip = new T.Mesh(bladeGeometry(T, .36, .115, .035, .6), M.steel); tip.position.y = length - .24; tip.castShadow = true; g.add(tip)
  addTorus(g, .046, .012, M.brass, 0, length - .35, 0, { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 6 })
  if (halberd) {
    const s = new T.Shape(); s.moveTo(0, 0); s.lineTo(.28, .05); s.lineTo(.34, .18); s.lineTo(.06, .24); s.lineTo(0, .14); s.closePath()
    const geo = new T.ExtrudeGeometry(s, { depth: .045, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 1 }); geo.translate(0, 0, -.022)
    const hook = new T.Mesh(geo, M.steel); hook.position.set(.02, length - .58, 0); hook.castShadow = true; g.add(hook)
  }
  return g
}

function shieldShape(T, w, h, kind) {
  const s = new T.Shape()
  if (kind === 'round') {
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; const x = Math.cos(a) * w / 2, y = Math.sin(a) * h / 2; if (!i) s.moveTo(x, y); else s.lineTo(x, y) }
  } else {
    s.moveTo(-w / 2, h * .42); s.quadraticCurveTo(0, h * .56, w / 2, h * .42)
    s.quadraticCurveTo(w * .52, h * .02, w * .38, -h * .2); s.quadraticCurveTo(w * .2, -h * .4, 0, -h * .52)
    s.quadraticCurveTo(-w * .2, -h * .4, -w * .38, -h * .2); s.quadraticCurveTo(-w * .52, h * .02, -w / 2, h * .42)
  }
  s.closePath()
  return s
}

export function createShield(T, M, { w = .68, h = .88, kind = 'kite', field = M.woodRed, trim = M.iron, sigil = true } = {}) {
  const g = new T.Group()
  const shape = shieldShape(T, w, h, kind)
  const wood = new T.ExtrudeGeometry(shape, { depth: .075, bevelEnabled: true, bevelSegments: 2, bevelSize: .025, bevelThickness: .024, curveSegments: 4 }); wood.translate(0, 0, -.04)
  const face = new T.Mesh(wood, field); face.castShadow = face.receiveShadow = true; g.add(face)
  const rim = new T.Mesh(new T.ExtrudeGeometry(shieldShape(T, w * 1.075, h * 1.07, kind), { depth: .045, bevelEnabled: true, bevelSegments: 1, bevelSize: .022, bevelThickness: .014, curveSegments: 4 }), trim); rim.position.z = -.058; rim.castShadow = true; g.add(rim)
  addSphere(g, .105, trim, 0, .02, .065, { hi: true, scale: [1, 1, .45] })
  addBox(g, w * .82, .075, .045, trim, 0, h * .04, .06)
  addBox(g, .08, h * .74, .045, trim, 0, h * .02, .062)
  if (sigil) {
    addSphere(g, .06, M.gold, 0, h * .15, .10, { scale: [1, 1, .35], cast: false })
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) addSphere(g, .032, M.brass, sx * w * .31, sy * h * .26, .056, { cast: false, scale: [1, 1, .4] })
  }
  return g
}

export function createArmorStand(T, M, { withCape = false } = {}) {
  const g = new T.Group(); g.name = 'armor_stand'
  // wooden display base and central pole
  addBox(g, .82, .12, .68, M.woodDark, 0, .06, 0)
  addBox(g, .64, .07, .52, M.woodWalnut, 0, .155, 0)
  addCyl(g, .055, .072, 1.0, M.woodDark, 0, .68, -.02, { seg: 10 })
  addCyl(g, .035, .035, .85, M.woodWalnut, 0, .63, .02, { seg: 8 })
  // sabatons and greaves on the stand
  for (const sx of [-1, 1]) {
    addBox(g, .20, .11, .34, M.steel, sx * .19, .23, .05)
    addSphere(g, .085, M.steel, sx * .19, .23, .22, { scale: [1, .72, 1.2] })
    addCyl(g, .10, .125, .38, M.steel, sx * .19, .47, 0, { seg: 10 })
    addTorus(g, .11, .026, M.iron, sx * .19, .64, 0, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 6 })
    addSphere(g, .153, M.steel, sx * .19, .7, .02, { hi: true, scale: [1, .85, .9] })
    addBox(g, .16, .075, .3, M.steel, sx * .19, .585, 0, { rot: [0, 0, sx * .08] })
  }
  // tassets / hip plates
  for (const sx of [-1, 1]) addBox(g, .24, .25, .11, M.steel, sx * .19, .85, .19, { rot: [.12, 0, sx * .1] })
  addBox(g, .45, .18, .38, M.leatherDark, 0, .89, 0)
  addBox(g, .52, .08, .43, M.iron, 0, .985, 0)
  // cuirass, plackart and engravings
  addBox(g, .68, .55, .43, M.steel, 0, 1.29, 0)
  addBox(g, .62, .2, .455, M.steel, 0, 1.08, 0)
  addBox(g, .78, .11, .467, M.brass, 0, 1.5, 0)
  addSphere(g, .3, M.steel, 0, 1.37, .19, { hi: true, scale: [1.03, .76, .54] })
  for (const sy of [-1, 1]) addBox(g, .48, .035, .025, M.brass, 0, 1.28 + sy * .16, .22, { rot: [.15, 0, 0] })
  addSphere(g, .055, M.brass, 0, 1.36, .368, { scale: [1, 1, .4] })
  addBox(g, .28, .05, .03, M.ironDark, 0, 1.18, .225)
  // pauldrons and articulated arms
  for (const sx of [-1, 1]) {
    addSphere(g, .23, M.steel, sx * .49, 1.49, 0, { hi: true, scale: [1, .7, 1.02] })
    addTorus(g, .19, .03, M.brass, sx * .5, 1.45, 0, { rot: [0, Math.PI / 2, 0], seg: 18, tubeSeg: 6 })
    addCyl(g, .095, .12, .36, M.steel, sx * .56, 1.25, 0, { rot: [0, 0, sx * -.14], seg: 10 })
    addSphere(g, .12, M.steel, sx * .585, 1.03, 0, { hi: true })
    addCyl(g, .09, .105, .32, M.steel, sx * .58, .86, .02, { rot: [0, 0, sx * -.1], seg: 10 })
    // gauntlets
    addSphere(g, .125, M.steel, sx * .60, .64, .04, { hi: true, scale: [1, 1.05, .95] })
    for (let k = 0; k < 3; k++) addBox(g, .045, .16, .06, M.steel, sx * (.55 + k * .055), .52, .08, { rot: [.12, 0, sx * -.05] })
    addBox(g, .075, .17, .085, M.steel, sx * .48, .56, .12, { rot: [.25, 0, sx * .55] })
  }
  // gorget and helmet with a lifted visor and crest
  addCyl(g, .19, .25, .16, M.iron, 0, 1.64, 0, { seg: 12 })
  addTorus(g, .215, .035, M.brass, 0, 1.67, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, tubeSeg: 7 })
  addSphere(g, .225, M.steel, 0, 1.86, .01, { hi: true, scale: [1, 1.06, 1.03] })
  addBox(g, .34, .085, .12, M.ironDark, 0, 1.865, .195)
  for (const sx of [-1, 1]) addBox(g, .11, .03, .06, M.steel, sx * .12, 1.875, .235)
  addBox(g, .21, .13, .09, M.steel, 0, 1.745, .17, { rot: [.16, 0, 0] })
  addBox(g, .045, .24, .5, M.iron, 0, 2.05, -.02)
  for (let k = 0; k < 5; k++) addBox(g, .08, .08 + (k === 2 ? .08 : 0), .09, M.clothRed, 0, 2.16 - Math.abs(k - 2) * .025, -.24 + k * .11)
  addSphere(g, .055, M.brass, 0, 2.08, .26, { scale: [1, 1.3, .5] })
  if (withCape) {
    addBox(g, .95, .95, .045, M.clothRed, 0, 1.22, -.29, { rot: [-.08, 0, 0] })
    addBox(g, .95, .16, .07, M.gold, 0, .82, -.24)
  }
  return g
}

export function createTrainingDummy(T, M) {
  const g = new T.Group()
  addBox(g, .65, .1, .65, M.woodDark, 0, .05, 0)
  addCyl(g, .07, .085, 1.45, M.woodWalnut, 0, .82, 0, { seg: 10 })
  addCyl(g, .19, .24, .62, M.hay, 0, 1.24, 0, { seg: 12 })
  for (const y of [.97, 1.52]) addTorus(g, .215, .028, M.rope, 0, y, 0, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 6 })
  addCyl(g, .055, .055, 1.18, M.woodWalnut, 0, 1.43, 0, { rot: [0, 0, Math.PI / 2], seg: 10 })
  for (const sx of [-1, 1]) addSphere(g, .085, M.hayDark, sx * .59, 1.43, 0, { scale: [1.1, .85, .85] })
  addSphere(g, .22, M.hay, 0, 1.82, 0, { hi: true })
  addTorus(g, .18, .027, M.rope, 0, 1.74, 0, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 6 })
  const target = addTorus(g, .155, .042, M.clothRed, 0, 1.27, .245, { seg: 24, tubeSeg: 8 })
  addSphere(g, .06, M.clothRed, 0, 1.27, .255, { scale: [1, 1, .25] })
  // a few arrows stuck in the shoulder
  for (let i = 0; i < 2; i++) {
    addCyl(g, .014, .014, .48, M.woodPale, -.24 - i * .12, 1.63, .07 - i * .08, { rot: [.2, i * .5, -.62], seg: 6 })
    addBox(g, .11, .08, .014, M.clothCream, -.38 - i * .12, 1.79, .09 - i * .08, { rot: [.2, i * .5, -.62] })
  }
  return g
}

export function createLectern(T, M) {
  const g = new T.Group()
  addBox(g, .7, .09, .55, M.woodDark, 0, .045, 0)
  addCyl(g, .07, .09, .78, M.woodWalnut, 0, .47, 0, { seg: 10 })
  addBox(g, .38, .07, .32, M.woodOak, 0, .87, 0)
  addBox(g, .82, .085, .61, M.woodWalnut, 0, .98, 0, { rot: [-.2, 0, 0] })
  addBox(g, .75, .05, .12, M.woodOak, 0, 1.055, -.26, { rot: [-.2, 0, 0] })
  addSphere(g, .055, M.brass, 0, .91, .21, { scale: [1, 1, .5] })
  return g
}

export function createStool(T, M, { height = .46 } = {}) {
  const g = new T.Group()
  addCyl(g, .22, .22, .06, M.woodOak, 0, height, 0, { seg: 14 })
  addTorus(g, .215, .022, M.woodDark, 0, height, 0, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 6 })
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3 + .4
    addCyl(g, .03, .04, height, M.woodDark, Math.cos(a) * .15, height / 2, Math.sin(a) * .15, { seg: 8, rot: [Math.sin(a) * .12, 0, -Math.cos(a) * .12] })
  }
  addTorus(g, .13, .022, M.woodDark, 0, height * .32, 0, { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 6 })
  return g
}

export function createOpenBook(T, M, {
  w = .62, h = .09, d = .78, pageMat = null, runes = false, seed = 1, title = null, tint = '#ffffff',
} = {}) {
  const g = new T.Group(); g.name = 'open_book'
  // Covers, curved-looking page blocks (two leaning slabs), ribbon, quill marks.
  addBox(g, w + .06, .045, d + .06, M.leather, 0, .022, 0)
  addBox(g, .06, .07, d + .03, M.woodDark, 0, .045, 0)
  const pm = pageMat || new T.MeshStandardMaterial({ map: makeCanvasTexture(512, 512, (gg, cw, ch) => {
    gg.fillStyle = '#e8d7b6'; gg.fillRect(0, 0, cw, ch)
    const r = rng(seed * 31 + 5)
    for (let i = 0; i < 90; i++) { gg.fillStyle = `rgba(80,46,25,${.01 + r() * .035})`; gg.beginPath(); gg.arc(r() * cw, r() * ch, 5 + r() * 30, 0, TAU); gg.fill() }
    gg.strokeStyle = '#5b3c2a'; gg.fillStyle = '#5b3c2a'
    for (let side = 0; side < 2; side++) {
      const x0 = 26 + side * cw / 2, x1 = x0 + cw / 2 - 48
      if (runes) {
        for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) {
          gg.save(); gg.translate(x0 + 12 + col * 40, 88 + row * 50); gg.strokeStyle = `rgba(64,35,114,${.55 + r() * .35})`; gg.lineWidth = 3; gg.lineCap = 'round'; gg.beginPath()
          gg.moveTo(-8, -13); gg.lineTo(0, 13); gg.lineTo(10, -8); if (r() > .5) { gg.moveTo(-9, 4); gg.lineTo(9, 4) } gg.stroke(); gg.restore()
        }
      } else {
        for (let row = 0; row < 16; row++) {
          const y = 48 + row * 27, len = (x1 - x0) * (.64 + r() * .35)
          gg.globalAlpha = .72; gg.fillRect(x0, y, len, 4.5); if (row % 5 === 0) { gg.beginPath(); gg.arc(x1 + 6, y + 2, 4, 0, TAU); gg.fill() }
        }
        gg.globalAlpha = 1
      }
    }
    gg.fillStyle = '#7e3a34'; gg.fillRect(cw / 2 + 68, 4, 26, 502)
    gg.strokeStyle = '#a37a4b'; gg.lineWidth = 5; gg.strokeRect(cw / 2 - 18, 4, 36, 502)
  }, { clamp: true }), roughness: .93, side: T.DoubleSide, color: tint })
  for (const sx of [-1, 1]) {
    addBox(g, w / 2 - .025, h, d - .035, pm, sx * (w / 4 + .02), .065, 0, { rot: [0, 0, -sx * .045], cast: true })
    for (let k = 0; k < 2; k++) addBox(g, w / 2 - .045 - k * .018, .017, d - .055 - k * .035, M.paper, sx * (w / 4 + .02), .105 + k * .018, 0, { rot: [0, 0, -sx * .045], cast: false })
  }
  addBox(g, .028, .062, d + .03, M.gold, 0, .058, 0, { cast: false })
  // corner bosses
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addSphere(g, .028, M.brass, sx * (w / 2 + .005), .05, sz * (d / 2 + .005), { cast: false, scale: [1, .5, 1] })
  return g
}

export function createHourglass(T, M) {
  const g = new T.Group()
  addBox(g, .34, .055, .34, M.woodDark, 0, .027, 0); addBox(g, .34, .055, .34, M.woodDark, 0, .45, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCyl(g, .015, .015, .42, M.brass, sx * .13, .23, sz * .13, { seg: 6 })
  const s = new T.LatheGeometry([new THREE.Vector2(.08, 0), new THREE.Vector2(.11, .08), new THREE.Vector2(.035, .17), new THREE.Vector2(.012, .21), new THREE.Vector2(.035, .25), new THREE.Vector2(.11, .34), new THREE.Vector2(.08, .42)], 12)
  const glass = new T.Mesh(s, M.glassBottle); glass.position.y = .04; g.add(glass)
  addCyl(g, .06, .06, .055, M.gold, 0, .085, 0, { seg: 12 })
  addCyl(g, .032, .055, .07, M.gold, 0, .39, 0, { seg: 12 })
  return g
}

export function addBanner(parent, M, { x, y, z, rotY = 0, w = .78, h = 1.75, tex, rod = M.woodDark, finial = M.brass }) {
  const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = rotY; g.name = 'banner'; parent.add(g)
  addCyl(g, .032, .032, w + .22, rod, 0, 0, 0, { rot: [0, 0, Math.PI / 2], seg: 8 })
  for (const sx of [-1, 1]) addSphere(g, .058, finial, sx * (w / 2 + .125), 0, 0, { scale: [1, 1, 1] })
  const mat = new T.MeshStandardMaterial({ map: tex, roughness: .94, side: T.DoubleSide })
  const banner = addPlane(g, w, h, mat, 0, -h / 2 - .05, .015)
  // gentle static sway folds from three narrow vertical panels
  const fold = addPlane(g, w * .42, h * .97, mat, .07, -h / 2 - .05, .04); fold.rotation.z = -.035
  for (const sx of [-1, 1]) for (const k of [0, 1]) {
    addBox(g, .08, .04, .048, finial, sx * (w / 2 - .04 - k * .085), .0, 0, { cast: false })
  }
  return g
}

export function addChainLine(parent, M, { from, to, count = 12, linkR = .075, tube = .016, mat = M.iron, sag = 0 }) {
  // Horizontal-ish chain of interlinked torus links, mostly decorative.
  const g = new T.Group(); parent.add(g)
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to)
  const links = []
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count
    const p = a.clone().lerp(b, t); p.y -= Math.sin(t * Math.PI) * sag
    const link = addTorus(g, linkR, tube, mat, p.x, p.y, p.z, { seg: 14, tubeSeg: 6, rot: [Math.PI / 2, i % 2 ? Math.PI / 2 : 0, 0] })
    links.push(link)
  }
  return { group: g, links }
}

export function addCandleCluster(T, M, { x, y, z, candles = 3, spread = .18, seed = 1, phase = 0, withFire = true }) {
  const g = new T.Group(); g.position.set(x, y, z)
  const r = rng(seed * 41 + 3); const fires = []
  // small brass dish on which the candles stand
  addCyl(g, spread + .1, spread + .06, .028, M.brass, 0, .014, 0, { seg: 18 })
  addTorus(g, spread + .085, .015, M.gold, 0, .028, 0, { rot: [Math.PI / 2, 0, 0], seg: 22, tubeSeg: 6 })
  for (let i = 0; i < candles; i++) {
    const a = i / candles * TAU + seed
    const rad = candles === 1 ? 0 : spread * (0.45 + r() * .45)
    const c = createCandle(T, M, { height: .16 + r() * .18, radius: .036 + r() * .016, withFire, phase: phase + i * 1.7 })
    c.group.position.set(Math.cos(a) * rad, .026, Math.sin(a) * rad)
    g.add(c.group); if (c.fire) fires.push(c.fire)
  }
  return { group: g, fires }
}

export function createPillar(T, M, { x = 0, y = 0, z = 0, height = 3.3, radius = .34, mat = M.stonePurple, baseMat = M.stoneGold, runeMat = M.runeViolet, runeTex = null, seed = 1, carved = true } = {}) {
  const g = new T.Group(); g.name = 'stone_pillar'; g.position.set(x, y, z); g.userData.noBatch = false
  // tiered square plinth
  addBox(g, radius * 2.7, .2, radius * 2.7, baseMat, 0, .1, 0)
  addBox(g, radius * 2.25, .17, radius * 2.25, mat, 0, .285, 0)
  addCyl(g, radius * 1.02, radius * 1.22, .25, mat, 0, .49, 0, { seg: 8 })
  addTorus(g, radius * 1.13, .05, baseMat, 0, .36, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, tubeSeg: 6 })
  const shaftH = height - 1.08
  const shaft = addCyl(g, radius * .86, radius * 1.0, shaftH, mat, 0, .64 + shaftH / 2, 0, { seg: 8 })
  shaft.rotation.y = Math.PI / 8
  // carved bands and fluting strips
  for (const k of [0.22, 0.72]) {
    const yy = .64 + shaftH * k
    addTorus(g, radius * (.94 - k * .1) + .03, .035, baseMat, 0, yy, 0, { rot: [Math.PI / 2, 0, 0], seg: 8, tubeSeg: 6 })
  }
  // capital
  addCyl(g, radius * 1.28, radius * .92, .24, mat, 0, .75 + shaftH, 0, { seg: 8 })
  addBox(g, radius * 2.45, .16, radius * 2.45, baseMat, 0, height - .23, 0)
  addBox(g, radius * 2.72, .14, radius * 2.72, mat, 0, height - .09, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addSphere(g, .065, baseMat, sx * radius * 1.08, height - .22, sz * radius * 1.08, { cast: false })
  const runes = []
  if (carved) {
    const rr = rng(seed * 71 + 5)
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4
      const yy = .64 + shaftH * (.28 + (i % 2) * .28)
      const f = radius * (.96 - .06) + .012
      const m = new T.MeshBasicMaterial({ map: runeTex || makeRuneTexture(seed + i, 3), color: new T.Color(runeMat.userData.baseHex || runeMat.color).multiplyScalar(.22), transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })
      const rp = addPlane(g, .22, .3, m, Math.cos(a) * f, yy, Math.sin(a) * f)
      rp.rotation.y = Math.PI / 2 - a; rp.castShadow = false; rp.userData.noBatch = true
      runes.push(m)
    }
  }
  return { group: g, runes, height }
}

export function createChainHooks(T, M, { x, y, z, rotY = 0, count = 3 }) {
  const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = rotY
  for (let i = 0; i < count; i++) {
    const xx = (i - (count - 1) / 2) * .48
    addTorus(g, .085, .025, M.ironDark, xx, .02, .05, { rot: [0, 0, 0], seg: 14, tubeSeg: 6 })
    addBox(g, .26, .14, .035, M.iron, xx, 0, .02)
    const links = []
    for (let k = 0; k < 4; k++) links.push(addTorus(g, .05, .016, M.iron, xx, -.1 - k * .095, .07, { rot: [0, Math.PI / 2 * (k % 2), 0], seg: 12, tubeSeg: 6 }))
    links.push(addTorus(g, .11, .026, M.ironDark, xx, -.5, .07, { rot: [0, .2, 0], seg: 18, tubeSeg: 7 }))
  }
  return g
}

export { makeRuneTexture }
