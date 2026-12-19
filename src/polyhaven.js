import { assetCache, assetCacheDirectory } from './asset-cache.js'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { crc32, deflateSync, inflateRawSync } from 'node:zlib'
import { chromium } from 'playwright-core'
import { Box3, Matrix4, Quaternion, Vector3 } from 'three'
import { projectEntries, projectSizeLimit } from './project.js'

const api = 'https://api.polyhaven.com'
const cdn = 'https://dl.polyhaven.org'
const thumbnails = 'https://cdn.polyhaven.com'
const ambientCgApi = 'https://ambientcg.com'
const ambientCgCdn = 'https://cdn3.ambientcg.com'
const MiB = 1024 * 1024
const maxDownload = 20 * MiB // Base64 plus metadata must fit one 32 MiB scene file.
const resolutions = ['1k', '2k']
const types = {hdri:0, material:1, model:2}
const catalogs = {hdri:'hdris', material:'textures', model:'models'}
const safeId = /^[a-zA-Z0-9_-]{1,100}$/
const digest = (algorithm, bytes) => createHash(algorithm).update(bytes).digest('hex')

const mapNames = {
  map: ['Diffuse', 'col_01', 'col_02', 'albedo', 'Color'],
  normalMap: ['nor_gl', 'Nor_GL'],
  roughnessMap: ['Rough'],
  armMap: ['arm', 'ARM'],
  metalnessMap: ['Metal', 'Metallic'],
  aoMap: ['AO'],
  alphaMap: ['Mask', 'Alpha', 'Opacity']
}

const irregularStems = {
  wooden: 'wood',
  leaves: 'leaf',
  shelves: 'shelf',
  fabrics: 'fabric',
  ceramics: 'ceramic',
  plastics: 'plastic',
  knives: 'knife',
  calves: 'calf',
  wolves: 'wolf'
}

function stemWord(word) {
  const w = word.toLowerCase()
  if (Object.hasOwn(irregularStems, w)) return irregularStems[w]
  if (w.length <= 3) return w
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y'
  if (/(ches|shes|xes|zes|sses)$/.test(w)) return w.slice(0, -2)
  if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1)
  return w
}

function tokenize(text) {
  return String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stemWord)
}

const synonymGroups = [
  ['couch', 'sofa'],
  ['desk', 'table'],
  ['armchair', 'chair'],
  ['parquet', 'wood floor', 'wood_floor'],
  ['mug', 'cup'],
  ['rug', 'carpet'],
  ['curtain', 'drape'],
  ['bookshelf', 'bookcase', 'shelf'],
  ['cushion', 'pillow'],
  ['stone', 'rock'],
  ['ceramic', 'porcelain'],
  ['cloth', 'fabric', 'linen'],
  ['greenery', 'foliage', 'plant']
]

const synonymMap = new Map()
for (const group of synonymGroups) {
  for (const term of group) {
    const key = term.includes(' ') || term.includes('_') ? term : stemWord(term)
    if (!synonymMap.has(key)) synonymMap.set(key, new Set())
    for (const other of group) {
      if (other !== term) synonymMap.get(key).add(other)
    }
  }
}

const styleKeywords = {
  'mid-century': ['mid', 'century', 'mid-century', 'walnut', 'retro', 'teak', 'brass', 'terrazzo'],
  midcentury: ['mid', 'century', 'mid-century', 'walnut', 'retro', 'teak', 'brass', 'terrazzo'],
  midcenturylounge: ['mid', 'century', 'walnut', 'terrazzo', 'brass', 'parquet', 'lounge'],
  nordic: ['nordic', 'scandinavian', 'ash', 'oak', 'birch', 'linen', 'light', 'pale', 'minimal', 'matte'],
  scandinavian: ['nordic', 'scandinavian', 'ash', 'oak', 'birch', 'linen', 'light', 'pale', 'minimal', 'matte'],
  nordicminimal: ['nordic', 'oak', 'linen', 'chalk', 'plaster', 'minimal', 'matte'],
  minimalist: ['minimalist', 'minimal', 'clean', 'matte', 'smooth', 'monochrome', 'plaster', 'concrete'],
  minimal: ['minimalist', 'minimal', 'clean', 'matte', 'smooth', 'plaster', 'concrete'],
  rustic: ['rustic', 'aged', 'weathered', 'reclaimed', 'rough', 'barn', 'stone', 'timber'],
  industrial: ['industrial', 'concrete', 'steel', 'metal', 'iron', 'brick', 'raw', 'loft'],
  industrialstudio: ['industrial', 'concrete', 'steel', 'metal', 'walnut', 'raw'],
  japandi: ['japandi', 'zen', 'cedar', 'bamboo', 'washi', 'linen', 'travertine', 'natural', 'walnut'],
  japandinatural: ['japandi', 'walnut', 'travertine', 'washi', 'linen', 'natural'],
  vintage: ['vintage', 'antique', 'aged', 'distressed', 'classic', 'brass', 'patina'],
  modern: ['modern', 'contemporary', 'warm', 'boucle', 'walnut', 'herringbone', 'plaster'],
  warmmodern: ['modern', 'warm', 'walnut', 'herringbone', 'plaster', 'boucle', 'brass']
}

const stopwords = new Set(['the', 'a', 'an', 'of', 'for', 'with', 'and', 'or', 'in', 'on', 'to', 'by', 'from'])

let cachedFinishesIndex = null
function finishesIndex() {
  if (!cachedFinishesIndex) {
    cachedFinishesIndex = JSON.parse(readFileSync(new URL('../assets/finishes/index.json', import.meta.url), 'utf8'))
  }
  return cachedFinishesIndex
}

function findStyleKitAsset(id, preferredProvider) {
  const index = finishesIndex()
  for (const kit of Object.values(index.styleKits ?? {})) {
    for (const item of kit.assets ?? []) {
      if (item.id === id && (!preferredProvider || item.provider === preferredProvider)) return item
    }
  }
  return null
}

function defaultProviderForId(id) {
  const index = finishesIndex()
  if ((index.defaultAssets ?? []).some(item => item.id === id)) {
    return index.defaultAssets.find(item => item.id === id).provider || 'polyhaven'
  }
  const kitAsset = findStyleKitAsset(id)
  return kitAsset?.provider || 'polyhaven'
}

function officialUrl(value, origins) {
  const url = new URL(value)
  const allowed = Array.isArray(origins) ? origins : [origins]
  if (!allowed.includes(url.origin) || url.username || url.password) {
    throw new Error('Unexpected Poly Haven resource origin')
  }
  return url.href
}

async function download(url, limit, signal, fetcher) {
  signal.throwIfAborted()
  let response
  try {
    response = await fetcher(url, {
      headers:{'User-Agent':'dsh-threejs (Poly Haven asset importer)'}, redirect:'error', signal
    })
  } catch (cause) {
    signal.throwIfAborted()
    throw new Error('Cannot reach '+new URL(url).hostname+' from the DSH host: '+cause.message,{cause})
  }
  const chunks = []
  let length = 0
  try {
    if (!response.ok) throw new Error('Poly Haven returned HTTP '+response.status+' for '+url)
    if (Number(response.headers.get('content-length')) > limit) throw new Error('Asset exceeds size limit')
    for await (const chunk of response.body) {
      length += chunk.length
      if (length > limit) throw new Error('Asset exceeds size limit')
      chunks.push(chunk)
    }
  } finally {
    if (!response.bodyUsed) await response.body?.cancel()
  }
  return Buffer.concat(chunks,length)
}

function metadata(id, info) {
  const size = info.dimensions
  return {
    id, name:info.name, kind:Object.keys(types).find(kind=>types[kind]===info.type), source:'https://polyhaven.com/a/'+id,
    license:'CC0-1.0', physicalSizeMeters:Array.isArray(size) && size.length >= 2 &&
      size.every(n=>Number.isFinite(n) && n>0) ? size.map(n=>n/1000) : null
  }
}

function fileList(kind, files, resolution, preferredFormat) {
  const entries = []
  if (kind === 'hdri') {
    entries.push({name:'panorama',format:'hdr',file:files.hdri?.[resolution]?.hdr})
  } else if (kind === 'material') {
    for (const [name, candidates] of Object.entries(mapNames)) {
      const list = Array.isArray(candidates) ? candidates : [candidates]
      for (const mapKey of list) {
        const formats = files[mapKey]?.[resolution]
        if (!formats) continue
        const format = formats.jpg ? 'jpg' : formats.png ? 'png' : null
        if (!format) continue
        entries.push({name, format, file:formats[format]})
        break
      }
    }
    if (!entries.length) return null
  } else {
    const gltfFile = files.gltf?.[resolution]?.gltf
    const glbFile = files.glb?.[resolution]?.glb
    const useGlb = (preferredFormat === 'glb' && glbFile) || (!gltfFile && glbFile)
    const file = useGlb ? glbFile : gltfFile
    const format = useGlb ? 'glb' : 'gltf'
    entries.push({name:'scene',format,file})
    for (const [name,ref] of Object.entries(file?.include ?? {})) {
      if (!/^[\w .()/-]+\.(?:bin|jpe?g|png)$/i.test(name) || name.startsWith('/') || name.split('/').includes('..')) return null
      entries.push({name,format:name.split('.').at(-1).toLowerCase(),file:ref})
    }
  }
  if (entries.length>128 || entries.some(({file})=>!file || !Number.isSafeInteger(file.size) || file.size<1 || !/^[a-f0-9]{32}$/i.test(file.md5))) return null
  const bytes = entries.reduce((sum,{file})=>sum+file.size,0)
  return bytes <= maxDownload ? {entries,bytes} : null
}

function dataUri(format, bytes) {
  const mime = {
    jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png',
    bin:'application/octet-stream', hdr:'image/vnd.radiance', glb:'model/gltf-binary'
  }[format]
  return 'data:'+mime+';base64,'+bytes.toString('base64')
}

const unsupportedExtensions = new Set(['KHR_texture_basisu'])

function embedModel(main, resources) {
  const gltf = JSON.parse(main)
  if (gltf.asset?.version !== '2.0') throw new Error('Expected a glTF 2.0 model')
  if (gltf.extensionsRequired?.some(key => unsupportedExtensions.has(key)))
    throw new Error('This model needs an external geometry or texture decoder')
  for (const ref of [...(gltf.buffers ?? []), ...(gltf.images ?? [])]) {
    if (ref.uri === undefined) continue
    const uri = resources.get(ref.uri)
    if (!uri) throw new Error('Missing declared glTF dependency '+ref.uri)
    ref.uri = uri
  }
  return gltf
}

function parseGlb(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) throw new Error('Invalid binary GLB header')
  if (bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2) {
    throw new Error('Expected a glTF 2.0 binary model')
  }
  const totalLen = bytes.readUInt32LE(8)
  if (totalLen > bytes.length || totalLen < 20) throw new Error('Truncated binary GLB payload')
  let offset = 12
  let gltf = null
  let bin = null
  while (offset + 8 <= totalLen) {
    const chunkLen = bytes.readUInt32LE(offset)
    const chunkType = bytes.readUInt32LE(offset + 4)
    offset += 8
    if (offset + chunkLen > totalLen) throw new Error('Truncated GLB chunk')
    const chunkData = bytes.subarray(offset, offset + chunkLen)
    if (chunkType === 0x4e4f534a && !gltf) {
      gltf = JSON.parse(chunkData.toString('utf8'))
    } else if (chunkType === 0x004e4942 && !bin) {
      bin = chunkData
    }
    offset += chunkLen
  }
  if (!gltf || gltf.asset?.version !== '2.0') throw new Error('Expected a glTF 2.0 model')
  if (gltf.extensionsRequired?.some(key => unsupportedExtensions.has(key))) {
    throw new Error('This model needs an external geometry or texture decoder')
  }
  return { gltf, bin }
}

function decodeBufferUri(uri) {
  if (typeof uri !== 'string' || !uri.startsWith('data:')) return null
  const idx = uri.indexOf(',')
  if (idx < 0) return null
  return Buffer.from(uri.slice(idx + 1), 'base64')
}

function measureGltfBounds(gltf, glbBin = null) {
  const buffers = (gltf.buffers ?? []).map((buf, idx) => {
    if (buf.uri === undefined && idx === 0 && glbBin) return glbBin
    return decodeBufferUri(buf.uri)
  })
  const totalBox = new Box3()
  const point = new Vector3()
  const tmpT = new Vector3()
  const tmpR = new Quaternion()
  const tmpS = new Vector3()

  function expandPrimitive(prim, worldMatrix) {
    const accIdx = prim.attributes?.POSITION
    if (accIdx === undefined) return
    const accessor = gltf.accessors?.[accIdx]
    if (!accessor) return
    const bv = accessor.bufferView !== undefined ? gltf.bufferViews?.[accessor.bufferView] : null
    const compressed = Boolean(
      prim.extensions?.KHR_draco_mesh_compression ||
      bv?.extensions?.EXT_meshopt_compression ||
      bv?.extensions?.KHR_meshopt_compression ||
      accessor.sparse
    )
    const buf = bv ? buffers[bv.buffer] : null
    if (!compressed && buf && accessor.componentType === 5126 && accessor.type === 'VEC3' && Number.isFinite(accessor.count)) {
      const start = (bv.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
      const stride = bv.byteStride || 12
      if (start >= 0 && start + (accessor.count - 1) * stride + 12 <= buf.length) {
        for (let i = 0; i < accessor.count; i++) {
          const off = start + i * stride
          point.set(buf.readFloatLE(off), buf.readFloatLE(off + 4), buf.readFloatLE(off + 8))
          point.applyMatrix4(worldMatrix)
          totalBox.expandByPoint(point)
        }
        return
      }
    }
    if (Array.isArray(accessor.min) && accessor.min.length >= 3 && Array.isArray(accessor.max) && accessor.max.length >= 3) {
      for (const x of [accessor.min[0], accessor.max[0]]) {
        for (const y of [accessor.min[1], accessor.max[1]]) {
          for (const z of [accessor.min[2], accessor.max[2]]) {
            if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue
            point.set(x, y, z).applyMatrix4(worldMatrix)
            totalBox.expandByPoint(point)
          }
        }
      }
    }
  }

  function visitNode(nodeIdx, parentMatrix) {
    const node = gltf.nodes?.[nodeIdx]
    if (!node) return
    const local = new Matrix4()
    if (Array.isArray(node.matrix) && node.matrix.length === 16) {
      local.fromArray(node.matrix)
    } else {
      const t = node.translation ?? [0, 0, 0]
      const r = node.rotation ?? [0, 0, 0, 1]
      const s = node.scale ?? [1, 1, 1]
      local.compose(
        tmpT.set(t[0] ?? 0, t[1] ?? 0, t[2] ?? 0),
        tmpR.set(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0, r[3] ?? 1),
        tmpS.set(s[0] ?? 1, s[1] ?? 1, s[2] ?? 1)
      )
    }
    const world = new Matrix4().multiplyMatrices(parentMatrix, local)
    if (node.mesh !== undefined) {
      for (const prim of gltf.meshes?.[node.mesh]?.primitives ?? []) {
        expandPrimitive(prim, world)
      }
    }
    for (const childIdx of node.children ?? []) {
      visitNode(childIdx, world)
    }
  }

  const identity = new Matrix4()
  const activeScene = gltf.scenes?.[gltf.scene ?? 0] ?? gltf.scenes?.[0]
  const roots = activeScene?.nodes ?? (gltf.nodes?.length ? [0] : [])
  for (const rootIdx of roots) visitNode(rootIdx, identity)
  if (totalBox.isEmpty() && Array.isArray(gltf.meshes)) {
    for (const mesh of gltf.meshes) {
      for (const prim of mesh.primitives ?? []) expandPrimitive(prim, identity)
    }
  }
  if (totalBox.isEmpty()) return null
  const size = totalBox.getSize(new Vector3())
  return [
    Number(size.x.toFixed(6)),
    Number(size.y.toFixed(6)),
    Number(size.z.toFixed(6))
  ]
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])) >>> 0, 0)
  return Buffer.concat([len, tag, data, crc])
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const rowBytes = width * 4
  const scanlines = Buffer.alloc(height * (1 + rowBytes))
  for (let y = 0; y < height; y++) {
    const outOff = y * (1 + rowBytes)
    scanlines[outOff] = 0
    rgba.copy(scanlines, outOff + 1, y * rowBytes, (y + 1) * rowBytes)
  }
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(scanlines)),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

function parseHexRgb(hex = '#cccccc') {
  const clean = String(hex).replace('#', '')
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean.padEnd(6, '0')
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0
  ]
}

function buildLocalMaterialMaps(entry) {
  const size = 16
  const [r, g, b] = parseHexRgb(entry.color ?? '#c8c4bc')
  const albedo = Buffer.alloc(size * size * 4)
  const roughBuf = Buffer.alloc(size * size * 4)
  const metalBuf = entry.metalness !== undefined ? Buffer.alloc(size * size * 4) : null
  const roughBase = Number.isFinite(entry.roughness) ? entry.roughness : 0.7
  const metalVal = Math.round(Math.max(0, Math.min(1, entry.metalness ?? 0)) * 255)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      const grain = (((x * 17 + y * 31) % 7) - 3)
      albedo[idx] = Math.max(0, Math.min(255, r + grain))
      albedo[idx + 1] = Math.max(0, Math.min(255, g + grain))
      albedo[idx + 2] = Math.max(0, Math.min(255, b + grain))
      albedo[idx + 3] = 255
      const rv = Math.round(Math.max(0, Math.min(1, roughBase + grain * 0.008)) * 255)
      roughBuf[idx] = rv
      roughBuf[idx + 1] = rv
      roughBuf[idx + 2] = rv
      roughBuf[idx + 3] = 255
      if (metalBuf) {
        metalBuf[idx] = metalVal
        metalBuf[idx + 1] = metalVal
        metalBuf[idx + 2] = metalVal
        metalBuf[idx + 3] = 255
      }
    }
  }
  const files = [
    { name: 'map', bytes: encodePngRgba(size, size, albedo) },
    { name: 'roughnessMap', bytes: encodePngRgba(size, size, roughBuf) }
  ]
  if (metalBuf) files.push({ name: 'metalnessMap', bytes: encodePngRgba(size, size, metalBuf) })
  return files
}

function extractZip(zipBuffer, limit = maxDownload) {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) throw new Error('Invalid ZIP archive')
  let eocd = -1
  const minOffset = Math.max(0, zipBuffer.length - 65557)
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('ZIP end of central directory not found')
  const disk = zipBuffer.readUInt16LE(eocd + 4)
  const cdDisk = zipBuffer.readUInt16LE(eocd + 6)
  if (disk !== 0 || cdDisk !== 0) throw new Error('Multi-disk ZIP archives are not supported')
  const cdEntries = zipBuffer.readUInt16LE(eocd + 10)
  const cdSize = zipBuffer.readUInt32LE(eocd + 12)
  const cdOffset = zipBuffer.readUInt32LE(eocd + 16)
  if (cdEntries > 128 || cdOffset + cdSize > eocd) throw new Error('Invalid ZIP central directory')

  const entries = new Map()
  let pos = cdOffset
  let totalUncompressed = 0
  for (let i = 0; i < cdEntries; i++) {
    if (pos + 46 > cdOffset + cdSize || zipBuffer.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory header')
    }
    const method = zipBuffer.readUInt16LE(pos + 10)
    const expectedCrc = zipBuffer.readUInt32LE(pos + 16) >>> 0
    const compSize = zipBuffer.readUInt32LE(pos + 20)
    const uncompSize = zipBuffer.readUInt32LE(pos + 24)
    const nameLen = zipBuffer.readUInt16LE(pos + 28)
    const extraLen = zipBuffer.readUInt16LE(pos + 30)
    const commentLen = zipBuffer.readUInt16LE(pos + 32)
    const localOffset = zipBuffer.readUInt32LE(pos + 42)
    const entryName = zipBuffer.subarray(pos + 46, pos + 46 + nameLen).toString('utf8')
    pos += 46 + nameLen + extraLen + commentLen
    if (entryName.endsWith('/')) continue
    if (entryName.startsWith('/') || entryName.includes('..') || entryName.includes('\\')) {
      throw new Error('Unsafe ZIP entry path: ' + entryName)
    }
    if (uncompSize > limit) throw new Error('ZIP entry exceeds size limit')
    totalUncompressed += uncompSize
    if (totalUncompressed > limit * 2) throw new Error('ZIP archive exceeds uncompressed size limit')
    if (localOffset + 30 > cdOffset || zipBuffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('Corrupt ZIP local header: ' + entryName)
    }
    const localNameLen = zipBuffer.readUInt16LE(localOffset + 26)
    const localExtraLen = zipBuffer.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    if (dataStart + compSize > cdOffset) throw new Error('Truncated ZIP entry: ' + entryName)
    const compressed = zipBuffer.subarray(dataStart, dataStart + compSize)
    let raw
    if (method === 0) {
      raw = Buffer.from(compressed)
    } else if (method === 8) {
      raw = inflateRawSync(compressed, { maxOutputLength: limit })
    } else {
      throw new Error('Unsupported ZIP compression method: ' + method)
    }
    if (raw.length !== uncompSize) throw new Error('ZIP entry size mismatch: ' + entryName)
    if ((crc32(raw) >>> 0) !== expectedCrc) throw new Error('ZIP entry CRC32 mismatch: ' + entryName)
    entries.set(entryName, raw)
  }
  return entries
}

const ambientCgMapPatterns = [
  ['map', /_Color\.(jpe?g|png)$/i],
  ['normalMap', /_NormalGL\.(jpe?g|png)$/i],
  ['roughnessMap', /_Roughness\.(jpe?g|png)$/i],
  ['metalnessMap', /_Metalness\.(jpe?g|png)$/i],
  ['aoMap', /_AmbientOcclusion\.(jpe?g|png)$/i],
  ['alphaMap', /_Opacity\.(jpe?g|png)$/i]
]

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function imageMime(bytes, explicit) {
  if (explicit) return explicit
  if (!Buffer.isBuffer(bytes) || bytes.length < 4) return 'image/png'
  if (bytes.length >= 12 && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg'
  return 'image/png'
}

export async function renderThumbnailCollage(itemsWithBuffers, config = {}) {
  if (!Array.isArray(itemsWithBuffers) || !itemsWithBuffers.length) {
    throw new Error('No thumbnails to render')
  }
  const cards = itemsWithBuffers.map(item => {
    const raw = item.buffer ?? item.thumbnail ?? item.data
    const buf = Buffer.isBuffer(raw) ? raw : raw ? Buffer.from(raw) : null
    const src = buf?.length ? 'data:' + imageMime(buf, item.mediaType) + ';base64,' + buf.toString('base64') : ''
    const variants = (item.variants ?? [])
      .map(v => v.bytes ? `${v.resolution} (${Math.max(1, Math.round(v.bytes / 1024))} KB)` : v.resolution)
      .join(', ') || 'none'
    return `<div class="card">
      <div class="thumb">${src ? `<img src="${src}" alt="${escapeHtml(item.id)}">` : '<div class="empty">No image</div>'}</div>
      <div class="meta">
        <div class="id">${escapeHtml(item.id)}</div>
        <div class="sub">${escapeHtml(item.kind)} · ${escapeHtml(variants)}</div>
      </div>
    </div>`
  }).join('')
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{margin:0;padding:16px;background:#16181c;color:#f3f4f6;font:13px/1.4 system-ui,-apple-system,sans-serif}
    .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;width:768px}
    .card{background:#22252b;border:1px solid #32363f;border-radius:8px;overflow:hidden}
    .thumb{width:100%;height:190px;background:#111317;display:flex;align-items:center;justify-content:center}
    .thumb img{width:100%;height:100%;object-fit:cover;display:block}
    .empty{color:#8c93a0;font-size:12px}
    .meta{padding:8px 10px}
    .id{font-weight:600;color:#fff;word-break:break-all}
    .sub{color:#aeb6c4;font-size:12px;margin-top:2px}
  </style></head><body><div class="grid">${cards}</div></body></html>`

  const timeout = config.timeoutMs ?? 30000
  const browser = await chromium.launch({
    channel: config.channel || 'chrome',
    executablePath: config.executablePath || undefined,
    chromiumSandbox: true,
    headless: true,
    timeout,
    args: ['--enable-unsafe-swiftshader', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']
  })
  try {
    const context = await browser.newContext({ viewport: { width: 800, height: 600 }, acceptDownloads: false })
    const page = await context.newPage()
    await page.setContent(html, { waitUntil: 'load' })
    const rows = Math.ceil(itemsWithBuffers.length / 2)
    const gridHeight = Math.max(240, 32 + rows * 252)
    await page.setViewportSize({ width: 800, height: Math.min(2400, gridHeight) })
    const png = await page.screenshot({ type: 'png', fullPage: true })
    return Buffer.from(png)
  } finally {
    await browser.close().catch(() => {})
  }
}

function buildAssetSearchIndex(id, info) {
  const label = (info.name ?? id).toLowerCase()
  const titleRaw = id.toLowerCase() + ' ' + id.toLowerCase().replaceAll('_', ' ') + ' ' + label
  const tagsRaw = [...(info.tags ?? []), info.category, ...(info.categories ?? [])].filter(Boolean).join(' ').toLowerCase()
  const descRaw = (info.description ?? '').toLowerCase()
  const titleTokens = new Set(tokenize(titleRaw))
  const tagsTokens = new Set(tokenize(tagsRaw))
  const descTokens = new Set(tokenize(descRaw))
  if (titleTokens.has('parquet') || tagsTokens.has('parquet') || descTokens.has('parquet')) {
    tagsTokens.add('wood')
    tagsTokens.add('floor')
  }
  const allTokens = new Set([...titleTokens, ...tagsTokens, ...descTokens])
  return { label, titleRaw, tagsRaw, descRaw, titleTokens, tagsTokens, descTokens, allTokens }
}

function scoreTerm(rawWord, stemmedWord, fields) {
  const { titleRaw, tagsRaw, descRaw, titleTokens, tagsTokens, descTokens, allTokens } = fields
  if (titleTokens.has(stemmedWord) || titleRaw.includes(rawWord) || (stemmedWord.length > 2 && titleRaw.includes(stemmedWord))) return 5
  if (tagsTokens.has(stemmedWord) || tagsRaw.includes(rawWord) || (stemmedWord.length > 2 && tagsRaw.includes(stemmedWord))) return 3
  if (descTokens.has(stemmedWord) || descRaw.includes(rawWord) || (stemmedWord.length > 2 && descRaw.includes(stemmedWord))) return 1

  const syns = new Set([...(synonymMap.get(stemmedWord) ?? []), ...(synonymMap.get(rawWord) ?? [])])
  let best = 0
  for (const syn of syns) {
    if (syn.includes(' ') || syn.includes('_')) {
      const parts = tokenize(syn)
      if (parts.length && parts.every(t => titleTokens.has(t))) best = Math.max(best, 4)
      else if (parts.length && parts.every(t => tagsTokens.has(t))) best = Math.max(best, 2)
      else if (parts.length && parts.every(t => allTokens.has(t))) best = Math.max(best, 0.8)
    } else {
      const st = stemWord(syn)
      if (titleTokens.has(st) || titleRaw.includes(syn)) best = Math.max(best, 4)
      else if (tagsTokens.has(st) || tagsRaw.includes(syn)) best = Math.max(best, 2)
      else if (descTokens.has(st) || descRaw.includes(syn)) best = Math.max(best, 0.8)
    }
  }
  return best
}

function styleBoost(styleInput, fields) {
  if (typeof styleInput !== 'string' || !styleInput.trim()) return 0
  const rawTokens = styleInput.toLowerCase().trim().split(/[\s,]+/).filter(Boolean)
  const expanded = new Set()
  for (const tok of rawTokens) {
    expanded.add(stemWord(tok))
    const compact = tok.replace(/[^a-z0-9]/g, '')
    for (const key of [tok, compact]) {
      for (const kw of styleKeywords[key] ?? []) expanded.add(stemWord(kw))
    }
    for (const part of tok.split(/[^a-z0-9]+/).filter(Boolean)) {
      expanded.add(stemWord(part))
      for (const kw of styleKeywords[part] ?? []) expanded.add(stemWord(kw))
    }
  }
  let boost = 0
  for (const tok of expanded) {
    if (fields.allTokens.has(tok) || fields.titleRaw.includes(tok) || fields.tagsRaw.includes(tok) || fields.descRaw.includes(tok)) {
      boost += 2
    }
  }
  return boost
}

// Both DSH filesystem backends support atomic UTF-8 creation. Embed binary resources
// in one portable JSON file, so cancellation never publishes a half-imported asset.
export function polyHaven(fetcher = fetch, {cacheDir=assetCacheDirectory()}={}) {
  const bundles = assetCache(cacheDir)
  const cache = new Map()
  // Suggest individual queries from the current catalog only. Do not silently
  // weaken the requested match or fetch variants for unrelated products.
  function suggestQueries({query,kind='material'}) {
    const catalog=cache.get(kind)
    if (!catalog || catalog.expires < Date.now()) return []
    const terms=[...new Set(query.trim().toLowerCase().split(/\s+/))]
    if (terms.length<2) return []
    const titles=new Set()
    for (const [id,info] of Object.entries(catalog.data)) {
      if (safeId.test(id) && info.type===types[kind]) {
        for (const word of (info.name+' '+id).toLowerCase().split(/[^a-z0-9]+/)) titles.add(word)
      }
    }
    return terms.filter(term=>titles.has(term)).slice(0,3)
  }
  const pendingWrites = new Map()
  // Concurrent imports into the same room share the remaining preview budget.
  async function publish(io, dest, body, signal) {
    const previous = pendingWrites.get(io.path) ?? Promise.resolve()
    const write = previous.catch(()=>{}).then(async()=>{
      signal.throwIfAborted()
      if (await io.exists(dest)) return false
      let total = Buffer.byteLength(body)
      for await (const {name,size} of projectEntries(io)) {
        total += size ?? (await io.read(name)).length
        if (total > projectSizeLimit) throw new Error('Import would exceed the 128 MiB scene budget. Use a smaller asset.')
      }
      signal.throwIfAborted()
      return io.create(dest,body)
    })
    pendingWrites.set(io.path,write)
    try { return await write }
    finally { if (pendingWrites.get(io.path)===write) pendingWrites.delete(io.path) }
  }
  const json = async (path,signal) => JSON.parse(await download(api+path,8*MiB,signal,fetcher))

  async function search({query, kind='material', limit=4, style, styleHint, softMatch=false, provider}, signal) {
    if (!Object.hasOwn(types,kind) || !Number.isInteger(limit) || limit<1 || limit>8) {
      throw new Error('Choose material, model or hdri, and 1 to 8 results')
    }
    const rawWords = [...new Set(query?.trim().toLowerCase().split(/\s+/).filter(Boolean))]
    if (!rawWords.length) throw new Error('Enter descriptive English search terms')
    const queryTerms = rawWords.map(w => ({ raw: w, stem: stemWord(w) }))
    const styleValue = styleHint ?? style

    if (provider === 'cc0-local') {
      const index = finishesIndex()
      const seen = new Set()
      const localHits = []
      for (const [kitId, kit] of Object.entries(index.styleKits ?? {})) {
        for (const item of kit.assets ?? []) {
          if (item.provider !== 'cc0-local' || item.kind !== kind || seen.has(item.id)) continue
          seen.add(item.id)
          const fields = buildAssetSearchIndex(item.id, {
            name: item.id.replaceAll('_', ' '),
            tags: [item.role, kitId, 'local'],
            description: item.use ?? ''
          })
          const scores = queryTerms.map(({ raw, stem }) => scoreTerm(raw, stem, fields))
          if (scores.every(Boolean)) {
            localHits.push({
              id: item.id, name: item.id.replaceAll('_', ' '), kind,
              provider: 'cc0-local', source: 'cc0-local://' + item.id, license: 'CC0-1.0',
              physicalSizeMeters: item.tileMeters ?? null,
              description: item.use, tags: [item.role].filter(Boolean),
              variants: [{ resolution: item.resolution ?? '1k', bytes: 512 }],
              matchType: 'exact',
              _score: scores.reduce((a, b) => a + b, 0) + styleBoost(styleValue, fields)
            })
          }
        }
      }
      localHits.sort((a, b) => b._score - a._score || a.id.localeCompare(b.id))
      return localHits.slice(0, limit).map(({ _score, ...rest }) => rest)
    }

    let catalog = cache.get(kind)
    if (!catalog || catalog.expires < Date.now()) {
      const data = await json('/assets?t='+catalogs[kind],signal)
      cache.set(kind,catalog={data,expires:Date.now()+600000})
    }

    const strictRanked = []
    const softCandidates = []
    const softTerms = queryTerms.filter(t => !stopwords.has(t.raw))
    const activeSoftTerms = softTerms.length ? softTerms : queryTerms

    for (const [id,info] of Object.entries(catalog.data)) {
      if (!safeId.test(id) || info.type !== types[kind]) continue
      const fields = buildAssetSearchIndex(id, info)
      const scores = queryTerms.map(({ raw, stem }) => scoreTerm(raw, stem, fields))
      const boost = styleBoost(styleValue, fields)
      if (scores.every(Boolean)) {
        const exact = [fields.label, id.toLowerCase()].includes(rawWords.join(' '))
        strictRanked.push({ id, info, matchType: 'exact', score: scores.reduce((a, b) => a + b, 0) + (exact ? 10 : 0) + boost })
      } else if (softMatch) {
        const softScores = activeSoftTerms.map(({ raw, stem }) => scoreTerm(raw, stem, fields))
        const matchedCount = softScores.filter(Boolean).length
        if (matchedCount >= 1) {
          softCandidates.push({
            id, info, matchType: 'soft', matchedCount,
            score: softScores.reduce((a, b) => a + b, 0) + boost
          })
        }
      }
    }

    let chosen
    if (strictRanked.length) {
      strictRanked.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      chosen = strictRanked.slice(0, limit)
    } else if (softMatch && softCandidates.length) {
      softCandidates.sort((a, b) => b.matchedCount - a.matchedCount || b.score - a.score || a.id.localeCompare(b.id))
      chosen = softCandidates.slice(0, limit)
    } else {
      return []
    }

    return Promise.all(chosen.map(async({id, info, matchType})=>{
      const files = await json('/files/'+id,signal)
      const variants = resolutions.flatMap(resolution=>{
        const list = fileList(kind,files,resolution)
        return list ? [{resolution,bytes:list.bytes}] : []
      })
      return {
        ...metadata(id,info),
        description:info.description,
        tags:info.tags ?? [],
        thumbnailUrl:info.thumbnail_url ?? thumbnails+'/asset_img/thumbs/'+id+'.png',
        variants,
        matchType
      }
    }))
  }

  async function thumbnail(result,signal) {
    return download(officialUrl(result.thumbnailUrl,thumbnails),MiB,signal,fetcher)
  }

  async function collage(items, signal, config = {}) {
    const itemsWithBuffers = await Promise.all((items ?? []).map(async item => {
      if (item.buffer || item.thumbnail || item.data) return item
      if (!item.thumbnailUrl) return item
      try {
        const buffer = await thumbnail(item, signal)
        return { ...item, buffer }
      } catch (err) {
        signal?.throwIfAborted?.()
        return item
      }
    }))
    return renderThumbnailCollage(itemsWithBuffers, config)
  }

  async function importAsset(io, {id, resolution='1k', provider, format}, signal) {
    if (typeof id!=='string' || !safeId.test(id) || !resolutions.includes(resolution)) {
      throw new Error('Invalid Poly Haven ID or resolution')
    }
    const resolvedProvider = provider ?? defaultProviderForId(id)
    if (!['polyhaven', 'ambientcg', 'cc0-local'].includes(resolvedProvider)) {
      throw new Error('Unsupported asset provider: ' + resolvedProvider)
    }
    const plan = JSON.parse(await io.read('scene-plan.json',65536))
    if (plan.mode!=='assets' || !await io.exists('index.html')) {
      throw new Error('Run scene_init in assets mode for this scene first')
    }
    const path = '/assets/polyhaven/'+id+'/'+resolution+'.json'
    const dest = 'public'+path
    function verify(body) {
      const {asset,...content} = JSON.parse(body)
      if (asset?.id!==id || asset.resolution!==resolution || !Object.hasOwn(types,asset.kind)) {
        throw new Error('Unexpected existing asset file: '+dest)
      }
      if (digest('sha256',JSON.stringify(content))!==asset.contentSha256) {
        throw new Error('Local asset checksum mismatch: '+dest)
      }
      return asset
    }
    async function existing() {
      const asset = verify(await io.read(dest))
      return { path, asset, measuredSizeMeters: asset.measuredSizeMeters ?? null, reused: true }
    }
    if (await io.exists(dest)) return existing()
    signal.throwIfAborted()

    if (resolvedProvider === 'cc0-local') {
      const kitEntry = findStyleKitAsset(id, 'cc0-local')
      if (!kitEntry) throw new Error('Unknown cc0-local asset ID: ' + id)
      const built = buildLocalMaterialMaps(kitEntry)
      const maps = {}
      const assetFiles = []
      for (const { name, bytes } of built) {
        maps[name] = dataUri('png', bytes)
        assetFiles.push({ name, url: 'cc0-local://' + id + '/' + name + '.png', bytes: bytes.length, sha256: digest('sha256', bytes) })
      }
      const asset = {
        id,
        name: id.replaceAll('_', ' '),
        kind: kitEntry.kind ?? 'material',
        provider: 'cc0-local',
        source: 'cc0-local://' + id,
        license: 'CC0-1.0',
        physicalSizeMeters: kitEntry.tileMeters ?? [1, 1],
        measuredSizeMeters: null,
        resolution,
        color: kitEntry.color,
        ...(kitEntry.roughness !== undefined ? { roughness: kitEntry.roughness } : {}),
        ...(kitEntry.metalness !== undefined ? { metalness: kitEntry.metalness } : {}),
        files: assetFiles
      }
      const content = { maps }
      asset.contentSha256 = digest('sha256', JSON.stringify(content))
      const body = JSON.stringify({ asset, ...content })
      const added = await publish(io, dest, body, signal)
      return added
        ? { path, asset, measuredSizeMeters: null, reused: false }
        : existing()
    }

    const expectedSource = resolvedProvider === 'ambientcg'
      ? 'https://ambientcg.com/a/' + id
      : 'https://polyhaven.com/a/' + id
    const key = resolvedProvider === 'polyhaven'
      ? id + '.' + resolution + '.json'
      : resolvedProvider + '_' + id + '.' + resolution + '.json'

    let cached
    try {
      const body=await bundles.read(key,signal)
      if (body) {
        const asset=verify(body)
        if (asset.source===expectedSource && asset.license==='CC0-1.0') cached={asset,body}
      }
    } catch {
      // A corrupt or inaccessible host cache is a miss. Scene errors still propagate.
      signal.throwIfAborted()
    }
    if (cached) {
      const added=await publish(io,dest,cached.body,signal)
      return added
        ? { path, asset: cached.asset, measuredSizeMeters: cached.asset.measuredSizeMeters ?? null, reused: false }
        : existing()
    }

    if (resolvedProvider === 'ambientcg') {
      const apiUrl = officialUrl(`${ambientCgApi}/api/v2/full_json?id=${encodeURIComponent(id)}&include=downloadData`, ambientCgApi)
      const data = JSON.parse(await download(apiUrl, 8 * MiB, signal, fetcher))
      const found = data.foundAssets?.[0]
      if (!found) throw new Error('AmbientCG asset not found: ' + id)
      const attr = resolution.toUpperCase() + '-JPG'
      const zipDownloads = found.downloadFolders?.default?.downloadFiletypeCategories?.zip?.downloads ?? found.downloads ?? []
      const dl = zipDownloads.find(d => d.attribute?.toUpperCase() === attr)
        ?? zipDownloads.find(d => typeof d.downloadLink === 'string' && d.downloadLink.toUpperCase().includes(attr))
      if (!dl?.downloadLink) throw new Error('No supported ' + resolution + ' variant for AmbientCG asset ' + id)
      if (Number.isFinite(dl.size) && dl.size > maxDownload) {
        throw new Error('No supported ' + resolution + ' variant within 20 MiB. Choose another search result or resolution.')
      }
      const zipUrl = officialUrl(dl.downloadLink, [ambientCgApi, ambientCgCdn])
      const zipBytes = await download(zipUrl, maxDownload, signal, fetcher)
      const entries = extractZip(zipBytes, maxDownload)
      const maps = {}
      const assetFiles = []
      for (const [entryName, raw] of entries) {
        for (const [mapKey, regex] of ambientCgMapPatterns) {
          const match = entryName.match(regex)
          if (match && !maps[mapKey]) {
            const ext = match[1].toLowerCase() === 'png' ? 'png' : 'jpg'
            maps[mapKey] = dataUri(ext, raw)
            assetFiles.push({ name: mapKey, url: zipUrl + '#' + entryName, bytes: raw.length, sha256: digest('sha256', raw) })
            break
          }
        }
      }
      if (!Object.keys(maps).length) throw new Error('No supported PBR maps found in AmbientCG archive for ' + id)
      const kitEntry = findStyleKitAsset(id, 'ambientcg')
      const physicalSizeMeters = kitEntry?.tileMeters
        ?? (Number.isFinite(found.dimensionX) && found.dimensionX > 0 && Number.isFinite(found.dimensionY) && found.dimensionY > 0
          ? [found.dimensionX, found.dimensionY] : [1, 1])
      const asset = {
        id,
        name: found.displayName ?? id,
        kind: 'material',
        provider: 'ambientcg',
        source: expectedSource,
        license: 'CC0-1.0',
        physicalSizeMeters,
        measuredSizeMeters: null,
        resolution,
        files: assetFiles
      }
      const content = { maps }
      signal.throwIfAborted()
      asset.contentSha256 = digest('sha256', JSON.stringify(content))
      const body = JSON.stringify({ asset, ...content })
      const added = await publish(io, dest, body, signal)
      if (added) await bundles.save(key, body).catch(() => {})
      return added ? { path, asset, measuredSizeMeters: null, reused: false } : existing()
    }

    const [info,files] = await Promise.all([json('/info/'+id,signal),json('/files/'+id,signal)])
    if (!Object.values(types).includes(info.type)) throw new Error('Choose a texture, model or HDRI from scene_asset_search')
    const asset = {...metadata(id,info),resolution,sourceRevision:info.files_hash ?? null, files:[]}
    const list = fileList(asset.kind,files,resolution,format)
    if (!list) throw new Error('No supported '+resolution+' variant within 20 MiB. Choose another search result or resolution.')
    const resources = new Map()
    let main
    let mainFormat
    for (const {name,format:entryFormat,file} of list.entries) {
      const url = officialUrl(file.url,cdn)
      const bytes = await download(url,file.size,signal,fetcher)
      if (bytes.length!==file.size || digest('md5',bytes)!==file.md5.toLowerCase()) throw new Error('Poly Haven file integrity check failed: '+name)
      asset.files.push({name,url,bytes:bytes.length,sha256:digest('sha256',bytes)})
      if (entryFormat==='gltf' || entryFormat==='glb') {
        main = bytes
        mainFormat = entryFormat
      } else {
        resources.set(name,dataUri(entryFormat,bytes))
      }
    }
    let content
    let measuredSizeMeters = null
    if (asset.kind === 'hdri') {
      content = { panorama: resources.get('panorama') }
    } else if (asset.kind === 'material') {
      content = { maps: Object.fromEntries(resources) }
    } else if (mainFormat === 'glb') {
      const { gltf, bin } = parseGlb(main)
      measuredSizeMeters = measureGltfBounds(gltf, bin)
      content = { glb: dataUri('glb', main) }
    } else {
      const gltf = embedModel(main, resources)
      measuredSizeMeters = measureGltfBounds(gltf, null)
      content = { gltf }
    }
    asset.measuredSizeMeters = measuredSizeMeters
    signal.throwIfAborted()
    asset.contentSha256 = digest('sha256',JSON.stringify(content))
    const body=JSON.stringify({asset,...content})
    const added = await publish(io,dest,body,signal)
    // The project is complete even when the host cache is read-only or full.
    if (added) await bundles.save(key,body).catch(()=>{})
    return added ? {path,asset,measuredSizeMeters,reused:false} : existing()
  }
  return {search,suggestQueries,thumbnail,collage,importAsset}
}
