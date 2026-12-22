// The Forgotten Cells and The Arcane Athenaeum.
import * as THREE from 'three'
import {
  addBox, addCyl, addSphere, addTorus, addPlane, addBeam, addGroup, addHit,
  makeInstanced, makeCanvasTexture, makeRuneTexture, makeMagicCircleTexture, makeRugTexture, makeParchmentTexture,
  rng, TAU, DEG, UNIT_BOX, SHARP_BOX, clamp, lerp, smooth, damp, cachedGeometry,
} from './dungeon-core.js'
import { createFire, makeGlowSprite, createDustField } from './dungeon-fx.js'
import {
  createChest, createCandle, createPotion, createScroll, createOpenBook, createLectern, createStool,
  createHourglass, addCandleCluster, createSword, createShield,
} from './dungeon-props.js'
import { ZONES, CHEST_SPOTS, SECRET, TORCH_SPOTS } from './dungeon-layout.js'
import { createWallTorch } from './dungeon-torch.js'
import { wallAnchor } from './dungeon-wall-utils.js'

const T = THREE

// ======================================================================================== PRISON
function addBone(g, M, a, b, rad = .042) {
  addBeam(g, a, b, rad, M.bone, 8)
  addSphere(g, rad * 1.42, M.bone, a[0], a[1], a[2], { cast: false })
  addSphere(g, rad * 1.42, M.bone, b[0], b[1], b[2], { cast: false })
}

function addSkull(g, M, x, y, z, s = 1, rot = [0, 0, 0]) {
  const sg = new T.Group(); sg.position.set(x, y, z); sg.rotation.set(...rot); g.add(sg)
  addSphere(sg, .2 * s, M.bone, 0, 0, 0, { hi: true, scale: [1, .96, 1.03] })
  addSphere(sg, .105 * s, M.bone, 0, -.14 * s, .065 * s, { scale: [1.05, .72, .85] })
  for (const sx of [-1, 1]) {
    addSphere(sg, .058 * s, M.ink, sx * .078 * s, .018 * s, .166 * s, { hi: true, scale: [1, .95, .3], cast: false })
    addSphere(sg, .013 * s, M.cyanGlow, sx * .078 * s, .02 * s, .192 * s, { cast: false, scale: [1, 1, .4] })
  }
  addSphere(sg, .03 * s, M.ink, 0, -.055 * s, .195 * s, { scale: [1, 1.25, .45], cast: false })
  for (let i = 0; i < 4; i++) addBox(sg, .028 * s, .045 * s, .026 * s, M.bone, (i - 1.5) * .038 * s, -.185 * s, .137 * s, { cast: false })
  // tiny hairline crack on the forehead
  addBox(sg, .008 * s, .1 * s, .01 * s, M.boneDark, .035 * s, .105 * s, .182 * s, { rot: [0, 0, .25], cast: false })
  return sg
}

function createSkeleton(T, M, pose = 'sit') {
  const g = new T.Group(); g.name = 'skeleton_' + pose; g.userData.dynamic = true
  // pelvis
  addBox(g, .27, .125, .17, M.bone, 0, 0, 0)
  addSphere(g, .095, M.bone, .125, .02, .0, { scale: [.88, 1, .9] }); addSphere(g, .095, M.bone, -.125, .02, .0, { scale: [.88, 1, .9] })
  // spine and ribcage
  for (let i = 0; i < 5; i++) addSphere(g, .052, M.bone, 0, .085 + i * .07, -.015, { scale: [1, .72, .78] })
  for (let i = 0; i < 4; i++) {
    const y = .15 + i * .075, w = .145 - Math.abs(i - 1.2) * .02
    for (const sx of [-1, 1]) {
      addBeam(g, [sx * .03, y, .015], [sx * w, y + .02, .07], .028, M.bone, 7)
      addBeam(g, [sx * w, y + .02, .07], [sx * w * .7, y, .19], .026, M.bone, 7)
    }
    addBox(g, w * 1.72, .028, .034, M.bone, 0, y - .01, .19)
  }
  addBeam(g, [0, .42, -.015], [0, .52, 0], .05, M.bone, 8)
  // shoulders
  addBeam(g, [-.21, .46, 0], [.21, .46, 0], .04, M.bone, 8)
  addSphere(g, .075, M.bone, .22, .46, 0); addSphere(g, .075, M.bone, -.22, .46, 0)
  addSphere(g, .08, M.bone, 0, .5, 0)
  const head = addSkull(g, M, 0, .68, .005, 1.04)
  // arms with nested elbow groups
  const arms = []
  for (const sx of [-1, 1]) {
    const arm = new T.Group(); arm.position.set(sx * .225, .46, 0); g.add(arm)
    addBeam(arm, [0, 0, 0], [sx * .02, -.25, .015], .035, M.bone, 8)
    addSphere(arm, .055, M.bone, sx * .02, -.25, .015)
    const fore = new T.Group(); fore.position.set(sx * .02, -.26, .015); arm.add(fore)
    addBeam(fore, [0, 0, 0], [sx * .025, -.235, .035], .032, M.bone, 8)
    addSphere(fore, .05, M.bone, sx * .025, -.235, .035)
    for (let k = 0; k < 3; k++) addCyl(fore, .026, .028, .1, M.bone, sx * (.025 + (k - 1) * .03), -.295, .05, { rot: [.15, 0, (k - 1) * -.12], seg: 6 })
    arms.push({ arm, fore, sx })
  }
  // legs with nested knee groups
  const legs = []
  for (const sx of [-1, 1]) {
    const leg = new T.Group(); leg.position.set(sx * .115, -.02, 0); g.add(leg)
    addBeam(leg, [0, 0, 0], [0, -.27, .01], .045, M.bone, 8)
    addSphere(leg, .07, M.bone, 0, -.27, .01)
    const shin = new T.Group(); shin.position.set(0, -.27, .01); leg.add(shin)
    addBeam(shin, [0, 0, 0], [0, -.27, .03], .04, M.bone, 8)
    addSphere(shin, .06, M.bone, 0, -.27, .03)
    addBox(shin, .13, .075, .23, M.bone, 0, -.295, .09)
    for (let k = 0; k < 3; k++) addSphere(shin, .032, M.bone, sx * (k - 1) * .038, -.304, .19, { cast: false, scale: [1, .85, 1.2] })
    legs.push({ leg, shin })
  }
  if (pose === 'sit') {
    g.position.y = .36
    for (const l of legs) { l.leg.rotation.x = -1.3; l.shin.rotation.x = .86 }
    arms[0].arm.rotation.set(-.55, 0, -.28); arms[0].fore.rotation.x = -1.0
    arms[1].arm.rotation.set(-.42, 0, .3); arms[1].fore.rotation.x = -1.28
    g.rotation.z = .05
  } else if (pose === 'lie') {
    g.rotation.x = -Math.PI / 2
    g.rotation.z = .08
    g.position.y = .245
    for (const l of legs) l.leg.rotation.x = .05
    arms[0].arm.rotation.z = -.45; arms[1].arm.rotation.z = .6; arms[1].fore.rotation.x = -.6
    head.rotation.z = .25
  } else { // crawl/reach
    g.rotation.x = -1.02
    g.rotation.z = -.08
    g.position.y = .28
    for (const l of legs) { l.leg.rotation.x = -.55; l.shin.rotation.x = 1.3 }
    arms[1].arm.rotation.set(-1.45, 0, .16); arms[1].fore.rotation.x = -.12
    arms[0].arm.rotation.set(-.55, 0, -.3); arms[0].fore.rotation.x = -1.3
    head.rotation.set(-.25, 0, 0)
  }
  return g
}

function createCot(T, M, broken = false) {
  const g = new T.Group(); g.name = 'broken_cot'
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, .075, .46, .075, M.woodDark, sx * .49, .23, sz * .86)
  addBox(g, 1.08, .09, .09, M.woodWalnut, 0, .43, -.86)
  addBox(g, 1.08, .09, .09, M.woodWalnut, 0, .43, .86)
  for (const sx of [-1, 1]) addBox(g, .075, .075, 1.78, M.woodWalnut, sx * .49, .39, 0)
  for (let i = 0; i < 6; i++) addBox(g, 1.0, .045, .115, M.woodOak, (i % 2 - .5) * .02, .38 + (i % 2) * .025, -.68 + i * .27, { rot: [i === 3 && broken ? .36 : 0, 0, 0] })
  // straw mattress and a ragged blanket
  addBox(g, .86, .12, 1.42, M.hayDark, -.02, .445, -.04, { rot: [0, .02, 0] })
  addBox(g, .72, .07, .86, M.clothCream, -.03, .515, .16, { rot: [0, -.08, .02] })
  addBox(g, .36, .055, .69, M.clothCream, -.36, .56, .18, { rot: [.1, 0, .45] })
  for (let i = 0; i < 12; i++) { const r = rng(900 + i); addBox(g, .04 + r() * .04, .02, .22 + r() * .24, M.hay, (r() - .5) * .8, .515, (r() - .5) * 1.35, { rot: [0, r() * 3, 0], cast: false }) }
  if (broken) { addBox(g, .075, .8, .075, M.woodDark, -.72, .08, .66, { rot: [.3, .5, 1.28] }); addBox(g, .96, .075, .09, M.woodOak, .42, .06, -.42, { rot: [0, .68, 0] }) }
  return g
}

function addHayPile(parent, M, { x, y, z, count = 28, r = .65, seed = 1 }) {
  const g = new T.Group(); g.position.set(x, y, z); parent.add(g)
  const rr = rng(seed * 83 + 4), items = []
  for (let i = 0; i < count; i++) {
    items.push({
      x: (rr() - .5) * r * 2.1, y: rr() * .18, z: (rr() - .5) * r * 1.55,
      rx: (rr() - .5) * .4, ry: rr() * TAU, rz: (rr() - .5) * .5,
      s: [.04 + rr() * .055, .025, .34 + rr() * .42], c: new THREE.Color(1, .92 + rr() * .15, .8 + rr() * .25),
    })
  }
  makeInstanced(g, UNIT_BOX, M.hay, items, 'straw_scatter', { cast: false })
  addSphere(g, .2, M.hayDark, 0, .07, 0, { scale: [2.5, .8, 1.8] })
  return g
}

function addScratches(scene, M, wallName, x, y, seed = 1) {
  const tex = makeCanvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); const r = rng(seed * 71 + 3)
    g.strokeStyle = 'rgba(213,220,221,.72)'; g.lineCap = 'round'
    for (let k = 0; k < 4; k++) {
      const ox = 42 + k * 28, top = 64 + r() * 25
      g.lineWidth = 3.5 + r() * 2.5; g.beginPath(); g.moveTo(ox, top); g.quadraticCurveTo(ox - 16 + r() * 24, 128, ox - 8 + r() * 20, 192 + r() * 18); g.stroke()
    }
    g.lineWidth = 1.3; g.globalAlpha = .55
    for (let k = 0; k < 4; k++) { const a = 70 + k * 27; g.beginPath(); g.arc(a, 198, 8 + r() * 5, Math.PI * .1, Math.PI * .9); g.stroke() }
  }, { clamp: true })
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .55, depthWrite: false, color: '#b8cbd3' })
  const a = wallAnchor(scene, wallName, x, y, -10.2, 0.021)
  const p = addPlane(a.parent, .68, .68, mat, a.local[0], a.local[1], a.local[2]); p.userData.noBatch = true
  return p
}

function addCrackPlane(parent, M, { x, y, z, w = .7, h = .8, rotY = 0, seed = 1, opacity = .62 }) {
  const tex = makeCanvasTexture(256, 256, (g, cw, ch) => {
    g.clearRect(0, 0, cw, ch); const r = rng(seed * 33 + 7)
    g.strokeStyle = `rgba(8,12,18,${opacity})`; g.lineCap = 'round'; g.lineJoin = 'round'
    for (let k = 0; k < 4; k++) {
      g.lineWidth = 5 - k * .6; let px = 40 + r() * (cw - 80), py = 14 + r() * 40; g.beginPath(); g.moveTo(px, py)
      for (let i = 0; i < 6; i++) { px += (r() - .4) * 42; py += 24 + r() * 24; g.lineTo(px, py) }
      g.stroke()
    }
  }, { clamp: true })
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .8, depthWrite: false })
  const p = addPlane(parent, w, h, mat, x, y, z, { rot: [0, rotY, 0] }); p.userData.noBatch = true
  return p
}

function buildCellDoor(T, M, { g, xc, z, baseY, width, fixedBounds, pivotSide, action, label, hingeDir, openStart = 0 }) {
  const H = 1.5, lowY = baseY + .48, topY = baseY + H + .18
  // stone sill
  addBox(g, width - .24, .42, .23, M.stoneCold, xc, baseY + .21, z)
  addBox(g, width - .2, .08, .3, M.stoneDark, xc, baseY + .46, z)
  const startX = pivotSide === 'left' ? xc - width * .25 : xc + width * .25
  const endX = pivotSide === 'left' ? xc + width * .25 : xc - width * .25
  // fixed bars either side of the gate
  for (const [a, b] of fixedBounds) {
    const n = Math.max(1, Math.round((b - a) / .21))
    for (let i = 0; i <= n; i++) {
      const xx = lerp(a, b, i / n)
      addCyl(g, .022, .022, topY - (baseY + .5), M.ironDark, xx, (topY + baseY + .5) / 2, z - .015, { seg: 8 })
      addSphere(g, .035, M.ironDark, xx, topY, z - .015, { cast: false })
    }
  }
  // top and mid iron rails across the whole front
  for (const yy of [baseY + .59, baseY + 1.34, topY]) addBox(g, width - .26, .055, .075, M.ironDark, xc, yy, z)
  // door assembly
  const hingeX = startX, gateW = Math.abs(endX - startX)
  const closedY = pivotSide === 'left' ? 0 : Math.PI
  const dir = pivotSide === 'left' ? -1 : 1
  const pivot = new T.Group(); pivot.name = 'cell_door_' + action; pivot.position.set(hingeX, baseY + .5, z + .02); pivot.rotation.y = closedY + dir * openStart
  g.add(pivot); pivot.userData.dynamic = true
  // local +x runs from hinge across the opening
  const top = H - .02, bottom = 0
  addBox(pivot, gateW, .065, .07, M.ironDark, gateW / 2, top, 0)
  addBox(pivot, gateW, .065, .07, M.ironDark, gateW / 2, bottom + .05, 0)
  addBox(pivot, gateW, .055, .065, M.ironDark, gateW / 2, .4, 0)
  const bars = 4
  for (let i = 0; i < bars; i++) {
    const xx = .09 + (gateW - .18) * i / (bars - 1)
    addCyl(pivot, .024, .024, top - bottom, M.ironDark, xx, (top + bottom) / 2, 0, { seg: 8 })
    addSphere(pivot, .036, M.ironDark, xx, top, 0, { cast: false })
    // a few copper-rust pips at joint levels
    if (i % 2 === 0) addSphere(pivot, .03, M.copper, xx, bottom + .07, .024, { cast: false, scale: [1, .6, .7] })
  }
  addBox(pivot, gateW * .72, .045, .055, M.ironDark, gateW / 2, .82, 0, { rot: [0, 0, .18] })
  // hinge barrels on the jamb
  for (const yy of [.12, .7, 1.3]) addCyl(pivot, .05, .05, .18, M.ironDark, 0, yy, 0, { seg: 10 })
  // heavy lock plate and dangling padlock
  addBox(pivot, .17, .2, .075, M.iron, gateW - .26, .45, .05)
  addTorus(pivot, .065, .02, M.brass, gateW - .26, .51, .09, { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 5, arc: Math.PI })
  addBox(pivot, .105, .13, .07, M.copper, gateW - .26, .4, .09)
  addSphere(pivot, .023, M.ink, gateW - .26, .41, .13, { cast: false, scale: [1, 1.3, .4] })
  // Clicking proxy moves with the hinged leaf.
  const hit = addBox(pivot, gateW, H + .05, .34, M.invisibleHit, gateW / 2, H / 2, 0, { sharp: true, cast: false, receive: false })
  hit.name = 'hit_' + action; hit.userData.interact = action; hit.userData.pick = true; hit.userData.noBatch = true
  return { pivot, closedY, openY: closedY + dir * 1.34, open: openStart, target: openStart, action, label, hit }
}

function addPuddle(parent, M, { x, y, z, rx = .38, rz = .24, rot = 0, color = '#123643', opacity = .56 }) {
  const mat = new T.MeshStandardMaterial({ color, roughness: .12, metalness: .36, transparent: true, opacity, depthWrite: false })
  const m = new T.Mesh(cachedGeometry(`puddle:${rx}:${rz}`, () => { const gg = new THREE.CircleGeometry(1, 26); gg.rotateX(-Math.PI / 2); return gg }), mat)
  m.position.set(x, y, z); m.scale.set(rx, 1, rz); m.rotation.y = rot; m.receiveShadow = false; m.userData.noBatch = true; parent.add(m); return m
}

export function buildPrison(ctx) {
  const { T, M, scene, groups } = ctx
  const g = groups.prison; const r = rng(1967); const baseY = ZONES.prison.y
  const cellDefs = [
    { id: 'cellA', x0: -3.5, x1: -1.18, hinge: 'left', label: '牢门 I · 点击开启或关闭' },
    { id: 'cellB', x0: -1.18, x1: .92, hinge: 'right', label: '牢门 II · 点击开启或关闭' },
    { id: 'cellC', x0: .92, x1: 3.15, hinge: 'left', label: '牢门 III · 点击开启或关闭' },
  ]
  const doors = []
  for (let ci = 0; ci < 3; ci++) {
    const c = cellDefs[ci], xc = (c.x0 + c.x1) / 2, width = c.x1 - c.x0, gateW = .70
    const gx0 = xc - gateW / 2, gx1 = xc + gateW / 2
    const fixedBounds = [[c.x0 + .17, gx0 - .06], [gx1 + .06, c.x1 - .17]]
    // pass a small context object as the first argument
    const door = buildCellDoor(T, M, { g, xc, z: -7.05, baseY, width, fixedBounds, pivotSide: c.hinge, action: c.id, label: c.label, hingeDir: 0, openStart: 0 })
    doors.push(door)
  }
  // Cell contents.
  // Cell A — seated skeleton waiting in the corner, shallow puddle and bowl.
  const skA = createSkeleton(T, M, 'sit'); skA.position.set(-2.42, baseY + .37, -9.72); skA.rotation.y = .15; g.add(skA)
  addHayPile(g, M, { x: -2.65, y: baseY, z: -8.4, count: 24, r: .58, seed: 2 })
  const bowlA = createBowl(T, M); bowlA.position.set(-1.62, baseY, -8.82); g.add(bowlA)
  // Cell B — broken cot, skeleton stretched on the floor beneath it, chains, bowl.
  const cot = createCot(T, M, true); cot.position.set(-.18, baseY, -9.12); cot.rotation.y = .02; g.add(cot)
  const skB = createSkeleton(T, M, 'lie'); skB.position.set(-.08, baseY + .245, -8.26); skB.rotation.y = .14; g.add(skB)
  const bowlB = createBowl(T, M); bowlB.position.set(.48, baseY + .01, -7.75); g.add(bowlB)
  // Cell C — skeleton reaching for the door, hay, bucket, scratched tally marks.
  const skC = createSkeleton(T, M, 'crawl'); skC.position.set(1.95, baseY + .4, -8.75); skC.rotation.y = -.12; g.add(skC)
  addHayPile(g, M, { x: 1.68, y: baseY, z: -9.75, count: 34, r: .64, seed: 8 })
  const bowlC = createBowl(T, M); bowlC.position.set(2.72, baseY, -9.7); g.add(bowlC)
  addBox(g, .3, .34, .3, M.woodOak, 1.36, baseY + .17, -9.78, { rot: [0, .4, .1] })
  addTorus(g, .15, .025, M.ironDark, 1.36, baseY + .35, -9.78, { rot: [0, .4, 0], seg: 16, tubeSeg: 6 })
  addBox(g, .38, .36, .38, M.woodDark, 1.36, baseY + .18, -9.76, { rot: [0, .25, .18] })

  // chains and rings on the back and side walls
  for (let i = 0; i < 3; i++) {
    const xc = [-2.32, -.15, 2.03][i]
    const a = wallAnchor(scene, 'wall_prison_north', xc + i * .08, 1.52 + i * .06, -10.2, .03)
    const hook = createChainSet(T, M, { count: 2 })
    hook.position.set(a.local[0], a.local[1], a.local[2]); a.parent.add(hook)
  }
  // Scratches on the cell backs and the cracks / seepage streaks.
  addScratches(scene, M, 'wall_prison_north', -2.32, 1.16, 1)
  addScratches(scene, M, 'wall_prison_north', -.15, 1.08, 3)
  addScratches(scene, M, 'wall_prison_north', 2.08, 1.2, 6)
  addCrackPlane(g, M, { x: -3.26, y: baseY + 1.4, z: -8.0, w: .8, h: 1.2, rotY: Math.PI / 2, seed: 3 })
  addCrackPlane(g, M, { x: 2.72, y: baseY + 1.2, z: -7.13, w: .65, h: .9, rotY: 0, seed: 5 })
  addCrackPlane(g, M, { x: .6, y: baseY + .012, z: -6.2, w: 1.4, h: .7, rotY: 0, seed: 8, opacity: .45 })
  // wet patches and puddles with tiny wall-drip streaks
  addPuddle(g, M, { x: -2.72, y: baseY + .012, z: -6.2, rx: .56, rz: .3, rot: .4 })
  addPuddle(g, M, { x: .15, y: baseY + .012, z: -6.35, rx: .35, rz: .22, rot: -.2 })
  addPuddle(g, M, { x: 2.28, y: baseY + .012, z: -6.7, rx: .5, rz: .26, rot: .16 })
  addPuddle(g, M, { x: -2.4, y: baseY + .012, z: -8.15, rx: .42, rz: .3, rot: -.3, opacity: .48 })
  for (const [xx, zz, hh] of [[-2.6, -10.08, .6], [.22, -10.08, .72], [2.52, -10.08, .5]]) {
    addBox(g, .11, hh, .022, new T.MeshBasicMaterial({ color: '#163c49', transparent: true, opacity: .45 }), xx, baseY + 2.36 - hh / 2, zz + .03, { cast: false })
  }
  // clusters of moss on floor seams, stones and walls.
  const mossItems = []
  for (let i = 0; i < 28; i++) {
    const side = i % 3
    const x = side === 0 ? -3.15 + r() * .26 : side === 1 ? 2.82 + r() * .22 : -3.2 + r() * 6.2
    const z = side < 2 ? -9.9 + r() * 5.2 : -10.04 + r() * .18
    mossItems.push({ x, y: side === 2 ? baseY + 1.05 + r() * .55 : baseY + .03 + r() * .09, z, ry: r() * TAU, rx: (r() - .5) * .3, s: [.12 + r() * .18, .035 + r() * .03, .1 + r() * .18] })
  }
  for (let i = 0; i < 20; i++) mossItems.push({ x: -3.35 + r() * 6.3, y: baseY + .018, z: [-7.0, -6.9, -6.75, -4.36][i % 4] + (r() - .5) * .15, ry: r() * TAU, s: [.12 + r() * .22, .03, .08 + r() * .12] })
  makeInstanced(g, cachedGeometry('mossBlob', () => new THREE.DodecahedronGeometry(1, 0)), M.moss, mossItems, 'prison_moss', { cast: false })
  // scattered bones & pebbles outside the cells
  for (let i = 0; i < 10; i++) {
    const x = -3.0 + r() * 5.6, z = -6.65 + r() * 1.9
    if (i % 3 === 0) addBone(g, M, [x -.12, baseY + .06, z], [x + .12, baseY + .06, z + .06], .024)
    else addSphere(g, .055 + r() * .055, M.boneDark, x, baseY + .04, z, { scale: [1.3 + r(), .5, .9 + r()], cast: false })
  }
  // Cold, pale shaft of light through the high north wall cracks: three transparent planes.
  const shaftMat = new T.MeshBasicMaterial({ color: new T.Color('#5b94d8').multiplyScalar(.16), transparent: true, opacity: .2, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide })
  for (let i = 0; i < 2; i++) {
    const sg = new T.PlaneGeometry(.42 + i * .2, 2.5); sg.rotateX(-.25); const sm = new T.Mesh(sg, shaftMat); sm.position.set(-1.25 + i * 2.8, baseY + 2.15, -8.55 + i * .4); sm.rotation.z = -.34; sm.rotation.y = -.1; g.add(sm)
  }
  // One frozen blue practical light below the torch-like cold lantern near the entry.
  const coldLight = new T.PointLight('#5d8ed4', 3.2, 7.4, 2); coldLight.position.set(-.45, baseY + 2.35, -5.85); coldLight.userData.lightRole = 'fill'; g.add(coldLight)
  const coldGlow = makeGlowSprite('#6794d8', 1.5, .15); coldGlow.position.copy(coldLight.position); g.add(coldGlow)
  // hanging iron lantern above the entrance
  const lanternG = new T.Group(); lanternG.position.set(-.45, baseY + 2.22, -5.85); g.add(lanternG)
  addCyl(lanternG, .018, .018, .48, M.ironDark, 0, .25, 0, { seg: 8 })
  addCyl(lanternG, .135, .16, .07, M.ironDark, 0, 0, 0, { seg: 8 })
  addSphere(lanternG, .105, M.glassTeal, 0, -.11, 0, { cast: false, scale: [1, 1.15, 1] })
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; addBox(lanternG, .018, .28, .018, M.ironDark, Math.cos(a) * .115, -.1, Math.sin(a) * .115) }
  addCyl(lanternG, .07, .045, .07, M.ironDark, 0, -.26, 0, { seg: 8 })
  const coldFire = createFire({ scale: .24, phase: 3.2, lightColor: '#67a0ff', lightIntensity: 0, sparks: 0, smoke: false, blue: true, kind: 'lantern' })
  coldFire.group.position.set(0, -.19, 0); lanternG.add(coldFire.group)

  // ---- Secret niche: facade, sliding slab, pedestal, key.
  // Chiseled reveal frame.
  addBox(g, .14, 2.1, .24, M.stoneCold, SECRET.openingX0 - .07, baseY + 1.05, SECRET.facadeZ + .07)
  addBox(g, .14, 2.1, .24, M.stoneCold, SECRET.openingX1 + .07, baseY + 1.05, SECRET.facadeZ + .07)
  addBox(g, 1.68, .16, .28, M.stoneDark, (SECRET.openingX0 + SECRET.openingX1) / 2, baseY + 2.1, SECRET.facadeZ + .07)
  // Facade dust & moss gathers at the base.
  for (let i = 0; i < 6; i++) addSphere(g, .07, M.moss, SECRET.facadeX0 + .25 + r() * 2.1, baseY + .03, SECRET.facadeZ + .19, { scale: [1.7, .35, .8], cast: false })
  const slab = new T.Group(); slab.name = 'secret_sliding_wall'; slab.position.set(SECRET.slabCenterX, baseY, SECRET.slabZ); g.add(slab)
  for (let row = 0; row < 5; row++) {
    const cols = 3, bh = SECRET.slabH / 5
    for (let col = 0; col < cols; col++) {
      const bw = SECRET.slabW / cols * (.94 + r() * .08)
      const tile = addBox(slab, bw - .03, bh - .028, SECRET.slabD, M.stoneCold, -SECRET.slabW / 2 + (col + .5) * SECRET.slabW / cols + (r() - .5) * .025, (row + .5) * bh, 0, { sharp: false })
      tile.rotation.z = (r() - .5) * .018
    }
  }
  // A decorative iron ring set into the facade near the secret slab (looks like an ordinary tie-off).
  addTorus(slab, .095, .028, M.ironDark, .46, .9, SECRET.slabD / 2 + .025, { rot: [0, 0, 0], seg: 16, tubeSeg: 7 })
  const slabHit = addBox(slab, SECRET.slabW, SECRET.slabH, .34, M.invisibleHit, 0, SECRET.slabH / 2, 0, { sharp: true, cast: false, receive: false })
  slabHit.userData.interact = 'secretWall'; slabHit.userData.pick = true; slabHit.userData.noBatch = true
  // Niche pedestal.
  const pedestal = new T.Group(); pedestal.position.set(SECRET.pedestal[0], baseY, SECRET.pedestal[2]); g.add(pedestal)
  addBox(pedestal, .62, .16, .62, M.stoneDark, 0, .08, 0)
  addBox(pedestal, .48, .14, .48, M.stoneCold, 0, .22, 0)
  addCyl(pedestal, .18, .23, .6, M.stoneCold, 0, .59, 0, { seg: 8 })
  addBox(pedestal, .58, .12, .58, M.stoneGold, 0, .94, 0)
  addTorus(pedestal, .2, .035, M.brass, 0, .79, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, tubeSeg: 6 })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addSphere(pedestal, .045, M.brass, sx * .22, 1.0, sz * .22, { cast: false })
  addPlane(pedestal, .46, .62, new T.MeshStandardMaterial({ map: makeParchmentTexture(5, { title: true, seed: 12, magic: true }), roughness: .9 }), .245, .6, 0, { rot: [0, Math.PI / 2, 0] })
  // Key rig: hidden initially, revealed when the slab slides.
  const keyGroup = groups.golden_key; keyGroup.position.set(SECRET.pedestal[0], baseY + 1.32, SECRET.pedestal[2]); keyGroup.visible = false
  keyGroup.scale.setScalar(.001); keyGroup.userData.dynamic = true; keyGroup.userData.interactiveRoot = true
  const keySpin = new T.Group(); keyGroup.add(keySpin)
  addTorus(keySpin, .13, .042, M.gold, 0, .2, 0, { rot: [0, 0, 0], seg: 24, tubeSeg: 8 })
  addTorus(keySpin, .075, .026, M.gold, 0, .2, 0, { seg: 22, tubeSeg: 7 })
  addSphere(keySpin, .038, M.glassViolet, 0, .2, .0, { cast: false, hi: true })
  addCyl(keySpin, .042, .042, .4, M.gold, 0, -.1, 0, { seg: 12 })
  addTorus(keySpin, .06, .022, M.brass, 0, .055, 0, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 6 })
  addBox(keySpin, .16, .06, .06, M.gold, .075, -.22, 0)
  addBox(keySpin, .065, .12, .06, M.gold, .135, -.17, 0)
  addBox(keySpin, .12, .055, .06, M.gold, .06, -.31, 0)
  addBox(keySpin, .05, .1, .06, M.gold, .11, -.37, 0)
  for (let i = 0; i < 4; i++) addSphere(keySpin, .025, M.brass, Math.cos(i * 1.57 + .4) * .13, .2 + Math.sin(i * 1.57 + .4) * .13, .045, { cast: false })
  const keyHit = addBox(keyGroup, .62, .78, .56, M.invisibleHit, 0, -.02, 0, { sharp: true, cast: false, receive: false })
  keyHit.userData.interact = 'goldenKey'; keyHit.userData.pick = true; keyHit.userData.noBatch = true; keyHit.userData.enabled = false
  const keyGlow = makeGlowSprite('#ffd884', 1.55, .56); keyGlow.position.set(0, -.02, -.05); keyGroup.add(keyGlow)
  const keyLight = new T.PointLight('#ffcf75', 0, 5.4, 2); keyLight.position.set(0, .18, .3); keyLight.userData.lightRole = 'fixture'; keyGroup.add(keyLight)
  // inner niche green/gold rune on back wall
  const runeMat = new T.MeshBasicMaterial({ map: makeRuneTexture(18, 2), color: new T.Color('#ffd681').multiplyScalar(.7), transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })
  const nicheRune = addPlane(g, .34, .44, runeMat, SECRET.pedestal[0], baseY + 1.5, -4.055); nicheRune.userData.noBatch = true

  // Hallway set dressing: small stools, iron ring, scattered straw, wall hooks near the entrance.
  addHayPile(g, M, { x: -2.72, y: baseY, z: -5.6, count: 14, r: .4, seed: 4 })
  addHayPile(g, M, { x: 1.45, y: baseY, z: -5.35, count: 12, r: .38, seed: 6 })
  addPuddle(g, M, { x: -1.75, y: baseY + .012, z: -5.15, rx: .48, rz: .24, rot: .3, opacity: .42 })
  const hookA = wallAnchor(scene, 'wall_prison_north', 1.2, 1.8, -10.2, .04); const extraHook = createChainSet(T, M, { count: 1 }); extraHook.position.set(hookA.local[0], hookA.local[1], hookA.local[2]); hookA.parent.add(extraHook)

  function createBowl(T, M, { r = .16, mat = M.stoneCold } = {}) {
    const b = new T.Group()
    addCyl(b, r * .85, r * .62, .12, mat, 0, .06, 0, { seg: 14 })
    addTorus(b, r * .83, .03, mat, 0, .12, 0, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 6 })
    addCyl(b, r * .71, r * .71, .025, M.ink, 0, .12, 0, { seg: 14, cast: false })
    return b
  }
  function createChainSet(T, M, { count = 2 } = {}) {
    const cg = new T.Group()
    for (let k = 0; k < count; k++) {
      const x = (k - (count - 1) / 2) * .44
      addBox(cg, .27, .13, .04, M.iron, x, 0, 0)
      addTorus(cg, .075, .025, M.ironDark, x, .015, .055, { seg: 14, tubeSeg: 6 })
      for (let i = 0; i < 5; i++) addTorus(cg, .05, .017, M.iron, x, -.09 - i * .09, .065, { rot: [0, (i % 2) * Math.PI / 2, 0], seg: 12, tubeSeg: 5 })
      addTorus(cg, .105, .026, M.ironDark, x, -.54, .065, { rot: [0, .12, 0], seg: 18, tubeSeg: 6 })
    }
    return cg
  }

  return {
    zone: 'prison', group: g, doors, slab, slabHit, key: {
      group: keyGroup, spin: keySpin, hit: keyHit, glow: keyGlow, light: keyLight, runeMat, baseSpin: 0,
    }, coldLight, coldFire, fires: [coldFire], skeletons: [skA, skB, skC],
  }
}

// ======================================================================================== LIBRARY
const SHELF_ROWS = [.13, .65, 1.16, 1.67, 2.18]
const BOOK_COLORS = ['#6a2d31', '#3f4e78', '#315045', '#8a6638', '#3c5f66', '#695084', '#7e6a4e', '#4c3a35', '#8b4a35', '#324259', '#6e3556', '#83806e']

function addBookStack(T, M, parent, { x, y, z, count = 4, seed = 1, rotY = 0, width = .44 }) {
  const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = rotY; parent.add(g)
  const r = rng(seed * 73 + 12); let cy = 0
  for (let i = 0; i < count; i++) {
    const h = .07 + r() * .035, w = width * (.76 + r() * .28), d = .3 + r() * .09
    const col = BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)]
    const mat = new T.MeshStandardMaterial({ color: col, roughness: .8 })
    addBox(g, w, h, d, mat, (r() - .5) * .06, cy + h / 2, (r() - .5) * .04, { rot: [0, (r() - .5) * .25, 0] })
    addBox(g, w * .87, h * .62, d * .97, M.paper, 0, cy + h / 2, .015 + .0, { cast: false })
    addBox(g, .07, h + .012, d + .015, M.goldDark, w * .34, cy + h / 2, 0, { cast: false })
    cy += h + .005
  }
  return { group: g, height: cy }
}

function addMiniBannerText(g, M, x, y, z, rotY, text, w = .3, h = .1) {
  const tex = makeCanvasTexture(256, 72, (c, cw, ch) => {
    c.fillStyle = '#d7bd86'; c.fillRect(0, 0, cw, ch); c.strokeStyle = '#5e3d21'; c.lineWidth = 5; c.strokeRect(4, 4, cw - 8, ch - 8)
    c.fillStyle = '#3b2717'; c.textAlign = 'center'; c.font = 'italic 32px Georgia'; c.fillText(text, cw / 2, 48)
  }, { clamp: true })
  return addPlane(g, w, h, new T.MeshStandardMaterial({ map: tex, roughness: .86 }), x, y, z, { rot: [0, rotY, 0] })
}

function createChair(T, M) {
  const g = new T.Group()
  addBox(g, .48, .065, .47, M.woodOak, 0, .47, 0)
  addBox(g, .44, .055, .43, M.clothPurple, 0, .52, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, .055, .46, .055, M.woodDark, sx * .19, .23, sz * .18)
  for (const sx of [-1, 1]) addBox(g, .06, .72, .06, M.woodDark, sx * .21, .82, -.21)
  addBox(g, .47, .13, .065, M.woodWalnut, 0, 1.13, -.21)
  addBox(g, .42, .065, .055, M.woodWalnut, 0, .93, -.21)
  for (const sx of [-1, 0, 1]) addBox(g, .048, .56, .045, M.woodOak, sx * .14, .78, -.21, { rot: [0, 0, -sx * .035] })
  addSphere(g, .06, M.brass, 0, 1.2, -.21, { scale: [1, .7, 1] })
  return g
}

function buildShelfUnit(ctx, { x, z, rotY, width = 1.32, height = 2.48, unitIndex = 0, reserve = null, label = '' }) {
  const { T, M, scene } = ctx
  const g = new T.Group(); g.name = 'bookshelf_' + unitIndex; g.position.set(x, ZONES.library.y, z); g.rotation.y = rotY; ctx.libGroup.add(g)
  const r = rng(unitIndex * 311 + 29)
  // back panel, cornice, base, sides
  addBox(g, width, height, .055, M.woodDark, 0, height / 2, -.19)
  addBox(g, width + .12, .12, .48, M.woodDark, 0, height + .01, 0)
  addBox(g, width + .22, .075, .56, M.woodWalnut, 0, height + .09, 0)
  addBox(g, width + .04, .14, .48, M.woodWalnut, 0, .07, 0)
  for (const sx of [-1, 1]) {
    addBox(g, .095, height, .45, M.woodWalnut, sx * (width / 2 - .025), height / 2, .005)
    addBox(g, width * .18, .11, .1, M.woodDark, sx * (width / 2 - .05), height + .155, .04)
    addSphere(g, .07, M.brass, sx * (width / 2 - .05), height + .22, .04, { scale: [1, .85, 1] })
    // narrow fluted side decoration
    for (let k = 0; k < 3; k++) addBox(g, .028, height - .2, .035, M.woodOak, sx * (width / 2 + .036), height / 2, .14)
  }
  // five book rows
  for (let row = 0; row < 5; row++) {
    const boardY = SHELF_ROWS[row]
    addBox(g, width - .05, .055, .43, M.woodOak, 0, boardY, .015)
    addBox(g, width - .07, .09, .05, M.woodDark, 0, boardY - .028, .225)
    // small brass corner labels
    addBox(g, .11, .055, .015, M.brass, -width / 2 + .1, boardY + .025, .252, { cast: false })
  }
  addBox(g, width - .05, .06, .43, M.woodOak, 0, height - .08, .015)
  // top carved sun-disc medallion
  addTorus(g, .16, .032, M.brass, 0, height + .13, .13, { seg: 24, tubeSeg: 6 })
  addSphere(g, .09, M.glassViolet, 0, height + .13, .15, { cast: false, scale: [1, 1, .35] })
  for (let k = 0; k < 8; k++) { const a = k * TAU / 8; addSphere(g, .026, M.gold, Math.cos(a) * .22, height + .13 + Math.sin(a) * .22, .15, { cast: false }) }
  // --- instanced books for this unit
  const pages = [], covers = [], details = []
  for (let row = 0; row < 4; row++) {
    const base = SHELF_ROWS[row] + .035, maxH = SHELF_ROWS[row + 1] - SHELF_ROWS[row] - .074
    let lx = -width / 2 + .115
    const endX = width / 2 - .11
    while (lx < endX - .045) {
      if (r() < .075) { lx += .045 + r() * .055; continue }
      const th = .052 + r() * .05
      const inReserve = reserve && reserve.unit === unitIndex && reserve.row === row && lx + th > reserve.x0 && lx < reserve.x1
      if (inReserve) { lx += .055; continue }
      const h = Math.min(maxH, .255 + r() * .175)
      if (lx + th > endX) break
      const cx = lx + th / 2, depth = .275 + r() * .06, cz = .005 + (r() - .5) * .03
      const col = new THREE.Color(BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)])
      col.multiplyScalar(.82 + r() * .34)
      const lean = (r() < .11 && lx + th + .1 < endX) ? (r() < .5 ? .1 : -.06) : 0
      const cy = base + h / 2, tilt = lean ? Math.sign(lean) * th * .3 : 0
      pages.push({ x: cx, y: cy, z: cz, rz: lean, s: [th * .72, h - .04, depth * .94], c: new THREE.Color('#e5d2ab').multiplyScalar(.82 + r() * .18) })
      for (const s of [-1, 1]) covers.push({ x: cx + s * th * .42, y: cy, z: cz, rz: lean, s: [th * .15, h, depth], c: col })
      details.push({ x: cx, y: cy, z: cz + depth / 2 + .012, rz: lean, s: [th * .9, h * .97, .022], c: col.clone().multiplyScalar(.86) })
      if (r() < .72) for (const fy of [-.27, .25]) details.push({ x: cx, y: cy + fy * h, z: cz + depth / 2 + .025, rz: lean, s: [th * .92, .024, .017], c: new THREE.Color(r() < .5 ? '#c69d58' : '#ddcfae') })
      lx += th + .006
    }
  }
  makeInstanced(g, SHARP_BOX, M.paper, pages, 'book_pages', { cast: false })
  makeInstanced(g, SHARP_BOX, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .82 }), covers, 'book_covers')
  makeInstanced(g, SHARP_BOX, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .66 }), details, 'book_spines', { cast: false })

  // --- unique dressing on shelf ends (not on the reserved secret slot)
  const deco = new T.Group(); deco.name = 'shelf_dressing'; g.add(deco)
  // row 0 left: rolled scrolls leaning in the corner
  for (let k = 0; k < 3; k++) { const sc = createScroll(T, M, { length: .34 + k * .035, radius: .045, ribbon: k === 1 ? M.clothBlue : M.clothRed }); sc.position.set(-width / 2 + .19 + k * .02, SHELF_ROWS[0] + .085 + k * .055, .15 - k * .032); sc.rotation.set(.2, .08 * k, Math.PI / 2); deco.add(sc) }
  // row 1 right: small potion + inverted book
  const pot = createPotion(T, M, { variant: (unitIndex + 1) % 5, scale: .86 }); pot.position.set(width / 2 - .2, SHELF_ROWS[1] + .04, .115); deco.add(pot)
  addBox(deco, .2, .055, .27, M.leather, width / 2 - .3, SHELF_ROWS[1] + .07, .07, { rot: [0, 0, -.07] })
  // row 3 middle: candle or tiny skull alternating between units
  if (unitIndex % 2 === 0) {
    const c = createCandle(T, M, { height: .19, radius: .045, withFire: false }); c.group.position.set(width / 2 - .22, SHELF_ROWS[3] + .04, .12); deco.add(c.group)
  } else {
    const sk = addSkull(deco, M, width / 2 - .2, SHELF_ROWS[3] + .16, .12, .48, [0, -.4, .06])
  }
  // row 4: a little brass globe / astrolabe
  const glo = new T.Group(); glo.position.set(-width / 2 + .22, SHELF_ROWS[4] + .055, .12); deco.add(glo)
  addCyl(glo, .07, .09, .03, M.brass, 0, .015, 0, { seg: 12 }); addSphere(glo, .095, M.iron, 0, .13, 0, { hi: true }); addTorus(glo, .12, .016, M.gold, 0, .13, 0, { rot: [.4, .2, 0], seg: 18, tubeSeg: 5 }); addTorus(glo, .12, .014, M.brass, 0, .13, 0, { rot: [0, .5, 1.2], seg: 18, tubeSeg: 5 }); addCyl(glo, .016, .02, .19, M.brass, 0, .1, 0, { seg: 6, rot: [0, 0, 1.1] })
  if (label) addMiniBannerText(g, M, 0, .33, .258, 0, label, .34, .085)
  return g
}

export function buildLibrary(ctx) {
  const { T, M, scene, groups } = ctx
  const g = groups.library; ctx.libGroup = g
  const baseY = ZONES.library.y, r = rng(8128)

  // --- shelves along the west wall and two units flanking the north arch.
  const westUnits = [2.32, 3.72, 5.12, 6.52, 7.92]
  westUnits.forEach((zc, i) => buildShelfUnit(ctx, {
    x: -3.025, z: zc, rotY: Math.PI / 2, width: 1.33, height: 2.47, unitIndex: i,
    reserve: i === 0 ? { unit: 0, row: 2, x0: -.155, x1: .04 } : null,
    label: ['HISTORIA', 'ARCANA', 'BESTIARIUM', 'ALCHEMIA', 'LIBER RUBER'][i],
  }))
  buildShelfUnit(ctx, { x: -2.23, z: 1.59, rotY: 0, width: 1.36, height: 2.37, unitIndex: 5, label: 'ASTRONOMIA' })
  buildShelfUnit(ctx, { x: 2.12, z: 1.59, rotY: 0, width: 1.29, height: 2.37, unitIndex: 6, label: 'HERBARIUM' })

  // --- reading table, rug, magic circle, chairs.
  const T_X = -.07, T_Z = 5.46, T_ROT = .025, T_TOP = 1.0
  const rug = addPlane(g, 3.95, 2.72, new T.MeshStandardMaterial({ map: makeRugTexture(), roughness: .95 }), T_X, baseY + .014, T_Z, { rot: [-Math.PI / 2, 0, .025] })
  rug.receiveShadow = true; rug.name = 'reading_rug'
  for (let i = 0; i < 16; i++) for (const s of [-1, 1]) addCyl(g, .013, .016, .14, M.clothCream, T_X + s * 1.99 + (r() - .5) * .03, baseY + .03, T_Z - 1.25 + i * .165, { rot: [Math.PI / 2, 0, 0], seg: 5, cast: false })
  const circleTex = makeMagicCircleTexture({ seed: 4, violet: true })
  const circleMat = new T.MeshBasicMaterial({ map: circleTex, transparent: true, opacity: .24, depthWrite: false, blending: T.AdditiveBlending, color: new T.Color('#b59fff').multiplyScalar(.92), toneMapped: false, side: T.DoubleSide })
  const magicCircle = addPlane(g, 4.65, 4.65, circleMat, T_X, baseY + .028, T_Z, { rot: [-Math.PI / 2, 0, .2] }); magicCircle.name = 'library_magic_circle'; magicCircle.userData.noBatch = true
  const table = new T.Group(); table.name = 'reading_table'; table.position.set(T_X, baseY, T_Z); table.rotation.y = T_ROT; g.add(table)
  // thick plank top, carved apron/legs and lower shelf
  for (let i = 0; i < 5; i++) addBox(table, 2.62 / 5 - .012, .085, 1.36, i % 2 ? M.woodOak : M.woodWalnut, -1.31 + (i + .5) * 2.62 / 5, T_TOP, 0)
  addBox(table, 2.7, .06, 1.44, M.woodDark, 0, T_TOP - .07, 0)
  addBox(table, 2.46, .12, .12, M.woodDark, 0, T_TOP - .14, .58)
  addBox(table, 2.46, .12, .12, M.woodDark, 0, T_TOP - .14, -.58)
  for (const sx of [-1, 1]) {
    addBox(table, .18, .91, .16, M.woodDark, sx * 1.08, .47, .55)
    addBox(table, .18, .91, .16, M.woodDark, sx * 1.08, .47, -.55)
    addBox(table, .21, .13, .21, M.brass, sx * 1.08, .07, .55)
    addBox(table, .21, .13, .21, M.brass, sx * 1.08, .07, -.55)
    addBox(table, .085, .085, 1.05, M.woodDark, sx * 1.08, .26, 0)
    addBox(table, .07, .35, .07, M.woodWalnut, sx * 1.08, .74, .54, { rot: [0, 0, sx * .2] })
  }
  addBox(table, 2.2, .07, 1.0, M.woodWalnut, 0, .26, 0)
  addBox(table, 1.95, .075, .09, M.woodDark, 0, .33, .43)
  // wide velvet table runner
  addBox(table, .74, .018, 1.43, M.clothPurple, 0, T_TOP + .051, 0, { cast: false })
  for (const sx of [-1, 1]) addBox(table, .035, .021, 1.43, M.brass, sx * .335, T_TOP + .054, 0, { cast: false })
  // drawers with brass pulls (front, toward the viewer)
  for (const dx of [-.64, .64]) {
    addBox(table, .48, .18, .035, M.woodOak, dx, .78, .72)
    addTorus(table, .055, .018, M.brass, dx, .78, .753, { rot: [0, 0, 0], seg: 14, tubeSeg: 6, arc: Math.PI })
    addSphere(table, .028, M.brass, dx - .052, .78, .753, { cast: false }); addSphere(table, .028, M.brass, dx + .052, .78, .753, { cast: false })
  }
  // stacks of books, scrolls, potions and instruments on the tabletop
  addBookStack(T, M, table, { x: -.98, y: T_TOP + .06, z: .35, count: 4, seed: 8, rotY: .14, width: .43 })
  addBookStack(T, M, table, { x: 1.0, y: T_TOP + .06, z: .42, count: 2, seed: 15, rotY: -.2, width: .36 })
  const scroll1 = createScroll(T, M, { length: .38, radius: .043, ribbon: M.clothViolet || M.clothPurple }); scroll1.position.set(.94, T_TOP + .075, .18); scroll1.rotation.y = .45; table.add(scroll1)
  const scroll2 = createScroll(T, M, { length: .32, radius: .036, ribbon: M.clothRed }); scroll2.position.set(-.97, T_TOP + .075, .0); scroll2.rotation.y = 1.0; table.add(scroll2)
  // left ensemble: three glowing potions on a little brass tray
  addCyl(table, .25, .25, .03, M.brass, -.92, T_TOP + .072, -.38, { seg: 18 })
  for (let i = 0; i < 3; i++) { const pt = createPotion(T, M, { variant: i + 2, scale: 1.16 }); pt.position.set(-1.05 + i * .13, T_TOP + .09, -.42 + (i % 2) * .07); table.add(pt) }
  // hourglass on the right rear corner
  const hour = createHourglass(T, M); hour.position.set(.98, T_TOP + .06, -.43); hour.rotation.y = -.16; table.add(hour)
  // inkpot, quill, magnifier, wax seal
  addCyl(table, .062, .075, .09, M.ink, .68, T_TOP + .105, .27, { seg: 14 })
  addTorus(table, .067, .015, M.gold, .68, T_TOP + .15, .27, { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 6 })
  addBeam(table, [.69, T_TOP + .15, .27], [.48, T_TOP + .62, .15], .011, M.paper)
  for (let i = 0; i < 4; i++) addPlane(table, .085, .3, M.clothCream, .55 - i * .03, T_TOP + .5 + i * .045, .19 - i * .03, { rot: [.4, -.35, .52 + i * .16] })
  // magnifying glass
  const mag = new T.Group(); mag.position.set(.86, T_TOP + .105, .06); mag.rotation.y = .35; table.add(mag)
  addTorus(mag, .125, .024, M.brass, 0, 0, 0, { seg: 24, tubeSeg: 6 })
  addCyl(mag, .107, .107, .02, M.glassTeal, 0, 0, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, cast: false })
  addCyl(mag, .032, .038, .3, M.woodDark, 0, -.26, 0, { rot: [0, 0, 0], seg: 10 })
  mag.rotation.x = -Math.PI / 2
  // warm candles on a brass dish, left front
  const candles = addCandleCluster(T, M, { x: -.93, y: T_TOP + .06, z: -.05, candles: 2, spread: .09, seed: 17, phase: 1.1, withFire: true }); table.add(candles.group)
  const candleLight = null
  // ornate reading chair behind the table plus two small stools in front.
  const chair = createChair(T, M); chair.position.set(T_X + .02, baseY, T_Z - .95); chair.rotation.y = .04; g.add(chair)
  const stoolA = createStool(T, M, { height: .47 }); stoolA.position.set(T_X - .83, baseY, T_Z + .98); stoolA.rotation.y = .25; g.add(stoolA)
  const stoolB = createStool(T, M, { height: .44 }); stoolB.position.set(T_X + .82, baseY, T_Z + .94); stoolB.rotation.y = -.18; g.add(stoolB)

  // --- floating arcane tome (the plan's arcane_tome root).
  const tome = groups.arcane_tome; const tw = .92, td = 1.04
  const txw = T_X + Math.sin(T_ROT) * .04, tzw = T_Z + Math.cos(T_ROT) * .04
  const tomeBaseY = baseY + T_TOP + .165
  tome.position.set(txw, tomeBaseY, tzw); tome.rotation.y = T_ROT; tome.userData.dynamic = true
  const bigBook = createOpenBook(T, M, { w: tw, h: .12, d: td, runes: true, seed: 9, tint: '#cfbea0' })
  bigBook.scale.setScalar(1.18); tome.add(bigBook)
  // lifting page rigs on top of the open book
  const pageTex = makeParchmentTexture(7, { title: false, seed: 14, magic: true })
  const pageMat = new T.MeshStandardMaterial({ map: pageTex, roughness: .93, side: T.DoubleSide })
  const flipPages = []
  for (let k = 0; k < 2; k++) {
    const pg = new T.Group(); pg.position.set(0, .235, 0); pg.userData.dynamic = true; tome.add(pg)
    const leaf = addBox(pg, tw * .54, .014, td * .9, pageMat, tw * .27, 0, 0, { cast: false })
    pg.rotation.z = k === 0 ? 0 : Math.PI
    flipPages.push({ pivot: pg, offset: k * .5 })
  }
  const tomeGlow = makeGlowSprite('#a37dff', 2.5, .34); tomeGlow.position.set(0, .08, 0); tome.add(tomeGlow)
  // tiny orbiting rune dust around the tome
  const orbit = new T.Group(); orbit.position.set(0, .28, 0); orbit.userData.dynamic = true; tome.add(orbit)
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; const d = addSphere(orbit, .018 + (i % 3) * .007, i % 2 ? M.magic : M.runeBlue, Math.cos(a) * .56, Math.sin(i * 1.7) * .08, Math.sin(a) * .48, { cast: false }); }
  // visible levitation ring under the book
  const levRing = addTorus(tome, .52, .018, M.runeViolet, 0, -.085, 0, { rot: [Math.PI / 2, 0, 0], seg: 36, tubeSeg: 6, cast: false }); levRing.userData.noBatch = true
  const levRing2 = addTorus(tome, .36, .012, M.runeBlue, 0, -.06, 0, { rot: [Math.PI / 2, 0, 0], seg: 30, tubeSeg: 5, cast: false }); levRing2.userData.noBatch = true

  // --- floating crystals above the reading table + violet practical light.
  const crystalRigs = []
  const crystalSpots = [{ x: T_X - .46, y: baseY + 2.15, z: T_Z - .22, s: .26, ph: .3 }, { x: T_X + .52, y: baseY + 2.36, z: T_Z + .28, s: .2, ph: 1.7 }, { x: T_X + .04, y: baseY + 2.63, z: T_Z - .48, s: .16, ph: 3.2 }, { x: T_X - .54, y: baseY + 2.55, z: T_Z + .42, s: .13, ph: 4.5 }]
  crystalSpots.forEach((c, i) => {
    const cg = new T.Group(); cg.position.set(c.x, c.y, c.z); g.add(cg); cg.userData.dynamic = true
    const cm = new T.MeshStandardMaterial({ color: '#8c7aff', emissive: '#7250ff', emissiveIntensity: 1.25, roughness: .2, metalness: .18, transparent: true, opacity: .95 })
    const core = new T.Mesh(new T.OctahedronGeometry(c.s, 0), cm); core.scale.set(.82, 1.45, .82); core.userData.noBatch = true; core.castShadow = false; cg.add(core)
    const innerMat = new T.MeshBasicMaterial({ color: new T.Color(i % 2 ? '#c3afff' : '#9be8ff').multiplyScalar(1.45), toneMapped: false, transparent: true, opacity: .82 }); const inner = new T.Mesh(new T.OctahedronGeometry(c.s * .36, 0), innerMat); inner.scale.set(.8, 1.5, .8); cg.add(inner)
    const halo = makeGlowSprite(i % 2 ? '#a58aff' : '#6bbaff', c.s * 3.6, .19); cg.add(halo)
    const ringA = addTorus(cg, c.s * 1.75, .018, M.runeViolet, 0, 0, 0, { rot: [Math.PI / 2 + .35, 0, .4], seg: 28, tubeSeg: 5, cast: false }); ringA.userData.noBatch = true
    const ringB = addTorus(cg, c.s * 1.45, .012, M.runeBlue, 0, 0, 0, { rot: [.3, 0, Math.PI / 2 - .3], seg: 24, tubeSeg: 5, cast: false }); ringB.userData.noBatch = true
    crystalRigs.push({ group: cg, core, cm, halo, ringA, ringB, baseY: c.y, baseX: c.x, baseZ: c.z, ph: c.ph, s: c.s, update(t) {
      cg.position.y = c.y + Math.sin(t * .9 + c.ph) * .08
      cg.position.x = c.x + Math.sin(t * .31 + c.ph) * .05
      cg.rotation.y = t * (.38 + i * .05) + c.ph
      core.rotation.z = Math.sin(t * .6 + c.ph) * .12
      cm.emissiveIntensity = 1.05 + .42 * (0.5 + 0.5 * Math.sin(t * 1.45 + c.ph))
      halo.material.opacity = .15 + .075 * (0.5 + 0.5 * Math.sin(t * 1.45 + c.ph))
      ringA.rotation.z = t * (.5 + i * .1); ringB.rotation.z = -t * .42
    } })
  })
  const libLight = new T.PointLight('#9676ff', 1.7, 6.2, 2); libLight.position.set(T_X - .25, baseY + 2.35, T_Z - .05); libLight.userData.lightRole = 'fixture'; g.add(libLight)
  const libGlow = makeGlowSprite('#9777ff', 2.2, .10); libGlow.position.copy(libLight.position); g.add(libGlow)

  // --- alchemy side table at the east side, near the bridge doorway.
  const alch = new T.Group(); alch.name = 'alchemy_table'; alch.position.set(1.98, baseY, 3.36); g.add(alch)
  addCyl(alch, .5, .54, .08, M.woodWalnut, 0, .92, 0, { seg: 22 })
  addCyl(alch, .46, .46, .06, M.woodOak, 0, .87, 0, { seg: 22 })
  addCyl(alch, .13, .18, .84, M.woodDark, 0, .43, 0, { seg: 12 })
  addTorus(alch, .16, .04, M.brass, 0, .79, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, tubeSeg: 7 })
  addCyl(alch, .36, .46, .09, M.woodDark, 0, .045, 0, { seg: 18 })
  const alchPotions = []
  for (let i = 0; i < 3; i++) { const pt = createPotion(T, M, { variant: i, scale: 1.22 }); pt.position.set(-.27 + i * .18, .96, -.16 + (i % 2) * .1); alch.add(pt); alchPotions.push(pt) }
  // alembic: glass flask over a tiny burner, with the curved swan-neck tube
  addCyl(alch, .11, .14, .08, M.brass, .04, .99, .18, { seg: 16 })
  addSphere(alch, .145, M.glassTeal, .04, 1.16, .18, { scale: [1.05, 1.12, 1.05], hi: true })
  addCyl(alch, .055, .08, .19, M.glassTeal, .04, 1.36, .18, { seg: 12 })
  addTorus(alch, .17, .034, M.glassTeal, .18, 1.46, .18, { seg: 20, tubeSeg: 7, arc: Math.PI * .85, rot: [0, 0, -.18] })
  addCyl(alch, .03, .03, .24, M.glassTeal, .31, 1.39, .18, { seg: 8 })
  const burner = createFire({ scale: .28, phase: 5.1, lightIntensity: 0, sparks: 0, smoke: false, kind: 'burner' }); burner.group.position.set(.04, 1.02, .18); alch.add(burner.group)
  // mortar and pestle
  addCyl(alch, .12, .085, .14, M.stoneLight, -.26, 1.06, .21, { seg: 16 })
  addCyl(alch, .09, .09, .065, M.stoneDark, -.26, 1.13, .21, { seg: 16 })
  addCyl(alch, .024, .036, .26, M.stoneLight, -.21, 1.25, .18, { rot: [0, 0, -.6], seg: 8 })
  addCyl(alch, .015, .015, .5, M.woodDark, .37, 1.16, -.16, { rot: [0, 0, .35], seg: 6 })
  const alchGlow = makeGlowSprite('#61d7d1', 1.35, .25); alchGlow.position.set(-.12, 1.27, .04); alch.add(alchGlow)
  // tiny recipe note pinned to the table rim
  const note = addPlane(alch, .26, .3, new T.MeshStandardMaterial({ map: makeParchmentTexture(6, { title: false, seed: 22, magic: false }), side: T.DoubleSide, roughness: .93 }), -.15, .8, .43, { rot: [-.35, 0, .12] }); note.material.side = T.DoubleSide

  // --- ladder against the west shelves, plus floor-level scroll and book piles.
  const ladder = new T.Group(); ladder.name = 'rolling_ladder'; ladder.position.set(-2.44, baseY, 6.57); ladder.rotation.z = .105; g.add(ladder)
  for (const sx of [-1, 1]) addBox(ladder, .065, 2.65, .075, M.woodOak, sx * .25, 1.325, 0)
  for (let i = 0; i < 8; i++) addCyl(ladder, .032, .032, .56, M.woodDark, 0, .28 + i * .31, .0, { rot: [0, 0, Math.PI / 2], seg: 8 })
  for (const sx of [-1, 1]) addSphere(ladder, .065, M.brass, sx * .25, 2.67, 0)
  addBookStack(T, M, g, { x: 2.18, y: baseY, z: 8.18, count: 5, seed: 3, rotY: .4, width: .48 })
  addBookStack(T, M, g, { x: 2.42, y: baseY, z: 7.76, count: 3, seed: 12, rotY: -0.22, width: .38 })
  addBookStack(T, M, g, { x: -2.35, y: baseY, z: 8.98, count: 4, seed: 6, rotY: 1.1, width: .42 })
  addBookStack(T, M, g, { x: -1.88, y: baseY, z: 2.55, count: 3, seed: 9, rotY: -.4, width: .39 })
  addBookStack(T, M, g, { x: 1.05, y: baseY, z: 2.3, count: 2, seed: 18, rotY: .2, width: .36 })
  // scroll basket beside the table and a rolled map leaning at the shelf end
  const basket = new T.Group(); basket.position.set(-1.98, baseY, 5.62); g.add(basket)
  addCyl(basket, .25, .21, .36, M.woodOak, 0, .18, 0, { seg: 16, open: true })
  for (let i = 0; i < 4; i++) addTorus(basket, .247, .018, M.rope, 0, .06 + i * .085, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, tubeSeg: 5 })
  addCyl(basket, .21, .21, .025, M.woodDark, 0, .02, 0, { seg: 16 })
  for (let i = 0; i < 3; i++) { const scr = createScroll(T, M, { length: .48, radius: .05, ribbon: [M.clothRed, M.clothPurple, M.clothOchre][i] }); scr.position.set(-.08 + i * .075, .31 + i * .035, -.03 + i * .035); scr.rotation.set(.5, .3 * i, .9 + i * .2); basket.add(scr) }
  // small ceiling-hung candle cluster (floating candles are a classic library charm)
  const floatingFires = []
  const floatSpots = [[-1.25, 2.78, 4.3, 0], [1.2, 2.62, 4.8, 1.4], [.46, 2.95, 6.35, 2.8]]
  floatSpots.forEach(([fx, fy, fz, ph], i) => {
    const fc = createCandle(T, M, { height: .18, radius: .042, withFire: true, phase: ph }); fc.group.position.set(fx, baseY + fy, fz); fc.group.userData.dynamic = true; g.add(fc.group); floatingFires.push({ candle: fc.group, fire: fc.fire, baseY: baseY + fy, ph })
  })

  // --- the special red book set into the bookcase. It slides outward along +X.
  buildSecretBook(ctx, g, baseY, r)

  // --- interactive library torch and the chest.
  const ts = TORCH_SPOTS.library
  const torch = createWallTorch(scene, M, { wallName: 'wall_library_north', ...{ worldX: ts.x, worldY: ts.y, worldZ: ts.z }, action: 'torchLibrary', label: '图书馆火把 · 点击点燃或熄灭', scale: .7, phase: 2.0, lightIntensity: 2.1, lightDistance: 5.5 })
  const chest = createChest(T, M, { ...CHEST_SPOTS.library, action: 'libraryChest', label: '藏书箱 · 点击打开', loot: 'relic' })
  chest.group.position.set(CHEST_SPOTS.library.x, baseY, CHEST_SPOTS.library.z); chest.group.rotation.y = CHEST_SPOTS.library.rotY; g.add(chest.group)

  const fires = [torch.fire, ...candles.fires, ...floatingFires.map(f => f.fire), burner]

  // --- frame callbacks for floating things (world calls this each tick).
  function update(dt, t) {
    // arcane tome hovers and breathes, with slow automatic page turning
    tome.position.y = tomeBaseY + Math.sin(t * .95) * .045
    tome.rotation.y = T_ROT + Math.sin(t * .34) * .055
    tome.rotation.z = Math.sin(t * .6 + .5) * .018
    tomeGlow.material.opacity = .28 + .1 * (.5 + .5 * Math.sin(t * 1.3))
    orbit.rotation.y = t * .52
    orbit.rotation.z = Math.sin(t * .4) * .12
    levRing.rotation.z = t * .22; levRing2.rotation.z = -t * .34
    for (let i = 0; i < flipPages.length; i++) {
      const fp = flipPages[i]
      const cyc = ((t + fp.offset * 4.8) % 4.8)
      if (cyc < 1.5) { const k = cyc / 1.5; fp.pivot.rotation.z = (i % 2 ? Math.PI : 0) + (i % 2 ? -1 : 1) * Math.PI * smooth(k) + Math.sin(k * Math.PI) * .25 }
      // when idle, the leaf rests closed on its own side
    }
    magicCircle.rotation.z = .2 + t * .032
    circleMat.opacity = .19 + .055 * (.5 + .5 * Math.sin(t * .7 + 1))
    for (const c of crystalRigs) c.update(t)
    for (const f of floatingFires) { f.candle.position.y = f.baseY + Math.sin(t * 1.15 + f.ph) * .065; f.candle.rotation.z = Math.sin(t * .7 + f.ph) * .06; f.candle.rotation.y = t * .18 + f.ph }
  }

  return { zone: 'library', group: g, chests: { library: chest }, fires, torches: [torch], update, crystalRigs, candleLight, libLight, tome, magicCircle, circleMat, bookRig: g.userData.secretBookRig }
}

function buildSecretBook(ctx, g, baseY, r) {
  const { T, M, scene, groups } = ctx
  const bk = groups.secret_book; bk.position.set(SECRET.bookPos[0], SECRET.bookPos[1], SECRET.bookPos[2]); bk.userData.dynamic = true; bk.userData.interactiveRoot = true
  const thickness = .115, height = .37, depth = .275
  // pages, covers, spine
  addBox(bk, depth - .018, height - .035, thickness - .022, M.paper, 0, height / 2, 0, { cast: true })
  for (const sz of [-1, 1]) addBox(bk, depth, height, .022, M.woodRed, 0, height / 2, sz * (thickness / 2 - .013))
  addBox(bk, .038, height + .008, thickness + .01, M.woodRed, depth / 2 - .006, height / 2, 0)
  addBox(bk, depth + .012, .028, thickness + .02, M.goldDark, 0, height - .018, 0)
  addBox(bk, depth + .012, .025, thickness + .02, M.goldDark, 0, .022, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(bk, .038, .038, thickness + .02, M.gold, sx * (depth / 2 - .014), height - .02, sz * .01, { cast: false })
  // raised bands and a glowing rune sigil on the spine facing +X
  for (const yy of [.09, .18, .275]) addBox(bk, .042, .025, thickness + .024, M.gold, depth / 2 + .012, yy, 0, { cast: false })
  const runeMat = new T.MeshBasicMaterial({ map: makeRuneTexture(7, 1), color: new T.Color('#ffd27b').multiplyScalar(1.65), transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })
  const rune = addPlane(bk, .09, .115, runeMat, depth / 2 + .036, .225, 0, { rot: [0, Math.PI / 2, 0] }); rune.userData.noBatch = true
  // gold corners, small ribbon and clasp
  addBox(bk, .07, .022, thickness + .03, M.clothRed, -.01, height * .84, 0, { cast: false })
  addBox(bk, .05, .09, .035, M.gold, depth / 2 + .025, height * .55, 0, { cast: false })
  const glow = makeGlowSprite('#ffb35e', 1.0, .28); glow.position.set(depth / 2 + .08, .22, 0); bk.add(glow)
  // hit proxy, slightly proud of the shelf
  const hit = addBox(bk, .52, .56, .36, M.invisibleHit, .09, .2, 0, { sharp: true, cast: false, receive: false })
  hit.userData.interact = 'secretBook'; hit.userData.pick = true; hit.userData.noBatch = true
  const rig = { group: bk, x: SECRET.bookPos[0], y: SECRET.bookPos[1], z: SECRET.bookPos[2], runeMat, glow, hit, push: .34 }
  g.userData.secretBookRig = rig
  return rig
}
