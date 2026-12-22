// Wall-mounted interactive torch: iron bracket, wooden brand, bowl, flame rig and hit volume.
import * as THREE from 'three'
import { addBox, addCyl, addSphere, addTorus, UNIT_BOX, UNIT_CYL, cachedGeometry } from './dungeon-core.js'
import { createFire } from './dungeon-fx.js'
import { wallAnchor } from './dungeon-wall-utils.js'

export function createWallTorch(scene, M, {
  wallName, worldX, worldY, worldZ, action, label = '火把 · 点击点燃或熄灭',
  scale = 0.72, phase = 0.3, lightColor = '#ffb45a', lightIntensity = 2.2, lightDistance = 5.8,
}) {
  const anchor = wallAnchor(scene, wallName, worldX, worldY, worldZ, 0.02)
  const root = new THREE.Group(); root.name = 'torch_' + action; root.userData.interactiveRoot = true; root.userData.noBatch = true
  root.position.set(anchor.local[0], anchor.local[1], anchor.local[2]); anchor.parent.add(root)
  // Wall plate and bracket
  addBox(root, .24, .36, .055, M.ironDark, 0, 0, .028)
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) addSphere(root, .018, M.brass, sx * .085, sy * .135, .062, { cast: false })
  addBox(root, .075, .075, .31, M.ironDark, 0, .035, .17)
  addTorus(root, .09, .023, M.iron, 0, .055, .33, { rot: [Math.PI / 2, 0, 0], seg: 16, tubeSeg: 6 })
  addTorus(root, .058, .017, M.ironDark, 0, -.08, .14, { rot: [0, 0, 0], seg: 12, tubeSeg: 6 })
  // Wooden brand wrapped in a dark cloth strip
  addCyl(root, .036, .048, .58, M.woodDark, 0, .02, .27, { rot: [-.18, 0, 0], seg: 10 })
  addTorus(root, .05, .018, M.leatherDark, 0, -.12, .225, { rot: [Math.PI / 2 + .18, 0, 0], seg: 14, tubeSeg: 6 })
  // Crown-shaped iron fire basket
  addCyl(root, .135, .075, .15, M.iron, 0, .285, .315, { seg: 12 })
  addTorus(root, .138, .023, M.brass, 0, .355, .315, { rot: [Math.PI / 2, 0, 0], seg: 18, tubeSeg: 6 })
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2
    addBox(root, .024, .18, .024, M.ironDark, Math.cos(a) * .12, .36, .315 + Math.sin(a) * .12, { rot: [Math.sin(a) * .32, 0, -Math.cos(a) * .32], cast: false })
  }
  // Glowing coals bed (visible when flame is out)
  addSphere(root, .08, M.ember, 0, .36, .315, { scale: [1.15, .45, 1.15], cast: false })
  for (let i = 0; i < 4; i++) { const a = i * 1.7; addSphere(root, .038, M.coal, Math.cos(a) * .06, .385, .315 + Math.sin(a) * .06, { cast: false, scale: [1, .55, 1] }) }
  const fire = createFire({
    scale, phase, lightColor, lightIntensity, lightDistance, lightHeight: 0.02,
    sparks: 7, smoke: true, kind: 'torch',
  })
  fire.group.position.set(0, .39, .315); root.add(fire.group)
  // Generous hit volume around the burning bowl.
  const hit = addBox(root, .72, .96, .70, M.invisibleHit, 0, .11, .28, { sharp: true, cast: false, receive: false })
  hit.name = 'hit_' + action; hit.userData.interact = action; hit.userData.pick = true; hit.userData.noBatch = true
  return { root, fire, hit, action, label }
}
