// Adventurer's Camp and The Old Armory — hero furniture, dressing and story props.
import * as THREE from 'three'
import {
  addBox, addCyl, addSphere, addTorus, addPlane, addBeam, addGroup, addHit,
  makeInstanced, makeCanvasTexture, makeBannerTexture, makeParchmentTexture,
  rng, TAU, DEG, UNIT_BOX, cachedGeometry,
} from './dungeon-core.js'
import { createFire, makeGlowSprite } from './dungeon-fx.js'
import {
  createChest, createBarrel, createCrate, createSack, createCandle, createPotion, createScroll,
  createSword, createAxe, createSpear, createShield, createArmorStand, createTrainingDummy,
  createStool, createOpenBook, addBanner, addCandleCluster, createHourglass,
} from './dungeon-props.js'
import { ZONES, CHEST_SPOTS, TORCH_SPOTS } from './dungeon-layout.js'
import { createWallTorch } from './dungeon-torch.js'
import { wallAnchor, wallAttach } from './dungeon-wall-utils.js'

// ------------------------------------------------------------------------------------------ helpers
function createBedroll(T, M, { colorMat = M.clothBlue, w = .8, len = 1.85, accent = M.clothOchre, inner = M.clothCream } = {}) {
  const g = new T.Group(); g.name = 'bedroll'
  addBox(g, w, .085, len, M.leatherDark, 0, .045, 0)
  addBox(g, w * .96, .095, len * .66, colorMat, 0, .112, len * .115)
  addBox(g, w * 1.025, .085, len * .2, colorMat, 0, .125, len * .34)
  // thick turned-down head flap, lining and pillow
  addBox(g, w * 1.015, .06, len * .22, inner, 0, .155, -len * .2)
  addBox(g, w * .62, .14, .36, M.clothCream, 0, .21, -len * .37)
  addSphere(g, .18, M.clothCream, 0, .22, -len * .37, { scale: [1.35, .52, .9] })
  for (const fz of [-.03, .22, .42]) addBox(g, w + .025, .025, .055, accent, 0, .16, len * fz, { rot: [0, 0, 0] })
  for (const zz of [-.48, .48]) {
    addTorus(g, w * .52, .026, M.leather, 0, .135, zz, { rot: [0, 0, Math.PI / 2], seg: 4, tubeSeg: 4, arc: Math.PI })
    // Use small visible buckles instead of full straps that would cross the top.
    for (const sx of [-1, 1]) addBox(g, .06, .025, .075, M.brass, sx * w * .44, .16, zz)
  }
  // rolled pillow rope at the foot
  addCyl(g, .07, .07, w * .98, colorMat, 0, .17, len * .48, { rot: [0, 0, Math.PI / 2], seg: 10 })
  for (const sx of [-1, 1]) addTorus(g, .071, .015, M.rope, sx * w * .38, .17, len * .48, { rot: [0, Math.PI / 2, 0], seg: 12, tubeSeg: 5, cast: false })
  return g
}

function createBackpack(T, M, { packMat = M.leatherTan, flapMat = M.clothBlue } = {}) {
  const g = new T.Group(); g.name = 'travel_backpack'
  addBox(g, .44, .54, .27, packMat, 0, .31, 0)
  addBox(g, .37, .24, .10, packMat, 0, .22, .165)
  addBox(g, .46, .16, .31, flapMat, 0, .5, .015)
  addSphere(g, .12, flapMat, 0, .43, .13, { scale: [1.55, .55, .3] })
  // shoulder straps curling over sides and small buckles
  for (const sx of [-1, 1]) {
    addBox(g, .055, .45, .045, M.leather, sx * .145, .32, -.15, { rot: [.08, 0, 0] })
    addTorus(g, .048, .017, M.brass, sx * .145, .445, .16, { rot: [Math.PI / 2, 0, 0], seg: 12, tubeSeg: 6 })
    addBox(g, .055, .11, .035, M.leatherDark, sx * .145, .266, .215)
  }
  addBox(g, .035, .32, .035, M.leatherDark, 0, .43, .18)
  // rolled blanket strapped across the top and a side pouch
  addCyl(g, .095, .095, .56, M.clothRed, 0, .62, 0, { rot: [0, 0, Math.PI / 2], seg: 12 })
  for (const sx of [-1, 1]) addTorus(g, .097, .019, M.rope, sx * .16, .62, 0, { rot: [0, Math.PI / 2, 0], seg: 14, tubeSeg: 6 })
  addBox(g, .12, .2, .18, M.leather, .28, .32, .02)
  addBox(g, .13, .07, .2, flapMat, .28, .43, .02)
  // dangling tin mug
  addCyl(g, .06, .055, .12, M.steel, -.265, .21, .08, { rot: [0, 0, -1.1], seg: 12 })
  addTorus(g, .045, .013, M.ironDark, -.225, .27, .08, { rot: [0, 0, .4], seg: 12, tubeSeg: 5, arc: Math.PI })
  return g
}

function createLantern(T, M) {
  const g = new T.Group(); g.name = 'oil_lantern'
  addCyl(g, .15, .17, .055, M.brass, 0, .028, 0, { seg: 16 })
  addTorus(g, .15, .019, M.gold, 0, .056, 0, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 6 })
  addCyl(g, .11, .14, .08, M.brass, 0, .095, 0, { seg: 12 })
  addCyl(g, .105, .105, .25, M.glassGold, 0, .265, 0, { seg: 14, cast: false })
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .4; addCyl(g, .012, .012, .3, M.brass, Math.cos(a) * .11, .27, Math.sin(a) * .11, { seg: 6 }) }
  addCyl(g, .125, .135, .06, M.brass, 0, .45, 0, { seg: 12 })
  addCyl(g, .18, .11, .09, M.brass, 0, .5, 0, { seg: 12 })
  addTorus(g, .15, .022, M.ironDark, 0, .58, 0, { rot: [0, 0, .0], seg: 20, tubeSeg: 6, arc: Math.PI })
  const fire = createFire({ scale: .32, lightColor: '#ffc16e', lightIntensity: 0, lightDistance: 3.8, lightHeight: 0, sparks: 0, smoke: false, kind: 'lantern', phase: 2.2 })
  fire.group.position.set(0, .175, 0); g.add(fire.group)
  return { group: g, fire }
}

function createTent(T, M) {
  const g = new T.Group(); g.name = 'canvas_tent'
  const len = 2.5, halfD = 1.02, ridgeY = 1.76
  const angle = Math.atan2(ridgeY, halfD), slopeLen = Math.hypot(ridgeY, halfD)
  const cloth = new T.MeshStandardMaterial({ color: '#d3bf99', roughness: .96, side: T.DoubleSide })
  const clothDark = new T.MeshStandardMaterial({ color: '#a48c69', roughness: .98, side: T.DoubleSide })
  // interior mat and dark back wall
  addBox(g, len - .14, .035, halfD * 1.72, M.leatherDark, 0, .035, 0)
  const tri = new T.Shape(); tri.moveTo(-halfD, 0); tri.lineTo(halfD, 0); tri.lineTo(0, ridgeY); tri.closePath()
  const back = new T.Mesh(new T.ShapeGeometry(tri), clothDark); back.rotation.y = -Math.PI / 2; back.position.x = -len / 2; back.castShadow = back.receiveShadow = true; g.add(back)
  // two canvas slopes meeting at the ridge; each long axis runs down the slope
  for (const s of [1, -1]) {
    const phi = s > 0 ? angle : Math.PI - angle
    addBox(g, len, .045, slopeLen + .03, cloth, 0, ridgeY / 2, s * halfD / 2, { rot: [phi, 0, 0] })
    // painted red stripes following the slope
    for (const xx of [-.67, .67]) addBox(g, .36, .056, slopeLen + .04, M.clothRed, xx, ridgeY / 2 + .025, s * (halfD / 2 + .012), { rot: [phi, 0, 0] })
    // patched panel and stitched seam
    addBox(g, .5, .06, .48, clothDark, .02, ridgeY * .42, s * halfD * .58, { rot: [phi, 0, 0] })
    for (const xx of [-.94, .94]) addBox(g, .045, .06, slopeLen + .06, clothDark, xx, ridgeY / 2 + .012, s * (halfD / 2 + .01), { rot: [phi, 0, 0] })
  }
  // ridge pole, A-frame poles, stakes and taut guy ropes
  addCyl(g, .04, .04, len + .34, M.woodDark, 0, ridgeY + .03, 0, { rot: [0, 0, Math.PI / 2], seg: 10 })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBeam(g, [sx * (len / 2 - .06), .02, sz * (halfD + .05)], [sx * (len / 2 - .04), ridgeY + .05, 0], .037, M.woodWalnut)
    addCyl(g, .035, .045, .22, M.woodDark, sx * (len / 2 + .36), .09, sz * (halfD + .34), { rot: [sz * -.5, 0, 0], seg: 8 })
    addBeam(g, [sx * (len / 2 - .05), ridgeY - .02, 0], [sx * (len / 2 + .35), .06, sz * (halfD + .35)], .014, M.rope)
  }
  // open front: two tied-back canvas door flaps, angled aside
  for (const sz of [-1, 1]) {
    const flap = addBox(g, .035, .8, .74, cloth, len / 2 + .01, .78, sz * .62, { rot: [0, sz * -.22, .11] })
    addBox(g, .04, .17, .11, M.rope, len / 2 + .045, .8, sz * .46, { rot: [0, 0, .2] })
  }
  // a warm-looking interior cushion and bedside items
  addBox(g, .6, .13, .42, M.clothBlue, -.38, .12, .24)
  addBox(g, .42, .12, .33, M.clothCream, -.38, .21, -.05)
  addSphere(g, .22, M.leatherTan, .52, .16, -.28, { scale: [1.25, .8, 1] })
  addCyl(g, .05, .06, .26, M.glassGold, .82, .16, .55, { seg: 10 })
  // stacked supply chest just inside the open end
  addBox(g, .43, .28, .3, M.woodWalnut, .84, .16, -.44)
  addBox(g, .46, .06, .33, M.ironDark, .84, .245, -.44)
  return g
}

function createCampTable(T, M) {
  const g = new T.Group(); g.name = 'map_table'; const h = .88, w = 1.48, d = .86
  addBox(g, w, .095, d, M.woodOak, 0, h, 0)
  addBox(g, w + .08, .04, d + .08, M.woodDark, 0, h - .055, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, .085, h - .02, .085, M.woodWalnut, sx * (w / 2 - .13), (h - .02) / 2, sz * (d / 2 - .1))
  for (const sx of [-1, 1]) addBox(g, .06, .06, d - .22, M.woodDark, sx * (w / 2 - .13), .28, 0)
  addBox(g, w - .32, .045, .055, M.woodDark, 0, .29, 0)
  // world map, compass, quill, ink pot, oil lamp, mug, dagger and a wedge of bread
  const map = addPlane(g, .86, .66, new T.MeshStandardMaterial({ map: makeParchmentTexture(8, { title: true, seed: 4 }), roughness: .93 }), -.2, h + .061, .03, { rot: [-Math.PI / 2, 0, .06] })
  const map2 = addPlane(g, .3, .48, new T.MeshStandardMaterial({ map: makeParchmentTexture(6, { title: false, seed: 9 }), roughness: .95 }), -.52, h + .058, .03, { rot: [-Math.PI / 2, 0, .22] })
  // compass: brass ring, pale face, red and blue needle
  const comp = new T.Group(); comp.position.set(.01, h + .075, .17); g.add(comp)
  addCyl(comp, .125, .125, .032, M.brass, 0, 0, 0, { seg: 20 })
  addCyl(comp, .101, .101, .036, M.paper, 0, .008, 0, { seg: 20 })
  addTorus(comp, .115, .012, M.gold, 0, .022, 0, { rot: [Math.PI / 2, 0, 0], seg: 20, tubeSeg: 5 })
  addBox(comp, .018, .018, .16, M.clothRed, 0, .036, .02, { rot: [0, .5, 0] })
  addBox(comp, .018, .018, .07, M.clothBlue, .03, .036, -.02, { rot: [0, .5, 0] })
  addSphere(comp, .019, M.brass, 0, .055, 0)
  // ink pot + quill leaning from it
  addCyl(g, .07, .085, .1, M.ink, .32, h + .1, -.12, { seg: 14 })
  addTorus(g, .074, .014, M.brass, .32, h + .15, -.12, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 6 })
  addBeam(g, [.33, h + .13, -.12], [.2, h + .58, -.25], .012, M.paper)
  for (let i = 0; i < 4; i++) { const f = addPlane(g, .08, .23, M.clothCream, .25 - i * .025, h + .49 + i * .035, -.19 - i * .04, { rot: [.36, -.4, .58 + i * .16] }); f.material = M.clothCream }
  // knife, a quill-like pen stand and a candle dish
  const knife = createSword(T, M, { length: .28, width: .06, kind: 'dagger', hilt: M.brass, blade: M.steel }); knife.rotation.z = 1.28; knife.position.set(.52, h + .13, .22); g.add(knife)
  addBox(g, .26, .035, .2, M.woodWalnut, .52, h + .07, .26, { rot: [0, -.25, 0] })
  const rolls = createScroll(T, M, { length: .38, radius: .04 }); rolls.position.set(.47, h + .11, -.32); rolls.rotation.y = .55; g.add(rolls)
  addCyl(g, .085, .07, .15, M.woodPale, -.5, h + .135, -.27, { seg: 12 })
  addTorus(g, .08, .016, M.iron, -.5, h + .21, -.27, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 5 })
  addSphere(g, .09, M.ember, -.5, h + .225, -.27, { scale: [1, .5, 1], cast: false })
  return g
}

function createRopeCoil(T, M, { r = .26, turns = 4 } = {}) {
  const g = new T.Group(); g.name = 'rope_coil'
  for (let i = 0; i < turns; i++) addTorus(g, r - i * .022, .038, M.rope, Math.sin(i * 1.4) * .025, .045 + i * .063, Math.cos(i * 1.3) * .02, { rot: [Math.PI / 2, 0, .08 * i], seg: 24, tubeSeg: 7 })
  addTorus(g, r - .03, .038, M.rope, .16, .045, .16, { rot: [Math.PI / 2 + .16, .2, 1.1], seg: 24, tubeSeg: 7 })
  addCyl(g, .038, .038, .36, M.rope, .34, .06, .2, { rot: [Math.PI / 2, .5, 0], seg: 8 })
  return g
}

function createFoodBoard(T, M) {
  const g = new T.Group(); g.name = 'provisions'
  addBox(g, .58, .055, .38, M.woodWalnut, 0, .03, 0)
  addCyl(g, .105, .11, .07, M.goldDark, -.12, .095, -.02, { seg: 16 })
  addSphere(g, .11, M.woodPale, -.12, .145, -.02, { scale: [1, .55, 1] })
  // round cheese wheel with a cut wedge
  addCyl(g, .12, .13, .11, M.gold, .16, .12, .02, { seg: 16 })
  addSphere(g, .035, M.gold, .21, .175, .02, { cast: false })
  // two red apples and half a loaf
  addSphere(g, .058, M.clothRed, -.25, .11, .15, { cast: false })
  addCyl(g, .008, .01, .045, M.woodDark, -.25, .17, .15, { seg: 5 })
  addSphere(g, .052, M.clothRed, -.12, .105, .17, { cast: false })
  addSphere(g, .085, M.woodPale, .22, .115, -.17, { scale: [1.4, .7, .95] })
  return g
}

function createDryingRack(T, M) {
  const g = new T.Group(); g.name = 'herb_rack'
  addBox(g, .9, .06, .08, M.woodDark, 0, .88, 0)
  for (const sx of [-1, 1]) addCyl(g, .035, .04, .88, M.woodWalnut, sx * .38, .44, 0, { seg: 8 })
  addBox(g, .88, .05, .24, M.woodDark, 0, .44, 0)
  for (let i = 0; i < 7; i++) {
    const x = -.31 + i * .1, h = .17 + (i % 3) * .07
    for (let k = 0; k < 3; k++) addCyl(g, .02, .035, h, i % 2 ? M.mossBright : M.moss, x + k * .035, .83 - h / 2, k * .04 - .04, { rot: [0, 0, (k - 1) * .15], seg: 6, cast: false })
    addTorus(g, .035, .012, M.rope, x + .035, .84, 0, { rot: [Math.PI / 2, 0, 0], seg: 10, tubeSeg: 5, cast: false })
  }
  return g
}

function addHangingKitchen(T, scene, M) {
  const a = wallAnchor(scene, 'wall_camp_north', -9.85, 1.95, 3.64, 0.06)
  const g = new T.Group(); g.name = 'camp_kitchen_hooks'; g.position.set(...a.local); a.parent.add(g)
  // frying pan
  addBox(g, .09, .42, .035, M.woodDark, -.54, .04, .01)
  addCyl(g, .22, .2, .055, M.ironDark, -.54, -.2, .075, { rot: [Math.PI / 2, 0, 0], seg: 20 })
  addTorus(g, .205, .016, M.iron, -.54, -.2, .11, { rot: [0, 0, 0], seg: 20, tubeSeg: 5 })
  // ladle, ladle bowl, butcher's knife and small copper pot
  addBox(g, .035, .38, .028, M.woodWalnut, -.24, .06, .01)
  addSphere(g, .088, M.brass, -.24, -.17, .075, { scale: [1, .62, .42] })
  addBox(g, .045, .3, .035, M.woodDark, .05, .0, .01)
  addBox(g, .15, .11, .025, M.steel, .05, -.16, .045)
  addCyl(g, .15, .135, .21, M.copper, .4, -.1, .09, { rot: [Math.PI / 2, 0, 0], seg: 18 })
  addTorus(g, .145, .021, M.iron, .4, -.1, .205, { rot: [0, 0, 0], seg: 20, tubeSeg: 6 })
  addTorus(g, .12, .022, M.brass, .4, -.02, .075, { rot: [0, Math.PI / 2, 0], seg: 18, tubeSeg: 6, arc: Math.PI })
  // two bunches of herbs
  for (let i = 0; i < 2; i++) { const x = .7 + i * .13; addCyl(g, .022, .05, .31, M.moss, x, -.13, .08, { seg: 6, cast: false }); addTorus(g, .035, .012, M.rope, x, .04, .08, { rot: [Math.PI / 2, 0, 0], seg: 10, tubeSeg: 4, cast: false }) }
  return g
}

// ------------------------------------------------------------------------------------------ Camp
export function buildCamp(ctx) {
  const { T, M, scene, groups } = ctx
  const g = groups.camp; const r = rng(4201)
  const baseY = ZONES.camp.y

  // Tent in the far corner and two contrasting bedrolls.
  const tent = createTent(T, M); tent.position.set(-10.96, baseY, 4.95); tent.rotation.y = -.035; g.add(tent)
  const bedBlue = createBedroll(T, M, { colorMat: M.clothBlue, accent: M.clothOchre }); bedBlue.position.set(-11.55, baseY, 6.52); bedBlue.rotation.y = .06; g.add(bedBlue)
  const bedRed = createBedroll(T, M, { colorMat: M.clothRed, accent: M.clothOchre, inner: M.clothCream }); bedRed.position.set(-8.85, baseY, 5.22); bedRed.rotation.y = -.18; g.add(bedRed)
  // spare small rug runner beside the bedroll.
  addBox(g, 1.15, .025, 1.9, M.clothBlue, -10.25, baseY + .018, 6.7, { rot: [0, .1, 0], cast: false })
  for (const dz of [-.78, .78]) addBox(g, 1.1, .027, .075, M.clothOchre, -10.25, baseY + .022, 6.7 + dz, { rot: [0, .1, 0], cast: false })

  // Central campfire, stone ring, tripod and hanging iron pot.
  const fireX = -8.35, fireZ = 7.02
  const hearth = new T.Group(); hearth.name = 'campfire_hearth'; hearth.position.set(fireX, baseY, fireZ); g.add(hearth)
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * TAU, rad = .64 + r() * .06
    const stone = addSphere(hearth, .115 + r() * .05, i % 3 ? M.rockWarm : M.stoneLight, Math.cos(a) * rad, .065 + r() * .02, Math.sin(a) * rad, { scale: [1.35 + r() * .35, .72 + r() * .25, .95 + r() * .25], cast: true })
    stone.rotation.y = r() * TAU
  }
  // ash bed + glowing embers + crossed logs
  addCyl(hearth, .48, .5, .035, M.ash, 0, .025, 0, { seg: 20, cast: false })
  for (let i = 0; i < 8; i++) { const a = i * 2.1 + .3; addSphere(hearth, .055 + r() * .03, M.coal, Math.cos(a) * .26, .075, Math.sin(a) * .26, { cast: false, scale: [1.2, .6, 1.1] }) }
  for (let i = 0; i < 7; i++) { const a = i * 2.1; addSphere(hearth, .038, M.ember, Math.cos(a + .5) * .25, .085, Math.sin(a + .5) * .25, { cast: false, scale: [1, .7, 1] }) }
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4 + .45
    const log = addCyl(hearth, .07, .085, 1.0, M.woodDark, 0, .17 + i * .018, 0, { rot: [Math.PI / 2 + (i % 2 ? .06 : -.06), a, .08], seg: 10 })
    // charred end caps and a bright ember crack
    addSphere(hearth, .072, M.coal, Math.cos(a) * .43, .165, -Math.sin(a) * .43, { cast: false, scale: [1, .85, 1] })
    addBox(hearth, .39, .022, .024, M.ember, Math.cos(a) * .03, .245, Math.sin(a) * .03, { rot: [0, a, 0], cast: false })
  }
  const campFire = createFire({ scale: 1.0, phase: 0.4, lightColor: '#ff9846', lightIntensity: 5.5, lightDistance: 8.0, lightHeight: .52, sparks: 34, smoke: true, kind: 'campfire' })
  campFire.group.position.set(0, .16, 0); hearth.add(campFire.group)
  // Cooking tripod, chain and pot.
  const apex = [0, 1.86, 0]
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3 + .7
    addBeam(hearth, [Math.cos(a) * .95, .08, Math.sin(a) * .95], apex, .038, M.woodWalnut)
    addTorus(hearth, .055, .02, M.rope, apex[0], apex[1] - .07, apex[2], { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 6 })
  }
  addCyl(hearth, .04, .04, .34, M.woodDark, 0, 1.86, 0, { seg: 8 })
  for (let i = 0; i < 5; i++) addTorus(hearth, .052, .018, M.ironDark, 0, 1.72 - i * .087, 0, { rot: [0, (i % 2) * Math.PI / 2, 0], seg: 12, tubeSeg: 6 })
  const potG = new T.Group(); potG.position.set(0, .99, 0); hearth.add(potG)
  addSphere(potG, .29, M.ironDark, 0, .04, 0, { hi: true, scale: [1.04, .8, 1.04] })
  addTorus(potG, .265, .038, M.iron, 0, .17, 0, { rot: [Math.PI / 2, 0, 0], seg: 24, tubeSeg: 7 })
  addTorus(potG, .26, .026, M.ironDark, 0, .24, 0, { rot: [Math.PI / 2, 0, 0], seg: 22, tubeSeg: 6, arc: Math.PI })
  addTorus(potG, .15, .022, M.brass, .34, .11, 0, { rot: [0, 0, Math.PI / 2], seg: 18, tubeSeg: 6, arc: Math.PI })
  addCyl(potG, .234, .22, .028, M.ember, 0, .16, 0, { seg: 22, cast: false })
  // ladle resting in pot
  addBeam(potG, [.06, .17, .03], [.44, .49, .16], .023, M.woodWalnut)
  addSphere(potG, .075, M.iron, .06, .17, .03, { scale: [1, .45, 1] })
  for (let i = 0; i < 4; i++) addSphere(potG, .044, M.clothOchre, -.11 + i * .075, .188, (i % 2 ? .05 : -.03), { cast: false, scale: [1.2, .48, .9] })
  // click volume for the fire
  const fireHit = addBox(hearth, 1.55, 1.65, 1.55, M.invisibleHit, 0, .72, 0, { sharp: true, cast: false, receive: false })
  fireHit.userData.interact = 'campfire'; fireHit.userData.pick = true; fireHit.userData.noBatch = true
  const fireGlow = makeGlowSprite('#ff9f50', 1.9, .13); fireGlow.position.set(0, .35, 0); hearth.add(fireGlow)

  // Edge table with a map, compass, quill, ink, and the oil lamp.
  const table = createCampTable(T, M); table.position.set(-6.45, baseY, 8.82); table.rotation.y = -.1; g.add(table)
  const lamp = createLantern(T, M); lamp.group.position.set(-6.96, baseY + .945, 8.62); lamp.group.scale.setScalar(.76); g.add(lamp.group)
  const tableStool = createStool(T, M, { height: .47 }); tableStool.position.set(-7.25, baseY, 9.36); tableStool.rotation.y = .4; g.add(tableStool)
  const tripodStool = createStool(T, M, { height: .43 }); tripodStool.position.set(-8.0, baseY, 8.1); tripodStool.rotation.y = -.3; g.add(tripodStool)
  const sack = createSack(T, M, { r: .31, h: .55 }); sack.position.set(-7.17, baseY, 8.14); sack.rotation.y = .5; g.add(sack)

  // Barrel and crate provisions against the north wall.
  const barrelA = createBarrel(T, M, { r: .31, h: .76 }); barrelA.position.set(-7.35, baseY, 4.05); barrelA.rotation.y = .3; g.add(barrelA)
  const barrelB = createBarrel(T, M, { r: .25, h: .62, mat: M.woodWalnut, band: M.brass }); barrelB.position.set(-6.72, baseY, 4.13); barrelB.rotation.y = 1.1; g.add(barrelB)
  const crateA = createCrate(T, M, { w: .68, h: .56, d: .62 }); crateA.position.set(-8.16, baseY, 4.02); crateA.rotation.y = .08; g.add(crateA)
  const crateB = createCrate(T, M, { w: .48, h: .34, d: .48, mat: M.woodWalnut }); crateB.position.set(-8.18, baseY + .56, 4.04); crateB.rotation.y = -.14; g.add(crateB)
  const potionLean = createPotion(T, M, { variant: 0, scale: 1.2 }); potionLean.position.set(-8.33, baseY + .91, 4.12); g.add(potionLean)
  const potionTeal = createPotion(T, M, { variant: 1, scale: 1.0 }); potionTeal.position.set(-8.01, baseY + .91, 4.14); g.add(potionTeal)
  const scrolls = createScroll(T, M, { length: .42 }); scrolls.position.set(-7.35, baseY + .80, 4.02); scrolls.rotation.y = .8; g.add(scrolls)
  const food = createFoodBoard(T, M); food.position.set(-6.93, baseY, 4.86); food.rotation.y = .2; g.add(food)
  const ropes = createRopeCoil(T, M); ropes.position.set(-7.75, baseY, 6.06); g.add(ropes)

  // Camp chest, backpacks and scattered equipment. These tell the "just left" story.
  const chest = createChest(T, M, { ...CHEST_SPOTS.camp, action: 'campChest', label: '营地补给箱 · 点击打开', loot: 'camp' })
  chest.group.position.set(CHEST_SPOTS.camp.x, baseY, CHEST_SPOTS.camp.z); chest.group.rotation.y = CHEST_SPOTS.camp.rotY; g.add(chest.group)
  const packA = createBackpack(T, M, { packMat: M.leatherTan, flapMat: M.clothBlue }); packA.position.set(-6.42, baseY, 6.02); packA.rotation.y = -.72; g.add(packA)
  const packB = createBackpack(T, M, { packMat: M.leather, flapMat: M.clothRed }); packB.position.set(-9.2, baseY, 6.12); packB.rotation.y = .9; packB.scale.setScalar(.92); g.add(packB)
  // boots near the tent and a dropped walking stick
  for (const sx of [-1, 1]) {
    const boot = new T.Group(); boot.position.set(-9.56 + sx * .14, baseY, 6.85 + sx * .06); boot.rotation.y = .18 + sx * .22; g.add(boot)
    addBox(boot, .16, .32, .18, M.leatherDark, 0, .17, 0); addBox(boot, .17, .115, .33, M.leather, 0, .06, .07); addSphere(boot, .09, M.leather, 0, .065, .22, { scale: [1, .65, 1.1] }); addTorus(boot, .085, .02, M.rope, 0, .28, 0, { rot: [Math.PI / 2, 0, 0], seg: 14, tubeSeg: 5 })
  }
  addBeam(g, [-9.15, baseY + .06, 7.55], [-7.95, baseY + .06, 7.85], .034, M.woodDark)
  addTorus(g, .075, .024, M.brass, -8.0, baseY + .076, 7.84, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 6, arc: Math.PI * 1.5 })
  addSphere(g, .12, M.clothRed, -8.49, baseY + .07, 7.65, { scale: [1.4, .7, 1.05] })

  // Drying rack, hanging kitchenware and gear leaning by the entrance.
  const rack = createDryingRack(T, M); rack.position.set(-10.27, baseY, 3.96); rack.rotation.y = .03; g.add(rack)
  addHangingKitchen(T, scene, M)
  const shieldCamp = createShield(T, M, { w: .72, h: .84, kind: 'kite', field: M.clothBlue, trim: M.iron, sigil: true })
  shieldCamp.position.set(-12.26, baseY + .77, 5.82); shieldCamp.rotation.set(-.08, Math.PI / 2, .06); g.add(shieldCamp)
  const swordCamp = createSword(T, M, { length: 1.08, hilt: M.brass, blade: M.steel }); swordCamp.position.set(-12.14, baseY + .55, 6.25); swordCamp.rotation.set(-.08, .3, -.25); g.add(swordCamp)
  addBox(g, .08, .3, .32, M.ironDark, -12.34, baseY + 1.34, 5.82)
  // crossed spare blades on the north wall
  for (const s of [-1, 1]) {
    const sw = createSword(T, M, { length: 1.02, hilt: M.brass, blade: M.steel }); sw.scale.setScalar(.84)
    const a = wallAnchor(scene, 'wall_camp_north', -8.9 + s * .17, 1.66, 3.58, .08)
    sw.position.set(a.local[0], a.local[1], a.local[2]); sw.rotation.z = s * .76; a.parent.add(sw)
  }
  const roundWallShield = createShield(T, M, { w: .68, h: .68, kind: 'round', field: M.woodRed, trim: M.brass, sigil: true })
  const asw = wallAnchor(scene, 'wall_camp_north', -8.9, 2.18, 3.58, .055); roundWallShield.position.set(asw.local[0] + .32, asw.local[1], asw.local[2]); roundWallShield.rotation.z = 0; asw.parent.add(roundWallShield)

  // Interactive torches.
  const torchSpot = TORCH_SPOTS.camp
  const torch = createWallTorch(scene, M, { wallName: 'wall_camp_west', worldX: torchSpot.x, worldY: torchSpot.y, worldZ: torchSpot.z, action: 'torchCamp', label: '营地火把 · 点击点燃或熄灭', scale: .7, phase: 1.7, lightIntensity: 2.2, lightDistance: 5.6 })

  const torches = [torch], fires = [campFire, lamp.fire, torch.fire]
  return { zone: 'camp', group: g, chests: { camp: chest }, fires, torches, campFire, lamp, tent }
}

// ------------------------------------------------------------------------------------------ Armory
export function buildArmory(ctx) {
  const { T, M, scene, groups } = ctx
  const g = groups.armory; const r = rng(7321); const baseY = ZONES.armory.y

  // Raised armor dais + full plate armor.
  addBox(g, 1.42, .16, 1.34, M.stoneGold, -10.95, baseY + .08, -8.06)
  addBox(g, 1.58, .07, 1.5, M.stoneDark, -10.95, baseY + .035, -8.06)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addSphere(g, .085, M.brass, -10.95 + sx * .6, baseY + .165, -8.06 + sz * .55, { scale: [1, .5, 1] })
  const armor = createArmorStand(T, M); armor.position.set(-10.95, baseY + .16, -8.06); armor.rotation.y = .14; armor.scale.setScalar(1.04); g.add(armor)
  const helmStand = createShield(T, M, { w: .68, h: .85, kind: 'kite', field: M.woodWalnut, trim: M.brass, sigil: true }); helmStand.position.set(-10.12, baseY + .16 + .55, -7.42); helmStand.rotation.set(-.12, .35, -.08); g.add(helmStand)
  const spareSpear = createSpear(T, M, { length: 1.8 }); spareSpear.position.set(-11.7, baseY + .16, -7.2); spareSpear.rotation.z = -.16; g.add(spareSpear)

  // North-wall weapon rack, loaded with varied blades, axes and polearms.
  const rack = new T.Group(); rack.name = 'weapon_rack'; rack.position.set(-8.3, baseY, -9.36); g.add(rack)
  for (const sx of [-1, 1]) {
    addBox(rack, .16, .18, .54, M.woodDark, sx * 1.42, .09, 0)
    addBox(rack, .14, 2.16, .16, M.woodDark, sx * 1.42, 1.15, -.03)
    addSphere(rack, .11, M.brass, sx * 1.42, 2.27, -.03, { scale: [1, .75, 1] })
    addBox(rack, .09, 1.7, .12, M.woodWalnut, sx * 1.42, 1.08, .02)
  }
  for (const yy of [.5, 1.14, 1.72]) addBox(rack, 2.95, .105, .24, M.woodOak, 0, yy, 0)
  addBox(rack, 2.8, .16, .16, M.woodDark, 0, 2.24, -.03)
  for (let i = 0; i < 9; i++) addTorus(rack, .045, .015, M.iron, -1.2 + i * .3, 2.31, -.02, { rot: [Math.PI / 2, 0, 0], seg: 10, tubeSeg: 5, cast: false })
  // Back rail to make dark silhouettes pop behind the steel.
  addBox(rack, 2.68, 1.38, .045, M.woodDark, 0, 1.25, -.15)
  const sword1 = createSword(T, M, { length: 1.14, width: .125, hilt: M.gold, grip: M.leatherDark }); sword1.position.set(-1.02, .92, .2); rack.add(sword1)
  const sword2 = createSword(T, M, { length: .9, width: .095, hilt: M.steel, grip: M.leather }); sword2.position.set(-.63, 1.13, .2); sword2.rotation.z = -.07; rack.add(sword2)
  const dagger = createSword(T, M, { length: .43, width: .078, kind: 'dagger', hilt: M.gold, blade: M.silver }); dagger.position.set(-.35, 1.41, .25); rack.add(dagger)
  const axe1 = createAxe(T, M, { length: 1.38 }); axe1.position.set(.07, .68, .21); rack.add(axe1)
  const axe2 = createAxe(T, M, { length: 1.02 }); axe2.position.set(.42, .94, .22); axe2.rotation.z = .04; rack.add(axe2)
  const spear1 = createSpear(T, M, { length: 1.92, halberd: true }); spear1.position.set(.86, .14, .2); rack.add(spear1)
  const spear2 = createSpear(T, M, { length: 1.82 }); spear2.position.set(1.17, .19, .16); spear2.rotation.z = -.045; rack.add(spear2)
  // small round buckler hanging from the rack
  const buckler = createShield(T, M, { w: .52, h: .52, kind: 'round', field: M.clothRed, trim: M.steel, sigil: true }); buckler.position.set(1.14, 1.48, .22); rack.add(buckler)
  // torches and shadows read against the rack from the default south-easterly cameras.

  // Forge hearth tucked against the west wall, with a small ambient fire.
  const forge = new T.Group(); forge.name = 'forge_hearth'; forge.position.set(-12.06, baseY, -7.66); g.add(forge)
  addBox(forge, .82, .22, 1.0, M.stoneDark, 0, .11, 0)
  addBox(forge, .86, .68, .96, M.stoneWarm, 0, .54, 0)
  addBox(forge, .09, .58, .66, M.foundation, .42, .52, 0, { sharp: true })
  addBox(forge, 1.0, .17, 1.08, M.stoneDark, 0, .95, 0)
  addBox(forge, .66, .9, .68, M.stoneDark, -.15, 1.47, 0)
  addBox(forge, .8, .14, .82, M.stoneGold, -.15, 1.94, 0)
  // glowing coal bed and small iron grate
  for (let i = 0; i < 9; i++) addSphere(forge, .08 + r() * .04, i % 3 ? M.coal : M.ember, .34 + r() * .08, .31 + r() * .07, (r() - .5) * .6, { cast: false, scale: [1, .75, 1.1] })
  for (const zz of [-.23, 0, .23]) addBox(forge, .06, .58, .035, M.ironDark, .47, .55, zz)
  addBox(forge, .065, .055, .68, M.ironDark, .47, .84, 0)
  const forgeFire = createFire({ scale: .62, phase: 2.9, lightColor: '#ff8c38', lightIntensity: 3.0, lightDistance: 5.2, lightHeight: .02, sparks: 10, smoke: true, kind: 'forge' })
  forgeFire.group.position.set(.25, .36, 0); forge.add(forgeFire.group)
  // anvil-side coal bucket and long tongs
  const coalBucket = createBucket(T, M, { r: .22, h: .34 })
  coalBucket.position.set(-11.42, baseY, -7.96); g.add(coalBucket)
  for (let i = 0; i < 6; i++) addSphere(coalBucket, .06, i % 2 ? M.coal : M.ember, (r() - .5) * .24, .28 + r() * .08, (r() - .5) * .24, { cast: false })

  // West-wall workbench with anvil and tools.
  const bench = new T.Group(); bench.name = 'armorer_workbench'; bench.position.set(-12.02, baseY, -5.55); g.add(bench)
  addBox(bench, .82, .095, 1.9, M.woodOak, 0, .95, 0)
  addBox(bench, .86, .06, 1.96, M.woodWalnut, 0, .89, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(bench, .09, .9, .09, M.woodDark, sx * .32, .45, sz * .82)
  addBox(bench, .68, .055, 1.54, M.woodWalnut, 0, .3, 0)
  addBox(bench, .08, .11, 1.35, M.woodDark, .36, .76, 0)
  addBox(bench, .06, .36, .045, M.iron, -.38, .6, .66, { rot: [0, 0, .28] })
  // Anvil on its block.
  addCyl(bench, .19, .21, .2, M.woodWalnut, 0, 1.1, -.35, { seg: 10 })
  addBox(bench, .34, .1, .44, M.ironDark, 0, 1.24, -.35)
  addBox(bench, .23, .2, .3, M.ironDark, 0, 1.39, -.35)
  addBox(bench, .5, .14, .31, M.iron, 0, 1.56, -.35)
  const horn = addCyl(bench, .018, .105, .34, M.iron, .4, 1.56, -.35, { rot: [0, 0, -Math.PI / 2], seg: 12 })
  addBox(bench, .32, .045, .16, M.iron, -.02, 1.53, -.35)
  // hammer lying across the anvil, tongs and ingots.
  const hammer = new T.Group(); hammer.position.set(.17, 1.68, -.14); hammer.rotation.y = -.4; bench.add(hammer)
  addCyl(hammer, .025, .03, .52, M.woodWalnut, 0, 0, 0, { rot: [0, 0, Math.PI / 2 - .24], seg: 8 })
  addBox(hammer, .2, .11, .115, M.steel, -.27, .045, 0, { rot: [0, 0, .1] })
  for (const sx of [-1, 1]) addCyl(bench, .017, .022, .54, M.iron, .15 + sx * .055, 1.035, .3, { rot: [Math.PI / 2 - .08, 0, sx * .12], seg: 7 })
  const ingotMat = [M.iron, M.brass, M.steel, M.iron]
  for (let i = 0; i < 4; i++) addBox(bench, .24, .075, .115, ingotMat[i], -.13 + (i % 2) * .26, 1.02 + Math.floor(i / 2) * .078, .12, { rot: [0, i * .12, 0] })
  addBox(bench, .29, .087, .14, M.gold, .09, 1.19, .13, { rot: [0, .25, 0] })
  // coal pile on the far end, box of tools and a leather apron hanging from the bench.
  for (let i = 0; i < 10; i++) addSphere(bench, .055 + r() * .035, i % 5 === 0 ? M.ember : M.coal, -.15 + (r() - .5) * .36, 1.02 + r() * .08, .68 + (r() - .5) * .28, { cast: false, scale: [1.2, .8, 1] })
  const toolbox = new T.Group(); toolbox.position.set(.02, 1.0, -.79); bench.add(toolbox)
  addBox(toolbox, .46, .22, .24, M.woodDark, 0, .12, 0)
  addBox(toolbox, .48, .055, .26, M.woodWalnut, 0, .255, -.05, { rot: [-.35, 0, 0] })
  addTorus(toolbox, .085, .02, M.brass, 0, .29, -.02, { rot: [0, 0, 0], seg: 14, tubeSeg: 6, arc: Math.PI })
  for (const sx of [-1, 1]) addBox(toolbox, .06, .085, .035, M.brass, sx * .16, .15, .135)
  addCyl(toolbox, .018, .018, .25, M.steel, -.08, .32, .01, { rot: [.0, .3, .35], seg: 6 })
  // leather apron hung on the bench front edge
  addBox(bench, .035, .62, .37, M.leather, .45, .58, .38, { rot: [0, 0, .04], cast: false })
  addBox(bench, .04, .14, .25, M.leatherDark, .47, .9, .38)
  addTorus(bench, .1, .02, M.rope, .44, .86, .38, { rot: [0, Math.PI / 2, 0], seg: 12, tubeSeg: 5, arc: Math.PI })
  // wall shelf above the workbench
  const shelfAnchor = wallAnchor(scene, 'wall_armory_west', -12.6, baseY + 1.88, -5.55, 0.0)
  const shelf = new T.Group(); shelf.position.set(shelfAnchor.local[0], shelfAnchor.local[1], shelfAnchor.local[2] + .14); shelfAnchor.parent.add(shelf)
  addBox(shelf, 1.6, .055, .27, M.woodDark, 0, 0, 0)
  for (const sx of [-1, 1]) { addBox(shelf, .05, .25, .05, M.ironDark, sx * .62, -.14, -.08); addBox(shelf, .05, .05, .26, M.ironDark, sx * .62, -.03, -.02) }
  // helmet on shelf, ingot stack, chest-like box, bottles
  addSphere(shelf, .14, M.steel, -.52, .16, .01, { hi: true, scale: [1, 1.03, 1] }); addBox(shelf, .22, .055, .1, M.ironDark, -.52, .16, .13); addBox(shelf, .04, .22, .2, M.clothRed, -.52, .26, 0, { rot: [0, 0, 0] })
  for (let i = 0; i < 3; i++) addBox(shelf, .24, .075, .115, i === 1 ? M.brass : M.iron, -.08, .065 + i * .076, 0, { rot: [0, i * .08, 0] })
  const bottle = createPotion(T, M, { variant: 2, scale: 1.05 }); bottle.position.set(.55, .04, 0); shelf.add(bottle)
  const bottle2 = createPotion(T, M, { variant: 0, scale: .95 }); bottle2.position.set(.36, .04, -.02); shelf.add(bottle2)
  addBox(shelf, .36, .19, .2, M.woodWalnut, .02, .1, -.01)
  addBox(shelf, .38, .04, .22, M.ironDark, .02, .2, -.01)

  // Banners and crossed ceremonial weapons.
  addBanner(wall_armory_north(scene), M, { ...wall_armory_northOffset(scene, -10.4, 2.88, -.28), w: .82, h: 1.72, tex: makeBannerTexture('flame') })
  addBanner(wall_armory_west(scene), M, { ...wall_armory_westOffset(scene, -4.35, 2.86, -0.22), w: .78, h: 1.58, tex: makeBannerTexture('flame') })
  // banner rods sit just proud of the wall; helper functions keep local coordinates tidy.

  // crossed blades on the north wall, right of the main banner
  const crossShield = createShield(T, M, { w: .64, h: .64, kind: 'round', field: M.woodDark, trim: M.brass, sigil: true })
  const csA = wallAnchor(scene, 'wall_armory_north', -7.32, 2.03, -9.54, .055)
  crossShield.position.set(csA.local[0], csA.local[1], csA.local[2]); csA.parent.add(crossShield)
  for (const s of [-1, 1]) {
    const sw = createSword(T, M, { length: 1.2, width: .125, hilt: M.gold, blade: M.steel }); sw.scale.setScalar(.92)
    const a = wallAnchor(scene, 'wall_armory_north', -7.32, 2.03, -9.58, .085)
    sw.position.set(a.local[0], a.local[1] - .33, a.local[2]); sw.rotation.z = s * .78; a.parent.add(sw)
  }
  // a row of iron hooks with hanging tools on the west wall near the armor stand
  for (let i = 0; i < 3; i++) {
    const a = wallAnchor(scene, 'wall_armory_west', -12.58, 1.95, -8.65 + i * .34, .06)
    const hk = new T.Group(); hk.position.set(a.local[0], a.local[1], a.local[2]); a.parent.add(hk)
    addTorus(hk, .07, .022, M.iron, 0, 0, 0, { rot: [0, 0, 0], seg: 14, tubeSeg: 6 })
    addBox(hk, .045, .32, .05, M.woodDark, 0, -.24, 0)
    addBox(hk, .16, .11, .085, M.iron, 0, -.39, 0)
  }

  // Supply chest near the south-west corner.
  const chest = createChest(T, M, { ...CHEST_SPOTS.armory, action: 'armoryChest', label: '军需箱 · 点击打开', loot: 'armory' })
  chest.group.position.set(CHEST_SPOTS.armory.x, baseY, CHEST_SPOTS.armory.z); chest.group.rotation.y = CHEST_SPOTS.armory.rotY; g.add(chest.group)
  const pack = createBackpack(T, M, { packMat: M.leatherDark, flapMat: M.clothOchre }); pack.position.set(-10.73, baseY, -4.32); pack.rotation.y = .65; pack.scale.setScalar(.84); g.add(pack)
  const dummy = createTrainingDummy(T, M); dummy.position.set(-7.08, baseY, -3.92); dummy.rotation.y = -.25; g.add(dummy)

  // Three interactive wall torches (two in the armory, one by the camp).
  const torchA = createWallTorch(scene, M, { wallName: 'wall_armory_west', ...torchWorld(TORCH_SPOTS.armoryA), action: 'torchArmoryA', label: '武器库火把 · 点击点燃或熄灭', lightIntensity: 2.3, lightDistance: 5.8, scale: .74, phase: .6 })

  const fires = [forgeFire, torchA.fire]
  return { zone: 'armory', group: g, chests: { armory: chest }, fires, torches: [torchA], forgeFire, armor }
}

// banner helpers: return {x,y,z,rotY} positioned in each wall root's local space.
// They keep the banner flat against the interior wall while all attached art follows the cutaway height.
function wall_armory_north(scene) { return scene.getObjectByName('wall_armory_north') }
function wall_armory_northOffset(scene, worldX, worldY, dyWorld) {
  const a = wallAnchor(scene, 'wall_armory_north', worldX, worldY, -9.57, .075)
  return { x: a.local[0], y: a.local[1], z: a.local[2], rotY: 0 }
}
function wall_armory_west(scene) { return scene.getObjectByName('wall_armory_west') }
function wall_armory_westOffset(scene, worldZ, worldY, dyWorld) {
  const a = wallAnchor(scene, 'wall_armory_west', -12.37, worldY, worldZ, .075)
  return { x: a.local[0], y: a.local[1], z: a.local[2], rotY: 0 }
}
function torchWorld(t) { return { worldX: t.x, worldY: t.y, worldZ: t.z } }

function createBucket(T, M, { r = .2, h = .34, mat = M.woodDark, band = M.iron } = {}) {
  const g = new T.Group()
  const pts = [new T.Vector2(r * .76, 0), new T.Vector2(r * .92, h * .35), new T.Vector2(r, h), new T.Vector2(r * .9, h)]
  const geo = new T.LatheGeometry(pts, 14)
  const b = new T.Mesh(geo, mat); b.castShadow = b.receiveShadow = true; g.add(b)
  addCyl(g, r * .82, r * .82, .035, M.woodDark, 0, .02, 0, { seg: 14 })
  for (const y of [h * .22, h * .86]) addTorus(g, r * (y < h * .4 ? .84 : 1.0), .022, band, 0, y, 0, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 6 })
  addTorus(g, r, .022, M.iron, 0, h, 0, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 6 })
  return g
}


// ------------------------------------------------------------------------------------------ Corridor dressing
export function buildCorridor(ctx) {
  const { T, M, scene, groups } = ctx
  const g = new T.Group(); g.name = 'corridor_dressing'; g.userData.zoneId = 'corridor'; scene.add(g); groups.corridor = g
  // Banner, round shield and crossed swords on the corridor end wall, local to the wall root so it follows the cutaway.
  const bn = wallAnchor(scene, 'wall_corridor_end', -5.45, 2.28, .04, .06)
  addBanner(bn.parent, M, { x: bn.local[0], y: bn.local[1], z: bn.local[2] + .035, rotY: 0, w: .62, h: 1.42, tex: makeBannerTexture('flame') })
  for (const s of [-1, 1]) {
    const sw = createSword(T, M, { length: 1.04, width: .12, hilt: M.brass, blade: M.steel }); sw.scale.setScalar(.84)
    const a = wallAnchor(scene, 'wall_corridor_end', -5.45, 1.12, .04, .085)
    sw.position.set(a.local[0], a.local[1], a.local[2]); sw.rotation.z = s * .76; a.parent.add(sw)
  }
  const sh = createShield(T, M, { w: .56, h: .64, kind: 'round', field: M.woodRed, trim: M.brass, sigil: true })
  const sa = wallAnchor(scene, 'wall_corridor_end', -5.45, 1.56, .04, .10)
  sh.position.set(sa.local[0], sa.local[1], sa.local[2]); sa.parent.add(sh)
  // A worn indigo runner draws the eye down the corridor towards the turn arch.
  addBox(g, 3.42, .014, .78, M.clothBlue, -2.42, .118, .02, { cast: false, receive: true })
  for (const sz of [-.345, .345]) addBox(g, 3.4, .018, .045, M.brass, -2.42, .126, .02 + sz, { cast: false })
  for (const sx of [-1.67, 1.67]) addBox(g, .05, .018, .72, M.brass, -2.42 + sx, .126, .02, { cast: false })
  for (let i = 0; i < 7; i++) addBox(g, .11, .018, .3, i % 2 ? M.clothOchre : M.clothPurple, -3.76 + i * .44, .127, .02, { rot: [0, 0, Math.PI / 4], cast: false })
  // A dropped helmet, rolled note and a shallow puddle make the empty corridor feel lived-in.
  const helm = new T.Group(); helm.position.set(-3.18, .13, .3); helm.rotation.set(.22, .5, 1.15); g.add(helm)
  addSphere(helm, .14, M.steel, 0, 0, 0, { hi: true, scale: [1, .92, 1.02] }); addBox(helm, .25, .065, .11, M.ironDark, 0, -.015, .13); addTorus(helm, .142, .025, M.brass, 0, 0, 0, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 6 }); addBox(helm, .04, .23, .4, M.clothRed, 0, .04, -.02, { rot: [0, 0, .4] })
  const note = new T.Group(); note.position.set(-2.05, .135, .24); note.rotation.y = .45; g.add(note)
  addBox(note, .32, .012, .24, M.parchment, 0, 0, 0, { rot: [0, 0, 0] }); addCyl(note, .035, .035, .32, M.parchment, .1, .04, .02, { rot: [0, 0, Math.PI / 2], seg: 8 }); addTorus(note, .04, .012, M.clothRed, .1, .04, .02, { rot: [0, Math.PI / 2, 0], seg: 12, tubeSeg: 5 })
  addCyl(g, .25, .31, .012, new T.MeshStandardMaterial({ color: '#173d4b', roughness: .16, metalness: .32, transparent: true, opacity: .48 }), -1.2, .119, -.2, { seg: 20, cast: false })
  // A few floor props kept tight to the low corner so the corridor lane stays open.
  const barrel = createBarrel(T, M, { r: .24, h: .58, mat: M.woodWalnut, band: M.copper }); barrel.position.set(-4.97, .11, -1.7); barrel.rotation.y = .4; g.add(barrel)
  const crate = createCrate(T, M, { w: .5, h: .4, d: .45, mat: M.woodOak }); crate.position.set(-4.82, .11, -2.42); crate.rotation.y = .18; g.add(crate)
  const sack = createSack(T, M, { r: .22, h: .4, mat: M.leatherTan }); sack.position.set(-4.46, .11, -2.72); sack.rotation.y = .6; g.add(sack)
  const torch = createWallTorch(scene, M, { wallName: 'wall_corridor_end', worldX: -5.45, worldY: 1.94, worldZ: .5, action: 'torchCorridor', label: '走廊火把 · 点击点燃或熄灭', scale: .68, phase: .9, lightIntensity: 2.2, lightDistance: 5.5 })
  return { zone: 'corridor', group: g, fires: [torch.fire], torches: [torch] }
}
