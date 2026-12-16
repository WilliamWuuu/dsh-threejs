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
