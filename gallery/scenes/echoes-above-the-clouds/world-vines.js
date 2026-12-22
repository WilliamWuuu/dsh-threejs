import * as T from 'three'
import {
  addMesh, mergeMesh, taperedTubeGeometry, createLeafClusterGeometry, createSingleLeafGeometry,
} from './geometry-kit.js'
import { TAU, PI, clamp, lerp, mulberry32 } from './procedural.js'

// Add thin hanging vine tubes and clusters of little leaves along them.
export function addVines(parent, paths, { materials, leafMaterial, seed = 9, tubeRadius = 0.032, leafScale = [0.22, 0.38], leafCountPerMeter = 5.5, leafGeo = null, leafColorSet, tubeMaterial, leafGeometryOptions = {} }) {
  if (!paths.length) return null
  const rand = mulberry32(seed * 997 + 1)
  const curves = paths.map(p => new T.CatmullRomCurve3(p.map(v => Array.isArray(v) ? new T.Vector3(...v) : v), false, 'centripetal', 0.35))
  const tubes = curves.map(curve => {
    const len = curve.getLength()
    const segs = Math.max(8, Math.min(34, Math.round(len * 3.2)))
    const r = tubeRadius
    return taperedTubeGeometry(curve, t => r * (0.72 + 0.28 * (1 - t)) + 0.004, segs, 6, [1, Math.max(1.5, len)])
  })
  const tube = mergeMesh(parent, tubes, tubeMaterial || materials.vine, { cast: false, receive: false })

  const geo = leafGeo || createLeafClusterGeometry(seed + 3, 9, 1, 0.72, 0.42)
  const items = []
  for (const curve of curves) {
    const len = curve.getLength()
    const count = Math.max(2, Math.round(len * leafCountPerMeter))
    for (let k = 0; k < count; k++) {
      const t = clamp((k + 0.4 + rand() * 0.5) / count, 0.01, 0.99)
      const p = curve.getPointAt(t)
      items.push({
        x: p.x + (rand() - .5) * 0.18, y: p.y + (rand() - .5) * 0.18, z: p.z + (rand() - .5) * 0.18,
        s: lerp(leafScale[0], leafScale[1], rand()), ry: rand() * TAU, rx: (rand() - .5) * 1.2, rz: (rand() - .5) * 1.2,
        colorSeed: rand(),
      })
    }
  }
  const leaves = new T.InstancedMesh(geo, leafMaterial || materials.leaf, items.length)
  leaves.userData.role = 'decor'
  leaves.castShadow = false; leaves.receiveShadow = true
  const dummy = new T.Object3D()
  const cols = (leafColorSet || ['#4b7b3b', '#5c8c3f', '#6f9b44', '#80a348', '#4e833d']).map(c => new T.Color(c))
  const c = new T.Color()
  items.forEach((it, i) => {
    dummy.position.set(it.x, it.y, it.z)
    dummy.rotation.set(it.rx, it.ry, it.rz)
    dummy.scale.set(it.s * 1.08, it.s * 0.94, it.s * 1.08)
    dummy.updateMatrix(); leaves.setMatrixAt(i, dummy.matrix)
    c.copy(cols[Math.floor(it.colorSeed * cols.length) % cols.length]).multiplyScalar(lerp(.84, 1.06, rand()))
    leaves.setColorAt(i, c)
  })
  leaves.instanceMatrix.needsUpdate = true
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true
  leaves.computeBoundingSphere()
  leaves.frustumCulled = false
  parent.add(leaves)
  return { tube, leaves, count: items.length }
}

// A hanging leaf strand with only leaves (used on fragile roof corners).
export function leafStrandGeometry(count = 7) {
  return createLeafClusterGeometry(51, 11, 1, 0.62, 0.44)
}

// A small curling creeper laid across a wall plane. Returns a path array.
export function creeperPath(x0, y0, z0, x1, y1, z1, wiggle = 0.35, steps = 6, seed = 1) {
  const rand = mulberry32(seed * 71 + 3)
  const pts = []
  const nx = z1 - z0, ny = 0.2, nz = -(x1 - x0)
  const nl = Math.hypot(nx, nz) || 1
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const w = Math.sin(t * PI) * wiggle + (rand() - .5) * wiggle * .35
    pts.push([lerp(x0, x1, t) + nx / nl * w, lerp(y0, y1, t) + (rand() - .5) * wiggle * .3, lerp(z0, z1, t) + nz / nl * w])
  }
  return pts
}
