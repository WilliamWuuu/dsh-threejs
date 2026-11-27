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
