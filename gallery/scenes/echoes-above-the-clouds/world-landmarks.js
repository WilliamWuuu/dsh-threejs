import * as T from 'three'
import {
  TAU, PI, clamp, lerp, smoothstep, mulberry32, fbm2,
} from './procedural.js'
import {
  addBox, addMesh, mergeMesh, roundedBlockGeometry, flutedCylinderGeometry,
  brokenDrumGeometry, makeArchPiecesGeometry, taperedTubeGeometry, arcTorusGeometry,
  displacedRockGeometry, createLeafClusterGeometry,
} from './geometry-kit.js'
import {
  OBS, ARCH, GARDEN, obsHeightAt, archHeightAt, gardenHeightAt, insideSub, mainHeightAt, inMain,
  TREE_ANCHOR,
} from './world-layout.js'
import { addVines, creeperPath } from './world-vines.js'
import { scatterFlowers } from './world-nature.js'

function hitBox(T, w, h, d, x, y, z, landmark) {
  const mat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false, colorWrite: false, side: T.DoubleSide })
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z); m.userData.pick = true; m.userData.pickLandmark = landmark
  return m
}
function hitSphere(T, r, x, y, z, landmark) {
  const mat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false, colorWrite: false, side: T.DoubleSide })
  const m = new T.Mesh(new T.SphereGeometry(r, 12, 8), mat)
  m.position.set(x, y, z); m.userData.pick = true; m.userData.pickLandmark = landmark
  return m
}

function findBoundary(cfg, insideFn, targetWorld) {
  // March from the island centre toward a target in world space; return the last inside point.
  let best = null
  const sx = cfg.pos[0] - targetWorld[0], sz = cfg.pos[2] - targetWorld[1]
  const len = Math.hypot(sx, sz) || 1
  for (let i = 1; i <= 100; i++) {
    const d = len * i / 100
    const lx = sx / len * d, lz = sz / len * d
    if (insideFn(lx, lz, cfg, 0.025)) best = { x: cfg.pos[0] + lx, z: cfg.pos[2] + lz, lx, lz }
    else break
  }
  return best
}
function findMainBoundary(targetWorld) {
  let best = null
  const tx = targetWorld[0], tz = targetWorld[1]
  for (let i = 1; i <= 100; i++) {
    const t = i / 100
    const x = tx * t, z = tz * t
    if (inMain(x, z, 0.025)) best = { x, z }
    else break
  }
  return best
}

export function addPathSlabs(T, parent, materials, pts, heightLocal, seed = 1, { width = .95, spacing = .74 } = {}) {
  const rand = mulberry32(seed * 83 + 7)
  const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], 0, p[1])), false, 'centripetal', .4)
  const len = curve.getLength()
  const count = Math.max(2, Math.floor(len / spacing))
  const mats = [materials.stoneWarm, materials.stoneLight, materials.stone]
  for (let i = 0; i < count; i++) {
    const t = clamp((i + .5) / count, .02, .98)
    const p = curve.getPointAt(t)
    const y = heightLocal(p.x, p.z)
    if (!Number.isFinite(y)) continue
    const tan = curve.getTangentAt(t)
    const yaw = Math.atan2(tan.x, tan.z) + (rand() - .5) * .35
    const e = .28
    const slope = (heightLocal(p.x + tan.x * e, p.z + tan.z * e) - heightLocal(p.x - tan.x * e, p.z - tan.z * e)) / (2 * e)
    const slab = addBox(parent, mats[Math.floor(rand() * mats.length)], width * lerp(.8, 1.15, rand()), .075, spacing * lerp(.7, .92, rand()), p.x, y + .055, p.z, { bevel: .035, ry: yaw, cast: false })
    slab.userData.role = 'decor'
    if (Number.isFinite(slope)) {
      slab.rotation.order = 'YXZ'
      slab.rotation.set(-Math.atan(clamp(slope, -.9, .9)), yaw, (rand() - .5) * .05)
    }
  }
}

// ===========================================================================
// OBSERVATORY ISLAND
// ===========================================================================
export function buildObservatory({ T, parent, materials, textures, heightAt }) {
  const rand = mulberry32(5110)
  parent.userData.landmark = 'observatory'
  const baseY = heightAt(-2.15, -.6)
  const tower = new T.Group()
  tower.position.set(-2.15, baseY, -.6)
  parent.add(tower)

  const wallMat = materials.stone.clone(); wallMat.side = T.DoubleSide
  const wallMatWarm = materials.stoneWarm.clone(); wallMatWarm.side = T.DoubleSide
  const plTop = .78
  // plinth
  const plinth = new T.Mesh(new T.CylinderGeometry(2.52, 2.7, 1.08, 32, 1, false), materials.stone)
  plinth.position.y = plTop - .54; plinth.castShadow = true; plinth.receiveShadow = true; tower.add(plinth)
  const plinthTrim = new T.Mesh(new T.TorusGeometry(2.54, .11, 8, 36), materials.stoneWarm)
  plinthTrim.rotation.x = PI / 2; plinthTrim.position.y = plTop - .06; plinthTrim.castShadow = true; tower.add(plinthTrim)

  function wallArc(thetaStart, thetaLength, height, mat, yBase = plTop) {
    const g = new T.CylinderGeometry(2.16, 2.33, height, 32, 7, true, thetaStart, thetaLength)
    const p = g.attributes.position
    const seed = 100 + thetaStart * 10
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const localT = (y + height / 2) / height
      const th = Math.atan2(x, z)
      const chip = (fbm2(th * 2.1 + seed, localT * 2.7, 41, 3) - .5) * .1
      const topBreak = localT > .86 ? (Math.sin(th * 4.3 + seed) + 1) * .16 * localT : 0
      p.setXYZ(i, x * (1 + chip), y - topBreak, z * (1 + chip))
    }
    g.computeVertexNormals()
    const m = new T.Mesh(g, mat)
    m.position.y = yBase + height / 2
    m.castShadow = true; m.receiveShadow = true
    tower.add(m)
    return m
  }
  const tallStart = .55, tallLen = 3.46, tallH = 5.72
  const shortStart = 4.0, shortLen = 1.86, shortH = 3.86
  wallArc(tallStart, tallLen, tallH, wallMat)
  wallArc(shortStart, shortLen, shortH, wallMatWarm)
  // wall rims reveal thickness
  function wallRim(thetaStart, thetaLength, height, yBase = plTop) {
    const g = new T.RingGeometry(1.86, 2.38, 36, 1, PI / 2 - thetaStart - thetaLength, thetaLength)
    g.rotateX(PI / 2)
    const rimMat = materials.stoneDark.clone(); rimMat.side = T.DoubleSide
    const m = new T.Mesh(g, rimMat)
    m.position.y = yBase + height + .01; m.castShadow = true; m.receiveShadow = true
    tower.add(m)
  }
  wallRim(tallStart, tallLen, tallH - .08)
  wallRim(shortStart, shortLen, shortH - .08)
  // interior floor
  const floor = new T.Mesh(new T.CircleGeometry(1.92, 28), materials.stoneDark.clone()); floor.material.side = T.DoubleSide
  floor.rotation.x = -PI / 2; floor.position.y = plTop + .04; floor.receiveShadow = true; tower.add(floor)
  // crenellations on the tall arc
  for (let i = 0; i < 6; i++) {
    const th = lerp(tallStart + .22, tallStart + tallLen - .18, i / 5)
    const brokenHere = i === 4
    const x = Math.sin(th) * 2.18, z = Math.cos(th) * 2.18
    const yy = plTop + tallH + (i % 2 ? .04 : 0) - (i > 3 ? .12 * (i - 3) : 0)
    addBox(tower, i % 2 ? materials.stoneWarm : materials.stone, .64, brokenHere ? .4 : .64, .56, x, yy, z, { bevel: .055, ry: th, rz: brokenHere ? .12 : 0 })
  }
  // narrow arrow-loop windows
  ;[[1.15, 3.5], [2.25, 4.95], [3.28, 3.1]].forEach(([th, yy], i) => {
    const x = Math.sin(th) * 2.265, z = Math.cos(th) * 2.265
    addBox(tower, materials.stoneLight, .4, 1.23, .16, x, plTop + yy, z, { bevel: .05, ry: th })
    addBox(tower, materials.iron, .2, .95, .19, x + Math.sin(th) * .02, plTop + yy, z + Math.cos(th) * .02, { bevel: .025, ry: th, cast: false })
    if (i === 1) {
      const glow = new T.Mesh(new T.PlaneGeometry(.15, .76), new T.MeshBasicMaterial({ color: '#ffd18a', transparent: true, opacity: .85, blending: T.AdditiveBlending, depthWrite: false }))
      glow.position.set(Math.sin(th) * 2.37, plTop + yy, Math.cos(th) * 2.37); glow.rotation.y = th; tower.add(glow)
    }
  })
  // wooden door in the collapsed gap, reached by small steps
  {
    const th = 6.06
    const dg = new T.Group()
    dg.position.set(Math.sin(th) * 1.93, plTop, Math.cos(th) * 1.93)
    dg.rotation.y = th + PI
    tower.add(dg)
    for (let i = 0; i < 4; i++) {
      const hh = 2.15 + (i === 1 || i === 2 ? .12 : 0)
      addBox(dg, i % 2 ? materials.wood : materials.woodDark, .27, hh, .2, -.405 + i * .27, hh / 2, 0, { bevel: .035 })
      addBox(dg, materials.bronze, .07, .13, .05, -.405 + i * .27, 1.15, -.13, { bevel: .02, cast: false })
    }
    const arch = new T.Mesh(new T.TorusGeometry(.615, .095, 7, 20, PI), materials.woodDark)
    arch.position.set(0, 2.32, 0); arch.castShadow = true; dg.add(arch)
    // steps descending to the meadow
    for (let i = 0; i < 3; i++) {
      addBox(tower, i % 2 ? materials.stoneWarm : materials.stoneLight, 1.55 + i * .12, .2, .55, Math.sin(th) * (2.26 + .23 + i * .32), plTop - .1 - i * .22, Math.cos(th) * (2.26 + .23 + i * .32), { bevel: .055, ry: th })
    }
  }
  // balcony / gallery
  const balY = plTop + 3.24
  {
    const plate = new T.Mesh(new T.CylinderGeometry(2.96, 2.96, .24, 40, 1, false), materials.stoneWarm)
    plate.position.y = balY; plate.castShadow = true; plate.receiveShadow = true; tower.add(plate)
    for (let i = 0; i < 10; i++) {
      const th = i / 10 * TAU + .25
      addBox(tower, materials.stoneDark, .32, .29, .64, Math.sin(th) * 2.64, balY - .27, Math.cos(th) * 2.64, { bevel: .055, ry: th, rx: -.15 })
    }
    // broken balustrade: 6 posts and two handrail arcs
    const postsTh = [.7, 1.15, 1.6, 2.05, 2.5, 2.95, 3.4, 4.95, 5.45]
    postsTh.forEach((th, i) => {
      addBox(tower, i % 3 === 0 ? materials.stoneWarm : materials.stoneLight, .22, 1.0, .22, Math.sin(th) * 2.84, balY + .5, Math.cos(th) * 2.84, { bevel: .045, ry: th })
    })
    const railMat = materials.stoneLight
    for (const [th0, len] of [[.66, 2.82], [4.92, .62]]) {
      const g = new T.TorusGeometry(2.84, .065, 6, 42, len)
      g.rotateX(PI / 2)
      const m = new T.Mesh(g, railMat)
      m.rotation.y = PI / 2 - th0
      m.position.y = balY + 1.01
      m.castShadow = true; tower.add(m)
    }
  }
  // wooden ladder on the outside (straight, weathered)
  {
    const th = 3.67
    const lg = new T.Group(); lg.position.set(Math.sin(th) * 2.5, plTop, Math.cos(th) * 2.5); lg.rotation.y = th; tower.add(lg)
    for (const sx of [-.31, .31]) addBox(lg, materials.woodDark, .08, 3.4, .11, sx, 1.68, 0, { bevel: .025, rx: -.085 })
    for (let i = 0; i < 9; i++) addBox(lg, materials.wood, .67, .07, .13, 0, .32 + i * .36, 0.06 + i * .03, { bevel: .02, cast: false })
  }
  // ivy on tower wall and balcony
  const vinePaths = [
    creeperPath(Math.sin(1.0) * 2.48, plTop + 4.9, Math.cos(1.0) * 2.48, Math.sin(1.45) * 2.38, plTop + 1.8, Math.cos(1.45) * 2.38, .24, 7, 5),
    creeperPath(Math.sin(2.44) * 2.42, plTop + 5.25, Math.cos(2.44) * 2.42, Math.sin(2.15) * 2.38, plTop + 2.9, Math.cos(2.15) * 2.38, .22, 6, 9),
    [[Math.sin(1.25) * 2.94, balY + .05, Math.cos(1.25) * 2.94], [Math.sin(1.3) * 2.98, balY - .6, Math.cos(1.3) * 2.98], [Math.sin(1.22) * 2.9, balY - 1.7, Math.cos(1.22) * 2.9], [Math.sin(1.33) * 2.95, balY - 2.7, Math.cos(1.33) * 2.95]],
    [[Math.sin(2.66) * 2.9, balY + .05, Math.cos(2.66) * 2.9], [Math.sin(2.7) * 2.96, balY - .8, Math.cos(2.7) * 2.96], [Math.sin(2.58) * 2.94, balY - 2.0, Math.cos(2.58) * 2.94]],
  ]
  addVines(tower, vinePaths, { materials, leafMaterial: materials.leaf, seed: 31, tubeRadius: .033, leafScale: [.24, .4], leafCountPerMeter: 4.6 })
  // loose masonry at the foot of the tower
  const rGeos = [displacedRockGeometry(511, 1, [1, .76, .9], .34), displacedRockGeometry(512, 1, [1.12, .7, .9], .34)]
  for (let i = 0; i < 8; i++) {
    const th = rand() * TAU, rr = 2.7 + rand() * .65
    const m = new T.Mesh(rGeos[i % 2], i % 2 ? materials.stoneDark : materials.stoneWarm)
    m.position.set(Math.sin(th) * rr, rand() * .14 + .14, Math.cos(th) * rr)
    m.scale.set(.25 + rand() * .25, .18 + rand() * .16, .22 + rand() * .24)
    m.rotation.set(rand() * .7, rand() * TAU, rand() * .6); m.castShadow = true; m.receiveShadow = true
    tower.add(m)
  }

  // --------------------------------------------------------- ARMILLARY SPHERE
  const armX = 3.05, armZ = -.3
  const armGround = heightAt(armX, armZ)
  const arm = new T.Group()
  arm.position.set(armX, armGround, armZ)
  parent.add(arm)
  const step = new T.Mesh(new T.CylinderGeometry(1.48, 1.64, .36, 24), materials.stone)
  step.position.y = .16; step.castShadow = true; step.receiveShadow = true; arm.add(step)
  const step2 = new T.Mesh(new T.CylinderGeometry(1.1, 1.26, .3, 24), materials.stoneWarm)
  step2.position.y = .48; step2.castShadow = true; step2.receiveShadow = true; arm.add(step2)
  const ped = new T.Mesh(new T.CylinderGeometry(.52, .72, 1.0, 16, 1, false), materials.stoneLight)
  ped.position.y = 1.1; ped.castShadow = true; ped.receiveShadow = true; arm.add(ped)
  for (const [r, tube, yy, mat] of [[.54, .075, 1.62, materials.bronze], [.4, .05, .75, materials.gold]]) {
    const t = new T.Mesh(new T.TorusGeometry(r, tube, 6, 28), mat); t.rotation.x = PI / 2; t.position.y = yy; arm.add(t)
  }
  const armCenter = new T.Vector3(0, 3.22, 0)
  const armillary = new T.Group(); armillary.position.copy(armCenter); arm.add(armillary)
  const armPivots = []
  function armRing(radius, tilt, speed, mat, seed) {
    const pivot = new T.Group(); pivot.rotation.set(...tilt); armillary.add(pivot)
    const spinner = new T.Group(); pivot.add(spinner)
    const torus = new T.Mesh(new T.TorusGeometry(radius, .068, 7, 44), mat); torus.castShadow = true; spinner.add(torus)
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU
      const len = i % 3 === 0 ? .26 : .12
      addBox(spinner, i % 3 === 0 ? materials.gold : materials.bronze, .055, len, .12, Math.cos(a) * (radius + .09 + len * .5), Math.sin(a) * (radius + .09 + len * .5), 0, { bevel: .015, rz: a - PI / 2, cast: true })
    }
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU + .4
      addBox(spinner, materials.bronzeDark, .34, .28, .25, Math.cos(a) * radius, Math.sin(a) * radius, 0, { bevel: .07, rz: a - PI / 2 })
    }
    armPivots.push({ pivot, spinner, speed, phase: seed * 1.7 })
    return pivot
  }
  armRing(1.58, [PI / 2 + .08, 0, .14], .21, materials.bronze, 1)
  armRing(1.42, [.28, .22, .62], -.31, materials.gold, 2)
  armRing(1.26, [1.16, -.22, -.38], .44, materials.bronzeDark, 3)
  // pole, arrow and central sun-orb
  const pole = new T.Group(); pole.rotation.set(.24, .2, -.55); armillary.add(pole)
  const poleMesh = new T.Mesh(new T.CylinderGeometry(.027, .04, 4.45, 6), materials.darkMetal); poleMesh.castShadow = true; pole.add(poleMesh)
  const tip = new T.Mesh(new T.ConeGeometry(.12, .38, 6), materials.gold); tip.position.y = 2.4; pole.add(tip)
  const tip2 = new T.Mesh(new T.ConeGeometry(.10, .32, 6), materials.gold); tip2.position.y = -2.38; tip2.rotation.x = PI; pole.add(tip2)
  const orb = new T.Mesh(new T.IcosahedronGeometry(.36, 2), materials.amberLamp)
  orb.castShadow = false; armillary.add(orb)
  const orbCore = new T.Mesh(new T.IcosahedronGeometry(.18, 1), new T.MeshBasicMaterial({ color: new T.Color('#ffe7b0').multiplyScalar(2.2), transparent: true, opacity: .8, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))
  armillary.add(orbCore)
  // small planets riding two of the rings
  const planets = []
  for (let i = 0; i < 3; i++) {
    const pv = new T.Group()
    const a = i * 2.2 + .6
    const rr = 1.12 + i * .24
    pv.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr)
    const pl = new T.Mesh(new T.IcosahedronGeometry(.09 + i * .013, 1), i === 1 ? materials.cyanLamp : materials.gold)
    pv.add(pl); armillary.add(pv); planets.push({ pv, radius: rr, speed: .5 - i * .17, phase: a })
  }
  // four bronze cradles cradling the bottom of the outer ring
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + PI * .25
    const px = Math.cos(a) * .96, pz = Math.sin(a) * .96
    addBox(arm, materials.bronzeDark, .16, 1.0, .16, px, 1.78, pz, { bevel: .04, rz: -Math.sin(a) * .34, rx: Math.cos(a) * .34, ry: a })
    const knuckle = new T.Mesh(new T.IcosahedronGeometry(.13, 1), materials.gold); knuckle.position.set(px * 1.22, 2.31, pz * 1.22); arm.add(knuckle)
  }

  // -------------------------------------------------------------- TELESCOPE
  const telX = -1.0, telZ = 3.78
  const telGround = heightAt(telX, telZ)
  const tel = new T.Group(); tel.position.set(telX, telGround, telZ); parent.add(tel)
  const tped = new T.Mesh(new T.CylinderGeometry(.62, .8, .32, 16), materials.stoneWarm); tped.position.y = .14; tped.castShadow = true; tped.receiveShadow = true; tel.add(tped)
  const tpost = new T.Mesh(new T.CylinderGeometry(.13, .22, 1.15, 10), materials.stone); tpost.position.y = .88; tpost.castShadow = true; tel.add(tpost)
  const mount = new T.Group(); mount.position.set(0, 1.55, 0); tel.add(mount)
  const dir = new T.Vector3(-.46, .58, .67).normalize()
  mount.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir)
  const tube = new T.Mesh(new T.CylinderGeometry(.17, .25, 2.9, 16, 1, true), materials.bronzeDark); tube.position.y = 1.45; tube.castShadow = true; mount.add(tube)
  const tubeIn = new T.Mesh(new T.CylinderGeometry(.20, .21, 2.55, 16, 1, true), materials.gold); tubeIn.position.y = 1.45; tubeIn.castShadow = false; mount.add(tubeIn)
  for (const y of [.15, .95, 2.58, 2.86]) {
    const band = new T.Mesh(new T.TorusGeometry(.25 - y * .022, .05, 6, 22), y === 2.86 ? materials.gold : materials.bronze); band.rotation.x = PI / 2; band.position.y = y; mount.add(band)
  }
  const lens = new T.Mesh(new T.CircleGeometry(.205, 24), new T.MeshBasicMaterial({ color: new T.Color('#8ae8ff').multiplyScalar(1.8), side: T.DoubleSide, toneMapped: false, transparent: true, opacity: .8 })); lens.position.y = 2.89; lens.rotation.x = -PI / 2; mount.add(lens)
  const eyep = new T.Mesh(new T.CylinderGeometry(.075, .1, .4, 10), materials.darkMetal); eyep.position.y = -.2; mount.add(eyep)
  const pivot = new T.Mesh(new T.SphereGeometry(.23, 12, 8), materials.bronze); mount.add(pivot)
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU + .4
    addBox(tel, materials.bronzeDark, .09, 1.25, .09, Math.cos(a) * .26, .73, Math.sin(a) * .26, { bevel: .025, rz: -Math.cos(a) * .26, rx: Math.sin(a) * .26 })
  }

  // flagstone approach from the bridge side to the tower door
  const bl = findBoundary(OBS, (lx, lz, cfg, m) => insideSub(lx, lz, cfg, m), [0, 0])
  if (bl) {
    addPathSlabs(T, parent, materials, [[bl.lx, bl.lz], [bl.lx * .62 + 1.0, bl.lz * .55], [-.6, 1.4], [-2.25, 2.15]], heightAt, 7, { width: 1.0, spacing: .8 })
  }
  parent.add(hitBox(T, 9.8, 11.5, 9.0, .2, 5.5, .35, 'observatory'))

  return {
    armillary, armPivots, orb, orbCore, planets, lens,
    update(time) {
      armPivots.forEach((p, i) => { p.spinner.rotation.z = time * p.speed + p.phase })
      planets.forEach((pl, i) => {
        const a = pl.phase + time * pl.speed
        pl.pv.position.set(Math.cos(a) * pl.radius, Math.sin(a * .7 + i) * .34, Math.sin(a) * pl.radius)
      })
      orb.scale.setScalar(1 + Math.sin(time * 1.7) * .055)
      orbCore.scale.setScalar(.95 + Math.sin(time * 2.4 + 1) * .12)
      armillary.rotation.y = Math.sin(time * .13) * .12
    },
  }
}

// ===========================================================================
// ARCH ISLAND
// ===========================================================================
export function buildArchIsland({ T, parent, materials, textures, cfg, heightAt }) {
  const rand = mulberry32(6621)
  const yaw = Math.atan2(-cfg.pos[0], -cfg.pos[2])
  const baseY = heightAt(0, 0)
  const gate = new T.Group()
  gate.position.set(0, baseY, 0)
  gate.rotation.y = yaw
  parent.add(gate)
  const pillarX = 2.85
  const springY = 5.62
  const blockMats = [materials.stone, materials.stoneWarm, materials.stone, materials.stoneLight]
  for (const sx of [-pillarX, pillarX]) {
    addBox(gate, materials.stoneDark, 2.05, .42, 2.05, sx, .15, 0, { bevel: .085 })
    addBox(gate, materials.stoneWarm, 1.72, .34, 1.72, sx, .52, 0, { bevel: .07 })
    const levels = 6
    for (let i = 0; i < levels; i++) {
      const h = .73
      const yy = .68 + h * (i + .5)
      const offx = (rand() - .5) * .08 + (i === 0 ? 0 : 0), offz = (rand() - .5) * .09
      const ww = 1.42 - (i === levels - 1 ? .04 : 0)
      addBox(gate, blockMats[(i + (sx > 0 ? 1 : 0)) % blockMats.length], ww, h - .025, 1.44, sx + offx, yy, offz, { bevel: .075, ry: (rand() - .5) * .045 })
      if (i === 2 || i === 4) {
        addBox(gate, materials.bronze, ww + .035, .08, 1.48, sx + offx, yy + h * .5 - .02, offz, { bevel: .025, cast: false })
        addBox(gate, materials.bronzeDark, .64, .3, .04, sx, yy - .06, .745, { bevel: .035, cast: false })
      }
    }
    addBox(gate, materials.stoneLight, 1.72, .3, 1.72, sx, .68 + .73 * levels + .15, 0, { bevel: .07 })
    addBox(gate, materials.gold, 1.46, .055, 1.5, sx, .68 + .73 * levels + .32, 0, { bevel: .02, cast: false })
    // buttresses brace the pillars against the wind
    for (const sz of [-.92, .92]) addBox(gate, materials.stoneDark, .64, 1.35, .55, sx + Math.sign(sx) * .92, .86, sz, { bevel: .075, ry: Math.sign(sx) * -.16 })
    // vertical bronze inlays and two big rune slabs facing the approach
    for (const yy of [2.2, 3.22, 4.25]) {
      addBox(gate, materials.bronzeDark, .56, .092, .07, sx, yy, .71, { bevel: .025, cast: false })
      addBox(gate, materials.gold, .28, .04, .08, sx, yy, .72, { bevel: .015, cast: false })
    }
    ;[[sx - .0, 1.5, 4], [sx, 3.72, 7]].forEach(([gx, gy, gi], k) => {
      const mat = new T.MeshBasicMaterial({ map: textures.runeGlyphs[(gi + (sx > 0 ? 2 : 0)) % 8], color: new T.Color('#6ae3ff').multiplyScalar(1.9), transparent: true, opacity: .5, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })
      const m = new T.Mesh(new T.PlaneGeometry(.42, .56), mat)
      m.position.set(gx, gy, .753); m.renderOrder = 5; gate.add(m)
    })
  }
  // main gate arch, losing its right shoulder
  const archGeos = makeArchPiecesGeometry({ innerR: 2.55, outerR: 3.55, depth: 1.36, count: 13, start: 0, end: PI, skip: [8, 9], gap: .016, bevel: .055, irregular: .16, seed: 29 })
  mergeMesh(gate, archGeos, materials.stone, { cast: true, receive: true }).position.set(0, springY, 0)
  const arcTrims = [[.04, PI * .59], [PI * .84, PI * .985]]
  for (const [a0, a1] of arcTrims) {
    const t1 = new T.Mesh(new T.TorusGeometry(2.59, .07, 7, 42, a1 - a0), materials.gold); t1.rotation.z = a0; t1.position.set(0, springY, .705); t1.castShadow = true; gate.add(t1)
    const t2 = new T.Mesh(new T.TorusGeometry(3.46, .075, 7, 42, a1 - a0), materials.bronzeDark); t2.rotation.z = a0; t2.position.set(0, springY, .705); t2.castShadow = true; gate.add(t2)
    const t3 = t1.clone(); t3.position.z = -.705; gate.add(t3)
  }
  // keystone medallion
  addBox(gate, materials.stoneLight, .9, 1.14, 1.56, 0, springY + 3.05, 0, { bevel: .09 })
  const kMat = new T.MeshBasicMaterial({ map: textures.runeGlyphs[5], color: new T.Color('#75e8ff').multiplyScalar(2.2), transparent: true, opacity: .85, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })
  for (const zz of [.8, -.8]) {
    const med = new T.Mesh(new T.CircleGeometry(.38, 28), kMat); med.position.set(0, springY + 3.05, zz); med.rotation.y = zz > 0 ? 0 : PI; gate.add(med)
  }
  // fractured dangling voussoirs at the shoulder
  const sh = new T.Mesh(new T.TorusGeometry(3.05, .17, 6, 10, .58), materials.stoneWarm)
  sh.rotation.z = PI * .59; sh.rotation.x = .38; sh.position.set(.46, springY - .52, .12); sh.castShadow = true; gate.add(sh)
  // fallen blocks in front and behind
  const rGeos = [displacedRockGeometry(88, 1, [1.2, .8, 1], .32), displacedRockGeometry(89, 1, [1.2, .72, .95], .32)]
  const fallen = [addBox(gate, materials.stoneWarm, 1.05, .7, .82, 3.45, .34, 1.45, { bevel: .085, ry: .4, rz: .18 }), addBox(gate, materials.stone, .72, .56, .68, 2.55, .3, 2.2, { bevel: .085, ry: -.3, rx: .2 })]
  for (let i = 0; i < 9; i++) {
    const m = new T.Mesh(rGeos[i % 2], i % 2 ? materials.stone : materials.stoneDark)
    const ss = .22 + rand() * .36
    if (i < 5) { const sx = rand() > .5 ? 1 : -1; m.position.set(sx * (2.4 + rand() * 1.6), .12 + ss * .3, 1.2 + rand() * 1.5) }
    else { m.position.set((rand() - .5) * 4, .12 + ss * .3, -1.5 - rand() * 1.3) }
    m.scale.set(ss * 1.2, ss * .76, ss); m.rotation.set(rand(), rand() * TAU, rand() * .7); m.castShadow = true; m.receiveShadow = true; gate.add(m)
  }
  // vines curtain the left arch and one pillar
  const verts = []
  const vinePaths = [
    [[-1.0, springY + 2.94, .76], [-.7, springY + 2.15, .78], [-1.05, springY + 1.08, .78], [-.72, springY + .02, .76]],
    [[-2.1, springY + 2.1, .79], [-1.95, springY + 1.3, .8], [-2.3, springY + .4, .8], [-2.05, springY - .45, .8]],
    [[-3.22, springY + 2.1, .78], [-3.45, springY + 1.55, .8], [-3.26, springY + .6, .79]],
    creeperPath(-3.45, 4.3, .77, -3.22, 1.1, .77, .26, 7, 3),
    creeperPath(3.46, .95, .76, 3.2, 2.3, .76, .24, 5, 7),
    [[3.9, 5.0, .2], [4.1, 4.1, .32], [3.85, 3.15, .25], [4.06, 2.2, .32]],
  ]
  addVines(gate, vinePaths, { materials, leafMaterial: materials.leaf, seed: 43, tubeRadius: .04, leafScale: [.3, .52], leafCountPerMeter: 4.7 })
  // moss patches
  for (let i = 0; i < 9; i++) {
    const m = new T.Mesh(new T.IcosahedronGeometry(1, 1), i % 2 ? materials.moss : materials.mossDeep)
    if (i < 5) { const a = lerp(.35, 1.8, rand()); m.position.set(Math.cos(a) * 3.0, springY + Math.sin(a) * 3.0 + .15, .5 + rand() * .2) }
    else { const sx = rand() > .5 ? 1 : -1; m.position.set(sx * (pillarX + (rand() - .5) * .9), .66 + rand() * 1.6, .68) }
    m.scale.set(.22 + rand() * .34, .13 + rand() * .2, .28 + rand() * .2); m.rotation.set(rand() * .5, rand() * TAU, rand() * .4); m.receiveShadow = true; gate.add(m)
  }
  // convert gate-local path points to island-local and sample the true height
  const pathLocal = []
  for (let i = 0; i < 6; i++) {
    const lz = 1.25 + i * .74, lx = (i % 2 ? .12 : -.1) + Math.sin(i * 1.7) * .08
    const wx = Math.cos(yaw) * lx + Math.sin(yaw) * lz
    const wz = -Math.sin(yaw) * lx + Math.cos(yaw) * lz
    pathLocal.push([wx, wz])
  }
  addPathSlabs(T, parent, materials, pathLocal, heightAt, 11, { width: 1.08, spacing: .7 })

  return { gate, yaw, baseY, update(time) {} }
}

// ===========================================================================
// GARDEN ISLAND
// ===========================================================================
export function buildGarden({ T, parent, materials, textures, heightAt }) {
  const rand = mulberry32(7531)
  parent.userData.landmark = 'altar'
  const baseY = heightAt(0, 0)
  const g = new T.Group()
  g.position.set(0, baseY, 0)
  parent.add(g)
  const daisTop = .36
  // circular two-step dais
  const d1 = new T.Mesh(new T.CylinderGeometry(3.12, 3.3, .24, 40, 1, false), materials.stoneWarm)
  d1.position.y = .12; d1.castShadow = true; d1.receiveShadow = true; g.add(d1)
  const d2 = new T.Mesh(new T.CylinderGeometry(2.52, 2.74, .24, 40, 1, false), materials.stoneLight)
  d2.position.y = .26; d2.castShadow = true; d2.receiveShadow = true; g.add(d2)
  const ringTrim = new T.Mesh(new T.TorusGeometry(2.78, .07, 7, 44), materials.bronzeDark); ringTrim.rotation.x = PI / 2; ringTrim.position.y = .255; ringTrim.castShadow = true; g.add(ringTrim)
  // radial stone wedges around the dais
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU + .12
    addBox(g, i % 3 === 0 ? materials.stone : materials.stoneDark, .86, .12, 1.12, Math.cos(a) * 3.45, .14, Math.sin(a) * 3.45, { bevel: .05, ry: -a + PI / 2 })
  }
  // ALTAR — stacked stone drum, bowl, bronze rings, a suspended blossom seed
  const alt = new T.Group(); alt.position.y = daisTop; g.add(alt)
  const aped1 = new T.Mesh(new T.CylinderGeometry(.92, 1.16, .62, 24), materials.stone); aped1.position.y = .31; aped1.castShadow = true; aped1.receiveShadow = true; alt.add(aped1)
  const aped2 = new T.Mesh(new T.CylinderGeometry(1.25, .95, .22, 28), materials.stoneWarm); aped2.position.y = .73; aped2.castShadow = true; aped2.receiveShadow = true; alt.add(aped2)
  const bowl = new T.Mesh(new T.CylinderGeometry(.78, .95, .16, 28), materials.stoneDark); bowl.position.y = .92; alt.add(bowl)
  for (const [r, tube, yy, mat] of [[1.27, .08, .86, materials.bronze], [.86, .05, .5, materials.gold], [.96, .045, 1.02, materials.bronzeDark]]) {
    const t = new T.Mesh(new T.TorusGeometry(r, tube, 7, 36), mat); t.rotation.x = PI / 2; t.position.y = yy; t.castShadow = true; alt.add(t)
  }
  // radial gold inlay petals on the stone top
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + .2
    addBox(alt, materials.gold, .36, .035, .08, Math.cos(a) * .94, 1.015, Math.sin(a) * .94, { bevel: .018, ry: -a + PI / 2, cast: false })
  }
  // runes around the pedestal
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + .2
    const mat = new T.MeshBasicMaterial({ map: textures.runeGlyphs[(i + 1) % 8], color: new T.Color('#ffc9e2').multiplyScalar(1.9), transparent: true, opacity: .72, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })
    const m = new T.Mesh(new T.PlaneGeometry(.3, .42), mat)
    m.position.set(Math.cos(a) * .97, .37, Math.sin(a) * .97); m.rotation.y = -a + PI * .5; alt.add(m)
  }
  const seed = new T.Group(); seed.position.set(0, 1.95, 0); alt.add(seed)
  const seedCore = new T.Mesh(new T.IcosahedronGeometry(.25, 1), materials.pinkLamp); seedCore.scale.y = 1.25; seed.add(seedCore)
  const petalMat = new T.MeshStandardMaterial({ color: '#ffd4e8', emissive: '#ff6ba8', emissiveIntensity: 1.35, roughness: .45, side: T.DoubleSide })
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU
    const petal = new T.Mesh(new T.SphereGeometry(1, 8, 6), petalMat)
    petal.scale.set(.17, .58, .075); petal.position.set(Math.cos(a) * .24, -.05, Math.sin(a) * .24)
    petal.rotation.order = 'YXZ'; petal.rotation.y = -a; petal.rotation.x = -.75
    seed.add(petal)
  }
  const seedRingA = new T.Mesh(new T.TorusGeometry(.66, .032, 6, 34), materials.gold); seedRingA.rotation.x = 1.05; seed.add(seedRingA)
  const seedRingB = new T.Mesh(new T.TorusGeometry(.82, .025, 6, 34), materials.bronze); seedRingB.rotation.x = .28; seedRingB.rotation.y = .7; seed.add(seedRingB)
  const seedHalo = new T.Mesh(new T.PlaneGeometry(1.7, 1.7), new T.MeshBasicMaterial({ map: textures.runeCircle, color: new T.Color('#ff9ecf').multiplyScalar(1.45), transparent: true, opacity: .34, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))
  seedHalo.rotation.x = -PI / 2; seedHalo.position.y = .12; alt.add(seedHalo)
  const gardenLight = new T.PointLight('#ff8fc5', 8, 13, 2); gardenLight.position.set(0, baseY + 2.45, 0); parent.add(gardenLight)

  // six broken garden columns around the dais
  const drumGeo = flutedCylinderGeometry(26, 13, .032)
  const bdGeo = brokenDrumGeometry(19, 26, 13)
  const colDefs = [[.3, 1.28, 11], [1.02, 1.92, 12], [1.76, 1.18, 13], [3.56, 1.66, 14], [4.3, 2.02, 15], [5.12, 1.34, 16]]
  const colGroup = new T.Group(); colGroup.position.y = .18; alt.parent.add(colGroup)
  colDefs.forEach(([a, h, seedN], idx) => {
    const cx = Math.cos(a) * 3.22, cz = Math.sin(a) * 3.22
    const cg = new T.Group(); cg.position.set(cx, 0, cz); colGroup.add(cg)
    addBox(cg, idx % 2 ? materials.stoneWarm : materials.stone, .74, .7, .74, 0, .35, 0, { bevel: .075, ry: a })
    addBox(cg, materials.stoneDark, .53, .16, .53, 0, .78, 0, { bevel: .04, ry: a })
    const broken = idx % 2 === 1
    const nD = Math.max(1, Math.ceil(h / 1.0)); const dh = h / nD
    for (let i = 0; i < nD; i++) {
      const isTop = i === nD - 1
      const mesh = new T.Mesh(broken && isTop ? bdGeo : drumGeo, broken && isTop ? materials.stoneLight : materials.stone)
      mesh.position.set(0, .84 + dh * (i + .5), 0); mesh.scale.set(.23, dh - .025, .23); mesh.rotation.y = rand() * TAU; mesh.castShadow = true; mesh.receiveShadow = true; cg.add(mesh)
    }
    if (broken) {
      const m = new T.Mesh(new T.IcosahedronGeometry(1, 1), materials.mossDeep); m.position.set(.1, .85 + h + .1, .08); m.scale.set(.26, .16, .25); cg.add(m)
    } else {
      addBox(cg, materials.stoneWarm, .64, .18, .64, 0, .84 + h + .09, 0, { bevel: .05, ry: a })
    }
    // a woven/stone lantern crown of flowers at the top of some columns
    if (idx % 3 === 0) {
      const pot = new T.Mesh(new T.CylinderGeometry(.27, .17, .28, 10), materials.stoneDark); pot.position.set(0, .84 + h + .3, 0); cg.add(pot)
    }
  })

  // rose arbor framing the altar from the south (behind it in the Hero View)
  const arbor = new T.Group(); arbor.position.set(0, daisTop, -2.55); g.add(arbor)
  const ar = 2.42, postH = 2.7
  for (const sx of [-ar, ar]) {
    for (let i = 0; i < 3; i++) addBox(arbor, i % 2 ? materials.wood : materials.woodDark, .17, postH / 3 + .01, .17, sx, postH / 6 + i * postH / 3, 0, { bevel: .035, rz: (rand() - .5) * .025 })
    addBox(arbor, materials.stoneDark, .45, .28, .45, sx, .14, 0, { bevel: .055 })
  }
  const archCurve = new T.Mesh(new T.TorusGeometry(ar, .09, 7, 44, PI), materials.woodDark); archCurve.position.y = postH; archCurve.castShadow = true; arbor.add(archCurve)
  const archCurve2 = new T.Mesh(new T.TorusGeometry(ar - .22, .055, 6, 44, PI), materials.wood); archCurve2.position.y = postH; arbor.add(archCurve2)
  for (const yy of [.75, 1.5, 2.25]) addBox(arbor, materials.wood, ar * 2, .07, .08, 0, yy, 0, { bevel: .02, cast: false })
  for (let i = 0; i < 7; i++) {
    const a = lerp(.12, PI - .12, i / 6)
    const bx = Math.cos(a) * ar, by = postH + Math.sin(a) * ar
    addBox(arbor, i % 2 ? materials.wood : materials.woodDark, .075, .075, lerp(.28, .68, Math.sin(a * 1.7) ** 2), bx, by, .25, { bevel: .02, cast: false })
  }
  // diagonal lattice wrapping around the arch
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      addBox(arbor, materials.woodDark, .05, 1.55, .07, sx * (ar - .1 - k * .38), postH + .32, .03, { bevel: .018, rz: sx * (k % 2 ? -.72 : .72), cast: false })
    }
  }
  // climbing roses along the arbor
  const arborVinePaths = []
  for (const sx of [-1, 1]) {
    arborVinePaths.push([new T.Vector3(sx * ar, .1, .1), new T.Vector3(sx * (ar + .04), 1.0, .14), new T.Vector3(sx * (ar - .06), 2.05, .08), new T.Vector3(sx * (ar - .1), postH, .06)])
    for (let k = 0; k < 3; k++) {
      const a0 = k === 0 ? .16 : k === 1 ? .72 : 1.32
      const a1 = a0 + .45
      const pts = []
      for (let i = 0; i <= 5; i++) {
        const a = lerp(a0, a1, i / 5)
        pts.push(new T.Vector3(sx * Math.cos(a) * ar, postH + Math.sin(a) * ar, .04 + Math.sin(i * 2) * .04))
      }
      arborVinePaths.push(pts)
    }
  }
  addVines(arbor, arborVinePaths, { materials, leafMaterial: materials.leaf, seed: 55, tubeRadius: .033, leafScale: [.34, .56], leafCountPerMeter: 8.5, leafGeometryOptions: { flowers: true }, leafColorSet: ['#4e7f3d', '#629341', '#7aa149', '#88aa4e'] })
  // dense blossom clusters attached to the arbor (three colours)
  function scatterArborBlossoms() {
    const count = 130
    const geo = new (T.BufferGeometry)()
    // reuse a 5-petal flower head built inline to avoid extra imports
    const P = []
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU, da = .25
      const L = .18, W = .12
      P.push(0, .02, 0, Math.cos(a - da) * W * .5, .045, Math.sin(a - da) * W * .5, Math.cos(a) * L, .085, Math.sin(a) * L)
      P.push(0, .02, 0, Math.cos(a) * L, .085, Math.sin(a) * L, Math.cos(a + da) * W * .5, .045, Math.sin(a + da) * W * .5)
    }
    geo.setAttribute('position', new T.Float32BufferAttribute(P, 3)); geo.computeVertexNormals()
    const mesh = new T.InstancedMesh(geo, materials.petal, count)
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.userData.role = 'decor'; mesh.frustumCulled = false
    const palette = ['#ff86b6', '#ffb1d0', '#f5d7ff', '#ffe08b', '#fff1d2', '#e4a3ef'].map(c => new T.Color(c))
    const dummy = new T.Object3D(); const c = new T.Color()
    let placed = 0
    for (let i = 0; i < count; i++) {
      let x, y, z
      if (i < 58) {
        const a = rand() * PI
        x = Math.cos(a) * (ar + (rand() - .5) * .6); y = postH + Math.sin(a) * ar + (rand() - .5) * .45; z = (rand() - .5) * .55
      } else if (i < 100) {
        const sx = rand() > .5 ? 1 : -1
        x = sx * (ar + (rand() - .5) * .42); y = rand() * postH * .88 + .2; z = (rand() - .5) * .42
      } else {
        const a = rand() * TAU, rr = 3.0 + rand() * .8
        x = Math.cos(a) * rr; y = .5 + rand() * .5; z = Math.sin(a) * rr
      }
      const sc = lerp(.7, 1.35, rand())
      dummy.position.set(x, y, z); dummy.rotation.set((rand() - .5) * .7, rand() * TAU, (rand() - .5) * .6); dummy.scale.setScalar(sc); dummy.updateMatrix(); mesh.setMatrixAt(placed, dummy.matrix)
      c.copy(palette[Math.floor(rand() * palette.length)]).multiplyScalar(lerp(.88, 1.05, rand())); mesh.setColorAt(placed, c); placed++
    }
    mesh.count = placed; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true
    arbor.add(mesh)
  }
  scatterArborBlossoms()

  // two simple stone benches facing the altar
  for (const sx of [-1, 1]) {
    const bx = sx * 4.36, bz = .85
    const bh = heightAt(bx, bz) - baseY
    const bg = new T.Group(); bg.position.set(bx, bh, bz); bg.rotation.y = -sx * 1.0 + PI / 2; g.add(bg)
    addBox(bg, materials.stone, 1.8, .19, .58, 0, .62, 0, { bevel: .06 })
    for (const lx of [-.64, .64]) addBox(bg, materials.stoneDark, .3, .55, .48, lx, .275, 0, { bevel: .065 })
    // cushions of moss
    const m = new T.Mesh(new T.IcosahedronGeometry(1, 1), materials.moss); m.position.set(sx * .15, .77, 0); m.scale.set(.62, .09, .2); bg.add(m)
  }
  // low broken garden wall arcs around part of the perimeter
  for (let i = 0; i < 10; i++) {
    const a = lerp(.35, 1.8, i / 9)
    const rr = 6.25
    const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr
    if (!Number.isFinite(heightAt(lx, lz))) continue
    const yy = heightAt(lx, lz) - baseY
    addBox(g, i % 3 === 0 ? materials.stoneWarm : materials.stoneMoss, .95, .26 + (i % 3) * .09, .36, lx, yy + .22, lz, { bevel: .06, ry: -a + PI / 2, rz: (rand() - .5) * .05 })
  }
  // entrance path from the bridge landing toward the dais (north-east side)
  const bl = findBoundary(GARDEN, (lx, lz, cfg, m) => insideSub(lx, lz, cfg, m), [0, 0])
  const pathPts = []
  if (bl) {
    pathPts.push([bl.lx, bl.lz])
    const mid = T.MathUtils.clamp(bl.lx * .62, -5.0, -1.2)
    pathPts.push([mid, bl.lz * .73], [mid + .6, bl.lz * .32], [-1.65, -2.42])
    addPathSlabs(T, parent, materials, pathPts, heightAt, 19, { width: .95, spacing: .7 })
  }
  // a pair of stone flower urns by the path
  for (const [ux, uz] of [[-3.9, -2.7], [-3.25, -3.55]]) {
    const uh = heightAt(ux, uz) - baseY
    if (!Number.isFinite(uh)) continue
    const urn = new T.Group(); urn.position.set(ux, uh, uz); g.add(urn)
    const pot = new T.Mesh(new T.CylinderGeometry(.46, .28, .54, 12, 1, false), materials.stoneWarm); pot.position.y = .27; pot.castShadow = true; pot.receiveShadow = true; urn.add(pot)
    const lip = new T.Mesh(new T.TorusGeometry(.45, .07, 6, 20), materials.bronze); lip.rotation.x = PI / 2; lip.position.y = .55; urn.add(lip)
  }

  parent.add(hitSphere(T, 2.8, 0, baseY + 2.35, 0, 'altar'))

  return {
    garden: g, arbor, seed, seedCore, seedRingA, seedRingB, seedHalo, gardenLight, petalMat,
    update(time) {
      seed.position.y = 1.95 + Math.sin(time * 1.25) * .15
      seed.rotation.y = time * .42
      seedRingA.rotation.z = time * .55
      seedRingB.rotation.z = -time * .36
      seedCore.scale.set(1 + Math.sin(time * 2.1) * .05, 1.25 + Math.sin(time * 2.1) * .06, 1 + Math.sin(time * 2.1) * .05)
      seedHalo.rotation.z = time * .08
    },
  }
}

// ===========================================================================
// BRIDGES, ROPE BRIDGE AND FLOATING STEPS
// ===========================================================================
export function buildConnectives({ T, parent, materials, textures, mainHeightAt, heightAtObs, heightAtArch, heightAtGarden }) {
  const group = new T.Group()
  group.name = 'bridges_and_steps'
  group.userData.sceneRole = 'bridge'
  parent.add(group)
  const rand = mulberry32(9202)

  // helper to find boundary points on the main island toward a world target
  const rBoundary = (insideFn, cfg, target) => {
    const sx = cfg.pos[0] - target[0], sz = cfg.pos[2] - target[1]
    const len = Math.hypot(sx, sz)
    let best = null
    for (let i = 1; i <= 120; i++) {
      const d = len * i / 120
      const lx = sx / len * d, lz = sz / len * d
      if (insideFn(lx, lz, cfg, .025)) best = { x: lx, z: lz }
      else break
    }
    return best
  }

  // --------------------------------------------------------- ROPE BRIDGE
  const gm = findMainBoundary([GARDEN.pos[0], GARDEN.pos[2]])
  const gb = rBoundary(insideSub, GARDEN, [gm.x, gm.z])
  const A = new T.Vector3(gm.x, mainHeightAt(gm.x, gm.z) + .13, gm.z)
  const B = new T.Vector3(GARDEN.pos[0] + gb.x, GARDEN.pos[1] + gardenHeightAt(gb.x, gb.z) + .13, GARDEN.pos[2] + gb.z)
  const dx = B.x - A.x, dz = B.z - A.z, dist = Math.hypot(dx, dz)
  const yaw = Math.atan2(dx, dz)
  const perp = new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
  const sag = .68
  const deckAt = t => lerp(A.y, B.y, t) - sag * 4 * t * (1 - t)
  const deck = new T.Group(); group.add(deck)
  function addDeckBox(w, h, d, x, y, z, mat, slope, roll = 0, bevel = .035, cast = true) {
    const m = addBox(deck, mat, w, h, d, x, y, z, { bevel, cast })
    m.rotation.order = 'YXZ'; m.rotation.set(-Math.atan2(slope, 1), yaw, roll)
    return m
  }
  // abutment blocks on both lands
  for (const [P, side] of [[A, -1], [B, 1]]) {
    const m = addBox(deck, materials.stoneDark, 2.15, .42, .95, P.x, P.y - .2, P.z, { bevel: .08, ry: yaw })
  }
  const plankCount = 25
  for (let i = 0; i < plankCount; i++) {
    const t = (i + .5) / plankCount
    const slope = (deckAt(t + .01) - deckAt(t - .01)) / (dist * .02)
    if (i === 11) continue // one missing plank, exposing the drop below
    const px = lerp(A.x, B.x, t), pz = lerp(A.z, B.z, t), py = deckAt(t)
    const mat = i % 5 === 0 ? materials.woodDark : materials.wood
    addDeckBox(1.78 * lerp(.95, 1.02, rand()), .105, .36 * lerp(.9, 1.04, rand()), px, py, pz, mat, slope, (rand() - .5) * .035, .03)
  }
  // anchor posts
  const posts = []
  for (const [P, t0] of [[A, 0], [B, 1]]) {
    for (const side of [-1, 1]) {
      const px = P.x + perp.x * .98 * side, pz = P.z + perp.z * .98 * side
      const gy = P.y - .14
      addBox(deck, materials.woodDark, .2, 2.2, .2, px, gy + 1.0, pz, { bevel: .04, ry: yaw, rz: side * .025 })
      addBox(deck, materials.stoneDark, .46, .3, .46, px, gy + .11, pz, { bevel: .06, ry: yaw })
      addBox(deck, materials.bronze, .25, .11, .25, px, gy + 2.06, pz, { bevel: .035, ry: yaw })
      posts.push(new T.Vector3(px, gy + 1.75, pz))
    }
    // top crossbar between the posts
    addBox(deck, materials.woodDark, 2.2, .15, .16, P.x, P.y + 2.0, P.z, { bevel: .035, ry: yaw })
    // hanging lantern
    const lx = P.x, lz = P.z
    addBox(deck, materials.bronzeDark, .25, .34, .25, lx, P.y + 1.7, lz, { bevel: .045, ry: yaw })
    const lamp = new T.Mesh(new T.OctahedronGeometry(.12, 0), materials.amberLamp); lamp.position.set(lx, P.y + 1.68, lz); lamp.scale.y = 1.25; deck.add(lamp)
    addBox(deck, materials.iron, .08, .3, .08, lx, P.y + 1.95, lz, { bevel: .02, cast: false })
  }
  // side ropes: start at left post top, curve with the deck sag, end at right post top
  const ropeCurves = []
  const ropeGeos = []
  for (const side of [-1, 1]) {
    const pts = []
    for (let k = 0; k <= 6; k++) {
      const t = k / 6
      const ex = lerp(A.x, B.x, t) + perp.x * .96 * side
      const ez = lerp(A.z, B.z, t) + perp.z * .96 * side
      const extra = .15 * 4 * t * (1 - t)
      pts.push(new T.Vector3(ex, deckAt(t) + 1.28 + extra, ez))
    }
    const curve = new T.CatmullRomCurve3(pts, false, 'centripetal', .35)
    ropeCurves.push(curve)
    ropeGeos.push(taperedTubeGeometry(curve, t => .038, 32, 6, [1, 3]))
    // vertical suspenders
    for (let k = 0; k < 10; k++) {
      const t = (k + .65) / 10.6
      const rp = curve.getPointAt(t)
      const dk = new T.Vector3(lerp(A.x, B.x, t) + perp.x * .9 * side, deckAt(t) + .06, lerp(A.z, B.z, t) + perp.z * .9 * side)
      ropeGeos.push(taperedTubeGeometry(new T.CatmullRomCurve3([rp, dk], false, 'centripetal', .3), () => .018, 2, 5, [1, 1]))
    }
  }
  mergeMesh(deck, ropeGeos, materials.rope, { cast: false, receive: false })

  // ------------------------------------------------------- BROKEN STONE BRIDGE
  const sm = findMainBoundary([ARCH.pos[0], ARCH.pos[2]])
  const sb = rBoundary(insideSub, ARCH, [sm.x, sm.z])
  const SA = new T.Vector3(sm.x, mainHeightAt(sm.x, sm.z) + .18, sm.z)
  const SB = new T.Vector3(ARCH.pos[0] + sb.x, ARCH.pos[1] + archHeightAt(sb.x, sb.z) + .18, ARCH.pos[2] + sb.z)
  // Leave a little breathing room from the rim boulders on both cliffs; the
  // abutment blocks still overlap the island edge so the connection reads.
  {
    const lx = SB.x - SA.x, lz = SB.z - SA.z, ll = Math.hypot(lx, lz) || 1
    SA.x += lx / ll * .48; SA.z += lz / ll * .48; SA.y = mainHeightAt(SA.x, SA.z) + .18
    SB.x -= lx / ll * .28; SB.z -= lz / ll * .28
    SB.y = ARCH.pos[1] + archHeightAt(SB.x - ARCH.pos[0], SB.z - ARCH.pos[2]) + .18
  }
  const sdx = SB.x - SA.x, sdz = SB.z - SA.z, sdist = Math.hypot(sdx, sdz)
  const syaw = Math.atan2(sdx, sdz)
  const sp = new T.Vector3(Math.cos(syaw), 0, -Math.sin(syaw))
  const stoneBridge = new T.Group(); group.add(stoneBridge)
  const nSlabs = Math.max(8, Math.round(sdist / 1.2))
  const slabLen = sdist / nSlabs
  const skipSlabs = new Set([Math.floor(nSlabs * .48), Math.floor(nSlabs * .48) + 1])
  const present = []
  function sdeckAt(t) { return lerp(SA.y, SB.y, t) - .24 * 4 * t * (1 - t) }
  for (let i = 0; i < nSlabs; i++) {
    if (skipSlabs.has(i)) continue
    const t = (i + .5) / nSlabs
    const px = lerp(SA.x, SB.x, t), pz = lerp(SA.z, SB.z, t), py = sdeckAt(t) - .16
    const slope = (sdeckAt(t + .01) - sdeckAt(t - .01)) / (sdist * .02)
    const tilted = i === Math.floor(nSlabs * .48) + 2
    const m = addBox(stoneBridge, i % 3 === 0 ? materials.stoneWarm : materials.stone, 2.26 - (i % 2) * .06, .31, slabLen - .055, px, py, pz, { bevel: .07 })
    m.rotation.order = 'YXZ'; m.rotation.set(-Math.atan2(slope, 1) + (tilted ? .25 : 0), syaw, (rand() - .5) * .03)
    present.push(i)
    // aged parapet blocks on both edges
    for (const side of [-1, 1]) {
      if ((i + (side > 0 ? 1 : 0)) % 3 === 2) continue
      const ox = px + sp.x * 1.07 * side, oz = pz + sp.z * 1.07 * side
      const rail = addBox(stoneBridge, i % 2 ? materials.stoneWarm : materials.stoneMoss, .34, .52 + (i % 3) * .09, slabLen * .9, ox, py + .39, oz, { bevel: .06 })
      rail.rotation.order = 'YXZ'; rail.rotation.set(-Math.atan2(slope, 1), syaw, (rand() - .5) * .06)
    }
  }
  // abutments and broken piers
  addBox(stoneBridge, materials.stoneDark, 2.7, .68, 1.05, SA.x, SA.y - .33, SA.z, { bevel: .095, ry: syaw })
  addBox(stoneBridge, materials.stoneDark, 2.7, .68, 1.05, SB.x, SB.y - .33, SB.z, { bevel: .095, ry: syaw })
  for (const t of [.2, .8]) {
    const px = lerp(SA.x, SB.x, t), pz = lerp(SA.z, SB.z, t), py = sdeckAt(t) - .42
    for (let k = 0; k < 3; k++) {
      addBox(stoneBridge, k % 2 ? materials.stoneDark : materials.stone, 1.24 - k * .16, .68, .95 - k * .1, px, py - k * .7, pz, { bevel: .075, ry: syaw + k * .05, rz: k === 2 ? .06 : 0 })
    }
  }
  // broken protruding iron / bronze tie rods at the gap
  const gapStart = Math.min(...[...skipSlabs]) / nSlabs
  const gapEnd = (Math.max(...[...skipSlabs]) + 1) / nSlabs
  for (const t of [gapStart, gapEnd]) {
    for (const side of [-1, 1]) {
      const px = lerp(SA.x, SB.x, t) + sp.x * .72 * side, pz = lerp(SA.z, SB.z, t) + sp.z * .72 * side, py = sdeckAt(t) - .08
      const rod = addBox(stoneBridge, materials.bronzeDark, .065, .065, .9, px + sdx / sdist * (t === gapStart ? .35 : -.35), py, pz + sdz / sdist * (t === gapStart ? .35 : -.35), { bevel: .018, ry: syaw, rx: t === gapStart ? .28 : -.24 })
      rod.castShadow = false
    }
  }
  // rubble and tangled roots hanging in the gap
  for (let k = 0; k < 7; k++) {
    const m = new T.Mesh(displacedRockGeometry(700 + k, 1, [1.1, .8, .9], .36), k % 2 ? materials.stoneDark : materials.stoneWarm)
    const t = lerp(gapStart, gapEnd, rand())
    m.position.set(lerp(SA.x, SB.x, t) + (rand() - .5) * .8, sdeckAt(t) - .8 - rand() * 2.8, lerp(SA.z, SB.z, t) + (rand() - .5) * .8)
    const s = .18 + rand() * .28; m.scale.set(s * 1.2, s * .8, s); m.rotation.set(rand() * 2, rand() * TAU, rand() * 2); m.castShadow = true; stoneBridge.add(m)
  }
  const gapMidX = lerp(SA.x, SB.x, (gapStart + gapEnd) / 2), gapMidZ = lerp(SA.z, SB.z, (gapStart + gapEnd) / 2)
  const gapVines = []
  for (let k = 0; k < 4; k++) {
    const side = k % 2 ? 1 : -1
    const px = lerp(SA.x, SB.x, gapStart + .02) + sp.x * .9 * side, pz = lerp(SA.z, SB.z, gapStart + .02) + sp.z * .9 * side
    gapVines.push([[px, sdeckAt(gapStart) - .2, pz], [px + sp.x * .16 * side, sdeckAt(gapStart) - 1.1, pz + sp.z * .16 * side], [px - sp.x * .1 * side, sdeckAt(gapStart) - 2.2, pz - sp.z * .1 * side], [px + sp.x * .08 * side, sdeckAt(gapStart) - 3.1, pz + sp.z * .08 * side]])
  }
  for (let k = 0; k < 3; k++) {
    const side = k % 2 ? 1 : -1
    const px = lerp(SA.x, SB.x, gapEnd - .02) + sp.x * .85 * side, pz = lerp(SA.z, SB.z, gapEnd - .02) + sp.z * .85 * side
    gapVines.push([[px, sdeckAt(gapEnd) - .2, pz], [px - sp.x * .13 * side, sdeckAt(gapEnd) - .95, pz - sp.z * .13 * side], [px + sp.x * .08 * side, sdeckAt(gapEnd) - 1.9, pz + sp.z * .08 * side]])
  }
  addVines(stoneBridge, gapVines, { materials, leafMaterial: materials.leaf, seed: 73, tubeRadius: .035, leafScale: [.26, .44], leafCountPerMeter: 4.6 })

  // ------------------------------------------------------ FLOATING STONE STEPS
  const om = findMainBoundary([OBS.pos[0], OBS.pos[2]])
  const ob = rBoundary(insideSub, OBS, [om.x, om.z])
  const OA = new T.Vector3(om.x, mainHeightAt(om.x, om.z) + .16, om.z)
  const OB = new T.Vector3(OBS.pos[0] + ob.x, OBS.pos[1] + obsHeightAt(ob.x, ob.z) + .16, OBS.pos[2] + ob.z)
  const odx = OB.x - OA.x, odz = OB.z - OA.z, odist = Math.hypot(odx, odz)
  const oyaw = Math.atan2(odx, odz)
  const steps = []
  const stepGroup = new T.Group(); group.add(stepGroup)
  for (let i = 0; i < 7; i++) {
    const t = lerp(.1, .9, i / 6)
    const ease = t * t * (3 - 2 * t)
    const x = lerp(OA.x, OB.x, t), z = lerp(OA.z, OB.z, t)
    const y = lerp(OA.y + .12, OB.y + .16, ease) + Math.sin(t * PI) * .35
    const mat = i % 3 === 0 ? materials.stoneWarm : i % 3 === 1 ? materials.stone : materials.stoneLight
    const slab = new T.Mesh(roundedBlockGeometry(2.05, .34, 1.28, .12, .26), mat)
    slab.position.set(x, y, z); slab.rotation.set((rand() - .5) * .05, oyaw + (rand() - .5) * .16, (rand() - .5) * .09)
    slab.castShadow = true; slab.receiveShadow = true; stepGroup.add(slab)
    if (i % 2 === 0) {
      const cap = new T.Mesh(new T.IcosahedronGeometry(1, 1), materials.moss); cap.scale.set(.72, .13, .48); cap.position.y = .22; cap.rotation.y = rand() * TAU; slab.add(cap)
    }
    if (i % 2 === 1) {
      const g = addBox(slab, materials.cyanLamp, .52, .035, .14, .2, -.18, .1, { bevel: .015, cast: false })
      g.receiveShadow = false
    }
    const chip = new T.Mesh(displacedRockGeometry(55 + i, 1, [1.1, .8, .9], .36), materials.rockDark)
    chip.position.set(-.52, -.36, .22); chip.scale.set(.36, .26, .32); chip.rotation.set(rand(), rand() * TAU, rand()); chip.castShadow = true; slab.add(chip)
    steps.push({ slab, baseY: y, phase: i * .9, x, z })
  }
  // a few small stepping rune supports drifting under the middle steps
  for (const i of [1, 3, 5]) {
    const st = steps[i]
    const glyph = new T.Mesh(new T.PlaneGeometry(.5, .5), new T.MeshBasicMaterial({ map: textures.runeGlyphs[i % 8], color: new T.Color('#79e7ff').multiplyScalar(1.9), transparent: true, opacity: .55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false }))
    glyph.rotation.x = PI / 2; glyph.position.set(st.x, st.baseY - .24, st.z); stepGroup.add(glyph)
  }
  // start / end gateway markers: two small bronze-capped pylons on the main side
  const startY = mainHeightAt(OA.x, OA.z)
  for (const side of [-1, 1]) {
    const px = OA.x + Math.cos(oyaw) * .98 * side - odx / odist * .55, pz = OA.z - Math.sin(oyaw) * .98 * side - odz / odist * .55
    addBox(group, materials.stone, .48, .95, .48, px, startY + .34, pz, { bevel: .065, ry: oyaw })
    addBox(group, materials.bronze, .58, .11, .58, px, startY + .86, pz, { bevel: .035, ry: oyaw })
    const crystalTip = new T.Mesh(new T.OctahedronGeometry(.11, 0), materials.cyanLamp); crystalTip.position.set(px, startY + 1.1, pz); crystalTip.scale.y = 1.45; group.add(crystalTip)
  }

  const info = {
    rope: { A: A.toArray(), B: B.toArray(), dist },
    stone: { A: SA.toArray(), B: SB.toArray(), dist: sdist },
    steps: { A: OA.toArray(), B: OB.toArray(), dist: odist },
  }

  return {
    group, deck, stoneBridge, stepGroup, steps, info,
    update(time) {
      for (const s of steps) s.slab.position.y = s.baseY + Math.sin(time * .62 + s.phase) * .055
    },
  }
}
