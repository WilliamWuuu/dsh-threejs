import * as T from 'three'

async function readAsset(path, kind) {
  const response = await fetch(path)
  if (!response.ok) throw new Error('Cannot load local asset '+path+' ('+response.status+')')
  const bundle = await response.json()
  if (bundle.asset?.kind !== kind) throw new Error('Expected a '+kind+' at '+path)
  return bundle
}

function validateRoughnessRange(roughnessRange) {
  if (roughnessRange !== undefined && !(Array.isArray(roughnessRange) && roughnessRange.length === 2 &&
      roughnessRange.every(n => Number.isFinite(n) && n >= 0 && n <= 1) && roughnessRange[0] <= roughnessRange[1]))
    throw new Error('Use roughnessRange: [min,max] within 0..1')
}

function remapGreenChannel(imageSource, [min, max]) {
  const canvas = document.createElement('canvas')
  canvas.width = imageSource.width
  canvas.height = imageSource.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(imageSource, 0, 0)
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 1; i < image.data.length; i += 4) image.data[i] = 255 * min + image.data[i] * (max - min)
  ctx.putImageData(image, 0, 0)
  return canvas
}

// surfaceMeters describes the UV 0..1 span on the face being textured.
export async function loadMaterial(path, {surfaceMeters, tileMeters, roughnessRange} = {}) {
  validateRoughnessRange(roughnessRange)
  const {asset,maps} = await readAsset(path,'material')
  const tile = tileMeters ?? asset.physicalSizeMeters
  for (const [label,pair] of [['surfaceMeters',surfaceMeters],['tileMeters',tile]]) {
    if (!Array.isArray(pair) || pair.length!==2 || !pair.every(n=>Number.isFinite(n) && n>0))
      throw new Error('Supply '+label+' as [width, height] in meters for '+asset.id)
  }
  const sourceMaps = {
    ...(maps.map ?? maps.col_01 ?? maps.col_02 ?? maps.col ?? maps.albedo
      ? { map: maps.map ?? maps.col_01 ?? maps.col_02 ?? maps.col ?? maps.albedo } : {}),
    ...(maps.normalMap ? { normalMap: maps.normalMap } : {}),
    ...(maps.roughnessMap ? { roughnessMap: maps.roughnessMap } : {}),
    ...(maps.metalnessMap ? { metalnessMap: maps.metalnessMap } : {}),
    ...(maps.aoMap ? { aoMap: maps.aoMap } : {}),
    ...(maps.alphaMap ? { alphaMap: maps.alphaMap } : {}),
    ...(maps.armMap ?? maps.arm ? { armMap: maps.armMap ?? maps.arm } : {})
  }
  const loader = new T.TextureLoader()
  const assetPath = new URL(path,document.baseURI).pathname
  const loaded = Object.fromEntries(await Promise.all(Object.entries(sourceMaps).map(async([key,url])=>{
    const texture = await loader.loadAsync(url)
    texture.userData.polyHavenPath = assetPath
    if (key==='roughnessMap' && roughnessRange) {
      // Remap the linear green channel once, preserving local variation.
      // The source file stays intact and clones use the same adjusted texture.
      texture.image = remapGreenChannel(texture.image, roughnessRange)
      texture.needsUpdate = true
    }
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.repeat.set(surfaceMeters[0]/tile[0],surfaceMeters[1]/tile[1])
    texture.colorSpace = key==='map' ? T.SRGBColorSpace : T.NoColorSpace
    return [key,texture]
  })))
  const {armMap: armTex, ...matParams} = loaded
  if (armTex) {
    if (!matParams.aoMap) {
      matParams.aoMap = armTex
      matParams.aoMapIntensity = 1
    }
    if (!matParams.metalnessMap) {
      matParams.metalnessMap = armTex
      matParams.metalness = 1
    }
    if (!matParams.roughnessMap) {
      if (roughnessRange) {
        const remapped = new T.CanvasTexture(remapGreenChannel(armTex.image, roughnessRange))
        remapped.userData.polyHavenPath = assetPath
        remapped.wrapS = armTex.wrapS
        remapped.wrapT = armTex.wrapT
        remapped.repeat.copy(armTex.repeat)
        remapped.colorSpace = T.NoColorSpace
        remapped.needsUpdate = true
        matParams.roughnessMap = remapped
      } else {
        matParams.roughnessMap = armTex
      }
    }
  }
  if (matParams.metalnessMap) matParams.metalness = 1
  if (matParams.aoMap && matParams.aoMapIntensity === undefined) matParams.aoMapIntensity = 1
  if (!matParams.map && asset.color !== undefined) matParams.color = asset.color
  if (!matParams.roughnessMap && asset.roughness !== undefined) matParams.roughness = asset.roughness
  if (!matParams.metalnessMap && asset.metalness !== undefined) matParams.metalness = asset.metalness
  if (matParams.alphaMap) matParams.transparent = true
  return new T.MeshStandardMaterial(matParams)
}

// For upright, rigid furniture expected to bear on all sides, measure actual
// rendered vertices. An elevated quadrant remains elevated in the check report.
// For small props on flat surfaces use just the lowest point. This says
// nothing about balance or how many independent feet touch.
function markBaseVertices(root, center) {
  const lowest = new Map()
  const point = new T.Vector3()
  root.traverseVisible(mesh=>{
    if (!mesh.isMesh) return
    if (mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.morphTargetInfluences?.length)
      throw new Error('Floor contact sampling requires static rigid geometry')
    const {index,attributes,drawRange} = mesh.geometry
    const end = Math.min(index?.count ?? attributes.position.count,drawRange.start+drawRange.count)
    for (let i=drawRange.start;i<end;i++) {
      const vertex = index ? index.getX(i) : i
      point.fromBufferAttribute(attributes.position,vertex).applyMatrix4(mesh.matrixWorld)
      const label = !center ? 'base' : (point.z>=center.z?'front_':'back_')+(point.x>=center.x?'right':'left')
      if (!lowest.has(label) || point.y < lowest.get(label).y) lowest.set(label,{mesh,vertex,y:point.y})
    }
  })
  for (const [label,{mesh,vertex}] of lowest) {
    mesh.userData.mountVertices ??= []
    mesh.userData.mountVertices.push({label,vertex})
  }
}

const frontRotations = { '+z': 0, '-z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 }

function decodeDataUri(uri) {
  const idx = uri.indexOf(',')
  if (idx < 0) throw new Error('Invalid binary glTF data URI')
  const bin = atob(uri.slice(idx + 1))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

function tuneMaterial(m, tuning) {
  if (!m) return
  if (tuning.roughness !== undefined) m.roughness = tuning.roughness
  if (tuning.roughnessScale !== undefined)
    m.roughness = Math.min(1, Math.max(0, (m.roughness ?? 1) * tuning.roughnessScale))
  if (tuning.roughnessRange !== undefined) {
    validateRoughnessRange(tuning.roughnessRange)
    const [min, max] = tuning.roughnessRange
    if (m.roughnessMap?.image && m.roughnessMap.image.width > 0 && m.roughnessMap.image.height > 0) {
      const tex = new T.CanvasTexture(remapGreenChannel(m.roughnessMap.image, [min, max]))
      tex.wrapS = m.roughnessMap.wrapS
      tex.wrapT = m.roughnessMap.wrapT
      tex.repeat.copy(m.roughnessMap.repeat)
      tex.flipY = m.roughnessMap.flipY
      tex.colorSpace = T.NoColorSpace
      if (m.roughnessMap.userData?.polyHavenPath) tex.userData.polyHavenPath = m.roughnessMap.userData.polyHavenPath
      tex.needsUpdate = true
      m.roughnessMap = tex
      m.roughness = 1
    } else {
      m.roughness = min + (m.roughness ?? 0.5) * (max - min)
    }
  }
  if (tuning.metalness !== undefined) m.metalness = tuning.metalness
  if (tuning.envMapIntensity !== undefined) m.envMapIntensity = tuning.envMapIntensity
  if (tuning.color !== undefined) m.color?.set(tuning.color)
  if (tuning.doubleSided !== undefined) m.side = tuning.doubleSided ? T.DoubleSide : T.FrontSide
  m.needsUpdate = true
}

export async function loadModel(path, {
  name, heightMeters, fitMeters, fitMode = 'contain', frontAxis = '+z',
  material: materialTuning, floorContacts = false, baseContact = false
} = {}) {
  if (typeof name!=='string' || !name.trim()) throw new Error('Give the model a unique scene object name')
  if (!Object.hasOwn(frontRotations, frontAxis)) throw new Error('frontAxis must be +z, -z, +x, or -x')
  if (fitMode !== 'contain' && fitMode !== 'stretch') throw new Error('fitMode must be contain or stretch')
  if (floorContacts && baseContact) throw new Error('Choose floorContacts for furniture or baseContact for a small prop')

  const [{GLTFLoader}, {DRACOLoader}, {MeshoptDecoder}] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/loaders/DRACOLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js')
  ])
  const dracoLoader = new DRACOLoader()
  dracoLoader.setDecoderConfig({ type: 'js' })
  const dracoPath = globalThis.__dshDracoPath ??
    (typeof location !== 'undefined' && location.origin === 'https://scene.invalid'
      ? '/__three/addons/libs/draco/gltf/'
      : '/draco/')
  dracoLoader.setDecoderPath(dracoPath)
  const loader = new GLTFLoader()
  loader.setDRACOLoader(dracoLoader)
  loader.setMeshoptDecoder(MeshoptDecoder)

  let loadedGltf
  try {
    const pathname = new URL(path, document.baseURI).pathname.toLowerCase()
    if (pathname.endsWith('.glb') || pathname.endsWith('.gltf')) {
      loadedGltf = await loader.loadAsync(path)
    } else {
      const bundle = await readAsset(path, 'model')
      if (bundle.glb) {
        loadedGltf = await loader.parseAsync(decodeDataUri(bundle.glb), '')
      } else if (bundle.gltf) {
        loadedGltf = await loader.parseAsync(bundle.gltf, '')
      } else {
        throw new Error('Model bundle has no gltf or glb payload at ' + path)
      }
    }
  } finally {
    dracoLoader.dispose()
  }

  const {scene} = loadedGltf
  const rotY = frontRotations[frontAxis]
  const oriented = rotY ? new T.Group() : scene
  if (rotY) {
    oriented.name = name + '/oriented'
    oriented.rotation.y = rotY
    oriented.add(scene)
  }
  oriented.updateMatrixWorld(true)

  const bounds = new T.Box3().setFromObject(oriented, true)
  const size = bounds.getSize(new T.Vector3())
  const height = size.y
  if (!Number.isFinite(height) || height <= 0) throw new Error('Model has no measurable height')
  const center = bounds.getCenter(new T.Vector3())
  if (floorContacts || baseContact) {
    const mounting = await import('./mounts.js')
    if (!mounting.supportsVertexContacts) throw new Error('Update mounts.js from the current assets starter to mount imported furniture using its base vertices')
    markBaseVertices(oriented, floorContacts ? center : null)
  }
  let i = 0
  oriented.userData.rigidPart = true
  scene.userData.rigidPart = true
  const assetPath = new URL(path, document.baseURI).pathname
  scene.traverse(node=>{
    node.name = name+'/'+(++i)+'/'+node.name
    if (node.isMesh) {
      node.geometry.userData.polyHavenPath = assetPath
      node.receiveShadow = true
      const materials = Array.isArray(node.material) ? node.material : [node.material]
      if (materialTuning) for (const m of materials) tuneMaterial(m, materialTuning)
      node.castShadow = materials.every(m=>!m?.transparent)
    }
  })
  // Keep original glTF transforms intact. Put the assembly origin at floor level.
  const root = new T.Group()
  root.name = name
  const pivot = new T.Group()
  pivot.position.set(-center.x,-bounds.min.y,-center.z)
  pivot.add(oriented)
  root.add(pivot)
  if (heightMeters !== undefined) {
    if (!Number.isFinite(heightMeters) || heightMeters<=0) throw new Error('heightMeters must be positive')
    root.scale.setScalar(heightMeters/height)
  } else if (fitMeters !== undefined) {
    if (!Array.isArray(fitMeters) || fitMeters.length !== 3)
      throw new Error('fitMeters must be [width, height, depth] with positive numbers or null')
    const dims = [size.x, size.y, size.z]
    const ratios = fitMeters.map((target, idx) => {
      if (target === null || target === undefined) return null
      if (!Number.isFinite(target) || target <= 0) throw new Error('fitMeters values must be positive or null')
      if (!Number.isFinite(dims[idx]) || dims[idx] <= 0) throw new Error('Model has zero extent along requested fitMeters axis')
      return target / dims[idx]
    })
    const active = ratios.filter(r => r !== null)
    if (!active.length) throw new Error('fitMeters requires at least one non-null axis')
    if (fitMode === 'stretch') {
      root.scale.set(ratios[0] ?? 1, ratios[1] ?? 1, ratios[2] ?? 1)
    } else {
      root.scale.setScalar(Math.min(...active))
    }
  }
  return root
}

export function applyWorldUV(object3D, { scaleMeters = 1, grainAxis = 'u' } = {}) {
  const [sx, sy] = Array.isArray(scaleMeters) ? scaleMeters : [scaleMeters, scaleMeters]
  if (!Number.isFinite(sx) || sx <= 0 || !Number.isFinite(sy) || sy <= 0)
    throw new Error('scaleMeters must be positive')
  if (grainAxis !== 'u' && grainAxis !== 'v')
    throw new Error('grainAxis must be u or v')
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

export { loadWindowView, ensureNeutralEnvironment } from './window-view.js'
