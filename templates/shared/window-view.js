import * as T from 'three'

// A neutral indoor PMREM fallback so PBR metals and dielectric reflections read cleanly
// when no HDRI or sky environment is set on the scene.
export function ensureNeutralEnvironment(scene, renderer, { intensity = 0.35 } = {}) {
  if (!scene) return null
  if (scene.environment) return scene.environment
  if (!renderer) return null
  const pmrem = new T.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader?.()
  const envScene = new T.Scene()
  const roomGeo = new T.BoxGeometry(10, 6, 10)
  const roomMat = new T.MeshBasicMaterial({ color: '#d6d2c9', side: T.BackSide })
  const room = new T.Mesh(roomGeo, roomMat)
  const ceilingGeo = new T.PlaneGeometry(8, 8)
  const ceilingMat = new T.MeshBasicMaterial({ color: '#ffffff', side: T.DoubleSide })
  const ceiling = new T.Mesh(ceilingGeo, ceilingMat)
  ceiling.position.y = 2.95
  ceiling.rotation.x = Math.PI / 2
  const windowGeo = new T.PlaneGeometry(4.5, 2.8)
  const windowMat = new T.MeshBasicMaterial({ color: '#edf4ff', side: T.DoubleSide })
  const windowPanel = new T.Mesh(windowGeo, windowMat)
  windowPanel.position.set(0, 1.0, -4.9)
  const floorGeo = new T.PlaneGeometry(9.5, 9.5)
  const floorMat = new T.MeshBasicMaterial({ color: '#b7a690', side: T.DoubleSide })
  const floorPanel = new T.Mesh(floorGeo, floorMat)
  floorPanel.position.y = -2.95
  floorPanel.rotation.x = Math.PI / 2
  envScene.add(room, ceiling, windowPanel, floorPanel)
  const target = pmrem.fromScene(envScene, 0.04)
  scene.environment = target.texture
  if (scene.environmentIntensity === undefined || scene.environmentIntensity === 1) {
    scene.environmentIntensity = intensity
  }
  for (const g of [roomGeo, ceilingGeo, windowGeo, floorGeo]) g.dispose()
  for (const m of [roomMat, ceilingMat, windowMat, floorMat]) m.dispose()
  pmrem.dispose()
  return target.texture
}

// A distant view only. Keep direct shadows and indirect lighting independent
// of the outdoor exposure, especially when looking towards a bright sky.
export async function loadWindowView(scene,path,{rotation=0,intensity=1}={}) {
  if (!Number.isFinite(rotation) || !Number.isFinite(intensity) || intensity<0)
    throw new Error('Use a rotation in radians and a nonnegative intensity')
  const response=await fetch(path)
  if (!response.ok) throw new Error('Cannot load local window view '+path+' ('+response.status+')')
  const {asset,panorama}=await response.json()
  if (asset?.kind!=='hdri') throw new Error('Expected an HDRI at '+path)
  if (!panorama?.startsWith('data:image/vnd.radiance;base64,'))
    throw new Error('Expected an embedded Radiance panorama')
  const {HDRLoader}=await import('three/addons/loaders/HDRLoader.js')
  const texture=await new HDRLoader().loadAsync(panorama)
  texture.mapping=T.EquirectangularReflectionMapping
  texture.userData.polyHavenPath=new URL(path,document.baseURI).pathname
  // Expose for the horizon. The solar disc must not set the overall level.
  const {width,height,data}=texture.image
  const levels=[]
  const value=i=>T.DataUtils.fromHalfFloat(data[i])
  for (let y=Math.floor(height*.44);y<=Math.floor(height*.56);y+=4) {
    for (let x=0;x<width;x+=8) {
      const i=(y*width+x)*4
      levels.push(.2126*value(i)+.7152*value(i+1)+.0722*value(i+2))
    }
  }
  levels.sort((a,b)=>a-b)
  scene.background=texture
  scene.backgroundRotation.set(0,rotation,0)
  scene.backgroundIntensity=intensity*.58/Math.max(.00001,levels[Math.floor(levels.length/2)])
  return texture
}
