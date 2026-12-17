import { assetCache, assetCacheDirectory } from './asset-cache.js'
import { createHash } from 'node:crypto'
import { projectEntries, projectSizeLimit } from './project.js'

const api = 'https://api.polyhaven.com'
const cdn = 'https://dl.polyhaven.org'
const thumbnails = 'https://cdn.polyhaven.com'
const MiB = 1024 * 1024
const maxDownload = 20 * MiB // Base64 plus metadata must fit one 32 MiB scene file.
const resolutions = ['1k', '2k']
const types = {hdri:0, material:1, model:2}
const catalogs = {hdri:'hdris', material:'textures', model:'models'}
const safeId = /^[a-zA-Z0-9_-]{1,100}$/
const digest = (algorithm, bytes) => createHash(algorithm).update(bytes).digest('hex')
const mapNames = {map:'Diffuse', roughnessMap:'Rough', normalMap:'nor_gl'}

function officialUrl(value, origin) {
  const url = new URL(value)
  if (url.origin !== origin || url.username || url.password) throw new Error('Unexpected Poly Haven resource origin')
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

function fileList(kind, files, resolution) {
  const entries = []
  if (kind === 'hdri') {
    entries.push({name:'panorama',format:'hdr',file:files.hdri?.[resolution]?.hdr})
  } else if (kind === 'material') {
    for (const [name,map] of Object.entries(mapNames)) {
      const formats = files[map]?.[resolution]
      const format = formats?.jpg ? 'jpg' : 'png'
      entries.push({name, format, file:formats?.[format]})
    }
  } else {
    const file = files.gltf?.[resolution]?.gltf
    entries.push({name:'scene',format:'gltf',file})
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
  const mime = {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',bin:'application/octet-stream',hdr:'image/vnd.radiance'}[format]
  return 'data:'+mime+';base64,'+bytes.toString('base64')
}

function embedModel(main, resources) {
  const gltf = JSON.parse(main)
  if (gltf.asset?.version !== '2.0') throw new Error('Expected a glTF 2.0 model')
  if (gltf.extensionsRequired?.some(key=>['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu'].includes(key)))
    throw new Error('This model needs an external geometry or texture decoder')
  for (const ref of [...(gltf.buffers ?? []), ...(gltf.images ?? [])]) {
    if (ref.uri === undefined) continue
    const uri = resources.get(ref.uri)
    if (!uri) throw new Error('Missing declared glTF dependency '+ref.uri)
    ref.uri = uri
  }
  return gltf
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
  async function search({query,kind='material',limit=4}, signal) {
    if (!Object.hasOwn(types,kind) || !Number.isInteger(limit) || limit<1 || limit>8) throw new Error('Choose material, model or hdri, and 1 to 8 results')
    const words = [...new Set(query?.trim().toLowerCase().split(/\s+/).filter(Boolean))]
    if (!words.length) throw new Error('Enter descriptive English search terms')
    let catalog = cache.get(kind)
    if (!catalog || catalog.expires < Date.now()) {
      const data = await json('/assets?t='+catalogs[kind],signal)
      cache.set(kind,catalog={data,expires:Date.now()+600000})
    }
    const ranked = []
    for (const [id,info] of Object.entries(catalog.data)) {
      if (!safeId.test(id) || info.type !== types[kind]) continue
      const label = info.name.toLowerCase()
      const title = id.toLowerCase()+' '+id.toLowerCase().replaceAll('_',' ')+' '+label
      const tags = [...(info.tags ?? []),info.category,...(info.categories ?? [])].join(' ').toLowerCase()
      const description = (info.description ?? '').toLowerCase()
      const scores = words.map(w=>title.includes(w)?5:tags.includes(w)?3:description.includes(w)?1:0)
      if (scores.every(Boolean)) {
        const exact = [label,id.toLowerCase()].includes(words.join(' '))
        ranked.push({id,info,score:scores.reduce((a,b)=>a+b,0)+(exact ? 10 : 0)})
      }
    }
    ranked.sort((a,b)=>b.score-a.score || a.id.localeCompare(b.id))
    return Promise.all(ranked.slice(0,limit).map(async({id,info})=>{
      const files = await json('/files/'+id,signal)
      const variants = resolutions.flatMap(resolution=>{
        const list = fileList(kind,files,resolution)
        return list ? [{resolution,bytes:list.bytes}] : []
      })
      return {...metadata(id,info),description:info.description,tags:info.tags ?? [],
        thumbnailUrl:info.thumbnail_url ?? thumbnails+'/asset_img/thumbs/'+id+'.png',variants}
    }))
  }
  async function thumbnail(result,signal) {
    return download(officialUrl(result.thumbnailUrl,thumbnails),MiB,signal,fetcher)
  }
  async function importAsset(io, {id,resolution='1k'}, signal) {
    if (typeof id!=='string' || !safeId.test(id) || !resolutions.includes(resolution)) throw new Error('Invalid Poly Haven ID or resolution')
    const plan = JSON.parse(await io.read('scene-plan.json',65536))
    if (plan.mode!=='assets' || !await io.exists('index.html')) throw new Error('Run scene_init in assets mode for this scene first')
    const path = '/assets/polyhaven/'+id+'/'+resolution+'.json'
    const dest = 'public'+path
    function verify(body) {
      const {asset,...content} = JSON.parse(body)
      if (asset?.id!==id || asset.resolution!==resolution || !Object.hasOwn(types,asset.kind)) throw new Error('Unexpected existing asset file: '+dest)
      if (digest('sha256',JSON.stringify(content))!==asset.contentSha256) throw new Error('Local asset checksum mismatch: '+dest)
      return asset
    }
    async function existing() {
      return {path,asset:verify(await io.read(dest)),reused:true}
    }
    if (await io.exists(dest)) return existing()
    signal.throwIfAborted()
    const key=id+'.'+resolution+'.json'
    let cached
    try {
      const body=await bundles.read(key,signal)
      if (body) {
        const asset=verify(body)
        if (asset.source==='https://polyhaven.com/a/'+id && asset.license==='CC0-1.0') cached={asset,body}
      }
    } catch {
      // A corrupt or inaccessible host cache is a miss. Scene errors still propagate.
      signal.throwIfAborted()
    }
    if (cached) {
      const added=await publish(io,dest,cached.body,signal)
      return added ? {path,asset:cached.asset,reused:false} : existing()
    }
    const [info,files] = await Promise.all([json('/info/'+id,signal),json('/files/'+id,signal)])
    if (!Object.values(types).includes(info.type)) throw new Error('Choose a texture, model or HDRI from scene_asset_search')
    const asset = {...metadata(id,info),resolution,sourceRevision:info.files_hash ?? null, files:[]}
    const list = fileList(asset.kind,files,resolution)
    if (!list) throw new Error('No supported '+resolution+' variant within 20 MiB. Choose another search result or resolution.')
    const resources = new Map()
    let main
    for (const {name,format,file} of list.entries) {
      const url = officialUrl(file.url,cdn)
      const bytes = await download(url,file.size,signal,fetcher)
      if (bytes.length!==file.size || digest('md5',bytes)!==file.md5.toLowerCase()) throw new Error('Poly Haven file integrity check failed: '+name)
      asset.files.push({name,url,bytes:bytes.length,sha256:digest('sha256',bytes)})
      if (format==='gltf') main=bytes
      else resources.set(name,dataUri(format,bytes))
    }
    const content = asset.kind==='hdri' ? {panorama:resources.get('panorama')} :
      asset.kind==='material' ? {maps:Object.fromEntries(resources)} : {gltf:embedModel(main,resources)}
    signal.throwIfAborted()
    asset.contentSha256 = digest('sha256',JSON.stringify(content))
    const body=JSON.stringify({asset,...content})
    const added = await publish(io,dest,body,signal)
    // The project is complete even when the host cache is read-only or full.
    if (added) await bundles.save(key,body).catch(()=>{})
    return added ? {path,asset,reused:false} : existing()
  }
  return {search,suggestQueries,thumbnail,importAsset}
}
