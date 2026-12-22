// Original owl-griffin sentinels guarding the portal. Carved stone, gilded collars, sleeping rune eyes.
import * as THREE from 'three'
import {
  addBox, addCyl, addSphere, addTorus, addPlane, makeInstanced, makeRuneTexture, rng, TAU, DEG, clamp, lerp,
  UNIT_BOX, cachedGeometry, addTorus as torus, UNIT_CYL,
} from './dungeon-core.js'
import { makeGlowSprite } from './dungeon-fx.js'

function addBeak(T, M, parent, x, y, z, mat) {
  const geo = cachedGeometry('owlBeak', () => new T.ConeGeometry(.105, .27, 6, 1))
  const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = Math.PI / 2 + .18; m.rotation.z = Math.PI; m.castShadow = m.receiveShadow = true; parent.add(m); return m
}

export function createGuardian(ctx, def, index = 0) {
  const { T, M, groups } = ctx
  const parent = groups.guardian_statues
  const root = new T.Group(); root.name = 'owl_griffin_' + (index ? 'right' : 'left')
  root.position.set(def.x, 0.62, def.z); root.rotation.y = def.rotY; parent.add(root)
  // tiered octagonal plinth with brass rims and rune tablets on each facet
  addCyl(root, .86, .96, .12, M.stoneDark, 0, .06, 0, { seg: 8 })
  addCyl(root, .74, .84, .17, M.stoneGold, 0, .205, 0, { seg: 8 })
  addCyl(root, .64, .72, .10, M.stonePurple, 0, .34, 0, { seg: 8 })
  addTorus(root, .71, .035, M.brass, 0, .295, 0, { rot: [Math.PI / 2, 0, 0], seg: 28, tubeSeg: 7 })
  addTorus(root, .58, .026, M.gold, 0, .395, 0, { rot: [Math.PI / 2, 0, 0], seg: 24, tubeSeg: 6 })
  for (let i = 0; i < 8; i++) addSphere(root, .052, M.gold, Math.cos(i * Math.PI / 4 + Math.PI / 8) * .75, .29, Math.sin(i * Math.PI / 4 + Math.PI / 8) * .75, { cast: false, scale: [1, .6, 1] })
  const goldenRune = new T.Color('#b992ff').multiplyScalar(2.05)
  const dimRune = goldenRune.clone().multiplyScalar(.14)
  const plinthMats = []
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + Math.PI / 8
    const mat = new T.MeshBasicMaterial({ map: makeRuneTexture(40 + i + index * 8, 1), color: dimRune.clone(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false })
    const p = addPlane(root, .17, .18, mat, Math.cos(a) * .655, .215, Math.sin(a) * .655, { rot: [0, Math.PI / 2 - a, 0] }); p.userData.noBatch = true; plinthMats.push(mat)
  }
  const body = new T.Group(); body.name = 'guardian_body'; body.position.y = .39; body.userData.dynamic = true; root.add(body)
  const stone = M.stonePurple, lightStone = M.stoneLight, trim = M.stoneGold, gold = M.gold
  // --- seated lion-griffin body
  addSphere(body, .46, stone, 0, .38, -.22, { hi: true, scale: [1, .98, 1.08] })
  addSphere(body, .35, stone, 0, .58, .17, { hi: true, scale: [1, 1.07, .84] })
  addSphere(body, .3, lightStone, 0, .55, .35, { scale: [.93, 1.05, .45] })
  // chest feather bib, carved in three overlapping plates
  for (let i = 0; i < 3; i++) addSphere(body, .15 - i * .03, i % 2 ? lightStone : stone, 0, .79 - i * .14, .48 - i * .025, { scale: [1.25, .72, .34] })
  addTorus(body, .265, .042, gold, 0, .86, .22, { rot: [Math.PI / 2 + .15, 0, 0], seg: 24, tubeSeg: 7 })
  addSphere(body, .064, M.glassViolet, 0, .86, .49, { hi: true, scale: [1, 1.15, .55], cast: false })
  // front legs and paws with three toes and gilded claws
  for (const sx of [-1, 1]) {
    addCyl(body, .105, .13, .58, stone, sx * .245, .34, .34, { seg: 12 })
    addTorus(body, .117, .03, trim, sx * .245, .55, .34, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 6 })
    addTorus(body, .126, .032, gold, sx * .245, .15, .35, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 6 })
    addBox(body, .27, .13, .36, stone, sx * .245, .08, .46, { sharp: false })
    for (let k = -1; k <= 1; k++) {
      addSphere(body, .072, lightStone, sx * .245 + k * .082, .055, .63, { scale: [.82, .72, 1.25], cast: true })
      addSphere(body, .035, gold, sx * .245 + k * .082, .038, .71, { cast: false, scale: [.8, .8, 1.3] })
    }
    // haunch and tucked back paw
    addSphere(body, .3, stone, sx * .31, .28, -.24, { scale: [.9, .95, 1] })
    addBox(body, .24, .11, .3, stone, sx * .36, .055, .02, { rot: [0, sx * .12, 0] })
    addSphere(body, .07, lightStone, sx * .36, .045, .17, { scale: [.95, .7, 1.15] })
    addSphere(body, .036, gold, sx * .36, .035, .25, { cast: false })
  }
  // curled lion tail
  const tail = new T.Group(); body.add(tail)
  for (let i = 0; i < 5; i++) { const a = i * .58; addSphere(tail, .115 - i * .012, i % 2 ? lightStone : stone, -.24 - Math.sin(a) * .22, .12 + i * .04, -.57 - Math.cos(a) * .24 + i * .03, { scale: [.95, .85, 1.15] }) }
  addSphere(tail, .14, lightStone, -.44, .34, -.47, { scale: [.95, 1.1, .95] })
  for (let i = 0; i < 4; i++) addSphere(tail, .055, trim, -.5 - i * .04, .38 + i * .06, -.4 + i * .02, { scale: [.7, 1.25, .8] })
  // --- carved wings (move on awakening)
  const wings = []
  for (const sx of [-1, 1]) {
    const wg = new T.Group(); wg.position.set(sx * .26, .8, -.2); wg.rotation.set(.15, sx * .32, sx * .12); wg.userData.dynamic = true; body.add(wg)
    for (let k = 0; k < 5; k++) {
      const len = .65 - k * .075
      addBox(wg, .145, len, .105, k % 2 ? lightStone : stone, sx * (.05 + k * .095), .05 - k * .065, -.07 - k * .055, { rot: [.27 - k * .07, sx * -.24, sx * (.2 + k * .11)] })
      addSphere(wg, .063, k === 0 ? gold : trim, sx * (.05 + k * .095) + sx * .045, .05 - k * .065 - len * .36, -.07 - k * .055 - .1, { cast: false, scale: [.8, 1.3, .7] })
    }
    // shoulder plate with three gold studs
    addSphere(wg, .19, stone, 0, .07, 0, { scale: [1, .95, .83] })
    for (let k = 0; k < 3; k++) addSphere(wg, .036, gold, sx * .06 * k, .11 - k * .025, .13, { cast: false })
    wings.push(wg)
  }
  // --- large owl head with facial discs, tufts, crown and sleeping rune eyes
  const head = new T.Group(); head.name = 'guardian_head'; head.position.set(0, 1.2, .26); head.userData.dynamic = true; body.add(head)
  addSphere(head, .35, stone, 0, 0, 0, { hi: true, scale: [1.06, .95, 1.0] })
  addSphere(head, .25, lightStone, 0, -.03, .2, { hi: true, scale: [1.13, .95, .62] })
  const eyeMat = new T.MeshStandardMaterial({ color: '#171327', roughness: .26, metalness: .35, emissive: '#7757ff', emissiveIntensity: 0.04 })
  for (const sx of [-1, 1]) {
    addSphere(head, .19, lightStone, sx * .148, .035, .255, { // carved facial disc
      hi: true, scale: [1, 1.08, .42],
    })
    addTorus(head, .115, .031, gold, sx * .148, .035, .372, { seg: 24, tubeSeg: 7 })
    addTorus(head, .085, .012, trim, sx * .148, .035, .395, { seg: 20, tubeSeg: 5, cast: false })
    addSphere(head, .079, eyeMat, sx * .148, .035, .405, { hi: true, scale: [1, 1, .56], cast: false })
    addSphere(head, .032, M.ink, sx * .148, .035, .456, { scale: [.38, 1.35, .45], cast: false })
    addSphere(head, .014, M.runeBlue, sx * .148 + .044, .085, .455, { cast: false })
    // expressive brow, tilted inward
    addBox(head, .25, .06, .12, stone, sx * .155, .19, .315, { rot: [0, 0, -sx * .26] })
    addSphere(head, .036, gold, sx * .245, .235, .31, { cast: false })
    // tall owl ear tufts
    const earGeo = cachedGeometry('owlEarTuft', () => new T.ConeGeometry(.105, .32, 6, 1))
    const ear = new T.Mesh(earGeo, stone); ear.position.set(sx * .25, .32, .05); ear.rotation.z = sx * -.33; ear.rotation.x = -.1; ear.castShadow = true; head.add(ear)
    addSphere(head, .052, gold, sx * .31, .45, .045, { cast: false })
  }
  addBeak(T, M, head, 0, -.09, .47, trim)
  // small forehead rune and crown band
  addTorus(head, .225, .044, gold, 0, .13, -.02, { rot: [Math.PI / 2 + .06, 0, 0], seg: 26, tubeSeg: 7 })
  for (let i = -2; i <= 2; i++) { const a = i * .28; addBox(head, .05, .13 + (i === 0 ? .04 : 0), .055, trim, Math.sin(a) * .29, .39 + Math.cos(a) * .03, .14 + Math.cos(a) * .04, { rot: [0, 0, -a * .61] }); addSphere(head, .026, gold, Math.sin(a) * .34, .47, .15, { cast: false }) }
  addSphere(head, .04, M.glassViolet, 0, .31, .25, { cast: false, hi: true, scale: [1, 1.1, .55] })
  // forehead feather mark
  for (let i = 0; i < 3; i++) addSphere(head, .055 - i * .01, i % 2 ? lightStone : stone, 0, .23 - i * .085, .31 + i * .02, { scale: [1.1, .6, .4] })
  const runeBright = new T.Color('#c29cff').multiplyScalar(2.2)
  const runeDim = runeBright.clone().multiplyScalar(.12)
  const chestMat = new T.MeshBasicMaterial({ map: makeRuneTexture(22 + index * 5, 2), color: runeDim.clone(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false })
  const chestRune = addPlane(body, .235, .28, chestMat, 0, .6, .57, { rot: [-.08, 0, 0] }); chestRune.userData.noBatch = true
  const glow = makeGlowSprite('#9f7eff', 1.45, 0); glow.position.set(0, 1.25, .55); body.add(glow)
  const glow2 = makeGlowSprite('#a98cff', .8, 0); glow2.position.set(0, 2.05, .58); body.add(glow2)
  const rig = {
    group: root, body, head, wings, eyeMat, chestMat, plinthMats, glow, glow2, index,
    eyeBase: .04, power: 0, target: 0,
    update(t, power) {
      rig.power = clamp(power)
      const p = rig.power
      const pulse = .82 + .18 * Math.sin(t * 2.3 + index * 1.7)
      rig.eyeMat.emissiveIntensity = .04 + p * 2.4 * pulse
      chestMat.color.copy(runeDim).lerp(runeBright, p * pulse)
      for (const m of plinthMats) m.color.copy(dimRune).lerp(goldenRune, p * (.7 + .3 * Math.sin(t * 1.5 + index)))
      glow.material.opacity = p * .34 * pulse; glow2.material.opacity = p * .24 * pulse
      head.rotation.x = -.055 + .02 * p - p * .07 + Math.sin(t * .7 + index) * .012 * (0.25 + p)
      head.rotation.z = Math.sin(t * .45 + index) * .022 * (0.3 + p)
      wings[0].rotation.z = .12 + p * .26 + Math.sin(t * 1.1 + index) * .022 * p
      wings[1].rotation.z = -.12 - p * .26 - Math.sin(t * 1.1 + index) * .022 * p
      wings[0].rotation.y = .32 - p * .18; wings[1].rotation.y = -.32 + p * .18
      body.position.y = .39 + Math.sin(t * .7 + index) * .008 * (0.3 + p)
      root.position.y = .62 + Math.sin(t * .8 + index * .9) * .006 * p
    },
    snap(power) { rig.power = clamp(power); rig.update(0, rig.power) },
  }
  rig.update(0, 0)
  return rig
}
