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
