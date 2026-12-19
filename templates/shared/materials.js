import * as T from 'three'

// A tile stores height in red and roughness in green. Both are linear data.
function surfaceTexture(sample, repeat) {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [height, roughness] = sample(x, y)
      const i = (y * size + x) * 4
      data[i] = height * 255
      data[i + 1] = roughness * 255
      data[i + 3] = 255
    }
  }
  const tile = new T.DataTexture(data, size, size, T.RGBAFormat)
  tile.wrapS = tile.wrapT = T.RepeatWrapping
  tile.repeat.set(...repeat)
  tile.magFilter = T.LinearFilter
  tile.minFilter = T.LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}

export function plaster({color = '#e1dcd1', relief = 0.003, repeat = [8, 4]} = {}) {
  const tile = surfaceTexture((x, y) => {
    const hash = Math.sin(x * 53.71 + y * 31.87) * 43758.5453
    const grain = hash - Math.floor(hash)
    return [0.25 + grain * 0.58, 0.77 + grain * 0.22]
  }, repeat)
  return new T.MeshStandardMaterial({color, bumpMap:tile, bumpScale:relief, roughnessMap:tile})
}

export function wovenFabric({color = '#b2a894', relief = 0.001, repeat = [8, 8]} = {}) {
  const tile = surfaceTexture((x, y) => {
    const warp = Math.cos(x * Math.PI / 4)
    const weft = Math.cos(y * Math.PI / 4)
    const over = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0
    const thread = 0.5 + (over ? warp : weft) * 0.5
    return [0.2 + thread * 0.7, 0.95 - thread * 0.19]
  }, repeat)
  return new T.MeshStandardMaterial({color, bumpMap:tile, bumpScale:relief, roughnessMap:tile})
}

// A repeating 2.4 m square of staggered oak boards with a separate finish map.
export function oakFinish(width, depth, {planks = true} = {}) {
  const size = 512, rows = 12, tileMeters = 2.4
  const rgb = new Uint8Array(size*size*4)
  const finish = new Uint8Array(rgb.length)
  for (let y=0; y<size; y++) {
    const board = Math.floor(y*rows/size), across = (y*rows/size)%1
    for (let x=0; x<size; x++) {
      const u = x/size, along = (2*u + board*0.381966)%1
      const angle = 2*Math.PI*u
      const bend = 0.35*Math.sin(angle + board) + 0.18*Math.sin(2*angle-board*0.6)
      const ring = 2*Math.PI*(across*9 + bend)
      const grain = Math.sin(ring) + 0.36*Math.sin(3*ring+Math.sin(angle))
      const pore = Math.sin(across*540 + 2*Math.sin(angle*3+across))*0.8
      const joint = planks && (across < 0.022 || along < 0.003)
      const variation = (planks ? 6*Math.sin(board*21 + Math.floor(2*u+board*0.381966)%2) : 0) + grain*5 + pore
      const i = 4*(y*size+x)
      rgb.set([153+variation,117+variation,85+variation,255],i)
      finish.set([joint ? 38 : 153+grain*12, joint ? 215 : 154+grain*18,0,255],i)
      if (joint) for (let k=0;k<3;k++) rgb[i+k]*=0.8
    }
  }
  function tile(bytes) {
    const map = new T.DataTexture(bytes,size,size)
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.repeat.set(width/tileMeters,depth/tileMeters)
    map.generateMipmaps = true
    map.minFilter = T.LinearMipmapLinearFilter
    map.magFilter = T.LinearFilter
    map.needsUpdate = true
    return map
  }
  const map = tile(rgb), detail = tile(finish)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshStandardMaterial({map,bumpMap:detail,bumpScale:0.0017,roughnessMap:detail})
}

// For an unscaled box or bevelled panel in metres, with its own geometry.
// Map each face along its longer edge. Vary offset per board to avoid twins.
export function boardGrain(geometry, {along='v', offset=[0,0], density=[1,1]}={}) {
  const {position,normal,uv} = geometry.attributes
  geometry.computeBoundingBox()
  const {x:w,y:h,z:d} = geometry.boundingBox.getSize(new T.Vector3())
  for (let i=0;i<position.count;i++) {
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i)
    const axis = Math.abs(normal.getY(i))>.6 ? 'y' : Math.abs(normal.getX(i))>.6 ? 'x' : 'z'
    let [long,short] = axis==='y' ? [x,z] : axis==='x' ? [z,y] : [x,y]
    if ((axis==='y'?d:h) > (axis==='x'?d:w)) [long,short]=[short,long]
    const [u,v] = along==='u' ? [long,short] : [short,long]
    uv.setXY(i,offset[0]+u*density[0],offset[1]+v*density[1])
  }
  uv.needsUpdate=true
}

function makeDataTexture(bytes, width, height, { repeat = [1, 1], colorSpace = T.NoColorSpace } = {}) {
  const tex = new T.DataTexture(bytes, width, height, T.RGBAFormat)
  tex.colorSpace = colorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(...repeat)
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

function periodicHash(ix, iy, period, seed = 1) {
  const px = ((ix % period) + period) % period
  const py = ((iy % period) + period) % period
  const h = Math.sin(px * 127.1 + py * 311.7 + seed * 74.7) * 43758.5453123
  return h - Math.floor(h)
}

function periodicValueNoise(u, v, period, seed = 1) {
  const x = u * period, y = v * period
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
  const a = periodicHash(ix, iy, period, seed)
  const b = periodicHash(ix + 1, iy, period, seed)
  const c = periodicHash(ix, iy + 1, period, seed)
  const d = periodicHash(ix + 1, iy + 1, period, seed)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

export function transmissiveGlass({
  color = '#eef5f6',
  roughness = 0.06,
  ior = 1.5,
  thickness = 0.02,
  transmission = 0.92,
  reflectivity,
  clearcoat = 0.25,
  clearcoatRoughness = 0.05,
  envMapIntensity = 1.0,
  opacity = 1,
  attenuationColor,
  attenuationDistance
} = {}) {
  return new T.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0,
    ior,
    thickness,
    transmission,
    ...(reflectivity !== undefined ? { reflectivity } : {}),
    clearcoat,
    clearcoatRoughness,
    envMapIntensity,
    opacity,
    transparent: opacity < 1,
    ...(attenuationColor !== undefined ? { attenuationColor } : {}),
    ...(attenuationDistance !== undefined ? { attenuationDistance } : {})
  })
}

export function brushedMetal({
  color = '#b8bcc2',
  metalness = 0.9,
  roughness = 0.28,
  bumpScale = 0.0005,
  direction = 'u',
  anisotropy = 0.5,
  repeat = [4, 4],
  seed = 1
} = {}) {
  if (direction !== 'u' && direction !== 'v') throw new Error('brushedMetal direction must be u or v')
  const size = 256
  const finish = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = direction === 'u' ? x / size : y / size
      const v = direction === 'u' ? y / size : x / size
      const fineLine = periodicValueNoise(u, v, 128, seed + 1)
      const streak = periodicValueNoise(u, v, 8, seed + 7) * 0.35 +
        periodicValueNoise(u * 0.25, v * 4, 32, seed + 13) * 0.65
      const brush = 0.55 * streak + 0.45 * fineLine
      const relief = Math.max(0, Math.min(1, 0.25 + brush * 0.55))
      const roughNorm = Math.max(0.7, Math.min(1.0, 0.76 + brush * 0.24))
      const i = (y * size + x) * 4
      finish[i] = Math.round(relief * 255)
      finish[i + 1] = Math.round(roughNorm * 255)
      finish[i + 2] = 0
      finish[i + 3] = 255
    }
  }
  const detail = makeDataTexture(finish, size, size, { repeat, colorSpace: T.NoColorSpace })
  return new T.MeshPhysicalMaterial({
    color,
    metalness,
    roughness,
    anisotropy,
    anisotropyRotation: direction === 'u' ? 0 : Math.PI / 2,
    bumpMap: detail,
    bumpScale,
    roughnessMap: detail
  })
}

export function concrete({
  color = '#9c9b96',
  roughness = 0.84,
  bumpScale = 0.004,
  repeat = [4, 4],
  seed = 1,
  formwork = false
} = {}) {
  const size = 256
  const albedo = new Uint8Array(size * size * 4)
  const finish = new Uint8Array(size * size * 4)
  const srgb = new T.Color(color).convertLinearToSRGB()
  const baseR = srgb.r * 255, baseG = srgb.g * 255, baseB = srgb.b * 255

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const macro = periodicValueNoise(u, v, 4, seed)
      const mid = periodicValueNoise(u, v, 16, seed + 11)
      const fine = periodicValueNoise(u, v, 64, seed + 29)
      const pitRaw = periodicValueNoise(u, v, 96, seed + 47)
      const pit = pitRaw < 0.14 ? (0.14 - pitRaw) * 4.5 : 0
      let seam = 0
      if (formwork) {
        const edgeY = Math.min(v, 1 - v, Math.abs(v - 0.5))
        if (edgeY < 0.008) seam = 1 - edgeY / 0.008
      }
      const tone = 0.86 + macro * 0.16 + (mid - 0.5) * 0.10 + (fine - 0.5) * 0.06 - pit * 0.18 - seam * 0.14
      const i = (y * size + x) * 4
      albedo[i] = Math.max(0, Math.min(255, Math.round(baseR * tone)))
      albedo[i + 1] = Math.max(0, Math.min(255, Math.round(baseG * tone)))
      albedo[i + 2] = Math.max(0, Math.min(255, Math.round(baseB * tone)))
      albedo[i + 3] = 255

      const relief = Math.max(0, Math.min(1, 0.45 + (fine - 0.5) * 0.25 + (mid - 0.5) * 0.2 - pit * 0.45 - seam * 0.35))
      const roughNorm = Math.max(0.75, Math.min(1.0, 0.84 + (1 - macro) * 0.1 + pit * 0.14))
      finish[i] = Math.round(relief * 255)
      finish[i + 1] = Math.round(roughNorm * 255)
      finish[i + 2] = 0
      finish[i + 3] = 255
    }
  }
  const map = makeDataTexture(albedo, size, size, { repeat, colorSpace: T.SRGBColorSpace })
  const detail = makeDataTexture(finish, size, size, { repeat, colorSpace: T.NoColorSpace })
  return new T.MeshStandardMaterial({
    map,
    bumpMap: detail,
    bumpScale,
    roughnessMap: detail,
    roughness,
    metalness: 0.02
  })
}

export function terrazzo({
  baseColor = '#e6e0d5',
  chips = ['#c58c6d', '#5c6b63', '#3d4147', '#d2b48c'],
  roughness = 0.36,
  bumpScale = 0.0008,
  chipDensity = 90,
  repeat = [3, 3],
  seed = 1
} = {}) {
  const size = 256
  const albedo = new Uint8Array(size * size * 4)
  const finish = new Uint8Array(size * size * 4)
  const matrixColor = new T.Color(baseColor).convertLinearToSRGB()
  const chipColors = chips.map(c => new T.Color(c).convertLinearToSRGB())

  let state = (seed >>> 0) || 1
  const rand = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }

  const speckles = []
  for (let i = 0; i < chipDensity; i++) {
    speckles.push({
      x: rand(),
      y: rand(),
      rx: 0.014 + rand() * 0.028,
      ry: 0.010 + rand() * 0.022,
      angle: rand() * Math.PI * 2,
      skew: 0.7 + rand() * 0.6,
      color: chipColors[i % chipColors.length],
      shade: 0.9 + rand() * 0.2
    })
  }

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const fine = periodicValueNoise(u, v, 32, seed + 5)
      let hit = null
      for (let k = 0; k < speckles.length; k++) {
        const s = speckles[k]
        let dx = u - s.x, dy = v - s.y
        if (dx > 0.5) dx -= 1; else if (dx < -0.5) dx += 1
        if (dy > 0.5) dy -= 1; else if (dy < -0.5) dy += 1
        if (Math.abs(dx) > s.rx * 1.5 || Math.abs(dy) > s.rx * 1.5) continue
        const ca = Math.cos(s.angle), sa = Math.sin(s.angle)
        const lx = (dx * ca + dy * sa) / s.rx
        const ly = (-dx * sa + dy * ca) / s.ry
        const poly = Math.abs(lx) * 0.65 + Math.abs(ly) * 0.65 + Math.max(Math.abs(lx), Math.abs(ly)) * 0.35 * s.skew
        if (poly <= 1.0) { hit = s; break }
      }
      const i = (y * size + x) * 4
      if (hit) {
        const tone = hit.shade * (0.95 + fine * 0.1)
        albedo[i] = Math.max(0, Math.min(255, Math.round(hit.color.r * 255 * tone)))
        albedo[i + 1] = Math.max(0, Math.min(255, Math.round(hit.color.g * 255 * tone)))
        albedo[i + 2] = Math.max(0, Math.min(255, Math.round(hit.color.b * 255 * tone)))
        albedo[i + 3] = 255
        finish[i] = Math.round(0.68 * 255)
        finish[i + 1] = Math.round(0.65 * 255)
      } else {
        const tone = 0.96 + (fine - 0.5) * 0.08
        albedo[i] = Math.max(0, Math.min(255, Math.round(matrixColor.r * 255 * tone)))
        albedo[i + 1] = Math.max(0, Math.min(255, Math.round(matrixColor.g * 255 * tone)))
        albedo[i + 2] = Math.max(0, Math.min(255, Math.round(matrixColor.b * 255 * tone)))
        albedo[i + 3] = 255
        finish[i] = Math.round((0.46 + (fine - 0.5) * 0.1) * 255)
        finish[i + 1] = 255
      }
      finish[i + 2] = 0
      finish[i + 3] = 255
    }
  }
  const map = makeDataTexture(albedo, size, size, { repeat, colorSpace: T.SRGBColorSpace })
  const detail = makeDataTexture(finish, size, size, { repeat, colorSpace: T.NoColorSpace })
  return new T.MeshStandardMaterial({
    map,
    bumpMap: detail,
    bumpScale,
    roughnessMap: detail,
    roughness,
    metalness: 0.02
  })
}

export function tile({
  color = '#dcd7ce',
  groutColor = '#9b958c',
  cols = 4,
  rows = 4,
  groutWidth = 0.04,
  roughness = 0.38,
  bumpScale = 0.0025,
  repeat = [2, 2],
  seed = 1
} = {}) {
  const size = 256
  const albedo = new Uint8Array(size * size * 4)
  const finish = new Uint8Array(size * size * 4)
  const tileSrgb = new T.Color(color).convertLinearToSRGB()
  const groutSrgb = new T.Color(groutColor).convertLinearToSRGB()
  const halfGrout = Math.max(0.005, Math.min(0.25, groutWidth / 2))

  for (let y = 0; y < size; y++) {
    const v = y / size
    const cellY = Math.floor(v * rows), ty = (v * rows) % 1
    for (let x = 0; x < size; x++) {
      const u = x / size
      const cellX = Math.floor(u * cols), tx = (u * cols) % 1
      const edgeDist = Math.min(tx, 1 - tx, ty, 1 - ty)
      const fine = periodicValueNoise(u, v, 64, seed + 17)
      const i = (y * size + x) * 4
      if (edgeDist < halfGrout) {
        const gTone = 0.9 + (fine - 0.5) * 0.16
        albedo[i] = Math.max(0, Math.min(255, Math.round(groutSrgb.r * 255 * gTone)))
        albedo[i + 1] = Math.max(0, Math.min(255, Math.round(groutSrgb.g * 255 * gTone)))
        albedo[i + 2] = Math.max(0, Math.min(255, Math.round(groutSrgb.b * 255 * gTone)))
        albedo[i + 3] = 255
        finish[i] = Math.round(0.18 * 255)
        finish[i + 1] = 255
      } else {
        const tileVar = 0.95 + periodicHash(cellX, cellY, Math.max(cols, rows), seed) * 0.10
        const bevel = Math.min(1, (edgeDist - halfGrout) / (halfGrout * 1.6))
        const tone = tileVar * (0.94 + 0.06 * bevel) + (fine - 0.5) * 0.03
        albedo[i] = Math.max(0, Math.min(255, Math.round(tileSrgb.r * 255 * tone)))
        albedo[i + 1] = Math.max(0, Math.min(255, Math.round(tileSrgb.g * 255 * tone)))
        albedo[i + 2] = Math.max(0, Math.min(255, Math.round(tileSrgb.b * 255 * tone)))
        albedo[i + 3] = 255
        finish[i] = Math.round((0.55 + bevel * 0.35) * 255)
        finish[i + 1] = Math.round((0.62 + (1 - bevel) * 0.16) * 255)
      }
      finish[i + 2] = 0
      finish[i + 3] = 255
    }
  }
  const map = makeDataTexture(albedo, size, size, { repeat, colorSpace: T.SRGBColorSpace })
  const detail = makeDataTexture(finish, size, size, { repeat, colorSpace: T.NoColorSpace })
  return new T.MeshStandardMaterial({
    map,
    bumpMap: detail,
    bumpScale,
    roughnessMap: detail,
    roughness,
    metalness: 0.02
  })
}

export function applyWorldUV(object3D, { scaleMeters = 1, grainAxis = 'u' } = {}) {
  const [sx, sy] = Array.isArray(scaleMeters) ? scaleMeters : [scaleMeters, scaleMeters]
  if (!Number.isFinite(sx) || sx <= 0 || !Number.isFinite(sy) || sy <= 0) {
    throw new Error('scaleMeters must be positive')
  }
  if (grainAxis !== 'u' && grainAxis !== 'v') {
    throw new Error('grainAxis must be u or v')
  }
  object3D.updateMatrixWorld(true)
  const seen = new Set()
  const worldPos = new T.Vector3()
  const worldNorm = new T.Vector3()
  const normalMatrix = new T.Matrix3()
  object3D.traverse(node => {
    if (!node.isMesh || !node.geometry?.attributes?.position) return
    if (seen.has(node.geometry)) node.geometry = node.geometry.clone()
    seen.add(node.geometry)
    const geometry = node.geometry
    const pos = geometry.attributes.position
    if (!geometry.attributes.normal) geometry.computeVertexNormals()
    const norm = geometry.attributes.normal
    let uv = geometry.attributes.uv
    if (!uv || uv.count !== pos.count) {
      uv = new T.BufferAttribute(new Float32Array(pos.count * 2), 2)
      geometry.setAttribute('uv', uv)
    }
    normalMatrix.getNormalMatrix(node.matrixWorld)
    for (let i = 0; i < pos.count; i++) {
      worldPos.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld)
      worldNorm.fromBufferAttribute(norm, i).applyMatrix3(normalMatrix).normalize()
      const ax = Math.abs(worldNorm.x), ay = Math.abs(worldNorm.y), az = Math.abs(worldNorm.z)
      let u, v
      if (ay >= ax && ay >= az) {
        u = worldPos.x; v = worldPos.z
      } else if (ax >= ay && ax >= az) {
        u = worldPos.z; v = worldPos.y
      } else {
        u = worldPos.x; v = worldPos.y
      }
      if (grainAxis === 'v') [u, v] = [v, u]
      uv.setXY(i, u / sx, v / sy)
    }
    uv.needsUpdate = true
  })
  return object3D
}
