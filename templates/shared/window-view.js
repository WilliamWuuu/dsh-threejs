import * as T from 'three'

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
