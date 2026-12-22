// Crystal Grotto — a marginal cavern garden beyond the vault that turns the north-east plinth into a designed landscape.
import * as THREE from 'three'
import {
  addBox, addCyl, addSphere, addTorus, addPlane, addBeam, makeInstanced, makeRuneTexture,
  rng, TAU, cachedGeometry, clamp,
} from './dungeon-core.js'
import { makeGlowSprite } from './dungeon-fx.js'

const T = THREE

export function buildGrotto(ctx) {
  const { T, M, scene } = ctx
  const g = new T.Group(); g.name = 'crystal_grotto'; g.userData.zoneId = 'grotto'; scene.add(g)
  const r = rng(8807)
  const groundY = 0.0

  // --- irregular dark pool with a faint teal sheen
  const pool = addCyl(g, 1.0, 1.0, .028, new T.MeshStandardMaterial({ color: '#0a3943', roughness: .1, metalness: .42, transparent: true, opacity: .86, emissive: '#0b414b', emissiveIntensity: .42 }), 10.98, groundY + .035, -4.22, { seg: 34, cast: false })
  pool.scale.set(1.48, 1, .98); pool.rotation.y = .45
  addTorus(g, 1.08, .055, M.rockBlue, 10.98, groundY + .055, -4.22, { rot: [Math.PI / 2, 0, .45], seg: 30, tubeSeg: 7, cast: false })
  for (const [px, pz, rr, seed] of [[10.45, -4.05, .42, 2], [11.4, -4.38, .34, 4], [10.92, -4.1, .22, 6]]) {
    addTorus(g, rr, .016, M.cyanGlow, px, groundY + .058, pz, { rot: [Math.PI / 2, 0, seed], seg: 28, tubeSeg: 5, cast: false })
  }
  const poolGlow = makeGlowSprite('#4bccc7', 1.8, .16); poolGlow.position.set(11.0, .28, -4.25); g.add(poolGlow)
  // two small stepping stone islands inside the pool
  for (const [px, pz, s] of [[10.64, -4.12, .26], [11.18, -4.35, .21], [11.55, -4.02, .17]]) addCyl(g, s, s * 1.15, .12, M.stoneCold, px, groundY + .065, pz, { seg: 9 })
  // lily-like glowing pads around the pool rim
  const pads = []
  for (let i = 0; i < 16; i++) { const a = r() * TAU, rad = 1.2 + r() * .62; pads.push({ x: 10.98 + Math.cos(a) * rad * 1.42, y: groundY + .075, z: -4.22 + Math.sin(a) * rad * .95, ry: r() * TAU, s: [.11 + r() * .11, .018, .08 + r() * .09], c: new THREE.Color().setHSL(.43 + r() * .05, .5, .38 + r() * .16) }) }
  makeInstanced(g, cachedGeometry('lilyPad', () => new THREE.CylinderGeometry(1, 1, 1, 8)), M.mossBright, pads, 'grotto_pads', { cast: false })

  // --- crystal clusters grown out of rough boulders.
  const clusters = [
    { x: 9.2, z: -5.75, s: 1.28, n: 7, hero: true }, { x: 7.15, z: -7.35, s: .92, n: 5 }, { x: 12.42, z: -8.9, s: .88, n: 5 },
    { x: 7.08, z: -2.25, s: .76, n: 4 }, { x: 12.52, z: -1.95, s: .72, n: 4 }, { x: 11.45, z: -9.72, s: .82, n: 5 },
    { x: 7.95, z: -9.52, s: .84, n: 5 }, { x: 12.72, z: -5.65, s: .78, n: 4 }, { x: 8.05, z: -4.16, s: .62, n: 3 },
  ]
  const rockItems = []
  for (const c of clusters) {
    for (let i = 0; i < 5; i++) {
      const a = r() * TAU, d = r() * .72 * c.s, sz = (.26 + r() * .34) * c.s
      rockItems.push({ x: c.x + Math.cos(a) * d, y: groundY + sz * .36, z: c.z + Math.sin(a) * d, rx: r(), ry: r() * TAU, rz: r(), s: [sz * 1.2, sz * .78, sz], c: new THREE.Color().setHSL(.6 + r() * .04, .13, .24 + r() * .13) })
    }
  }
  // extra ring of boulders towards the north & east margins
  for (let i = 0; i < 26; i++) {
    const x = 6.25 + r() * 6.85, z = -10.72 + r() * 9.45
    if (x > 8.2 && x < 11.5 && z > -6.3 && z < -1.0) continue
    if (Math.hypot(x - 10.98, z + 4.22) < 1.75) continue
    const sz = .2 + r() * .32
    rockItems.push({ x, y: groundY + sz * .35, z, rx: r(), ry: r() * TAU, rz: r(), s: [sz * 1.25, sz * .8, sz], c: new THREE.Color().setHSL(.6 + r() * .04, .13, .22 + r() * .13) })
  }
  makeInstanced(g, cachedGeometry('grottoRock', () => new THREE.DodecahedronGeometry(1, 1)), M.rockBlue, rockItems, 'grotto_boulders')

  // crystal materials (emissive, flat shaded for crisp facets)
  const crystalDefs = [
    { color: '#55ddd4', emissive: '#2bbab7', i: 1.05, share: .42 }, { color: '#9d86ff', emissive: '#7d5df5', i: 1.25, share: .25 },
    { color: '#6bb5ff', emissive: '#3788ee', i: 1.05, share: .18 }, { color: '#ffc778', emissive: '#e6a04d', i: .72, share: .15 },
  ]
  const crystalMats = crystalDefs.map(d => new T.MeshStandardMaterial({ color: d.color, emissive: d.emissive, emissiveIntensity: d.i, roughness: .22, metalness: .12, flatShading: true }))
  const crystalItems = crystalDefs.map(() => [])
  const coneGeo = cachedGeometry('grottoCrystal', () => { const geo = new T.ConeGeometry(.36, 1, 6, 2); geo.translate(0, .5, 0); return geo })
  for (let ci = 0; ci < clusters.length; ci++) {
    const c = clusters[ci]
    for (let i = 0; i < c.n; i++) {
      const a = (i / c.n) * TAU + r() * .8, d = (i === 0 ? .08 : .28 + r() * .36) * c.s
      let idx = 0
      if (c.hero && i === 0) idx = 1
      else { const q = r(); idx = q < .44 ? 0 : q < .7 ? 1 : q < .86 ? 2 : 3 }
      const height = (i === 0 && c.hero) ? 2.02 : (i === 0 ? .85 + r() * .55 : .3 + r() * .62) * (c.hero ? 1.18 : 1) * c.s
      const width = (i === 0 ? .42 : .2 + r() * .22) * c.s
      crystalItems[idx].push({
        x: c.x + Math.cos(a) * d, y: groundY + .03, z: c.z + Math.sin(a) * d,
        rx: (r() - .5) * .55, ry: r() * TAU, rz: (r() - .5) * .55,
        s: [width, height, width],
      })
    }
  }
  const crystalMeshes = []
  for (let i = 0; i < crystalMats.length; i++) {
    const mesh = makeInstanced(g, coneGeo, crystalMats[i], crystalItems[i], 'grotto_crystals_' + i, { cast: false, receive: true }); crystalMeshes.push(mesh)
  }
  // the hero crystal's inner heart and glow
  const heroX = 9.2, heroZ = -5.75
  const heroCore = addSphere(g, .1, M.runeViolet, heroX, 1.25, heroZ, { scale: [1, 2.6, 1], cast: false })
  const heroGlow = makeGlowSprite('#8b8aff', 2.2, .24); heroGlow.position.set(heroX, 1.15, heroZ); g.add(heroGlow)
  const heroGlow2 = makeGlowSprite('#6ee3db', 1.1, .25); heroGlow2.position.set(heroX, .7, heroZ); g.add(heroGlow2)

  // --- glowing mushrooms/bioluminescent tufts around the pool and boulders
  const capItems = crystalDefs.map(() => []), stemItems = []
  for (let i = 0; i < 38; i++) {
    const a = r() * TAU, d = 1.65 + r() * 1.8
    const x = 10.45 + Math.cos(a) * d * 1.05, z = -4.5 + Math.sin(a) * d * .75
    if (x < 6.3 || x > 13.2 || z < -10.7 || z > -.9) continue
    const h = .09 + r() * .16, idx = Math.floor(r() * crystalDefs.length), rr = .045 + r() * .07
    stemItems.push({ x, y: groundY + h / 2, z, rx: (r() - .5) * .3, rz: (r() - .5) * .3, s: [.025, h, .025] })
    capItems[idx].push({ x: x + (r() - .5) * .02, y: groundY + h, z, rx: Math.PI, ry: r() * TAU, rz: (r() - .5) * .3, s: [rr, rr * .62, rr] })
  }
  makeInstanced(g, cachedGeometry('mushStem', () => new THREE.CylinderGeometry(1, 1, 1, 6)), M.paperDark, stemItems, 'mushroom_stems', { cast: false })
  for (let i = 0; i < crystalDefs.length; i++) makeInstanced(g, cachedGeometry('mushCap', () => new THREE.SphereGeometry(1, 8, 6, 0, TAU, 0, Math.PI / 2)), crystalMats[i], capItems[i], 'glow_mushrooms_' + i, { cast: false })

  // --- ruined arcade + old stair remnant at the back of the grotto
  const ruin = new T.Group(); ruin.position.set(10.45, groundY, -8.65); g.add(ruin)
  addBox(ruin, 2.9, .14, .7, M.stoneCold, 0, .07, 0)
  const colA = [6, 3, 1.25], colB = [5, 4, .82]
  addCyl(ruin, .25, .3, 1.65, M.stoneGold, -1.05, .14 + .825, 0, { seg: 10 }); addCyl(ruin, .34, .38, .15, M.stoneDark, -1.05, .215, 0, { seg: 10 }); addCyl(ruin, .34, .3, .16, M.stoneGold, -1.05, 1.86, 0, { seg: 10 })
  for (let i = 0; i < 3; i++) addTorus(ruin, .28, .028, M.brass, -1.05, .55 + i * .42, 0, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 5 })
  addCyl(ruin, .3, .34, .7, M.stoneGold, 1.02, .14 + .35, 0, { seg: 10 }); addCyl(ruin, .38, .4, .16, M.stoneDark, 1.02, .22, 0, { seg: 10 }); addBox(ruin, .68, .15, .68, M.stoneGold, 1.02, .88, 0, { rot: [0, .2, .08] })
  addBeam(ruin, [-1.05, 2.04, 0], [.55, 1.54, .16], .22, M.stoneCold, 8); addSphere(ruin, .335, M.stoneGold, -.72, 1.94, .03, { scale: [1, .8, .9] })
  // fallen column drums & a rubble scatter
  for (let i = 0; i < 4; i++) addCyl(ruin, .24 - i * .018, .24 - i * .018, .42, M.stoneGold, 1.35 + i * .29, .22 + i * .025, .55 + i * .1, { rot: [Math.PI / 2 + .2, i * .4, .3], seg: 10 })
  for (let i = 0; i < 13; i++) { const a = r() * TAU, d = .5 + r() * 1.45; addSphere(ruin, .07 + r() * .11, i % 3 === 0 ? M.stoneGold : M.stoneCold, Math.cos(a) * d, .06 + r() * .04, Math.sin(a) * d + .2, { scale: [1.2 + r(), .6 + r() * .4, .9 + r()], cast: false }) }
  // a few mossy patches on the ruin base and northern rim
  for (let i = 0; i < 12; i++) addSphere(g, .14 + r() * .18, M.moss, 6.7 + r() * 6.0, groundY + .02, -10.3 + r() * 3.2, { scale: [1.4, .2, 1.1], cast: false })

  // --- old paving: irregular flagstone path linking the vault's north shoulder to the grotto heart
  const pathStones = [[8.9, -1.25, .56], [9.25, -1.95, .48], [9.05, -2.68, .5], [9.38, -3.42, .44], [9.72, -4.0, .4], [9.55, -4.78, .36]]
  for (let i = 0; i < pathStones.length; i++) {
    const [sx, sz, ss] = pathStones[i]
    addCyl(g, ss, ss * 1.08, .055, i % 2 ? M.stoneCold : M.stoneWarm, sx, groundY + .025, sz, { seg: 7, rot: [0, i * .7, 0], cast: false })
  }
  // two upright rune stones with carved star-marks, half swallowed by moss
  for (const [sx, sz, ry, idx] of [[8.45, -1.5, .55, 3], [9.95, -1.48, -.35, 5]]) {
    addBox(g, .5, .76, .2, M.stoneGold, sx, groundY + .36, sz, { rot: [.08, ry, .05] })
    addCyl(g, .32, .36, .12, M.stoneDark, sx, groundY + .06, sz, { seg: 8 })
    const rp = addPlane(g, .27, .34, new T.MeshBasicMaterial({ map: makeRuneTexture(idx, 2), color: new T.Color('#6f9ff2').multiplyScalar(.75), transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }), sx + Math.sin(ry) * .103, groundY + .43, sz + Math.cos(ry) * .103, { rot: [0, ry, 0] })
    rp.userData.noBatch = true
  }
  // soft all-round fill for the grotto (kept subtle; it also catches crystal facets)
  const grottoLight = new T.PointLight('#63aedb', 2.8, 8.6, 2); grottoLight.position.set(9.8, 1.35, -5.0); grottoLight.userData.lightRole = 'fill'; g.add(grottoLight)

  function update(dt, t) {
    heroGlow.material.opacity = .2 + .08 * Math.sin(t * 1.4)
    heroGlow2.material.opacity = .17 + .07 * Math.sin(t * 1.8 + 1)
    poolGlow.material.opacity = .13 + .05 * Math.sin(t * 1.1 + .6)
    grottoLight.intensity = 2.8 + .25 * Math.sin(t * .8)
    heroCore.rotation.y = t * .4
  }
  return { zone: 'grotto', group: g, fires: [], update, light: grottoLight }
}
