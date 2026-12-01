import * as T from 'three'

async function readAsset(path, kind) {
  const response = await fetch(path)
  if (!response.ok) throw new Error('Cannot load local asset '+path+' ('+response.status+')')
  const bundle = await response.json()
  if (bundle.asset?.kind !== kind) throw new Error('Expected a '+kind+' at '+path)
  return bundle
}

// surfaceMeters describes the UV 0..1 span on the face being textured.
export async function loadMaterial(path, {surfaceMeters, tileMeters} = {}) {
  const {asset,maps} = await readAsset(path,'material')
  const tile = tileMeters ?? asset.physicalSizeMeters
  for (const [label,pair] of [['surfaceMeters',surfaceMeters],['tileMeters',tile]]) {
    if (!Array.isArray(pair) || pair.length!==2 || !pair.every(n=>Number.isFinite(n) && n>0))
      throw new Error('Supply '+label+' as [width, height] in meters for '+asset.id)
  }
  const loader = new T.TextureLoader()
  const entries = await Promise.all(Object.entries(maps).map(async([key,url])=>{
    const texture = await loader.loadAsync(url)
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.repeat.set(surfaceMeters[0]/tile[0],surfaceMeters[1]/tile[1])
    texture.colorSpace = key==='map' ? T.SRGBColorSpace : T.NoColorSpace
    return [key,texture]
  }))
  return new T.MeshStandardMaterial(Object.fromEntries(entries))
}

// For upright, rigid furniture expected to bear on all sides, measure actual
// rendered vertices. An elevated quadrant remains elevated in the check report.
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
      const label = (point.z>=center.z?'front_':'back_')+(point.x>=center.x?'right':'left')
      if (!lowest.has(label) || point.y < lowest.get(label).y) lowest.set(label,{mesh,vertex,y:point.y})
    }
  })
  for (const [label,{mesh,vertex}] of lowest) {
    mesh.userData.mountVertices ??= []
    mesh.userData.mountVertices.push({label,vertex})
  }
}

export async function loadModel(path, {name,heightMeters,floorContacts=false} = {}) {
  if (typeof name!=='string' || !name.trim()) throw new Error('Give the model a unique scene object name')
  const {gltf} = await readAsset(path,'model')
  const {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js')
  const {scene} = await new GLTFLoader().parseAsync(gltf,'')
  const bounds = new T.Box3().setFromObject(scene,true)
  const height = bounds.max.y-bounds.min.y
  if (!Number.isFinite(height) || height<=0) throw new Error('Model has no measurable height')
  const center = bounds.getCenter(new T.Vector3())
  if (floorContacts) {
    const mounting = await import('./mounts.js')
    if (!mounting.supportsVertexContacts) throw new Error('Update mounts.js from the current assets starter to mount imported furniture using its base vertices')
    markBaseVertices(scene,center)
  }
  let i = 0
  scene.userData.rigidPart = true
  scene.traverse(node=>{
    node.name = name+'/'+(++i)+'/'+node.name
    if (node.isMesh) {
      node.receiveShadow = true
      const materials = Array.isArray(node.material) ? node.material : [node.material]
      node.castShadow = materials.every(m=>!m.transparent)
    }
  })
  // Keep original glTF transforms intact. Put the assembly origin at floor level.
  const root = new T.Group()
  root.name = name
  const pivot = new T.Group()
  pivot.position.set(-center.x,-bounds.min.y,-center.z)
  pivot.add(scene)
  root.add(pivot)
  if (heightMeters !== undefined) {
    if (!Number.isFinite(heightMeters) || heightMeters<=0) throw new Error('heightMeters must be positive')
    root.scale.setScalar(heightMeters/height)
  }
  return root
}
