import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, PI, clamp, lerp, smoothstep, fbm2, mulberry32, hash2 } from './procedural.js'

export function scaleBoxUV(geometry, w, h, d, scale = 0.32) {
  const uv = geometry.attributes.uv
  if (!uv) return geometry
  const su = Math.max(w, d) * scale, sv = Math.max(h, Math.min(w, d)) * scale
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
  uv.needsUpdate = true
  return geometry
}

export function roundedBlockGeometry(w, h, d, bevel = 0.06, uvScale = 0.32) {
  const r = Math.min(bevel, w * 0.24, h * 0.24, d * 0.24)
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.max(0.008, r))
  return scaleBoxUV(g, w, h, d, uvScale)
}

export function addBox(parent, material, w, h, d, x, y, z, opts = {}) {
  const { bevel = 0.055, ry = 0, rx = 0, rz = 0, uvScale = 0.32, cast = true, receive = true } = opts
  const geo = bevel > 0 ? roundedBlockGeometry(w, h, d, bevel, uvScale) : scaleBoxUV(new T.BoxGeometry(w, h, d), w, h, d, uvScale)
  const mesh = new T.Mesh(geo, material)
  mesh.position.set(x, y, z)
  mesh.rotation.set(rx, ry, rz)
  mesh.castShadow = cast
  mesh.receiveShadow = receive
  parent.add(mesh)
  return mesh
}

export function addMesh(parent, geometry, material, x = 0, y = 0, z = 0, opts = {}) {
  const mesh = new T.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  if (opts.rx !== undefined || opts.ry !== undefined || opts.rz !== undefined) {
    mesh.rotation.set(opts.rx || 0, opts.ry || 0, opts.rz || 0)
  }
  mesh.castShadow = opts.cast !== undefined ? opts.cast : true
  mesh.receiveShadow = opts.receive !== undefined ? opts.receive : true
  parent.add(mesh)
  return mesh
}

export function mergeMesh(parent, geometries, material, opts = {}) {
  const cleaned = geometries.filter(Boolean)
  if (!cleaned.length) return null
  // Strip attributes not shared by every chunk so merging stays robust.
  const names = ['position', 'normal', 'uv', 'color']
  const present = names.filter(n => cleaned.every(g => g.attributes[n]))
  for (const g of cleaned) {
    for (const key of Object.keys(g.attributes)) {
      if (!present.includes(key)) g.deleteAttribute(key)
    }
    if (!g.index) {
      const count = g.attributes.position.count
      g.setIndex(Array.from({ length: count }, (_, i) => i))
    }
  }
  const merged = mergeGeometries(cleaned, false)
  if (!merged) throw new Error('Geometry merge failed')
  const mesh = new T.Mesh(merged, material)
  mesh.castShadow = opts.cast !== undefined ? opts.cast : true
  mesh.receiveShadow = opts.receive !== undefined ? opts.receive : true
  if (opts.name) mesh.name = opts.name
  parent.add(mesh)
  return mesh
}

// A unit-height fluted drum; scale it to (radius, height, radius).
export function flutedCylinderGeometry(segments = 28, ridges = 14, depth = 0.03) {
  const g = new T.CylinderGeometry(1, 1, 1, segments, 2, true, 0, TAU)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    const a = Math.atan2(z, x)
    const f = 1 + depth * Math.cos(a * ridges)
    p.setX(i, x * f); p.setZ(i, z * f)
  }
  g.computeVertexNormals()
  return g
}

// A jagged broken drum cap, built by displacing the upper ring of a short fluted drum.
export function brokenDrumGeometry(seed = 2, segments = 26, ridges = 13) {
  const g = new T.CylinderGeometry(1, 1, 1, segments, 3, false, 0, TAU)
  const p = g.attributes.position
  const rand = mulberry32(seed * 91 + 5)
  const tiltX = (rand() - 0.5) * 0.95, tiltZ = (rand() - 0.5) * 0.95
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    if (y > -0.49) {
      const a = Math.atan2(z, x)
      const f = 1 + 0.032 * Math.cos(a * ridges)
      x *= f; z *= f
      const top = smoothstep(-0.15, 0.5, y)
      y += top * (tiltX * x + tiltZ * z + 0.2 * Math.sin(a * 3 + seed) + 0.12 * (hash2(i * 2.7, seed, 11) - 0.5))
    }
    p.setXYZ(i, x, y, z)
  }
  g.computeVertexNormals()
  return g
}

export function taperedTubeGeometry(points, radiusFn, tubularSegments = 18, radialSegments = 7, uvRepeat = [3, 5]) {
  const curve = (points?.isCurve || typeof points?.getPointAt === 'function')
    ? points
    : new T.CatmullRomCurve3(points, false, 'centripetal', 0.35)
  const frames = curve.computeFrenetFrames(tubularSegments, false)
  const pos = [], uvs = [], idx = []
  const point = new T.Vector3(), normal = new T.Vector3()
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments
    curve.getPointAt(t, point)
    const r = typeof radiusFn === 'function' ? radiusFn(t) : lerp(radiusFn[0], radiusFn[1], t)
    const N = frames.normals[i], B = frames.binormals[i]
    for (let j = 0; j <= radialSegments; j++) {
      const a = j / radialSegments * TAU
      const cx = Math.cos(a) * r, sx = Math.sin(a) * r
      normal.copy(N).multiplyScalar(cx).addScaledVector(B, sx)
      pos.push(point.x + normal.x, point.y + normal.y, point.z + normal.z)
      uvs.push(j / radialSegments * uvRepeat[0], t * uvRepeat[1])
    }
  }
  const row = radialSegments + 1
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * row + j, b = i * row + j + 1, c = (i + 1) * row + j + 1, d = (i + 1) * row + j
      idx.push(a, b, c, a, c, d)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// A wedge-shaped voussoir for a stone arch, in the XY plane, extruded along Z.
export function archWedgeGeometry(innerR, outerR, a0, a1, depth, bevel = 0.035) {
  const shape = new T.Shape()
  const steps = Math.max(2, Math.ceil((a1 - a0) / 0.16))
  for (let i = 0; i <= steps; i++) {
    const a = lerp(a0, a1, i / steps)
    const x = Math.cos(a) * outerR, y = Math.sin(a) * outerR
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y)
  }
  for (let i = steps; i >= 0; i--) {
    const a = lerp(a0, a1, i / steps)
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR)
  }
  shape.closePath()
  const g = new T.ExtrudeGeometry(shape, {
    depth, steps: 1, curveSegments: 1, bevelEnabled: bevel > 0,
    bevelSegments: 1, bevelSize: bevel, bevelThickness: bevel,
  })
  g.translate(0, 0, -depth * 0.5)
  return g
}

export function makeArchPiecesGeometry({ innerR, outerR, depth, count = 11, start = 0, end = Math.PI, skip = [], gap = 0.015, bevel = 0.035, irregular = 0.0, seed = 1 }) {
  const geos = []
  const rand = mulberry32(seed * 67 + 3)
  const len = end - start
  for (let i = 0; i < count; i++) {
    if (skip.includes(i)) continue
    const a0 = start + len * (i / count) + gap
    const a1 = start + len * ((i + 1) / count) - gap
    const rOut = outerR + (rand() - 0.5) * irregular
    const g = archWedgeGeometry(innerR, rOut, a0, a1, depth, bevel)
    geos.push(g)
  }
  return geos
}

export function displacedRockGeometry(seed = 1, detail = 1, stretch = [1, 0.85, 0.95], jag = 0.36) {
  const g = new T.IcosahedronGeometry(1, detail)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const l = Math.hypot(x, y, z) || 1
    const dx = x / l, dy = y / l, dz = z / l
    const n = fbm2(dx * 2.1 + dz * 0.8 + seed * 1.73, dy * 2.0 - dz * 0.7 + seed * 0.43, seed * 5 + 11, 3)
    const ridge = 0.5 + 0.5 * Math.sin(dy * 10 + dx * 4 + seed * 2)
    const r = 1 + jag * (n - 0.5) * 2.0 + 0.045 * (ridge - 0.5)
    p.setXYZ(i, dx * r * stretch[0], dy * r * stretch[1], dz * r * stretch[2])
  }
  g.computeVertexNormals()
  return g
}

// A cluster of folded leaf cards. Cluster radius is roughly 1 before instancing.
export function createLeafClusterGeometry(seed = 7, leaves = 22, radius = 1, flat = 0.58, leafSize = 0.46, hueLift = 0.0) {
  const rand = mulberry32(seed * 101 + 9)
  const pos = [], col = [], uv = []
  const p = new T.Vector3(), q = new T.Vector3(), n = new T.Vector3(), v = new T.Vector3()
  const quat = new T.Quaternion(), euler = new T.Euler()
  const out = new T.Vector3()
  const tint = new T.Color()
  for (let l = 0; l < leaves; l++) {
    // biased to the shell to keep a readable silhouette
    const a = rand() * TAU
    const yy = (rand() * 2 - 1)
    const rr = Math.pow(rand(), 0.42) * 0.96
    const horiz = Math.sqrt(Math.max(0, 1 - yy * yy)) * rr
    const cx = Math.cos(a) * horiz * radius, cy = yy * radius * flat, cz = Math.sin(a) * horiz * radius * 0.9
    euler.set((rand() - 0.5) * 1.7, rand() * TAU, (rand() - 0.5) * 1.1)
    quat.setFromEuler(euler)
    const L = lerp(0.72, 1.18, rand()) * leafSize * radius
    const W = lerp(0.42, 0.68, rand()) * L
    const verts = [
      [0, 0, 0], [-W * 0.5, L * 0.46, W * 0.10], [0, L * 0.48, W * 0.20], [W * 0.5, L * 0.46, W * 0.10], [0, L, -W * 0.04],
    ]
    const shade = lerp(0.72, 1.14, clamp(yy * 0.35 + 0.6 + hueLift, 0, 1)) * lerp(0.86, 1.08, rand())
    const order = [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3]
    for (const k of order) {
      v.set(verts[k][0], verts[k][1], verts[k][2]).applyQuaternion(quat)
      pos.push(cx + v.x, cy + v.y, cz + v.z)
      const g = clamp(shade * (k === 4 ? 1.08 : k === 0 ? 0.86 : 1), 0, 1.25)
      tint.setRGB(g, g, g)
      col.push(tint.r, tint.g, tint.b)
      uv.push(verts[k][0] / L + 0.5, verts[k][1] / L)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

export function createGrassTuftGeometry(seed = 3, blades = 4) {
  const rand = mulberry32(seed * 37 + 1)
  const pos = [], col = []
  const c = new T.Color()
  for (let b = 0; b < blades; b++) {
    const yaw = rand() * TAU
    const lean = (rand() - 0.5) * 0.5
    const h = lerp(0.32, 0.54, rand())
    const w = lerp(0.035, 0.06, rand())
    const ox = (rand() - 0.5) * 0.12, oz = (rand() - 0.5) * 0.12
    const cs = Math.cos(yaw), sn = Math.sin(yaw)
    const bx = ox, bz = oz
    const mx = ox + Math.sin(lean) * h * 0.52, mz = oz + Math.sin(lean) * h * 0.34
    const tx = ox + Math.sin(lean) * h * 1.05, tz = oz + Math.sin(lean) * h * 0.9
    const sideX = cs * w, sideZ = sn * w
    const verts = [
      [bx - sideX, 0, bz - sideZ, 0.58], [bx + sideX, 0, bz + sideZ, 0.58], [mx + sideX * 0.5, h * 0.55, mz + sideZ * 0.5, 0.9],
      [bx - sideX, 0, bz - sideZ, 0.58], [mx + sideX * 0.5, h * 0.55, mz + sideZ * 0.5, 0.9], [mx - sideX * 0.5, h * 0.55, mz - sideZ * 0.5, 0.9],
      [mx - sideX * 0.5, h * 0.55, mz - sideZ * 0.5, 0.9], [mx + sideX * 0.5, h * 0.55, mz + sideZ * 0.5, 0.9], [tx, h, tz, 1.18],
    ]
    for (const v of verts) {
      pos.push(v[0], v[1], v[2])
      c.setRGB(v[3] * 0.88, v[3] * 0.95, v[3] * 0.8)
      col.push(c.r, c.g, c.b)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

export function createFlowerHeadGeometry(petals = 5) {
  const pos = []
  for (let i = 0; i < petals; i++) {
    const a = i / petals * TAU
    const da = TAU / petals * 0.4
    const L = 0.17, W = 0.115
    const c = [0, 0.015 + (i % 2) * 0.01, 0]
    const pl = [Math.cos(a - da) * W * 0.5, 0.035, Math.sin(a - da) * W * 0.5]
    const pr = [Math.cos(a + da) * W * 0.5, 0.035, Math.sin(a + da) * W * 0.5]
    const tip = [Math.cos(a) * L, 0.075, Math.sin(a) * L]
    pos.push(...c, ...pl, ...tip, ...c, ...tip, ...pr)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

export function createSingleLeafGeometry() {
  const pos = [
    0, 0, 0, -0.16, 0.28, 0.04, 0, 0.62, 0.0,
    0, 0, 0, 0, 0.62, 0.0, 0.16, 0.28, 0.04,
    -0.16, 0.28, 0.04, 0, 0.45, 0.08, 0, 0.62, 0.0,
    0, 0.62, 0.0, 0, 0.45, 0.08, 0.16, 0.28, 0.04,
  ]
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

export function transformGeometry(g, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const m = new T.Matrix4().compose(
    new T.Vector3(...pos),
    new T.Quaternion().setFromEuler(new T.Euler(rot[0], rot[1], rot[2])),
    new T.Vector3(...scale)
  )
  g.applyMatrix4(m)
  return g
}

export function arcTorusGeometry(radius, tube, arc = Math.PI, tubularSegments = 32, radialSegments = 7) {
  return new T.TorusGeometry(radius, tube, radialSegments, tubularSegments, arc)
}
