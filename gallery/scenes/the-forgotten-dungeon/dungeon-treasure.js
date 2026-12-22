// The Vault of Echoes: octagonal treasure hall, carved pillars, sealed gate, owl-griffin guardians,
// rune-ring portal, hero chest and a hoard of collectible gold.
import * as THREE from 'three'
import {
  addBox, addCyl, addSphere, addTorus, addPlane, addBeam, addGroup, makeInstanced,
  makeCanvasTexture, makeRuneTexture, makeBannerTexture, makeMagicCircleTexture, makeParchmentTexture,
  rng, TAU, DEG, UNIT_BOX, SHARP_BOX, cachedGeometry, clamp, lerp, smooth, easeOutBack, damp,
} from './dungeon-core.js'
import { addWall, addArch } from './dungeon-architecture.js'
import { makeGlowSprite, createPortalEffect, createPortalParticles, createFire } from './dungeon-fx.js'
import {
  createChest, createPillar, createPotion, createScroll, createSword, createShield, addBanner,
} from './dungeon-props.js'
import { createGuardian } from './dungeon-guardians.js'
import { TREASURE, ROOM } from './dungeon-layout.js'
import { wallAnchor } from './dungeon-wall-utils.js'

const T = THREE
const FACE_NAMES = { 180: 'west', 225: 'northwest', 270: 'north', 315: 'northeast', 0: 'east', 45: 'southeast', 90: 'south', 135: 'gate' }

export function buildTreasureWalls(ctx) {
  const { T, M, scene } = ctx
  const wallsRoot = ctx.arch.walls; const out = []
  const R = TREASURE.radius + .06, cx = TREASURE.cx, cz = TREASURE.cz
  const face = (normal) => {
    const a0 = (normal - 22.5) * DEG, a1 = (normal + 22.5) * DEG
    return [[cx + Math.cos(a0) * R, cz + Math.sin(a0) * R], [cx + Math.cos(a1) * R, cz + Math.sin(a1) * R]]
  }
  const sideLen = 2 * R * Math.sin(Math.PI / 8)
  const specList = [
    { n: 180, h: 3.16 }, { n: 225, h: 3.2 }, { n: 270, h: 3.24 }, { n: 315, h: 3.16 }, { n: 135, h: 3.32, open: true },
    { n: 0, h: .35, low: true }, { n: 45, h: .34, low: true }, { n: 90, h: .34, low: true },
  ]
  for (const s of specList) {
    const [p0, p1] = face(s.n)
    const wall = addWall(wallsRoot, {
      name: 'wall_treasure_' + FACE_NAMES[s.n], x1: p0[0], z1: p0[1], x2: p1[0], z2: p1[1],
      baseY: TREASURE.y, height: s.h, thickness: .46, mat: M.stonePurple, capMat: s.low ? M.brass : M.stoneGold,
      seed: 600 + s.n, tall: !s.low,
      openings: s.open ? [{ x0: sideLen / 2 - 1.06, x1: sideLen / 2 + 1.06, top: 2.59 }] : [],
    })
    out.push(wall)
  }
  return out
}

// ------------------------------------------------------------------------------------------ gate
function buildGate(ctx) {
  const { T, M, scene, groups } = ctx
  const gate = TREASURE.gate, root = groups.treasure_gate, baseY = TREASURE.y
  root.position.set(gate.x, baseY, gate.z); root.rotation.y = gate.rotY; root.userData.dynamic = true; root.userData.interactiveRoot = true
  const leafW = 1.01, leafH = 2.46, thick = .2, hingeX = 1.035
  const brights = ['#9375ff', '#6fa8ff', '#b184ff', '#ffd07b']
  const runes = [], leaves = []
  for (const s of [-1, 1]) {
    const pivot = new T.Group(); pivot.name = 'gate_leaf_' + (s < 0 ? 'left' : 'right'); pivot.position.set(s * hingeX, .06, 0); pivot.userData.dynamic = true; root.add(pivot)
    const c = s * -leafW / 2 // left hinge leaf extends right, right hinge leaf extends left
    // thick carved slab, raised border frame, iron banding
    addBox(pivot, leafW - .015, leafH, thick, M.stonePurple, c, leafH / 2, 0, { sharp: false })
    for (const yy of [.085, 1.22, leafH - .085]) addBox(pivot, leafW + .015, .11, thick + .075, M.brass, c, yy, .0)
    for (const xx of [c + s * -leafW * .455, c + s * leafW * .455]) addBox(pivot, .105, leafH + .03, thick + .07, M.brass, xx, leafH / 2, 0)
    // recessed stone panels and dark carved insets
    for (const py of [.68, 1.73]) {
      addBox(pivot, leafW * .64, .86, .035, M.stoneCold, c, py, thick / 2 + .014, { cast: false })
      addBox(pivot, leafW * .57, .77, .02, M.stoneDark, c, py, thick / 2 + .036, { cast: false })
      addTorus(pivot, .345, .022, M.goldDark, c, py, thick / 2 + .046, { seg: 8, tubeSeg: 6, rot: [0, 0, Math.PI / 8], cast: false })
    }
    // decorative gold corner rosettes
    for (const yy of [.25, leafH - .25]) for (const xx of [c - leafW * .37, c + leafW * .37]) addSphere(pivot, .055, M.gold, xx, yy, thick / 2 + .055, { cast: false, scale: [1, 1, .45] })
    // hinge barrels
    for (const yy of [.25, 1.0, 1.75, 2.25]) addCyl(pivot, .085, .085, .28, M.ironDark, 0, yy, 0, { seg: 12 })
    // six rune tiles per leaf
    for (let ly = 0; ly < 2; ly++) for (let kx = 0; kx < 3; kx++) {
      const xx = c + (kx - 1) * leafW * .275
      const yy = ly === 0 ? .62 : 1.86
      const idx = runes.length
      const hex = brights[idx % brights.length]
      const bright = new THREE.Color(hex).multiplyScalar(2.25), dim = bright.clone().multiplyScalar(.12)
      const mat = new T.MeshBasicMaterial({ map: makeRuneTexture(idx + 3, 2), color: dim.clone(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false })
      const p = addPlane(pivot, .215, .29, mat, xx, yy, thick / 2 + .058); p.userData.noBatch = true
      runes.push({ mat, bright, dim, leaf: s, y: yy, x: xx })
    }
    // big metal studs and a keyhole-like lock bell
    addCyl(pivot, .13, .155, .2, M.iron, c + s * leafW * .26, 1.22, thick / 2 + .07, { rot: [Math.PI / 2, 0, 0], seg: 16 })
    addSphere(pivot, .06, M.brass, c + s * leafW * .26, 1.22, thick / 2 + .18, { cast: false, scale: [1, 1, .45] })
    // click volume
    const hit = addBox(pivot, leafW + .05, leafH + .08, .48, M.invisibleHit, c, leafH / 2, .05, { sharp: true, cast: false, receive: false })
    hit.name = 'hit_treasureGate_' + s; hit.userData.interact = 'treasureGate'; hit.userData.pick = true; hit.userData.noBatch = true
    leaves.push({ pivot, s, hit, openAngle: s < 0 ? -1.5 : 1.5 })
  }
  // rune order: bottom row left→right, top row left→right, alternating leaves for a weave-like lighting
  runes.sort((a, b) => (a.y - b.y) || (a.x - b.x))
  // giant sealed lock wheel floating at the seam, in front of both leaves
  const lockBase = new T.Group(); lockBase.position.set(0, 1.32, .16); lockBase.userData.dynamic = true; root.add(lockBase)
  addCyl(lockBase, .34, .34, .065, M.ironDark, 0, 0, 0, { rot: [Math.PI / 2, 0, 0], seg: 28 })
  const lockWheel = new T.Group(); lockWheel.userData.dynamic = true; lockBase.add(lockWheel)
  const lockMat = new T.MeshStandardMaterial({ color: '#b18b4d', metalness: .8, roughness: .26, emissive: '#000000', emissiveIntensity: 0 })
  addTorus(lockWheel, .29, .058, lockMat, 0, 0, .08, { seg: 30, tubeSeg: 8 })
  addTorus(lockWheel, .175, .031, M.steel, 0, 0, .09, { seg: 24, tubeSeg: 7 })
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; addBox(lockWheel, .07, .26, .07, lockMat, Math.cos(a) * .195, Math.sin(a) * .195, .095, { rot: [0, 0, a + Math.PI / 2] }); addSphere(lockWheel, .045, M.gold, Math.cos(a) * .35, Math.sin(a) * .35, .1, { cast: false, scale: [1, 1, .6] }) }
  addCyl(lockWheel, .105, .105, .09, M.ironDark, 0, 0, .1, { rot: [Math.PI / 2, 0, 0], seg: 16 })
  addSphere(lockWheel, .046, M.ink, 0, .018, .16, { cast: false, scale: [1, 1.2, .35] })
  addBox(lockWheel, .034, .08, .025, M.ink, 0, -.03, .16, { cast: false })
  // four static claws/frame plates surrounding the wheel
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; addBox(lockBase, .1, .25, .095, M.brass, Math.cos(a) * .39, Math.sin(a) * .39, .065, { rot: [0, 0, a + Math.PI / 2] }) }
  const lockTag = new T.Group(); lockTag.position.set(0, 1.32, .27); root.add(lockTag)
  const lockHit = addBox(lockTag, .88, .88, .36, M.invisibleHit, 0, 0, 0, { sharp: true, cast: false, receive: false })
  lockHit.userData.interact = 'treasureGate'; lockHit.userData.pick = true; lockHit.userData.noBatch = true
  // stately stone frame / arch just outside the wall opening
  addArch(ctx.treasureHallGroup, { name: 'treasure_gate_arch', x: gate.x, y: baseY, z: gate.z, rotY: gate.rotY, width: 2.12, spring: 1.66, thickness: .32, depth: .74, mat: M.stoneGold, keystoneMat: M.gold, seed: 92, pillarWidth: .34, cap: true })
  // threshold lintel scroll brackets & hanging bronze lamps on both outer jambs
  const glow = makeGlowSprite('#a98cff', 2.4, 0); glow.position.set(0, 1.65, .45); root.add(glow)
  const gateLight = { intensity: 0, color: new T.Color('#9576ff') } // emissive runes + glow sprite carry the feedback; avoids a permanently idle light
  const rig = {
    root, leaves, runes, lockWheel, lockBase, lockMat, lockHit, glow, gateLight,
    base: [gate.x, baseY, gate.z], baseRotY: gate.rotY,
    open: 0, apparentOpen: 0,
    setOpen(p) {
      rig.open = clamp(p)
      const k = smooth(rig.open)
      for (const l of leaves) l.pivot.rotation.y = l.openAngle * k
      // Once the leaves are well open, remove their hit volumes so clicking through to the chest is easy.
      for (const l of leaves) l.hit.userData.enabled = rig.open < .42
      rig.lockHit.userData.enabled = rig.open < .5
      rig.lockBase.visible = rig.open < .62
      rig.lockBase.scale.setScalar(rig.open < .34 ? 1 : Math.max(.01, 1 - (rig.open - .34) * 2.2))
    },
    setRunes(litCount, brightScale = 1) {
      for (let i = 0; i < runes.length; i++) {
        const r = runes[i], k = clamp(litCount - i)
        r.mat.color.copy(r.dim).lerp(r.bright, k * brightScale)
      }
      glow.material.opacity = clamp(litCount / runes.length) * .32 * brightScale
      gateLight.intensity = clamp(litCount / runes.length) * 1.8 * brightScale
    },
    flashLock(colorHex = '#ff4537', amount = 1, t = 0) {
      rig.lockMat.emissive.set(colorHex)
      rig.lockMat.emissiveIntensity = amount * (0.65 + 0.35 * Math.sin(t * 28))
      rig.lockWheel.rotation.z = Math.sin(t * 24) * .09 * amount
      rig.gateLight.color.set(colorHex); rig.gateLight.intensity = amount * 2.6
      rig.glow.material.color.set(colorHex); rig.glow.material.opacity = amount * .25
    },
    resetFlash() { rig.lockMat.emissiveIntensity = 0; rig.gateLight.color.set('#9576ff'); rig.glow.material.color.set('#a98cff'); rig.lockWheel.rotation.z = 0 },
  }
  rig.setOpen(0); rig.setRunes(0)
  return rig
}

// ------------------------------------------------------------------------------------------ portal
function buildPortal(ctx) {
  const { T, M, scene, groups, treasure } = ctx
  const def = TREASURE.portal, baseY = TREASURE.y, root = groups.portal
  root.position.set(def.x, baseY, def.z); root.rotation.y = def.rotY; root.userData.dynamic = true
  // octagonal stepped dais; compact enough for the two guardians to flank the ring
  addCyl(root, 1.88, 1.98, .10, M.stoneDark, 0, .05, 0, { seg: 8 })
  addCyl(root, 1.72, 1.86, .10, M.stoneGold, 0, .14, 0, { seg: 8 })
  addCyl(root, 1.56, 1.67, .09, M.stonePurple, 0, .225, 0, { seg: 8 })
  addTorus(root, 1.64, .034, M.brass, 0, .27, 0, { rot: [Math.PI / 2, 0, 0], seg: 8, tubeSeg: 7 })
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; addSphere(root, .065, M.gold, Math.cos(a) * 1.66, .19, Math.sin(a) * 1.66, { cast: false, scale: [1, .55, 1] }) }
  // stone cradle and claw-like feet for the ring
  addBox(root, 1.34, .18, .72, M.stoneDark, 0, .32, -.12)
  for (const sx of [-1, 1]) {
    addBox(root, .36, .44, .5, M.stoneGold, sx * .82, .36, -.14, { rot: [0, 0, sx * .22] })
    addSphere(root, .13, M.brass, sx * 1.02, .52, -.08, { cast: false, scale: [1, .8, 1] })
  }
  const ringRoot = new T.Group(); ringRoot.name = 'portal_rune_ring'; ringRoot.position.y = 2.12; ringRoot.userData.dynamic = true; root.add(ringRoot)
  // back plate and structural stone torus
  const backMat = new T.MeshStandardMaterial({ color: '#0b0a18', roughness: .36, metalness: .4 })
  const backDisc = addCyl(ringRoot, 1.36, 1.36, .05, backMat, 0, 0, -.22, { rot: [Math.PI / 2, 0, 0], seg: 44 }); backDisc.userData.noBatch = true
  addTorus(ringRoot, 1.48, .21, M.portalBase, 0, 0, -.1, { seg: 52, tubeSeg: 12 })
  addTorus(ringRoot, 1.89, .056, M.brass, 0, 0, -.01, { seg: 56, tubeSeg: 7 })
  addTorus(ringRoot, 1.77, .034, M.goldDark, 0, 0, .07, { seg: 52, tubeSeg: 6 })
  const runeMats = []
  const colors = ['#9174ff', '#6ca8ff', '#b588ff', '#ffd17e']
  const runeCount = 12
  for (let i = 0; i < runeCount; i++) {
    const a = i / runeCount * TAU - Math.PI / 2
    addBox(ringRoot, .4, .44, .4, i % 2 ? M.portalBase : M.stonePurple, Math.cos(a) * 1.57, Math.sin(a) * 1.57, 0, { rot: [0, 0, a + Math.PI / 2] })
    addSphere(ringRoot, .06, M.brass, Math.cos(a) * 1.57 + Math.cos(a + Math.PI / 2) * .24, Math.sin(a) * 1.57 + Math.sin(a + Math.PI / 2) * .24, .2, { cast: false })
    addSphere(ringRoot, .06, M.brass, Math.cos(a) * 1.57 - Math.cos(a + Math.PI / 2) * .24, Math.sin(a) * 1.57 - Math.sin(a + Math.PI / 2) * .24, .2, { cast: false })
    const bc = new THREE.Color(colors[i % colors.length]).multiplyScalar(2.15)
    const mat = new T.MeshBasicMaterial({ map: makeRuneTexture(i + 1, 2), color: bc.clone().multiplyScalar(.12), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false })
    const rp = addPlane(ringRoot, .245, .31, mat, Math.cos(a) * 1.57, Math.sin(a) * 1.57, .212, { rot: [0, 0, a + Math.PI / 2] }); rp.userData.noBatch = true
    runeMats.push({ mat, bright: bc, dim: bc.clone().multiplyScalar(.12) })
  }
  // energy disc + rotating rings + outward-drifting particles
  const fx = createPortalEffect(ringRoot)
  fx.disc.position.set(0, 0, .035); fx.innerRing.position.set(0, 0, .115); fx.outerRuneRing.position.set(0, 0, .16); fx.disc.userData.dynamic = true; fx.innerRing.userData.dynamic = true; fx.outerRuneRing.userData.dynamic = true; ringRoot.add(fx.disc, fx.innerRing, fx.outerRuneRing)
  const particles = createPortalParticles(root, { count: 140, radius: 1.78, seed: 9 }); particles.points.position.y = 2.12
  // magic circle in the centre of the hall floor
  const circleTex = makeMagicCircleTexture({ seed: 9, violet: true })
  const circleMat = new T.MeshBasicMaterial({ map: circleTex, transparent: true, opacity: .055, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false, color: new THREE.Color('#bc9fff').multiplyScalar(.95) })
  const hallCircle = addPlane(ctx.treasureHallGroup, 6.75, 6.75, circleMat, TREASURE.cx, TREASURE.y + .026, TREASURE.cz, { rot: [-Math.PI / 2, 0, .16] }); hallCircle.name = 'ritual_floor_circle'; hallCircle.userData.noBatch = true
  // dynamic violet light & glow
  const portalLight = { intensity: 0 } // the single vault light below shifts to violet and carries the portal's local glow
  const portalGlow = makeGlowSprite('#8c70ff', 3.3, 0); portalGlow.position.set(0, 2.12, .45); root.add(portalGlow)
  const portalCoreGlow = makeGlowSprite('#94d8ff', 1.45, 0); portalCoreGlow.position.set(0, 2.12, .48); root.add(portalCoreGlow)
  const rig = {
    root, ringRoot, runeMats, fx, particles, circleMat, hallCircle, portalLight, portalGlow, portalCoreGlow,
    power: 0, target: 0, lit: 0,
    centerWorld: new THREE.Vector3(0, 2.12, .08),
    setRunes(count, glow = 1) {
      for (let i = 0; i < runeMats.length; i++) {
        const k = clamp(count - i)
        const r = runeMats[i]
        r.mat.color.copy(r.dim).lerp(r.bright, k * glow)
      }
    },
    setPower(p, t = 0) {
      rig.power = clamp(p)
      fx.energyMat.uniforms.uPower.value = .12 + rig.power * .88
      particles.update(t, rig.power)
      portalLight.intensity = rig.power * (2.9 + .3 * Math.sin(t * 2.1))
      portalGlow.material.opacity = rig.power * .105 * (0.86 + .14 * Math.sin(t * 2.3))
      portalCoreGlow.material.opacity = rig.power * .055 * (0.8 + .2 * Math.sin(t * 3.1))
      circleMat.opacity = .055 + rig.power * .25 * (0.86 + .14 * Math.sin(t * 1.2))
      hallCircle.rotation.z = .16 + t * (.012 + rig.power * .1)
      const ringCol = new THREE.Color('#8067ff').multiplyScalar(.32 + rig.power * 1.15)
      fx.ringMat.color.copy(ringCol); fx.outerRuneRing.material.color.copy(new THREE.Color('#a78bff').multiplyScalar(.3 + rig.power * 1.0))
      ringRoot.rotation.z = Math.sin(t * .16) * .012 * rig.power
    },
    update(t, dt) {
      fx.energyMat.uniforms.uTime.value = t
      fx.disc.rotation.z = -t * (.05 + rig.power * .09)
      fx.innerRing.rotation.z = t * (.16 + rig.power * .8)
      fx.outerRuneRing.rotation.z = -t * (.12 + rig.power * .45)
      rig.setPower(rig.power, t)
    },
  }
  rig.setPower(0, 0); rig.setRunes(0, 0)
  rig.centerWorld.set(0, 2.12, .08).applyMatrix4(root.matrixWorld) // matrixWorld is valid after root.updateMatrixWorld below
  return rig
}

// ------------------------------------------------------------------------------------------ hoard & decor
function addCoinPile(g, M, x, z, count, radius, seed, baseY) {
  const r = rng(seed * 113 + 17)
  addCyl(g, radius * .64, radius * .86, .07, M.goldDark, x, baseY + .035, z, { seg: 16, cast: false })
  addCyl(g, radius * .35, radius * .58, .085, M.gold, x, baseY + .108, z, { seg: 14, cast: false })
  const geo = cachedGeometry('coinGeo', () => new THREE.CylinderGeometry(1, 1, .16, 10))
  const items = []
  for (let i = 0; i < count; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * radius
    const mount = Math.max(0, 1 - d / (radius * 1.05))
    items.push({ x: x + Math.cos(a) * d, y: baseY + .045 + mount * .13 + r() * .025, z: z + Math.sin(a) * d, rx: (r() - .5) * .9, ry: r() * TAU, rz: (r() - .5) * .9, s: [.072 + r() * .028, .14 + r() * .05, .072 + r() * .028], c: new THREE.Color().setHSL(.115 + r() * .025, .75, .5 + r() * .16) })
  }
  makeInstanced(g, geo, new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: .86, roughness: .26 }), items, 'coin_pile_' + seed, { cast: false })
}

function addCrown(T, M, parent, x, y, z, rotY = 0) {
  const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = rotY; parent.add(g)
  addBox(g, .46, .08, .46, M.clothRed, 0, .04, 0); addBox(g, .42, .07, .42, M.clothPurple, 0, .085, 0)
  const cy = .155
  addCyl(g, .215, .225, .12, M.gold, 0, cy, 0, { seg: 20 })
  addTorus(g, .215, .035, M.gold, 0, cy + .06, 0, { rot: [Math.PI / 2, 0, 0], seg: 24, tubeSeg: 7 })
  addTorus(g, .224, .036, M.brass, 0, cy - .05, 0, { rot: [Math.PI / 2, 0, 0], seg: 24, tubeSeg: 7 })
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU
    addCyl(g, .004, .052, .18, M.gold, Math.cos(a) * .21, cy + .17, Math.sin(a) * .21, { seg: 6 })
    addSphere(g, .034, M.gold, Math.cos(a) * .21, cy + .27, Math.sin(a) * .21, { cast: false })
    addSphere(g, .038, i % 2 ? M.glassViolet : M.glassRed, Math.cos(a) * .22, cy + .03, Math.sin(a) * .22, { cast: false, scale: [1, 1, .65] })
  }
  addSphere(g, .045, M.glassTeal, 0, cy + .085, .2, { cast: false, scale: [1, 1, .5] })
  return g
}

function addGoblet(T, M, parent, x, y, z, scale = 1) {
  const g = new T.Group(); g.position.set(x, y, z); g.scale.setScalar(scale); parent.add(g)
  addCyl(g, .14, .16, .035, M.gold, 0, .018, 0, { seg: 18 })
  addCyl(g, .035, .045, .17, M.brass, 0, .11, 0, { seg: 10 })
  addSphere(g, .064, M.gold, 0, .155, 0, { scale: [1, .6, 1] })
  addCyl(g, .115, .07, .19, M.gold, 0, .255, 0, { seg: 16 })
  addCyl(g, .105, .105, .018, M.clothRed, 0, .345, 0, { seg: 16, cast: false })
  addTorus(g, .116, .022, M.brass, 0, .35, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, tubeSeg: 6 })
  return g
}

function addUrn(T, M, parent, x, z, seed = 1, baseY = .62) {
  const r = rng(seed + 6), s = .78 + r() * .25
  const g = new T.Group(); g.position.set(x, baseY, z); g.scale.setScalar(s); parent.add(g)
  const pts = [new THREE.Vector2(.14, 0), new THREE.Vector2(.23, .07), new THREE.Vector2(.32, .34), new THREE.Vector2(.29, .62), new THREE.Vector2(.19, .78), new THREE.Vector2(.16, .86), new THREE.Vector2(.22, .92), new THREE.Vector2(.24, .98)]
  const m = new T.Mesh(new T.LatheGeometry(pts, 16), M.stoneGold); m.castShadow = m.receiveShadow = true; g.add(m)
  addTorus(g, .195, .028, M.brass, 0, .88, 0, { rot: [Math.PI / 2, 0, 0], seg: 22, tubeSeg: 6 })
  addTorus(g, .295, .022, M.gold, 0, .39, 0, { rot: [Math.PI / 2, 0, 0], seg: 22, tubeSeg: 6 })
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; addSphere(g, .04, M.brass, Math.cos(a) * .245, .55, Math.sin(a) * .245, { cast: false, scale: [1, 1, .65] }) }
  addCyl(g, .18, .17, .035, M.stoneDark, 0, .93, 0, { seg: 16, cast: false })
  return g
}

function addRelicPedestal(T, M, parent, x, z, baseY = .62) {
  const g = new T.Group(); g.position.set(x, baseY, z); g.rotation.y = -.6; parent.add(g)
  addBox(g, .62, .12, .58, M.stoneDark, 0, .06, 0); addCyl(g, .18, .25, .62, M.stonePurple, 0, .42, 0, { seg: 8 }); addBox(g, .62, .11, .56, M.stoneGold, 0, .79, 0)
  addTorus(g, .22, .032, M.brass, 0, .79, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, tubeSeg: 6 })
  // golden solar mask / ancient relic on a small stand
  addBox(g, .5, .06, .3, M.woodDark, 0, .87, 0)
  addSphere(g, .22, M.gold, 0, 1.16, 0, { hi: true, scale: [1, 1.14, .5] })
  addTorus(g, .24, .03, M.brass, 0, 1.17, .035, { seg: 22, tubeSeg: 6 })
  for (const sx of [-1, 1]) { addSphere(g, .052, M.ink, sx * .078, 1.19, .105, { cast: false, scale: [1, .68, .3] }); addSphere(g, .018, M.runeViolet, sx * .078, 1.19, .118, { cast: false, scale: [1, 1, .35] }) }
  addBox(g, .07, .11, .06, M.goldDark, 0, 1.09, .11)
  for (let i = 0; i < 7; i++) { const a = -.95 + i * .32; addBox(g, .035, .27 - Math.abs(i - 3) * .025, .045, M.gold, Math.sin(a) * .31, 1.17 + Math.cos(a) * .29, -.01, { rot: [0, 0, -a] }) }
  addPlane(g, .26, .22, new T.MeshStandardMaterial({ map: makeParchmentTexture(3, { title: false, seed: 31 }), roughness: .9 }), .4, .76, .23, { rot: [0, 0, .05] })
  return g
}

function createHeroGemRig(ctx, heroChestPos, portalRig) {
  const { T, M, scene, groups } = ctx
  const gemGroup = new T.Group(); gemGroup.name = 'energy_gem'; gemGroup.visible = false; gemGroup.userData.dynamic = true
  groups.treasure_hall.add(gemGroup)
  const mat = new T.MeshStandardMaterial({ color: '#a68cff', emissive: '#7e58ff', emissiveIntensity: 3.2, roughness: .14, metalness: .25, transparent: true, opacity: .96 })
  const core = new T.Mesh(new T.OctahedronGeometry(.25, 0), mat); core.scale.set(.82, 1.42, .82); core.castShadow = false; gemGroup.add(core)
  const inner = new T.Mesh(new T.OctahedronGeometry(.15, 0), new T.MeshBasicMaterial({ color: new T.Color('#b7e0ff').multiplyScalar(3.2), toneMapped: false, transparent: true, opacity: .9 })); inner.scale.set(.8, 1.4, .8); gemGroup.add(inner)
  addTorus(gemGroup, .35, .022, M.runeViolet, 0, 0, 0, { rot: [Math.PI / 2 + .4, 0, .4], seg: 28, tubeSeg: 5, cast: false })
  addTorus(gemGroup, .43, .018, M.runeBlue, 0, 0, 0, { rot: [.3, 0, Math.PI / 2 - .3], seg: 28, tubeSeg: 5, cast: false })
  const glow = makeGlowSprite('#a589ff', 2.5, .55); gemGroup.add(glow)
  const glow2 = makeGlowSprite('#84dfff', 1.25, .45); gemGroup.add(glow2)
  const light = { intensity: 0 } // gem glow is supplied by additive sprites + the vault light shift
  // start above the closed hero chest; destination is the portal energy disc centre
  const start = new THREE.Vector3(heroChestPos.x, TREASURE.y + 1.2, heroChestPos.z)
  const end = portalRig.centerWorld.clone()
  // bezier control arcs high over the dais and then swoops into the portal centre
  const ctrl = new THREE.Vector3((start.x + end.x) / 2 + .35, Math.max(start.y, end.y) + 2.35, (start.z + end.z) / 2 + .25)
  const trail = new T.Group(); trail.name = 'gem_trail'; gemGroup.add(trail)
  // little trailing sprites (their positions are reset from the recent flight path)
  const trailPts = []
  for (let i = 0; i < 14; i++) { const sp = makeGlowSprite(i % 2 ? '#75dfff' : '#a082ff', .42 - i * .018, .44 - i * .02); sp.visible = false; scene.add(sp); trailPts.push({ sprite: sp, pos: new THREE.Vector3() }) }
  gemGroup.position.copy(start)
  return { group: gemGroup, core, inner, mat, glow, glow2, light, start, end, ctrl, trailPts, visible: false,
    setPath(from, to, control) { this.start.copy(from); this.end.copy(to); this.ctrl.copy(control) },
  }
}

// ------------------------------------------------------------------------------------------ main
export function buildTreasure(ctx) {
  const { T, M, scene, groups } = ctx
  const g = groups.treasure_hall; ctx.treasureHallGroup = g
  const baseY = TREASURE.y, cx = TREASURE.cx, cz = TREASURE.cz, r = rng(9001)

  // --- octagonal walls (retain in cutaway wall roots so W toggles their height)
  const treasureWalls = buildTreasureWalls(ctx)

  // --- giant carved pillars
  const pillarRigs = []
  TREASURE.columns.forEach((c, i) => {
    const p = createPillar(T, M, { x: c.x, y: baseY, z: c.z, height: 3.3, radius: .30, mat: M.stonePurple, baseMat: M.stoneGold, runeMat: M.runeViolet, seed: 70 + i })
    g.add(p.group)
    const bright = new T.Color(i % 2 ? '#9c7cff' : '#c49aff').multiplyScalar(2.0)
    const dim = bright.clone().multiplyScalar(.11)
    for (const m of p.runes) m.color.copy(dim)
    pillarRigs.push({ group: p.group, runes: p.runes, bright, dim, angle: c.angle, x: c.x, z: c.z })
  })

  // --- north wall sun relief and banners
  const northWall = scene.getObjectByName('wall_treasure_north')
  if (northWall) {
    const len = northWall.userData.wallLength, th = northWall.userData.thickness
    const rg = new T.Group(); rg.name = 'sun_relief'; rg.position.set(len / 2, 2.48, th / 2 + .035); northWall.add(rg)
    addTorus(rg, .62, .06, M.brass, 0, 0, 0, { seg: 40, tubeSeg: 8 })
    addTorus(rg, .43, .036, M.goldDark, 0, 0, .025, { seg: 32, tubeSeg: 7 })
    addCyl(rg, .34, .34, .06, M.stoneGold, 0, 0, -.01, { rot: [Math.PI / 2, 0, 0], seg: 28 })
    addSphere(rg, .19, M.gold, 0, 0, .05, { scale: [1, 1, .3] })
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, rad = i % 2 ? 1.04 : 1.16, ln = i % 2 ? .22 : .36; addBox(rg, .085, ln, .07, i % 2 ? M.goldDark : M.brass, Math.cos(a) * rad, Math.sin(a) * rad, .01, { rot: [0, 0, a - Math.PI / 2] }) }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; addPlane(rg, .2, .26, new T.MeshBasicMaterial({ map: makeRuneTexture(100 + i, 3), color: new T.Color('#694497').multiplyScalar(1), transparent: true, opacity: .75, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }), Math.cos(a) * .52, Math.sin(a) * .52, .066, { rot: [0, 0, 0] }) }
    // engaged corner pilasters frame the back wall and add a classical rhythm
    for (const sx of [-1, 1]) {
      const px = len / 2 + sx * (len / 2 - .19)
      addCyl(northWall, .14, .17, 2.86, M.stoneGold, px, 1.52, th / 2 + .08, { seg: 14 })
      addBox(northWall, .44, .14, .26, M.brass, px, 2.97, th / 2 + .13); addBox(northWall, .46, .12, .26, M.stoneGold, px, .1, th / 2 + .13)
      for (let k = 0; k < 8; k++) addBox(northWall, .025, 2.6, .03, M.stonePurple, px + Math.cos(k * Math.PI / 4) * .155, 1.52, th / 2 + .08 + Math.sin(k * Math.PI / 4) * .155)
    }
    // two violet banners flank the relief
    for (const sx of [-1, 1]) {
      const bx = len / 2 + sx * 1.37
      addBanner(northWall, M, { x: bx, y: 2.57, z: th / 2 + .085, rotY: 0, w: .62, h: 1.55, tex: makeBannerTexture('violet') })
    }
    // hanging chains with small bronze bells at the outer edges of the wall
    for (const sx of [-1, 1]) {
      const ch = new T.Group(); ch.position.set(len / 2 + sx * 1.86, 2.6, th / 2 + .11); northWall.add(ch)
      for (let k = 0; k < 4; k++) addTorus(ch, .055, .017, M.ironDark, 0, -k * .12 - .05, 0, { rot: [0, k % 2 ? Math.PI / 2 : 0, 0], seg: 12, tubeSeg: 5 })
      addCyl(ch, .075, .135, .2, M.brass, 0, -.78, 0, { seg: 14 }); addSphere(ch, .055, M.gold, 0, -.91, 0)
    }
  }

  // --- seal gate, portal, guardians
  const gate = buildGate(ctx)
  const portal = buildPortal(ctx)
  const guardians = TREASURE.guardians.map((def, i) => createGuardian(ctx, def, i))

  // --- hero chest root: the existing plan group wraps the chest rig
  const heroRoot = groups.hero_chest; const hc = TREASURE.heroChest
  heroRoot.position.set(hc.x, baseY, hc.z); heroRoot.rotation.y = hc.rotY; heroRoot.userData.interactiveRoot = true; heroRoot.userData.noBatch = true
  addPlane(g, 2.25, 1.55, new T.MeshStandardMaterial({ map: makeCanvasTexture(512, 512, (gg, ww, hh) => {
    gg.fillStyle = '#37234f'; gg.fillRect(0, 0, ww, hh); gg.strokeStyle = '#cfa65e'; gg.lineWidth = 14; gg.strokeRect(16, 16, ww - 32, hh - 32)
    gg.lineWidth = 4; gg.strokeRect(38, 38, ww - 76, hh - 76); gg.save(); gg.translate(ww / 2, hh / 2); for (let k = 0; k < 4; k++) { gg.rotate(Math.PI / 4); gg.strokeRect(-120, -120, 240, 240) } gg.restore()
  }, { clamp: true }), roughness: .96 }), hc.x, baseY + .018, hc.z, { rot: [-Math.PI / 2, 0, hc.rotY] })
  // small raised octagonal footstool under the hero chest
  addCyl(heroRoot, .88, .98, .12, M.stoneDark, 0, .06, 0, { seg: 8 })
  addCyl(heroRoot, .78, .88, .10, M.stoneGold, 0, .17, 0, { seg: 8 })
  const heroChest = createChest(T, M, { w: 1.36, h: 1.02, d: 1.0, action: 'heroChest', label: '主宝箱 · 点击开启', hero: true, loot: 'hero' })
  heroChest.group.position.y = .22; heroChest.group.name = 'hero_chest_body'
  heroRoot.add(heroChest.group)
  // ambient gold around hero chest (static)
  addCoinPile(g, M, 10.6, 5.56, 42, .47, 11, baseY)
  addCoinPile(g, M, 8.55, 6.15, 28, .34, 12, baseY)
  const crown = addCrown(T, M, g, 10.52, baseY + .22, 5.35, .3)
  addGoblet(T, M, g, 10.15, baseY, 6.07, 1.05); addGoblet(T, M, g, 8.12, baseY, 5.93, .92)
  addGoblet(T, M, g, 12.12, baseY, 4.35, .96)

  // --- two smaller interactive treasure chests
  const smallA = createChest(T, M, { w: .82, h: .57, d: .6, action: 'treasureChestA', label: '珍宝箱 · 点击开启', loot: 'gold', trimMat: M.brass })
  smallA.group.position.set(11.36, baseY, 5.02); smallA.group.rotation.y = -.48; g.add(smallA.group)
  const smallB = createChest(T, M, { w: .76, h: .54, d: .56, action: 'treasureChestB', label: '遗物箱 · 点击开启', loot: 'relic', trimMat: M.goldDark })
  smallB.group.position.set(8.23, baseY, 1.66); smallB.group.rotation.y = .25; g.add(smallB.group)
  addCoinPile(g, M, 11.66, 4.82, 26, .34, 21, baseY)
  addCoinPile(g, M, 7.75, 1.98, 26, .35, 22, baseY)
  addCoinPile(g, M, 11.12, 1.92, 22, .33, 23, baseY)
  addCoinPile(g, M, 7.86, 5.28, 22, .31, 24, baseY)

  // --- scattered gem clusters and gold bars
  const gemGeo = cachedGeometry('gemGeo', () => new THREE.OctahedronGeometry(1, 0))
  const gemMats = [M.glassViolet, M.glassTeal, M.glassRed, M.glassGold, M.glassGreen]
  const gemGroups = gemMats.map((mat, mi) => {
    const items = []
    for (let i = 0; i < 26; i++) {
      const a = r() * TAU, d = 1.35 + r() * 1.95
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d
      if (Math.hypot(x - 9.86, z - 3.24) < 2.18) continue
      if (x > 14.0 || z > 8.2) continue
      items.push({ x, y: baseY + .055 + r() * .04, z, rx: (r() - .5) * .8, ry: r() * TAU, rz: (r() - .5) * .8, s: .06 + r() * .075 })
    }
    return makeInstanced(g, gemGeo, mat, items, 'loose_gems_' + mi, { cast: false })
  })
  for (const [bx, bz, by] of [[10.84, 5.95, 0], [10.95, 5.98, 1], [7.56, 2.28, 0], [11.68, 5.22, 0], [11.42, 5.06, 1], [8.48, 1.5, 0]]) {
    addBox(g, .28, .095, .135, M.gold, bx, baseY + .065 + by * .1, bz, { rot: [0, (bx + bz) * 1.7, 0] })
  }
  // urns, a solar relic pedestal, a fallen shield and an old banner pole
  addUrn(T, M, g, 12.46, 3.38, 2, baseY); addUrn(T, M, g, 7.15, 2.15, 5, baseY)
  addRelicPedestal(T, M, g, 12.38, 4.58, baseY)
  const oldShield = createShield(T, M, { w: .6, h: .7, kind: 'kite', field: M.woodRed, trim: M.gold, sigil: true }); oldShield.position.set(12.93, baseY + .37, 3.15); oldShield.rotation.set(-.25, -.95, .22); g.add(oldShield)
  const oldSword = createSword(T, M, { length: .9, hilt: M.gold, blade: M.steel }); oldSword.position.set(6.78, baseY + .2, 5.66); oldSword.rotation.set(.1, 2.6, 1.34); g.add(oldSword)
  // brazier-style gold lamps flanking the portal on the outer dais (small flames with no extra real-time lights)
  const brazierFires = []
  for (const [bx, bz, ph] of [[7.38, 2.82, .8]]) {
    const b = new T.Group(); b.position.set(bx, baseY, bz); g.add(b)
    addCyl(b, .14, .22, .08, M.stoneGold, 0, .04, 0, { seg: 8 }); addCyl(b, .055, .075, .62, M.brass, 0, .37, 0, { seg: 10 }); addTorus(b, .085, .022, M.gold, 0, .24, 0, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 5 })
    addCyl(b, .24, .11, .18, M.stonePurple, 0, .77, 0, { seg: 14 }); addTorus(b, .245, .035, M.gold, 0, .86, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, tubeSeg: 7 })
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; addSphere(b, .045, i % 2 ? M.ember : M.coal, Math.cos(a) * .18, .84, Math.sin(a) * .18, { cast: false, scale: [1.1, .65, 1.1] }) }
    const fire = createFire({ scale: .56, phase: ph, lightIntensity: 0, sparks: 8, smoke: false, kind: 'brazier' }); fire.group.position.set(0, .86, 0); b.add(fire.group); brazierFires.push(fire)
  }

  // --- portal centre world position & energy gem rig
  groups.portal.updateMatrixWorld(true)
  portal.centerWorld.set(0, 2.12, .08).applyMatrix4(groups.portal.matrixWorld)
  const gem = createHeroGemRig(ctx, hc, portal)

  // --- warm gold practical light in the hall; becomes the violet vault glow when the portal awakens
  const hallLight = new T.PointLight('#ffd18a', 2.6, 9.4, 2); hallLight.position.set(10.35, baseY + 2.5, 5.25); hallLight.userData.lightRole = 'fill'; g.add(hallLight)
  const warmHallColor = new T.Color('#ffd18a'), violetHallColor = new T.Color('#9579ff')
  const hallGlow = makeGlowSprite('#ffd28a', 3.4, .11); hallGlow.position.copy(hallLight.position); g.add(hallGlow)

  // --- local helper methods driving portal/guardians/pillars
  function update(dt, t) {
    portal.update(t, dt)
    const power = portal.power
    for (const gr of guardians) gr.update(t, power)
    for (let i = 0; i < pillarRigs.length; i++) {
      const pr = pillarRigs[i], k = clamp(power * 1.15)
      const pulse = .82 + .18 * Math.sin(t * 1.8 + i * 1.3)
      for (const m of pr.runes) m.color.copy(pr.dim).lerp(pr.bright, k * pulse)
      // subtle hovering shimmer of the rune pillars? geometry stays firmly grounded.
    }
    const pw = clamp(portal.power), wp = pw * pw * (3 - 2 * pw)
    hallLight.color.copy(warmHallColor).lerp(violetHallColor, wp)
    hallLight.intensity = (1 - wp) * (2.6 + .14 * Math.sin(t * .8)) + wp * (3.9 + .45 * Math.sin(t * 2.1))
    hallLight.position.set(10.35 + (9.9 - 10.35) * wp, baseY + 2.5 + (2.0 - 2.5) * wp, 5.25 + (3.5 - 5.25) * wp)
    for (const f of brazierFires) f.update(dt, t)
  }

  return {
    zone: 'treasure', group: g, walls: treasureWalls, gate, portal, guardians, pillarRigs, heroChest, gem,
    chests: { treasureA: smallA, treasureB: smallB }, fires: brazierFires, hallLight, brazierFires, update,
  }
}
