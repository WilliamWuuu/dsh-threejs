import * as T from 'three'

function randomSequence(seed) {
  let state = seed >>> 0
  return () => { state = (Math.imul(state,1664525)+1013904223) >>> 0; return state/4294967296 }
}

// Physical-sized repeat for close detail; broad color variation is stored per vertex.
function groundDetail(random) {
  const size = 256, samples = size*size
  const finish = new Uint8Array(samples*4), albedo = new Uint8Array(samples*4)
  const grain = Float32Array.from({length:samples}, () => random())
  const wrap = (x,z) => grain[(z%size)*size+(x%size)]
  function noise(x,z,step) {
    const a=x-x%step, b=z-z%step, u=(x-a)/step, v=(z-b)/step
    const north = T.MathUtils.lerp(wrap(a,b),wrap(a+step,b),u)
    const south = T.MathUtils.lerp(wrap(a,b+step),wrap(a+step,b+step),u)
    return T.MathUtils.lerp(north,south,v)
  }
  for (let z=0; z<size; z++) for (let x=0; x<size; x++) {
    const i=(z*size+x)*4
    const fine=wrap(x,z), coarse=noise(x,z,16), pits=noise(x,z,4)
    const relief = 0.34*fine+0.42*pits+0.24*coarse
    finish.set([relief*255,169+relief*82,0,255],i)
    const tone = Math.min(255,130+relief*110+(pits>0.76 ? 22 : 0))
    albedo.set([tone,tone,tone,255],i)
  }
  function tile(data) {
    const texture = new T.DataTexture(data,size,size)
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.magFilter = T.LinearFilter
    texture.minFilter = T.LinearMipmapLinearFilter
    texture.generateMipmaps = true
    texture.needsUpdate = true
    return texture
  }
  return {map:tile(albedo), detail:tile(finish)}
}

export function createTerrain({width=80, depth=80, segments=96, elevation=()=>0, seed=1,
    soilColor='#917553', rockColor='#665d54', detailMeters=1} = {}) {
  if (![width,depth,detailMeters].every(n=>Number.isFinite(n) && n>0) || !Number.isInteger(segments) || segments<1) throw new Error('Invalid terrain dimensions or segments')
  const geometry = new T.PlaneGeometry(width,depth,segments,segments)
  geometry.rotateX(-Math.PI/2)
  const pos = geometry.attributes.position
  for (let i=0; i<pos.count; i++) pos.setY(i,elevation(pos.getX(i),pos.getZ(i)))
  geometry.computeVertexNormals()
  const soil = new T.Color(soilColor), rock = new T.Color(rockColor), color = new T.Color()
  const colors = new Float32Array(pos.count*3)
  const random = randomSequence(seed)
  for (let i=0; i<pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i)
    const slope = 1-geometry.attributes.normal.getY(i)
    const band = Math.sin(x*0.21+z*0.17+pos.getY(i)*2+seed)
    color.copy(soil).lerp(rock,T.MathUtils.clamp(slope*4+band*0.19+0.18,0,1))
    color.multiplyScalar(0.88+0.07*band+0.16*random()).toArray(colors,i*3)
    geometry.attributes.uv.setXY(i,x/detailMeters,z/detailMeters)
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  const {map,detail} = groundDetail(random)
  const mat = new T.MeshStandardMaterial({vertexColors:true, map, bumpMap:detail, bumpScale:0.035, roughnessMap:detail})
  const mesh = new T.Mesh(geometry,mat)
  mesh.receiveShadow = mesh.castShadow = true
  mesh.name = 'terrain'
  mesh.userData.ground = true

  // Interpolate the same triangle that is rendered, including at the outer edges.
  function heightAt(x,z) {
    if (Math.abs(x)>width/2 || Math.abs(z)>depth/2) return undefined
    const u=(x/width+0.5)*segments, v=(z/depth+0.5)*segments
    const ix=Math.min(segments-1,Math.floor(u)), iz=Math.min(segments-1,Math.floor(v))
    const a=iz*(segments+1)+ix, b=a+segments+1
    const du=u-ix, dv=v-iz
    if (du+dv<=1) return pos.getY(a)*(1-du-dv)+pos.getY(a+1)*du+pos.getY(b)*dv
    return pos.getY(b+1)*(du+dv-1)+pos.getY(a+1)*(1-dv)+pos.getY(b)*(1-du)
  }
  return {mesh,width,depth,heightAt}
}

export function scatterRocks({terrain, count=180, seed=1, minSize=0.09, maxSize=0.75,
    color='#797069', density=()=>1}) {
  const random = randomSequence(seed), group = new T.Group()
  const transform = new T.Object3D(), tint = new T.Color()
  const {map,detail} = groundDetail(random)
  const material = new T.MeshStandardMaterial({roughness:0.95,vertexColors:true, map,bumpMap:detail,bumpScale:0.018,roughnessMap:detail})
  const variants = Math.min(6,count)
  for (let variant=0; variant<variants; variant++) {
    const geometry = new T.IcosahedronGeometry(1,2)
    const vertex = geometry.attributes.position
    const colors = new Float32Array(vertex.count*3)
    const phase = random()*2*Math.PI
    for (let i=0; i<vertex.count; i++) {
      const x=vertex.getX(i), y=vertex.getY(i), z=vertex.getZ(i)
      const layers = Math.sin(12*y+2*z+phase)
      const scale=0.91+0.18*Math.sin(3*x+4*y+phase)*Math.cos(2*z+phase)+0.03*layers
      const top = Math.min(0.66+x*0.24,Math.max(-0.67,y*scale))
      vertex.setXYZ(i, x*scale+0.15*y, top*(0.6+variant*0.09), z*scale)
      const shade = 0.72+0.12*layers+0.13*y
      colors.set([shade,shade*0.98,shade*0.94],i*3)
    }
    geometry.computeVertexNormals()
    geometry.setAttribute('color',new T.BufferAttribute(colors,3))
    const budget = Math.floor((count+variants-1-variant)/variants)
    const batch = new T.InstancedMesh(geometry,material,budget)
    batch.castShadow = batch.receiveShadow = true
    let placed = 0
    for (let i=0; i<budget*10 && placed<budget; i++) {
      const x=(random()-0.5)*terrain.width, z=(random()-0.5)*terrain.depth
      if (random()>=density(x,z)) continue
      const size=minSize+(maxSize-minSize)*random()**2
      transform.position.set(x,terrain.heightAt(x,z)+size*0.11,z)
      transform.scale.set(size*(0.85+random()*0.5), size, size*(0.66+random()*0.5))
      transform.rotation.set((random()-0.5)*0.4,random()*Math.PI*2,(random()-0.5)*0.3)
      transform.updateMatrix()
      batch.setMatrixAt(placed,transform.matrix)
      batch.setColorAt(placed,tint.set(color).multiplyScalar(0.76+random()*0.45))
      placed++
    }
    batch.count = placed
    if (placed) group.add(batch)
  }
  return group
}

function mergeGeometries(geos) {
  const normalized = []
  let totalVerts = 0
  let hasColor = false
  for (const raw of geos) {
    if (!raw?.attributes?.position?.count) continue
    const g = raw.index ? raw.toNonIndexed() : raw.clone()
    if (!g.attributes.normal) g.computeVertexNormals()
    if (g.attributes.color) hasColor = true
    normalized.push(g)
    totalVerts += g.attributes.position.count
  }
  const merged = new T.BufferGeometry()
  if (!totalVerts) return merged
  const pos = new Float32Array(totalVerts * 3)
  const norm = new Float32Array(totalVerts * 3)
  const uv = new Float32Array(totalVerts * 2)
  const col = hasColor ? new Float32Array(totalVerts * 3) : null
  let offset = 0
  for (const g of normalized) {
    const count = g.attributes.position.count
    pos.set(g.attributes.position.array, offset * 3)
    norm.set(g.attributes.normal.array, offset * 3)
    if (g.attributes.uv) uv.set(g.attributes.uv.array, offset * 2)
    if (col) {
      if (g.attributes.color) col.set(g.attributes.color.array, offset * 3)
      else col.fill(1, offset * 3, (offset + count) * 3)
    }
    offset += count
    g.dispose()
  }
  merged.setAttribute('position', new T.BufferAttribute(pos, 3))
  merged.setAttribute('normal', new T.BufferAttribute(norm, 3))
  merged.setAttribute('uv', new T.BufferAttribute(uv, 2))
  if (col) merged.setAttribute('color', new T.BufferAttribute(col, 3))
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}

export function createWater({
  width = 40,
  depth = 40,
  y = 0,
  color = '#3c6e71',
  deepColor = '#1e3f45',
  roughness = 0.08,
  transmission = 0.45,
  waveScale = 0.04,
  segments = 48,
  name = 'water'
} = {}) {
  if (![width, depth].every(n => Number.isFinite(n) && n > 0) || !Number.isFinite(y) ||
      !Number.isInteger(segments) || segments < 1) {
    throw new Error('Invalid water dimensions or segments')
  }
  const geometry = new T.PlaneGeometry(width, depth, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  const pos = geometry.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const shallow = new T.Color(color)
  const deep = new T.Color(deepColor)
  const tint = new T.Color()

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i)
    const ripple = (
      0.50 * Math.sin(x * 0.65 + z * 0.45) +
      0.32 * Math.cos(x * 1.15 - z * 0.95) +
      0.18 * Math.sin(x * 2.1 + z * 1.85)
    )
    const dy = waveScale * ripple
    pos.setY(i, dy)
    const edgeFactor = Math.max(Math.abs(x) / (width * 0.5), Math.abs(z) / (depth * 0.5))
    const crestFactor = T.MathUtils.clamp(0.5 + ripple * 0.35 + edgeFactor * 0.35, 0, 1)
    tint.copy(deep).lerp(shallow, crestFactor)
    tint.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  geometry.computeVertexNormals()

  const texSize = 128
  const rippleBytes = new Uint8Array(texSize * texSize * 4)
  for (let py = 0; py < texSize; py++) {
    const v = (py / texSize) * Math.PI * 2
    for (let px = 0; px < texSize; px++) {
      const u = (px / texSize) * Math.PI * 2
      const h = 0.5 + 0.25 * Math.sin(u * 4 + v * 2) + 0.15 * Math.cos(u * 3 - v * 5) + 0.1 * Math.sin(u * 7 + v * 6)
      const byte = Math.max(0, Math.min(255, Math.round(h * 255)))
      const idx = (py * texSize + px) * 4
      rippleBytes[idx] = byte
      rippleBytes[idx + 1] = Math.round((0.65 + 0.35 * h) * 255)
      rippleBytes[idx + 2] = 0
      rippleBytes[idx + 3] = 255
    }
  }
  const rippleMap = new T.DataTexture(rippleBytes, texSize, texSize, T.RGBAFormat)
  rippleMap.colorSpace = T.NoColorSpace
  rippleMap.wrapS = rippleMap.wrapT = T.RepeatWrapping
  rippleMap.repeat.set(Math.max(1, width / 4), Math.max(1, depth / 4))
  rippleMap.magFilter = T.LinearFilter
  rippleMap.minFilter = T.LinearMipmapLinearFilter
  rippleMap.generateMipmaps = true
  rippleMap.needsUpdate = true

  const material = new T.MeshPhysicalMaterial({
    vertexColors: true,
    roughness,
    metalness: 0.04,
    transmission,
    ior: 1.333,
    thickness: 0.85,
    transparent: transmission > 0,
    opacity: transmission > 0 ? 0.9 : 1,
    clearcoat: 0.65,
    clearcoatRoughness: 0.06,
    bumpMap: rippleMap,
    bumpScale: Math.max(0.004, waveScale * 0.35)
  })

  const mesh = new T.Mesh(geometry, material)
  mesh.name = name
  mesh.position.y = y
  mesh.receiveShadow = true
  mesh.castShadow = false
  return { mesh, level: y }
}

function resolvePathClearance(pathClearance) {
  if (!pathClearance) return null
  if (typeof pathClearance === 'function') {
    return (x, z) => {
      const r = pathClearance(x, z)
      return typeof r === 'boolean' ? r : r >= 1.5
    }
  }
  const minDist = pathClearance.minDistance ?? pathClearance.distance ?? pathClearance.clearance ?? 1.5
  const fn = typeof pathClearance.distanceAt === 'function'
    ? pathClearance.distanceAt
    : (typeof pathClearance.path?.distanceAt === 'function' ? pathClearance.path.distanceAt : null)
  if (!fn) return null
  return (x, z) => fn(x, z) >= minDist
}

export function scatterFoliage({
  terrain,
  count = 120,
  seed = 1,
  minHeight = 1.2,
  maxHeight = 5.5,
  style = 'pine',
  density = () => 1,
  pathClearance,
  name = 'foliage_scatter'
} = {}) {
  if (!terrain || !Number.isFinite(terrain.width) || !Number.isFinite(terrain.depth) || typeof terrain.heightAt !== 'function') {
    throw new Error('scatterFoliage requires a valid terrain object')
  }
  if (!['pine', 'broadleaf', 'shrub'].includes(style)) {
    throw new Error('scatterFoliage style must be pine, broadleaf, or shrub')
  }
  if (!Number.isFinite(minHeight) || !Number.isFinite(maxHeight) || minHeight <= 0 || minHeight > maxHeight) {
    throw new Error('Invalid foliage height bounds')
  }

  const random = randomSequence(seed)
  const group = new T.Group()
  group.name = name
  if (count <= 0) return group

  // Normalized unit-height geometries (height = 1.0, base at y = 0) scaled per instance.
  let trunkGeo, canopyGeo
  if (style === 'pine') {
    const tGeo = new T.CylinderGeometry(0.018, 0.045, 0.45, 8)
    tGeo.translate(0, 0.225, 0)
    trunkGeo = tGeo

    const tiers = []
    const specs = [
      { r: 0.30, h: 0.38, y: 0.36 },
      { r: 0.24, h: 0.34, y: 0.56 },
      { r: 0.17, h: 0.30, y: 0.75 },
      { r: 0.10, h: 0.24, y: 0.89 }
    ]
    for (const s of specs) {
      const cone = new T.ConeGeometry(s.r, s.h, 9, 2)
      const pos = cone.attributes.position
      const cols = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i)
        const wobble = 1 + 0.14 * Math.sin(px * 18 + pz * 14 + s.y * 10)
        pos.setXYZ(i, px * wobble, py, pz * wobble)
        const shade = T.MathUtils.clamp(0.72 + (py / s.h + 0.5) * 0.28, 0.55, 1.08)
        cols.set([shade * 0.94, shade, shade * 0.9], i * 3)
      }
      cone.setAttribute('color', new T.BufferAttribute(cols, 3))
      cone.translate(0, s.y, 0)
      cone.computeVertexNormals()
      tiers.push(cone)
    }
    canopyGeo = mergeGeometries(tiers)
    for (const t of tiers) t.dispose()
  } else if (style === 'broadleaf') {
    const tGeo = new T.CylinderGeometry(0.032, 0.062, 0.52, 8)
    tGeo.translate(0, 0.26, 0)
    trunkGeo = tGeo

    const lobes = []
    const crownOffsets = [
      [0, 0.72, 0, 0.28],
      [-0.14, 0.64, 0.10, 0.21],
      [0.15, 0.66, -0.09, 0.22],
      [0.04, 0.79, 0.12, 0.19],
      [-0.08, 0.68, -0.14, 0.20]
    ]
    for (const [ox, oy, oz, rad] of crownOffsets) {
      const ico = new T.IcosahedronGeometry(rad, 1)
      const pos = ico.attributes.position
      const cols = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i)
        const warp = 1 + 0.16 * Math.sin(px * 19 + py * 13 + pz * 17)
        pos.setXYZ(i, px * warp + ox, py * warp * 0.88 + oy, pz * warp + oz)
        const shade = T.MathUtils.clamp(0.75 + (py / rad) * 0.22, 0.55, 1.08)
        cols.set([shade * 0.96, shade, shade * 0.88], i * 3)
      }
      ico.setAttribute('color', new T.BufferAttribute(cols, 3))
      ico.computeVertexNormals()
      lobes.push(ico)
    }
    canopyGeo = mergeGeometries(lobes)
    for (const l of lobes) l.dispose()
  } else {
    const tGeo = new T.CylinderGeometry(0.025, 0.04, 0.28, 6)
    tGeo.translate(0, 0.14, 0)
    trunkGeo = tGeo

    const tufts = []
    const tuftSpecs = [
      [0, 0.45, 0, 0.45],
      [-0.25, 0.38, 0.18, 0.35],
      [0.24, 0.40, -0.16, 0.34],
      [0.12, 0.42, 0.24, 0.32],
      [-0.18, 0.36, -0.22, 0.33]
    ]
    for (const [ox, oy, oz, rad] of tuftSpecs) {
      const ico = new T.IcosahedronGeometry(rad, 1)
      const pos = ico.attributes.position
      const cols = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i)
        const warp = 1 + 0.18 * Math.cos(px * 15 - py * 11 + pz * 14)
        pos.setXYZ(i, px * warp + ox, py * warp * 0.82 + oy, pz * warp + oz)
        const shade = T.MathUtils.clamp(0.74 + (py / rad) * 0.24, 0.55, 1.08)
        cols.set([shade * 0.95, shade, shade * 0.89], i * 3)
      }
      ico.setAttribute('color', new T.BufferAttribute(cols, 3))
      ico.computeVertexNormals()
      tufts.push(ico)
    }
    canopyGeo = mergeGeometries(tufts)
    for (const t of tufts) t.dispose()
  }

  const barkMat = new T.MeshStandardMaterial({ color: '#5b4636', roughness: 0.92 })
  const baseGreen = style === 'pine' ? '#36593b' : (style === 'broadleaf' ? '#4f7343' : '#587849')
  const canopyMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })

  const trunks = new T.InstancedMesh(trunkGeo, barkMat, count)
  const canopies = new T.InstancedMesh(canopyGeo, canopyMat, count)
  trunks.name = `${name}/trunks`
  canopies.name = `${name}/canopies`
  trunks.castShadow = trunks.receiveShadow = true
  canopies.castShadow = canopies.receiveShadow = true

  const clearanceCheck = resolvePathClearance(pathClearance)
  const dummy = new T.Object3D()
  const tint = new T.Color()
  const barkTint = new T.Color()

  let placed = 0
  const maxAttempts = count * 12
  for (let i = 0; i < maxAttempts && placed < count; i++) {
    const x = (random() - 0.5) * terrain.width
    const z = (random() - 0.5) * terrain.depth
    if (random() >= density(x, z)) continue
    if (clearanceCheck && !clearanceCheck(x, z)) continue
    const y = terrain.heightAt(x, z)
    if (y === undefined) continue

    const h = minHeight + (maxHeight - minHeight) * Math.pow(random(), 1.15)
    const widthScale = h * (style === 'shrub' ? 1.15 + random() * 0.45 : 0.82 + random() * 0.36)
    dummy.position.set(x, y - 0.04, z)
    dummy.rotation.set((random() - 0.5) * 0.08, random() * Math.PI * 2, (random() - 0.5) * 0.08)
    dummy.scale.set(widthScale, h, widthScale)
    dummy.updateMatrix()

    trunks.setMatrixAt(placed, dummy.matrix)
    canopies.setMatrixAt(placed, dummy.matrix)
    trunks.setColorAt(placed, barkTint.set('#5b4636').multiplyScalar(0.84 + random() * 0.32))
    canopies.setColorAt(placed, tint.set(baseGreen).multiplyScalar(0.78 + random() * 0.42))
    placed++
  }

  trunks.count = placed
  canopies.count = placed
  trunks.instanceMatrix.needsUpdate = true
  canopies.instanceMatrix.needsUpdate = true
  if (trunks.instanceColor) trunks.instanceColor.needsUpdate = true
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true

  group.add(trunks, canopies)
  return group
}

export function createPath({
  terrain,
  points,
  width = 1.6,
  segments = 64,
  material,
  yOffset = 0.02,
  color = '#b8a68e',
  name = 'trail_path'
} = {}) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new Error('createPath requires at least 2 control points')
  }
  if (!Number.isFinite(width) || width <= 0 || !Number.isInteger(segments) || segments < 2) {
    throw new Error('Invalid path width or segments')
  }

  const control = points.map(p => {
    if (Array.isArray(p)) return new T.Vector3(p[0], 0, p.length >= 3 ? p[2] : p[1])
    if (p?.isVector3) return new T.Vector3(p.x, 0, p.z)
    if (p?.isVector2) return new T.Vector3(p.x, 0, p.y)
    throw new Error('Invalid point in createPath')
  })

  const curve = new T.CatmullRomCurve3(control, false, 'centripetal', 0.5)
  const samples = curve.getSpacedPoints(segments)
  const polyline = samples.map(p => [p.x, p.z])

  const acrossSteps = 4 // 5 vertices across width for smooth terrain draping
  const cols = acrossSteps + 1
  const positions = []
  const uvs = []
  const indices = []

  let arcLength = 0
  const tangent = new T.Vector3()
  const perp = new T.Vector3()

  for (let i = 0; i <= segments; i++) {
    const p = samples[i]
    if (i > 0) arcLength += Math.hypot(p.x - samples[i - 1].x, p.z - samples[i - 1].z)
    const prev = samples[Math.max(0, i - 1)]
    const next = samples[Math.min(segments, i + 1)]
    tangent.set(next.x - prev.x, 0, next.z - prev.z)
    if (tangent.lengthSq() < 1e-8) tangent.set(0, 0, 1)
    else tangent.normalize()
    perp.set(-tangent.z, 0, tangent.x)

    for (let j = 0; j <= acrossSteps; j++) {
      const u = j / acrossSteps
      const offset = (u - 0.5) * width
      const vx = p.x + perp.x * offset
      const vz = p.z + perp.z * offset
      const baseY = terrain?.heightAt ? (terrain.heightAt(vx, vz) ?? 0) : 0
      const crown = (1 - Math.pow((u - 0.5) * 2, 2)) * 0.015
      positions.push(vx, baseY + yOffset + crown, vz)
      uvs.push(u, arcLength / Math.max(0.5, width))
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < acrossSteps; j++) {
      const a = i * cols + j
      const b = a + 1
      const c = a + cols
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  let pathMat = material
  if (!pathMat) {
    const { map, detail } = groundDetail(randomSequence(31))
    pathMat = new T.MeshStandardMaterial({
      color,
      map,
      bumpMap: detail,
      bumpScale: 0.02,
      roughnessMap: detail,
      roughness: 0.94
    })
  }

  const mesh = new T.Mesh(geometry, pathMat)
  mesh.name = name
  mesh.receiveShadow = true
  mesh.castShadow = false

  function distanceAt(x, z) {
    let minDistSq = Infinity
    for (let i = 0; i < polyline.length - 1; i++) {
      const [ax, az] = polyline[i]
      const [bx, bz] = polyline[i + 1]
      const dx = bx - ax, dz = bz - az
      const lenSq = dx * dx + dz * dz
      const t = lenSq > 1e-12 ? T.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1) : 0
      const px = ax + dx * t, pz = az + dz * t
      const dSq = (x - px) * (x - px) + (z - pz) * (z - pz)
      if (dSq < minDistSq) minDistSq = dSq
    }
    return Math.sqrt(minDistSq)
  }

  return { mesh, distanceAt }
}

export function createAtmosphericSky({
  sunDirection,
  zenithColor = '#4a7ab5',
  horizonColor = '#e6d8c3',
  hazeColor = '#d6c8b4',
  groundColor = '#666052',
  sunGlow = true,
  radius = 120
} = {}) {
  if (!Number.isFinite(radius) || radius <= 0) {
    throw new Error('createAtmosphericSky radius must be positive')
  }
  const sunDir = Array.isArray(sunDirection)
    ? new T.Vector3(sunDirection[0], sunDirection[1], sunDirection[2])
    : (sunDirection?.isVector3 ? sunDirection.clone() : new T.Vector3(-0.45, 0.35, -0.82))
  if (sunDir.lengthSq() < 1e-8) sunDir.set(0, 1, 0)
  else sunDir.normalize()

  const width = 512, height = 256
  const data = new Uint8Array(width * height * 4)
  const zenith = new T.Color(zenithColor).convertLinearToSRGB()
  const horizon = new T.Color(horizonColor).convertLinearToSRGB()
  const haze = new T.Color(hazeColor).convertLinearToSRGB()
  const ground = new T.Color(groundColor).convertLinearToSRGB()
  const sunTint = new T.Color('#fff5dd').convertLinearToSRGB()
  const haloTint = new T.Color('#ffdfb0').convertLinearToSRGB()
  const col = new T.Color()
  const dir = new T.Vector3()

  for (let y = 0; y < height; y++) {
    const v = 1 - y / (height - 1) // 1 at top (+Y), 0 at bottom (-Y)
    const theta = (v - 0.5) * Math.PI
    const cosT = Math.cos(theta), sinT = Math.sin(theta)
    for (let x = 0; x < width; x++) {
      const u = x / width
      const phi = (u - 0.5) * Math.PI * 2
      dir.set(cosT * Math.sin(phi), sinT, -cosT * Math.cos(phi))

      if (sinT >= 0) {
        const t = Math.pow(sinT, 0.58)
        col.copy(horizon).lerp(zenith, t)
        const hazeMix = Math.exp(-sinT * 9.5) * 0.35
        col.lerp(haze, hazeMix)
      } else {
        const t = Math.pow(-sinT, 0.5)
        col.copy(haze).lerp(ground, t)
      }

      if (sunGlow) {
        const cosSun = Math.max(0, dir.dot(sunDir))
        const mie = Math.pow(cosSun, 10) * 0.42
        const disc = Math.pow(cosSun, 260) * 0.95
        col.lerp(haloTint, Math.min(1, mie))
        col.lerp(sunTint, Math.min(1, disc))
      }

      const i = (y * width + x) * 4
      data[i] = Math.max(0, Math.min(255, Math.round(col.r * 255)))
      data[i + 1] = Math.max(0, Math.min(255, Math.round(col.g * 255)))
      data[i + 2] = Math.max(0, Math.min(255, Math.round(col.b * 255)))
      data[i + 3] = 255
    }
  }

  const texture = new T.DataTexture(data, width, height, T.RGBAFormat)
  texture.colorSpace = T.SRGBColorSpace
  texture.mapping = T.EquirectangularReflectionMapping
  texture.wrapS = T.RepeatWrapping
  texture.wrapT = T.ClampToEdgeWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true

  const dome = new T.Mesh(
    new T.SphereGeometry(radius, 48, 32),
    new T.MeshBasicMaterial({ map: texture, side: T.BackSide, depthWrite: false, fog: false })
  )
  dome.name = 'atmospheric_sky'
  dome.userData.sky = true
  dome.castShadow = false
  dome.receiveShadow = false

  return { texture, dome }
}
