// The Whispering River, sunken channel dressing, living water, mechanical winch, lever and hinged drawbridge.
import * as THREE from 'three'
import {
  addBox, addCyl, addSphere, addTorus, addPlane, addBeam, addGroup, addHit,
  makeInstanced, makeCanvasTexture, rng, TAU, DEG, UNIT_BOX, SHARP_BOX, cachedGeometry, clamp, lerp, damp,
} from './dungeon-core.js'
import { createRiverWater, createWaterfall, createFire, makeGlowSprite } from './dungeon-fx.js'
import { RIVER, BRIDGE, ZONES, TREASURE } from './dungeon-layout.js'
import { createPotion } from './dungeon-props.js'

const T = THREE

function createGear(T, M, { radius = .38, teeth = 12, thickness = .11, mat = M.brass, spokes = 6, hubMat = M.ironDark }) {
  const g = new T.Group(); g.name = 'gear'
  addCyl(g, radius * .86, radius * .86, thickness, mat, 0, 0, 0, { rot: [Math.PI / 2, 0, 0], seg: 28 })
  addTorus(g, radius * .87, radius * .095, mat, 0, 0, thickness * .15, { seg: 28, tubeSeg: 6 })
  for (let i = 0; i < teeth; i++) {
    const a = i / teeth * TAU
    addBox(g, radius * .21, radius * .3, thickness * .96, mat, Math.cos(a) * radius * .97, Math.sin(a) * radius * .97, 0, { rot: [0, 0, a - Math.PI / 2], sharp: false })
  }
  // dark, recessed web with visible spokes for a proper mechanical read
  addCyl(g, radius * .58, radius * .58, thickness * 1.06, M.rockDeep, 0, 0, 0, { rot: [Math.PI / 2, 0, 0], seg: 22, cast: false })
  for (let i = 0; i < spokes; i++) {
    const a = i / spokes * TAU
    addBox(g, radius * .68, radius * .12, thickness * 1.13, mat, Math.cos(a) * radius * .32, Math.sin(a) * radius * .32, 0, { rot: [0, 0, a] })
  }
  addCyl(g, radius * .2, radius * .2, thickness * 1.45, hubMat, 0, 0, 0, { rot: [Math.PI / 2, 0, 0], seg: 14 })
  addCyl(g, radius * .085, radius * .085, thickness * 1.7, M.brass, 0, 0, 0, { rot: [Math.PI / 2, 0, 0], seg: 10 })
  return g
}

function createWinch(T, M, parent) {
  const w = new T.Group(); w.name = 'drawbridge_winch'; w.position.set(BRIDGE.winch.x, BRIDGE.winch.y, BRIDGE.winch.z); w.rotation.y = -.12; parent.add(w)
  // timber chassis with iron shoes
  addBox(w, 1.16, .16, 1.02, M.woodDark, 0, .08, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(w, .18, .035, .2, M.iron, sx * .46, .015, sz * .38)
  for (const sx of [-1, 1]) {
    addBox(w, .13, 1.62, .16, M.woodDark, sx * .54, .92, -.02)
    addBox(w, .16, .13, .26, M.ironDark, sx * .54, 1.73, -.02)
    addBox(w, .08, 1.12, .075, M.woodWalnut, sx * .54, .8, .25, { rot: [0, 0, sx * .14] })
    addSphere(w, .075, M.brass, sx * .54, 1.82, -.02)
  }
  addBox(w, 1.3, .14, .19, M.woodDark, 0, 1.76, -.02)
  // drum and its coiled chain
  const drum = new T.Group(); drum.position.set(0, 1.06, .08); w.add(drum)
  addCyl(drum, .23, .23, .56, M.woodWalnut, 0, 0, 0, { rot: [Math.PI / 2, 0, 0], seg: 22 })
  for (const zz of [-.29, .29]) addCyl(drum, .275, .275, .055, M.ironDark, 0, 0, zz, { rot: [Math.PI / 2, 0, 0], seg: 22 })
  for (let k = 0; k < 4; k++) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + k * .3; addTorus(drum, .235, .022, M.iron, Math.cos(a) * .24, Math.sin(a) * .24, -.2 + k * .135, { rot: [0, 0, 0], seg: 12, tubeSeg: 5, arc: Math.PI * 1.05 }) }
  // main gear + pinion pair prominently facing the viewers on the +Z side of the frame
  const gearA = createGear(T, M, { radius: .45, teeth: 14, thickness: .13, mat: M.brass, spokes: 6 }); gearA.position.set(-.15, 1.06, .48); w.add(gearA)
  const gearB = createGear(T, M, { radius: .27, teeth: 9, thickness: .12, mat: M.copper, spokes: 5, hubMat: M.brass }); gearB.position.set(.38, 1.36, .49); w.add(gearB)
  const gearC = createGear(T, M, { radius: .2, teeth: 8, thickness: .11, mat: M.brass, spokes: 4 }); gearC.position.set(-.57, 1.5, .43); w.add(gearC)
  // axles bridging gears to frame
  for (const [xx, yy] of [[-.15, 1.06], [.38, 1.36], [-.57, 1.5]]) addCyl(w, .045, .045, .72, M.ironDark, xx, yy, .16, { rot: [Math.PI / 2, 0, 0], seg: 10 })
  // crank arm and wooden grip mounted on the large gear
  const crank = new T.Group(); crank.position.set(-.15, 1.06, .6); w.add(crank)
  addBox(crank, .12, .46, .065, M.ironDark, .0, .22, 0)
  addCyl(crank, .055, .065, .24, M.woodWalnut, 0, .44, .14, { rot: [Math.PI / 2, 0, 0], seg: 10 })
  addSphere(crank, .055, M.ironDark, 0, .3, .05)
  // little brass instruction plate
  addBox(w, .28, .1, .025, M.brass, .35, .7, .518, { rot: [0, 0, .02], cast: false })
  for (let i = 0; i < 3; i++) addBox(w, .16 - i * .035, .012, .012, M.woodDark, .35, .72 - i * .023, .534, { cast: false })
  // coin/bolt details
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addSphere(w, .035, M.brass, sx * .42, .155, sz * .3, { cast: false })
  return { group: w, drum, gearA, gearB, gearC, crank, baseY: BRIDGE.winch.y }
}

function createLever(T, M, parent) {
  const l = new T.Group(); l.name = 'drawbridge_lever'; l.position.set(BRIDGE.lever.x, BRIDGE.lever.y, BRIDGE.lever.z); parent.add(l)
  addBox(l, .46, .14, .42, M.ironDark, 0, .07, 0)
  addBox(l, .34, .09, .31, M.stoneDark, 0, .165, 0)
  for (const sx of [-1, 1]) addBox(l, .075, .28, .22, M.iron, sx * .17, .29, 0)
  addCyl(l, .085, .085, .44, M.brass, 0, .37, 0, { rot: [0, 0, Math.PI / 2], seg: 14 })
  addSphere(l, .088, M.brass, 0, .37, .235, { cast: false, scale: [1, 1, .35] })
  const pivot = new T.Group(); pivot.name = 'lever_pivot'; pivot.position.set(0, .37, 0); l.add(pivot)
  addCyl(pivot, .042, .052, .74, M.ironDark, 0, .33, 0, { seg: 10 })
  addSphere(pivot, .095, M.clothRed, 0, .72, 0, { hi: true, seg: 16 })
  addTorus(pivot, .075, .022, M.brass, 0, .61, 0, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 6 })
  addTorus(pivot, .055, .018, M.leatherDark, 0, .45, 0, { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 5 })
  // small rune plate on the base
  addBox(l, .28, .035, .15, M.brass, 0, .225, .11)
  const hit = addBox(l, .85, 1.5, .95, M.invisibleHit, 0, .62, 0, { sharp: true, cast: false, receive: false })
  hit.userData.interact = 'bridgeLever'; hit.userData.pick = true; hit.userData.noBatch = true
  return { group: l, pivot, hit, upAngle: -.66, downAngle: .66 }
}

function createChainPost(T, M, parent, { x, z, baseY = .32, height = 2.7 }) {
  const g = new T.Group(); g.position.set(x, baseY, z); parent.add(g)
  addBox(g, .54, .16, .6, M.stoneDark, 0, .08, 0)
  addBox(g, .17, height, .17, M.woodDark, 0, height / 2 + .15, 0)
  addBox(g, .23, .2, .23, M.woodWalnut, 0, height + .16, 0)
  addBox(g, .08, height * .84, .08, M.woodWalnut, .23, height * .5, 0, { rot: [0, 0, -.26] })
  addBox(g, .08, height * .82, .08, M.woodWalnut, -.2, height * .48, 0, { rot: [0, 0, .34] })
  for (const yy of [.52, 1.38, 2.2]) addBox(g, .22, .09, .22, M.iron, 0, yy, 0)
  // pulley wheel overhanging toward the bridge
  addBox(g, .9, .11, .12, M.ironDark, .34, height + .21, 0)
  addCyl(g, .14, .14, .13, M.ironDark, .68, height + .12, 0, { rot: [Math.PI / 2, 0, 0], seg: 18 })
  addTorus(g, .145, .028, M.brass, .68, height + .12, .075, { seg: 20, tubeSeg: 6 })
  addTorus(g, .145, .028, M.brass, .68, height + .12, -.075, { seg: 20, tubeSeg: 6 })
  addSphere(g, .07, M.gold, 0, height + .96, 0) // little finial
  return { group: g, pulleyWorld: new T.Vector3(x + .68, baseY + height + .12, z) }
}

function createFloatingDebris(T, M, parent, x, z, kind = 'plank') {
  const g = new T.Group(); g.position.set(x, RIVER.waterY + .045, z); parent.add(g)
  if (kind === 'barrel') {
    const b = addCyl(g, .23, .25, .68, M.woodWalnut, 0, .1, 0, { rot: [Math.PI / 2, .2, 0], seg: 14 })
    for (const dx of [-.2, .2]) addTorus(g, .238, .025, M.iron, dx, .1, 0, { rot: [0, 0, Math.PI / 2], seg: 16, tubeSeg: 6 })
  } else if (kind === 'crate') {
    addBox(g, .55, .34, .48, M.woodOak, 0, .12, 0, { rot: [.2, .3, .12] }); addBox(g, .58, .06, .5, M.woodDark, 0, .28, 0, { rot: [.2, .3, .12] })
  } else {
    addBox(g, .22, .065, 1.18 + Math.abs(x - 4.5) * .1, kind === 'rope' ? M.driftwood : M.woodOak, 0, 0, 0, { rot: [0, .12, .08] })
    addBox(g, .38, .062, .86, M.driftwood, .36, .02, .2, { rot: [0, -.48, -.12] })
    for (const zz of [-.32, .3]) addSphere(g, .035, M.ironDark, 0, .045, zz, { cast: false })
    if (kind === 'rope') { addTorus(g, .22, .025, M.rope, -.18, .04, .3, { rot: [Math.PI / 2 + .14, 0, .2], seg: 18, tubeSeg: 5 }) }
  }
  return { group: g, x, z, kind, phase: x * 1.7 + z * 1.3, yBase: RIVER.waterY + .04 }
}

export function buildRiver(ctx) {
  const { T, M, scene, groups } = ctx
  const waterGroup = groups.river_water, g = groups.river, bridgeRoot = groups.drawbridge
  const r = rng(5533)

  // ---- flowing water and shoreline foam
  const water = createRiverWater(waterGroup, { ...RIVER, y: RIVER.waterY })
  // ---- channel-bed rocks and glowing water plants
  const stones = [], stonesB = []
  for (let i = 0; i < 32; i++) {
    const x = RIVER.x0 + .3 + r() * (RIVER.x1 - RIVER.x0 - .6), z = RIVER.z0 + .6 + r() * (RIVER.z1 - RIVER.z0 - 1.2)
    const s = .17 + r() * .3
    const it = { x, y: RIVER.bedY + .08 + r() * .15, z, rx: r() * 1.2, ry: r() * TAU, rz: r() * 1.2, s: [s * 1.1, s * .65, s * .9] }
    ;(i % 3 ? stones : stonesB).push(it)
  }
  // a few emergent rocks that break the surface and give scale
  for (const [x, z, s] of [[4.78, -3.45, .38], [3.96, 1.65, .32], [5.26, 2.3, .27], [4.3, 9.35, .28]]) {
    stonesB.push({ x, y: RIVER.waterY - .12 + s * .12, z, rx: .2, ry: x * 3, rz: .1, s: [s * 1.18, s * .8, s] })
  }
  makeInstanced(waterGroup, cachedGeometry('riverRock', () => new THREE.DodecahedronGeometry(1, 1)), M.bed, stones, 'riverbed_rocks', { cast: false })
  makeInstanced(g, cachedGeometry('riverRockC', () => new THREE.DodecahedronGeometry(1, 1)), M.rockBlue, stonesB, 'emergent_rocks')
  const plants = [], plantTips = []
  for (const [px, pz, n] of [[3.72, -8.5, 4], [5.18, -7.2, 4], [3.84, -4.6, 3], [5.22, -2.1, 4], [3.8, .65, 3], [5.16, 2.5, 3], [3.82, 8.4, 4], [5.2, 9.7, 3], [4.4, -9.5, 2]]) {
    for (let k = 0; k < n; k++) {
      const a = k * TAU / n + r() * .6, rx = px + Math.cos(a) * (.08 + r() * .16), rz = pz + Math.sin(a) * (.08 + r() * .16), hh = .32 + r() * .35
      plants.push({ x: rx, y: RIVER.bedY + .05 + hh / 2, z: rz, rx: (r() - .5) * .4, rz: (r() - .5) * .5, ry: r() * TAU, s: [.12 + r() * .1, hh, .035 + r() * .03], c: new THREE.Color().setHSL(.43 + r() * .08, .52, .42 + r() * .2) })
      plantTips.push({ x: rx, y: RIVER.bedY + hh + .08, z: rz, s: .04 + r() * .035 })
    }
  }
  const plantMat = new T.MeshStandardMaterial({ color: '#3e9c8c', emissive: '#1d9a90', emissiveIntensity: .9, roughness: .65, transparent: true, opacity: .9 })
  makeInstanced(waterGroup, cachedGeometry('waterLeaf', () => new THREE.ConeGeometry(.5, 1, 5, 1, false)), plantMat, plants, 'glow_water_plants', { cast: false })
  makeInstanced(waterGroup, cachedGeometry('plantTip', () => new THREE.OctahedronGeometry(1, 0)), M.cyanGlow, plantTips.map(p => ({ x: p.x, y: p.y, z: p.z, ry: r() * TAU, s: [p.s, p.s * 1.8, p.s] })), 'water_plant_tips', { cast: false, receive: false })

  // ---- wet channel banks: bevelled retaining stones and moss
  const bankItems = []
  for (let side = 0; side < 2; side++) {
    const bx = side === 0 ? RIVER.x0 - .03 : RIVER.x1 + .03
    let z = RIVER.z0 + .25
    while (z < RIVER.z1 - .2) {
      const len = .48 + r() * .44, hh = .28 + r() * .22, dep = .28 + r() * .14
      const warmish = (z > 3.3 && z < 10.6 && side === 0) || (z > 0 && z < 8.8 && side === 1)
      const tone = new THREE.Color().setHSL(warmish ? .085 : .58, warmish ? .1 : .14, .27 + r() * .12)
      bankItems.push({ x: bx + (side === 0 ? -.02 : .02), y: -.04 + r() * .04, z: z + len / 2, rx: (r() - .5) * .04, ry: (r() - .5) * .04, rz: (r() - .5) * .04, s: [dep, hh, len - .022], c: tone })
      z += len
    }
  }
  makeInstanced(g, UNIT_BOX, M.stoneCold, bankItems, 'river_bank_stones')
  const bankMoss = []
  for (let i = 0; i < 56; i++) { const side = r() < .5 ? RIVER.x0 - .03 : RIVER.x1 + .03; const z = RIVER.z0 + .5 + r() * (RIVER.z1 - RIVER.z0 - 1); bankMoss.push({ x: side + (r() - .5) * .26, y: .055 + r() * .12, z, ry: r() * TAU, rx: (r() - .5) * .4, s: [.09 + r() * .16, .03 + r() * .035, .08 + r() * .17] }) }
  makeInstanced(g, cachedGeometry('mossBlob2', () => new THREE.DodecahedronGeometry(1, 0)), M.moss, bankMoss, 'bank_moss', { cast: false })
  // small brass mooring rings and short posts along the quay
  for (const z of [2.6, 4.1, 8.9, 10.1]) {
    addCyl(g, .055, .07, .34, M.woodDark, RIVER.x0 - .22, .17, z, { seg: 8 })
    addTorus(g, .075, .022, M.iron, RIVER.x0 - .16, .25, z, { rot: [Math.PI / 2, 0, .4], seg: 14, tubeSeg: 6 })
  }
  // wooden lip boards on the west bank by the winch
  for (let i = 0; i < 6; i++) addBox(g, .16, .075, 1.74 - i * .02, i % 2 ? M.woodDark : M.woodOak, 3.33 + (i % 2) * .01, .365, 4.0 + i * .18 + (i % 2) * .05, { rot: [0, .015, .015], cast: false })

  // ---- drains, pipes and three modest waterfalls entering the river
  const falls = []
  const wf1 = createWaterfall(waterGroup, { x: 4.5, y: .46, z: -10.92, width: .72, height: .76 }); falls.push(wf1)
  // north culvert mouth
  addBox(g, 1.35, 1.08, .34, M.stoneCold, 4.5, .38, -11.2)
  addBox(g, .7, .64, .06, M.foundation, 4.5, .26, -11.02, { sharp: true })
  addTorus(g, .35, .07, M.ironDark, 4.5, .25, -11.03, { seg: 24, tubeSeg: 8 })
  addTorus(g, .285, .035, M.brass, 4.5, .25, -10.93, { seg: 24, tubeSeg: 6 })
  for (let i = 0; i < 5; i++) addBox(g, .06, .66, .035, M.ironDark, 4.2 + i * .15, .26, -10.93)
  // west side drain at z=-1.65
  const p1 = new T.Group(); p1.position.set(3.42, .37, -1.65); g.add(p1)
  addCyl(p1, .18, .18, .5, M.ironDark, .0, 0, 0, { rot: [0, 0, Math.PI / 2], seg: 18 })
  addTorus(p1, .19, .04, M.iron, .25, 0, 0, { rot: [0, Math.PI / 2, 0], seg: 20, tubeSeg: 6 })
  addSphere(p1, .12, M.ironDark, .22, 0, 0, { cast: false })
  const wf2 = createWaterfall(waterGroup, { x: 3.58, y: .25, z: -1.65, width: .3, height: .55, rotY: Math.PI / 2 }); falls.push(wf2)
  // east side drain at z=8.55
  const p2 = new T.Group(); p2.position.set(5.56, .38, 8.55); g.add(p2)
  addCyl(p2, .2, .2, .48, M.ironDark, 0, 0, 0, { rot: [0, 0, Math.PI / 2], seg: 18 })
  addTorus(p2, .205, .045, M.iron, -.24, 0, 0, { rot: [0, Math.PI / 2, 0], seg: 20, tubeSeg: 6 })
  const wf3 = createWaterfall(waterGroup, { x: 5.34, y: .27, z: 8.55, width: .34, height: .56, rotY: Math.PI / 2 }); falls.push(wf3)
  // little worn stone spillway lip under the east drain
  addBox(g, .3, .1, .7, M.stoneDark, 5.55, .05, 8.55)

  // ---- floating planks, a waterlogged crate and barrel
  const floaters = [
    createFloatingDebris(T, M, waterGroup, 4.12, -5.3, 'rope'), createFloatingDebris(T, M, waterGroup, 5.05, -6.7, 'plank'),
    createFloatingDebris(T, M, waterGroup, 4.72, -8.4, 'crate'), createFloatingDebris(T, M, waterGroup, 4.16, 9.2, 'barrel'),
    createFloatingDebris(T, M, waterGroup, 5.1, 10.05, 'plank'), createFloatingDebris(T, M, waterGroup, 4.9, -.85, 'plank'),
  ]

  // ---- droplets and expanding ripples at the pipe mouths and bank cracks
  const dripDefs = [
    { x: 3.6, z: -1.65, y0: .22, period: 2.9, phase: .2 }, { x: 4.5, z: -10.5, y0: .42, period: 4.1, phase: 1.3 },
    { x: 5.25, z: 8.56, y0: .24, period: 3.4, phase: 2.1 }, { x: 4.86, z: 3.65, y0: .28, period: 5.2, phase: .7 },
    { x: 3.92, z: 5.15, y0: .3, period: 6.1, phase: 3.6 }, { x: 5.2, z: -4.4, y0: .3, period: 4.7, phase: 2.7 },
  ]
  for (const fl of floaters) fl.group.userData.dynamic = true
  const drips = dripDefs.map((d, i) => {
    const dropMat = new T.MeshBasicMaterial({ color: new T.Color('#a1edf1').multiplyScalar(1.1), transparent: true, opacity: .8, depthWrite: false, toneMapped: false })
    const drop = addSphere(waterGroup, .045, dropMat, 0, 0, 0, { cast: false, receive: false, scale: [.68, 1.55, .68] }); drop.userData.noBatch = true; drop.name = 'water_drop'
    const ringMat = new T.MeshBasicMaterial({ color: new T.Color('#9ee8e3').multiplyScalar(.8), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false })
    const ring = new T.Mesh(new T.RingGeometry(.82, 1, 32), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.set(d.x, RIVER.waterY + .04, d.z); ring.scale.setScalar(.02); ring.renderOrder = 4; ring.userData.noBatch = true; waterGroup.add(ring)
    return { ...d, drop, dropMat, ring, ringMat, yBottom: RIVER.waterY + .03 }
  })

  // ---- drawbridge root: pivot at the quay-side hinge, deck extends along +X
  bridgeRoot.position.set(BRIDGE.hingeX, BRIDGE.y, BRIDGE.z)
  bridgeRoot.rotation.z = BRIDGE.upAngle
  bridgeRoot.userData.dynamic = true
  const bw = BRIDGE.width, bl = BRIDGE.length
  // 12 bevelled planks across the span
  const plankCount = 12, plankLen = bl / plankCount
  for (let i = 0; i < plankCount; i++) {
    const pw = plankLen - (.024 + (i % 4 === 0 ? .012 : 0)), mat = i % 5 === 0 ? M.woodWalnut : i % 3 === 0 ? M.driftwood : M.woodOak
    addBox(bridgeRoot, pw, .105, bw - (i % 3 === 0 ? .04 : 0), mat, (i + .5) * plankLen, -.05, (i % 2 ? .013 : -.012), { rot: [0, 0, (r() - .5) * .022], sharp: false })
  }
  // plank nails
  for (let i = 0; i < plankCount; i++) for (const sz of [-.84, .84]) for (const dx of [-.065, .065]) addSphere(bridgeRoot, .024, M.ironDark, (i + .5) * plankLen + dx, .012, sz, { cast: false, scale: [1, .55, 1] })
  // longitudinal beams and angled braces underneath
  for (const sz of [-.92, 0, .92]) addBox(bridgeRoot, bl - .05, .16, .13, M.woodDark, bl / 2, -.165, sz)
  for (let i = 0; i < 4; i++) {
    const bx = .45 + i * .92
    addBox(bridgeRoot, .14, .14, bw - .1, M.woodDark, bx, -.15, 0)
    for (const sz of [-1, 1]) addBox(bridgeRoot, .1, .07, 1.14, M.woodWalnut, bx + .37, -.315, sz * .46, { rot: [0, 0, 0] })
  }
  // iron edge straps, bolt heads and hinge barrels
  for (const bx of [.5, 1.84, 3.12]) {
    addBox(bridgeRoot, .12, .032, bw + .05, M.ironDark, bx, .012, 0, { cast: false })
    for (const sz of [-.98, -.36, .36, .98]) addSphere(bridgeRoot, .036, M.brass, bx, .046, sz, { cast: false, scale: [1, .48, 1] })
  }
  addBox(bridgeRoot, .085, .15, bw + .09, M.iron, bl - .04, -.035, 0)
  for (const sz of [-.93, .93]) {
    addBox(bridgeRoot, .16, .19, .2, M.ironDark, 0, -.02, sz)
    addCyl(bridgeRoot, .095, .095, .3, M.iron, 0, 0, sz, { rot: [Math.PI / 2, 0, 0], seg: 14 })
    addTorus(bridgeRoot, .102, .025, M.ironDark, 0, 0, sz + .08, { rot: [0, 0, 0], seg: 18, tubeSeg: 6 })
    addTorus(bridgeRoot, .1, .023, M.brass, 0, 0, sz - .08, { rot: [0, 0, 0], seg: 18, tubeSeg: 6 })
  }
  // chain ring eyes at the free corners (local x=bl-.34, z=±.92)
  for (const sz of [-.93, .93]) { addTorus(bridgeRoot, .095, .03, M.ironDark, bl - .34, .05, sz + Math.sign(sz) * .02, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 7 }) }
  // hand rope loops near the edges when lowered
  for (const sz of [-1.02, 1.02]) for (const bx of [.62, 1.84, 3.06]) { addCyl(bridgeRoot, .035, .045, .42, M.woodDark, bx, .2, sz, { seg: 8 }); addSphere(bridgeRoot, .052, M.brass, bx, .42, sz) }
  for (const sz of [-1.02, 1.02]) addBeam(bridgeRoot, [.62, .39, sz], [3.06, .39, sz], .025, M.rope)
  // static hinge brackets and sill bolted to the quay (not children of the moving deck)
  for (const sz of [-.93, .93]) {
    addBox(g, .36, .13, .44, M.ironDark, BRIDGE.hingeX - .05, .46, BRIDGE.z + sz)
    addCyl(g, .105, .105, .42, M.iron, BRIDGE.hingeX, BRIDGE.y, BRIDGE.z + sz, { rot: [Math.PI / 2, 0, 0], seg: 14 })
    for (const dx of [-.13, .13]) addSphere(g, .04, M.brass, BRIDGE.hingeX - .05 + dx, .535, BRIDGE.z + sz, { cast: false })
  }
  // click proxy for the bridge (flip instruction)
  const deckHit = addBox(bridgeRoot, bl - .1, .42, bw + .15, M.invisibleHit, bl / 2, .05, 0, { sharp: true, cast: false, receive: false })
  deckHit.userData.interact = 'drawbridge'; deckHit.userData.pick = true; deckHit.userData.noBatch = true

  // ---- winch, lever, two chain posts and the animated chains
  const winch = createWinch(T, M, g)
  for (const part of [winch.gearA, winch.gearB, winch.gearC, winch.drum, winch.crank]) part.userData.dynamic = true
  const lever = createLever(T, M, g); lever.pivot.userData.dynamic = true
  const postN = createChainPost(T, M, g, { x: 3.14, z: 5.28, height: 2.64 })
  const postS = createChainPost(T, M, g, { x: 3.14, z: 7.84, height: 2.64 })
  // fixed chains up the quay wall to posts? small chain runs from post base to winch for story
  // Instanced moving chain links: 2 chains × 30 links.
  const linksPer = 30, linkGeo = cachedGeometry('chainLinkUnit', () => new T.TorusGeometry(.5, .12, 5, 10))
  const chainMesh = new T.InstancedMesh(linkGeo, M.ironDark, linksPer * 2)
  chainMesh.name = 'drawbridge_chains'; chainMesh.castShadow = false; chainMesh.frustumCulled = false; chainMesh.userData.dynamic = true; g.add(chainMesh)
  const cdummy = new T.Object3D(), cq1 = new T.Quaternion(), cq2 = new T.Quaternion(), caxis = new T.Vector3(0, 1, 0)
  const bridgeCorner = new T.Vector3(), chainA = new T.Vector3(), chainB = new T.Vector3(), chainCtrl = new T.Vector3(), chainPoint = new T.Vector3()
  function updateChains(progress, t) {
    bridgeRoot.updateMatrixWorld(true)
    const pulleys = [[postN.pulleyWorld, -.93], [postS.pulleyWorld, .93]]
    for (let ci = 0; ci < 2; ci++) {
      chainA.copy(pulleys[ci][0]); chainA.x += .08
      chainB.set(bl - .34, .05, pulleys[ci][1]); bridgeRoot.localToWorld(chainB)
      const span = chainA.distanceTo(chainB)
      const sag = .34 + .12 * (1 - progress) + .025 * Math.sin(t * 1.2 + ci)
      chainCtrl.copy(chainA).add(chainB).multiplyScalar(.5); chainCtrl.y -= sag * 1.55; chainCtrl.x += .14
      const curveLen = approxBezierLength(chainA, chainCtrl, chainB, 14)
      const linkScale = clamp(curveLen / linksPer / .155, .64, 1.35)
      for (let i = 0; i < linksPer; i++) {
        const u = (i + .5) / linksPer, v = 1 - u
        chainPoint.set(0, 0, 0).addScaledVector(chainA, v * v).addScaledVector(chainCtrl, 2 * v * u).addScaledVector(chainB, u * u)
        // tangent
        const tx = 2 * v * (chainCtrl.x - chainA.x) + 2 * u * (chainB.x - chainCtrl.x)
        const ty = 2 * v * (chainCtrl.y - chainA.y) + 2 * u * (chainB.y - chainCtrl.y)
        const tz = 2 * v * (chainCtrl.z - chainA.z) + 2 * u * (chainB.z - chainCtrl.z)
        const tl = Math.hypot(tx, ty, tz) || 1
        caxis.set(tx / tl, ty / tl, tz / tl)
        cq1.setFromUnitVectors(new T.Vector3(0, 1, 0), caxis)
        cq2.setFromAxisAngle(caxis, (i % 2 ? Math.PI / 2 : 0) + Math.sin(t * 1.4 + i) * .04)
        cq1.multiply(cq2)
        cdummy.position.copy(chainPoint); cdummy.quaternion.copy(cq1); cdummy.scale.set(.16 * linkScale, .18 * linkScale, .16 * linkScale)
        cdummy.updateMatrix(); chainMesh.setMatrixAt(ci * linksPer + i, cdummy.matrix)
      }
    }
    chainMesh.instanceMatrix.needsUpdate = true
  }
  function approxBezierLength(a, c, b, n) {
    let len = 0, px = a.x, py = a.y, pz = a.z
    for (let i = 1; i <= n; i++) {
      const u = i / n, v = 1 - u
      const x = v * v * a.x + 2 * v * u * c.x + u * u * b.x, y = v * v * a.y + 2 * v * u * c.y + u * u * b.y, z = v * v * a.z + 2 * v * u * c.z + u * u * b.z
      len += Math.hypot(x - px, y - py, z - pz); px = x; py = y; pz = z
    }
    return len
  }

  // ---- practical river lights: cool teal pooled under the surface and a warm glint at the winch
  const riverLight = new T.PointLight('#38bdba', 2.2, 8.6, 2); riverLight.position.set(4.5, .75, 4.8); riverLight.userData.lightRole = 'fill'; g.add(riverLight)
  const riverLight2 = null
  const winchGlow = makeGlowSprite('#ffc675', 1.6, .18); winchGlow.position.set(BRIDGE.winch.x, BRIDGE.winch.y + 1.48, BRIDGE.winch.z); g.add(winchGlow)
  const waterGlowA = makeGlowSprite('#51d8ce', 2.2, .075); waterGlowA.position.set(4.5, -.08, 3.1); waterGroup.add(waterGlowA)
  const waterGlowB = makeGlowSprite('#51d8ce', 1.8, .06); waterGlowB.position.set(4.5, -.08, -5.7); waterGroup.add(waterGlowB)

  // bridge progress reader — the world sets this each frame.
  const bridge = {
    root: bridgeRoot, progress: 0, applied: 0, lever, winch, water, chains: chainMesh, deckHit, riverLight,
  }
  function applyBridge(progress, t) {
    bridge.progress = clamp(progress)
    applyBridgeVisual(progress, t)
  }
  function applyBridgeVisual(p, t) {
    bridgeRoot.rotation.z = lerp(BRIDGE.upAngle, BRIDGE.downAngle, p)
    lever.pivot.rotation.x = lerp(lever.upAngle, lever.downAngle, p)
    winch.gearA.rotation.z = -p * TAU * 2.4
    winch.gearB.rotation.z = p * TAU * 4.1
    winch.gearC.rotation.z = -p * TAU * 5.2
    winch.drum.rotation.z = p * TAU * 2.9
    winch.crank.rotation.z = winch.gearA.rotation.z - 1.2
    updateChains(p, t)
    bridge.applied = p
  }
  // initial pose (before update loop starts)
  applyBridgeVisual(0, 0)

  function update(dt, t, progress) {
    // water & waterfall scroll
    water.update(t, dt)
    for (const f of falls) f.update(t)
    for (const fl of floaters) {
      fl.group.position.y = fl.yBase + Math.sin(t * 1.2 + fl.phase) * .035 + .012
      fl.group.rotation.y = Math.sin(t * .26 + fl.phase) * .35 + fl.phase * .2
      fl.group.rotation.z = Math.sin(t * .85 + fl.phase) * .055
      fl.group.rotation.x = Math.cos(t * .7 + fl.phase) * .045
    }
    // droplets and ripple rings
    for (const d of drips) {
      const cyc = ((t + d.phase) % d.period + d.period) % d.period
      const fallDur = .46
      if (cyc < fallDur) {
        const k = cyc / fallDur
        d.drop.visible = true; d.drop.position.set(d.x, lerp(d.y0, d.yBottom, k * k), d.z)
        d.ringMat.opacity = 0; d.ring.scale.setScalar(.02)
      } else if (cyc < fallDur + 1.45) {
        d.drop.visible = false
        const k = (cyc - fallDur) / 1.45
        d.ring.scale.setScalar(.05 + k * .58)
        d.ringMat.opacity = Math.sin(Math.min(1, k * 1.15) * Math.PI) * .55
      } else { d.drop.visible = false; d.ringMat.opacity = 0 }
    }
    riverLight.intensity = 2.2 + .22 * Math.sin(t * .9)
    // bridge pose updated by caller via applyBridge()
  }

  return {
    zone: 'river', group: g, waterGroup, water, bridge, lever, winch, drips, falls, floaters, riverLight,
    applyBridge, update, updateChains,
    // convenience anchors for automated clicks
    leverAnchor: [BRIDGE.lever.x, BRIDGE.lever.y + .75, BRIDGE.lever.z], bridgeHit: deckHit,
  }
}
