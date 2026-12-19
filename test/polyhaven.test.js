import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,readdir,rm,utimes,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {crc32,deflateRawSync} from 'node:zlib'
import {assetCache} from '../src/asset-cache.js'
import {polyHaven,renderThumbnailCollage} from '../src/polyhaven.js'
import {starterFiles, projectSnapshot, projectSizeLimit} from '../src/project.js'
import {inspect} from '../src/browser.js'

const signal = new AbortController().signal
const api = 'https://api.polyhaven.com'
const args = {id:'oak'}
const jpg = Buffer.from([0xff,0xd8,0xff,0xd9])
function fixture(cacheDir=null) {
  const files = new Map([['scene-plan.json',Buffer.from('{"mode":"assets"}')],['index.html',Buffer.from('')]])
  const io = {path:'room',exists:async p=>files.has(p),read:async p=>files.get(p),list:async()=>[],
    async create(p,s) { if (files.has(p)) return false; files.set(p,Buffer.from(s)); return true }}
  const info = {type:1,name:'Oak',tags:['wood','floor'],dimensions:[2000,1500]}
  const responses = new Map([[api+'/info/oak',info],[api+'/assets?t=textures',{oak:info}]])
  const calls = []
  function file(name,data) {
    const url = 'https://dl.polyhaven.org/'+name
    responses.set(url,data)
    return {url,size:data.length,md5:createHash('md5').update(data).digest('hex')}
  }
  const maps = Object.fromEntries(['Diffuse','nor_gl','Rough'].map(k=>[k,{'1k':{jpg:file(k,jpg)}}]))
  responses.set(api+'/files/oak',maps)
  const provider = polyHaven(async(url,options)=>{
    assert.equal(options.redirect,'error')
    calls.push(url)
    const data = responses.get(url)
    if (data===undefined) throw new Error('unexpected fetch '+url)
    return new Response(Buffer.isBuffer(data) ? data : JSON.stringify(data))
  },{cacheDir})
  return {io,files,responses,calls,info,maps,provider,file}
}

test('search reports actual downloadable sizes and import publishes one offline reusable PBR bundle',async()=>{
  const {io,files,responses,provider} = fixture()
  const [hit]=await provider.search({query:'wood floor'},signal)
  assert.deepEqual(hit.physicalSizeMeters,[2,1.5])
  assert.deepEqual(hit.variants,[{resolution:'1k',bytes:3*jpg.length}])
  assert.equal((await provider.search({query:'metal'},signal)).length,0)
  const imports = await Promise.all([provider.importAsset(io,args,signal),provider.importAsset(io,args,signal)])
  assert.deepEqual(imports.map(x=>x.reused).sort(),[false,true])
  const {path,asset}=imports[0]
  const file='public'+path
  const bundle=JSON.parse(files.get(file))
  assert.equal(bundle.maps.normalMap,'data:image/jpeg;base64,'+jpg.toString('base64'))
  assert.equal(asset.files[0].sha256,createHash('sha256').update(jpg).digest('hex'))
  responses.clear()
  assert.equal((await provider.importAsset(io,args,signal)).reused,true)
  bundle.maps.map='damaged'
  files.set(file,Buffer.from(JSON.stringify(bundle)))
  await assert.rejects(provider.importAsset(io,args,signal),/checksum/)
})

function textureFixture(file,maps) {
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=','base64')
  for (const role of Object.keys(maps)) maps[role]['1k']={png:file(role+'.png',png)}
}

test('imported material renders locally with physical UV repeats and linear normal/roughness maps',async()=>{
  const {io,files,provider,maps,file}=fixture()
  textureFixture(file,maps)
  const {path}=await provider.importAsset(io,args,signal)
  const project=await starterFiles('assets','interior')
  project.set('public'+path,files.get('public'+path))
  project.set('scene.js',"import {loadMaterial} from './external-assets.js'\n"+project.get('scene.js')
    .replace('export function buildScene','export async function buildScene')
    .replace("oakFinish(width,depth)", `await loadMaterial('${path}',{surfaceMeters:[6,3]})
    for (const texture of [floorFinish.map,floorFinish.normalMap,floorFinish.roughnessMap]) {
      if (texture.image.width!==1 || texture.repeat.x!==3 || texture.repeat.y!==2) throw new Error('Incorrect physical tile size')
      if (texture.colorSpace!==(texture===floorFinish.map ? T.SRGBColorSpace : T.NoColorSpace)) throw new Error('Incorrect color space')
    }`))
  const report=await inspect({...projectSnapshot(new Map([...project].map(([p,data])=>[p,Buffer.from(data)]))),preview:false})
  assert.deepEqual(report.errors,[])
  assert.equal(report.status,'passed')
})

test('unexpected hosts, corrupt bytes, cancellation and over-budget imports leave no asset',async()=>{
  for (const reason of ['host','checksum','cancel','budget','mode','size']) {
    const {io,files,responses,maps,provider}=fixture()
    const stop=new AbortController()
    if (reason==='host') maps.Rough['1k'].jpg.url='https://example.org/map'
    if (reason==='checksum') responses.set(maps.Rough['1k'].jpg.url,Buffer.alloc(jpg.length))
    if (reason==='cancel') stop.abort()
    if (reason==='budget') io.list=async()=>[{name:'scene.js',type:'file',size:projectSizeLimit}]
    if (reason==='mode') files.set('scene-plan.json',Buffer.from('{"mode":"procedural"}'))
    if (reason==='size') responses.set(maps.Rough['1k'].jpg.url,Buffer.alloc(jpg.length+1))
    await assert.rejects(provider.importAsset(io,args,stop.signal),/origin|integrity|aborted|budget|assets mode|size limit/i)
    assert.equal(files.size,2)
  }
  await assert.rejects(fixture().provider.importAsset(fixture().io,{id:'../escape'},signal),/Invalid/)
})

function modelFixture(file,responses,id) {
  const positions=[]
  for (const x of [-0.5,0.5]) for (const z of [-0.5,0.5]) {
    const y=x>0 && z>0 ? 0.06 : 0
    positions.push(x,y,z, x+0.01,y+0.5,z, x,y+0.5,z+0.01)
  }
  const bytes=Buffer.from(Float32Array.from(positions).buffer)
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],buffers:[{uri:'mesh.bin',byteLength:bytes.length}],
    bufferViews:[{buffer:0,byteLength:bytes.length}],accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:12,min:[-0.5,0,-0.5],max:[0.51,0.56,0.51]}]}
  const main=file('chair.gltf',Buffer.from(JSON.stringify(gltf)))
  main.include={'mesh.bin':file('mesh.bin',bytes)}
  responses.set(api+'/files/'+id,{gltf:{'1k':{gltf:main}}})
  responses.set(api+'/info/'+id,{type:2,name:'Chair'})
  return main
}

test('a self-contained imported model measures an elevated corner on the rendered mesh',async()=>{
  const {file,provider,io,responses,files}=fixture()
  const main=modelFixture(file,responses,'chair')
  const {path}=await provider.importAsset(io,{id:'chair'},signal)
  const project=await starterFiles('assets','interior')
  project.set('public'+path,files.get('public'+path))
  const plan=JSON.parse(project.get('scene-plan.json'))
  plan.objects.push({id:'chair',mount:{on:'floor',at:[-1,-2]}})
  project.set('scene-plan.json',JSON.stringify(plan))
  project.set('scene.js',"import {loadModel} from './external-assets.js'\n"+project.get('scene.js')
    .replace('export function buildScene','export async function buildScene')
    .replace('scene.add(table.body,lamp)',"scene.add(table.body,lamp,await loadModel('"+path+"',{name:'chair',floorContacts:true}))"))
  const report=await inspect({...projectSnapshot(new Map([...project].map(([p,data])=>[p,Buffer.from(data)]))),preview:false})
  assert.deepEqual(report.errors,[])
  const contacts=report.checked.placements.measurements.filter(r=>r.object==='chair')
  assert.equal(contacts.length,4)
  assert.equal(contacts.filter(r=>r.gapMeters===0).length,3)
  assert.equal(contacts.find(r=>r.contact==='front_right').gapMeters,0.06)
  assert.ok(report.issues.some(r=>r.kind==='mount_contact' && r.object==='chair' && r.contact==='front_right'))
  delete main.include['mesh.bin']
  files.delete('public'+path)
  await assert.rejects(provider.importAsset(io,{id:'chair'},signal),/Missing declared glTF dependency/)
})

test('an empty compound search offers separate title terms without more requests',async()=>{
  const {provider,calls,responses,info}=fixture()
  responses.get(api+'/assets?t=textures').linen={...info,name:'Linen Cloth'}
  const args={query:'Oak linen oak unknown'}
  assert.deepEqual(await provider.search(args,signal),[])
  assert.deepEqual(provider.suggestQueries(args),['oak','linen'])
  assert.deepEqual(provider.suggestQueries({...args,kind:'model'}),[])
  assert.deepEqual(provider.suggestQueries({query:'unknown'}),[])
  assert.deepEqual(calls,[api+'/assets?t=textures'])
})

async function tempCache(t) {
  const dir=await mkdtemp(join(tmpdir(),'dsh-threejs-test-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  return dir
}

test('curated IDs download on demand and a new project can reuse the host cache offline',async t=>{
  const dir=await tempCache(t)
  const first=fixture(dir)
  const id='american_walnut_veneer'
  first.responses.set(api+'/info/'+id,first.info)
  first.responses.set(api+'/files/'+id,first.maps)
  const {path}=await first.provider.importAsset(first.io,{id},signal)
  assert.ok(first.calls.includes(api+'/info/'+id))
  const second=fixture(dir)
  second.responses.clear()
  const dest='public'+path
  const hit=await second.provider.importAsset(second.io,{id},signal)
  assert.equal(hit.reused,false) // Newly published in this project.
  assert.deepEqual(second.files.get(dest),first.files.get(dest))
  assert.deepEqual(second.calls,[])
  assert.equal((await second.provider.importAsset(second.io,{id},signal)).reused,true)
  await assert.rejects(second.provider.importAsset(second.io,{id,resolution:'2k'},signal),/unexpected fetch/)
  second.files.set(dest,Buffer.from(JSON.stringify({asset:hit.asset})))
  await assert.rejects(second.provider.importAsset(second.io,{id},signal),/checksum/)
})

test('cache hits respect cancellation, project budget and procedural mode',async t=>{
  const dir=await tempCache(t)
  const first=fixture(dir)
  await first.provider.importAsset(first.io,args,signal)
  const {io,provider,files,calls}=fixture(dir)
  await assert.rejects(provider.importAsset(io,args,AbortSignal.abort()),/aborted/i)
  io.list=async()=>[{name:'scene.js',type:'file',size:projectSizeLimit}]
  await assert.rejects(provider.importAsset(io,args,signal),/budget/)
  files.set('scene-plan.json',Buffer.from('{"mode":"procedural"}'))
  await assert.rejects(provider.importAsset(io,args,signal),/assets mode/)
  assert.equal(files.size,2)
  assert.deepEqual(calls,[])
})

test('cache corruption falls back to verified downloads and cache failures never break imports',async t=>{
  const dir=await tempCache(t)
  const file=join(dir,'oak.1k.json')
  const first=fixture(dir)
  const {asset}=await first.provider.importAsset(first.io,args,signal)
  await writeFile(file,JSON.stringify({asset,maps:{map:'bad'}}))
  const second=fixture(dir)
  const {path}=await second.provider.importAsset(second.io,args,signal)
  assert.deepEqual(await readFile(file),first.files.get('public'+path))
  assert.ok(second.calls.length)
  const blocked=fixture(file)
  await blocked.provider.importAsset(blocked.io,args,signal)
  assert.deepEqual(blocked.files.get('public'+path),first.files.get('public'+path))
})

test('cache eviction removes old bundles without touching unrelated files',async t=>{
  const dir=await tempCache(t)
  const cache=assetCache(dir,8)
  await writeFile(join(dir,'notes.json'),'keep')
  await cache.save('oak.1k.json','first')
  await utimes(join(dir,'oak.1k.json'),1,1)
  await cache.save('oak.2k.json','next')
  assert.deepEqual((await readdir(dir)).sort(),['notes.json','oak.2k.json'])
})

test('review distinguishes applied, fetched and unused local assets without penalizing spare files',async()=>{
  const {io,provider,files,maps,file,responses,info}=fixture()
  textureFixture(file,maps)
  for (const id of ['herringbone_parquet','american_walnut_veneer']) {
    responses.set(api+'/info/'+id,info)
    responses.set(api+'/files/'+id,maps)
  }
  for (const id of ['croissant','mid_century_lounge_chair']) modelFixture(file,responses,id)
  const project=await starterFiles('assets','interior')
  const paths=[]
  for(const id of ['herringbone_parquet','croissant','american_walnut_veneer','mid_century_lounge_chair']) {
    const {path}=await provider.importAsset(io,{id},signal)
    project.set('public'+path,files.get('public'+path))
    paths.push(path)
  }
  const [floor,pastry,unused,hidden]=paths
  const plan=JSON.parse(project.get('scene-plan.json'))
  plan.objects.push({id:'food',mount:{on:'table_top',at:[.03,-.18]}})
  plan.objects.push({id:'mug',mount:{on:'table_top',at:[.02,.18]}})
  project.set('scene-plan.json',JSON.stringify(plan))
  project.set('scene.js',`import {loadMaterial,loadModel} from './external-assets.js'
    import {stonewareCup} from './details.js'
    `+project.get('scene.js').replace('export function buildScene','export async function buildScene')
      .replace('oakFinish(width,depth)',`await loadMaterial('${floor}',{surfaceMeters:[width,depth],roughnessRange:[.36,.94]})
      const image=floorFinish.roughnessMap.image
      const green=image.getContext('2d').getImageData(0,0,image.width,image.height).data
      for(let i=1;i<green.length;i+=4)if(green[i]<91 || green[i]>240)throw Error('Invalid satin range')
      const chair=await loadModel('${hidden}',{name:'hidden',heightMeters:1.08})
      chair.visible=false
      const food=await loadModel('${pastry}',{name:'food',heightMeters:.061,baseContact:true})
      scene.add(chair,food.clone(),stonewareCup('mug',{drink:'#482516'}))`))
  const report=await inspect({...projectSnapshot(new Map([...project].map(([p,data])=>[p,Buffer.from(data)]))),preview:false})
  assert.deepEqual(report.errors,[])
  const usage=report.checked.assets
  assert.ok(report.summary.some(line=>line.includes(unused)))
  assert.equal(report.checked.placements.measurements.find(m=>m.object==='food').gapMeters,0)
  assert.deepEqual(usage.attached,[pastry,floor])
  assert.deepEqual(usage.fetchedOnly,[hidden])
  assert.deepEqual(usage.notRequested,[unused])
  assert.equal(report.checked.placements.measurements.find(m=>m.object==='mug').gapMeters,0)
  assert.deepEqual(report.issues,[])
})

test('HDR window panoramas search, verify, render offline and leave room lighting untouched',async()=>{
  const {io,files,responses,provider,file}=fixture()
  const info={name:'Green Meadow',type:0}
  const hdr=Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 8 +X 16\n'),Buffer.alloc(8*16*4,128)])
  const entry=file('field.hdr',hdr)
  responses.set(api+'/assets?t=hdris',{field:info})
  responses.set(api+'/info/field',info)
  responses.set(api+'/files/field',{hdri:{'1k':{exr:entry},'2k':{hdr:entry}}})
  const [hit]=await provider.search({query:'meadow',kind:'hdri'},signal)
  assert.equal(hit.kind,'hdri')
  assert.deepEqual(hit.variants,[{resolution:'2k',bytes:hdr.length}])
  await assert.rejects(provider.importAsset(io,{id:'field'},signal),/No supported/)
  const request={id:'field',resolution:'2k'}
  const {path}=await provider.importAsset(io,request,signal)
  responses.clear()
  assert.ok((await provider.importAsset(io,request,signal)).reused)
  const project=await starterFiles('assets','interior')
  project.set('public'+path,files.get('public'+path))
  project.set('scene.js',"import {loadWindowView} from './external-assets.js'\n"+project.get('scene.js')
    .replace('export function buildScene','export async function buildScene')
    .replace('return {createComposer:contactShadows}',`
      const before=scene.environment
      const view=await loadWindowView(scene,'${path}',{rotation:1.1,intensity:.65})
      if (scene.environment!==before || scene.background!==view || scene.backgroundRotation.y!==1.1 ||
          !Number.isFinite(scene.backgroundIntensity) || scene.backgroundIntensity<=0 ||
          view.mapping!==T.EquirectangularReflectionMapping) throw Error('Incorrect window view')
      return {createComposer:contactShadows}`))
  const report=await inspect({...projectSnapshot(new Map([...project].map(([p,data])=>[p,Buffer.from(data)]))),preview:false})
  assert.deepEqual(report.errors,[])
  assert.deepEqual(report.checked.assets.attached,[path])
})


function createZip(entries) {
  const localParts = []
  const cdParts = []
  let offset = 0
  for (const [name, data, method = 8] of entries) {
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data)
    const nameBuf = Buffer.from(name, 'utf8')
    const compressed = method === 8 ? deflateRawSync(raw) : raw
    const crc = crc32(raw) >>> 0

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    localParts.push(local, nameBuf, compressed)

    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(method, 10)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(compressed.length, 20)
    cd.writeUInt32LE(raw.length, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    cd.writeUInt32LE(offset, 42)
    cdParts.push(cd, nameBuf)

    offset += local.length + nameBuf.length + compressed.length
  }
  const cdBuf = Buffer.concat(cdParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...localParts, cdBuf, eocd])
}

function buildGlb(gltf, binBuffer) {
  const jsonText = JSON.stringify(gltf)
  const jsonPad = (4 - (Buffer.byteLength(jsonText) % 4)) % 4
  const jsonChunk = Buffer.concat([Buffer.from(jsonText), Buffer.alloc(jsonPad, 0x20)])
  const chunks = [Buffer.alloc(8), jsonChunk]
  chunks[0].writeUInt32LE(jsonChunk.length, 0)
  chunks[0].writeUInt32LE(0x4e4f534a, 4)
  if (binBuffer?.length) {
    const binPad = (4 - (binBuffer.length % 4)) % 4
    const binChunk = Buffer.concat([binBuffer, Buffer.alloc(binPad, 0)])
    const binHdr = Buffer.alloc(8)
    binHdr.writeUInt32LE(binChunk.length, 0)
    binHdr.writeUInt32LE(0x004e4942, 4)
    chunks.push(binHdr, binChunk)
  }
  const body = Buffer.concat(chunks)
  const hdr = Buffer.alloc(12)
  hdr.writeUInt32LE(0x46546c67, 0)
  hdr.writeUInt32LE(2, 4)
  hdr.writeUInt32LE(12 + body.length, 8)
  return Buffer.concat([hdr, body])
}

test('search supports stem normalization, synonyms, style hints, softMatch fallback and collage thumbnails', async () => {
  const { provider, responses, file } = fixture()
  const sofaInfo = { type: 2, name: 'Modern Sofa', tags: ['seating', 'living'], description: 'Upholstered modern sofa' }
  const vintageChairInfo = { type: 2, name: 'Mid Century Walnut Armchair', tags: ['chair', 'mid-century', 'walnut'], description: 'Retro lounge seating' }
  const woodChairInfo = { type: 2, name: 'Plain Wood Chair', tags: ['chair', 'wood'], description: 'Simple dining seat' }
  const parquetInfo = { type: 1, name: 'Herringbone Parquet', tags: ['wood', 'floor'], description: 'Parquet flooring' }
  const shelfInfo = { type: 2, name: 'Wall Shelf', tags: ['storage', 'wood'], description: 'Oak shelf' }

  responses.set(api + '/assets?t=models', {
    modern_sofa: sofaInfo,
    walnut_armchair: vintageChairInfo,
    plain_chair: woodChairInfo,
    wall_shelf: shelfInfo
  })
  responses.set(api + '/assets?t=textures', {
    oak: { type: 1, name: 'Oak', tags: ['wood', 'floor'], dimensions: [2000, 1500] },
    linen: { type: 1, name: 'Linen Cloth', tags: ['fabric'], dimensions: [1000, 1000] },
    herringbone_parquet: parquetInfo
  })
  for (const id of ['modern_sofa', 'walnut_armchair', 'plain_chair', 'wall_shelf']) {
    modelFixture(file, responses, id)
    responses.set(api + '/info/' + id, { type: 2, name: id })
  }
  const texMaps = Object.fromEntries(['Diffuse', 'nor_gl', 'Rough'].map(k => [k, { '1k': { jpg: file('m_' + k, jpg) } }]))
  responses.set(api + '/files/herringbone_parquet', texMaps)
  responses.set(api + '/files/linen', texMaps)

  // Stemming: 'chairs' -> 'chair', 'wooden' -> 'wood', 'shelves' -> 'shelf'
  const chairHits = await provider.search({ query: 'wooden chairs', kind: 'model' }, signal)
  assert.ok(chairHits.some(h => h.id === 'plain_chair'))
  assert.ok(chairHits.every(h => h.matchType === 'exact'))

  const shelfHits = await provider.search({ query: 'shelves', kind: 'model' }, signal)
  assert.deepEqual(shelfHits.map(h => h.id), ['wall_shelf'])

  // Synonyms: 'couch' -> 'sofa', 'bookshelf' -> 'shelf', 'parquet' <-> 'wood_floor', 'cloth' -> 'linen'
  const couchHits = await provider.search({ query: 'couch', kind: 'model' }, signal)
  assert.deepEqual(couchHits.map(h => h.id), ['modern_sofa'])

  const bookshelfHits = await provider.search({ query: 'bookshelf', kind: 'model' }, signal)
  assert.deepEqual(bookshelfHits.map(h => h.id), ['wall_shelf'])

  const parquetHits = await provider.search({ query: 'wood_floor', kind: 'material' }, signal)
  assert.ok(parquetHits.some(h => h.id === 'herringbone_parquet'))

  const clothHits = await provider.search({ query: 'cloth', kind: 'material' }, signal)
  assert.ok(clothHits.some(h => h.id === 'linen'))

  // Style hint boosts matching asset to top without excluding other strict matches
  const styledChairs = await provider.search({ query: 'chair', kind: 'model', styleHint: 'mid-century' }, signal)
  assert.equal(styledChairs[0].id, 'walnut_armchair')
  assert.ok(styledChairs.some(h => h.id === 'plain_chair'))

  // Strict vs softMatch fallback
  const strictMiss = await provider.search({ query: 'Oak linen oak unknown', kind: 'material' }, signal)
  assert.deepEqual(strictMiss, [])
  const softHits = await provider.search({ query: 'Oak linen oak unknown', kind: 'material', softMatch: true }, signal)
  assert.ok(softHits.length >= 2)
  assert.ok(softHits.every(h => h.matchType === 'soft'))

  // Collage rendering with Playwright Chromium
  const pngThumb = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=', 'base64')
  responses.set('https://cdn.polyhaven.com/asset_img/thumbs/modern_sofa.png', pngThumb)
  responses.set('https://cdn.polyhaven.com/asset_img/thumbs/plain_chair.png', pngThumb)
  const collagePng = await provider.collage(chairHits.slice(0, 2), signal, { executablePath: process.env.CHROME_PATH })
  assert.ok(Buffer.isBuffer(collagePng) && collagePng.length > 200)
  assert.deepEqual([...collagePng.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  const directCollage = await renderThumbnailCollage([
    { id: 'item_a', kind: 'material', variants: [{ resolution: '1k', bytes: 1024 }], buffer: pngThumb },
    { id: 'item_b', kind: 'model', variants: [{ resolution: '2k', bytes: 2048 }] }
  ], { executablePath: process.env.CHROME_PATH })
  assert.deepEqual([...directCollage.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
})

test('finishes index exposes calibrated styleKits, preserved defaultAssets, ambientcg ZIP/CRC32 and cc0-local', async t => {
  const index = JSON.parse(await readFile(new URL('../assets/finishes/index.json', import.meta.url), 'utf8'))
  assert.equal(index.version, 2)
  assert.equal(index.defaultAssets.filter(o => o.provider === 'polyhaven' && o.resolution === '1k').length, 4)
  assert.ok(index.defaultAssets.some(o => o.kind === 'hdri' && o.resolution === '2k'))
  for (const kitName of ['warmModern', 'nordicMinimal', 'japandiNatural', 'midCenturyLounge', 'industrialStudio']) {
    const kit = index.styleKits[kitName]
    assert.ok(kit?.palette?.dominant && Array.isArray(kit.assets) && kit.assets.length >= 4, kitName)
  }

  const dir = await tempCache(t)
  const { io, files, responses, provider } = fixture(dir)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=', 'base64')
  const zip = createZip([
    ['Plaster001_1K-JPG_Color.jpg', jpg],
    ['Plaster001_1K-JPG_NormalGL.jpg', jpg],
    ['Plaster001_1K-JPG_Roughness.jpg', jpg],
    ['Plaster001_1K-JPG_Metalness.jpg', jpg],
    ['Plaster001_1K-JPG_AmbientOcclusion.jpg', jpg],
    ['Plaster001_1K-JPG_Opacity.jpg', jpg]
  ])
  const zipUrl = 'https://cdn3.ambientcg.com/get?file=Plaster001_1K-JPG.zip'
  responses.set('https://ambientcg.com/api/v2/full_json?id=Plaster001&include=downloadData', {
    foundAssets: [{
      displayName: 'Plaster 001',
      downloadFolders: {
        default: {
          downloadFiletypeCategories: {
            zip: { downloads: [{ attribute: '1K-JPG', downloadLink: zipUrl, size: zip.length }] }
          }
        }
      }
    }]
  })
  responses.set(zipUrl, zip)

  const acg = await provider.importAsset(io, { id: 'Plaster001', provider: 'ambientcg' }, signal)
  assert.equal(acg.reused, false)
  assert.equal(acg.measuredSizeMeters, null)
  assert.equal(acg.asset.source, 'https://ambientcg.com/a/Plaster001')
  assert.equal(acg.asset.license, 'CC0-1.0')
  assert.deepEqual(acg.asset.physicalSizeMeters, [2.2, 2.2])
  const acgBundle = JSON.parse(files.get('public' + acg.path))
  for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap']) {
    assert.ok(acgBundle.maps[key]?.startsWith('data:image/jpeg;base64,'), key)
  }

  // CRC32 corruption detection
  const badZip = Buffer.from(zip)
  const cdSig = badZip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
  assert.ok(cdSig >= 0)
  badZip[cdSig + 16] ^= 0xff // flip a byte inside central directory CRC32
  const { io: ioBad, responses: respBad, provider: provBad } = fixture()
  respBad.set('https://ambientcg.com/api/v2/full_json?id=Plaster001&include=downloadData', responses.get('https://ambientcg.com/api/v2/full_json?id=Plaster001&include=downloadData'))
  respBad.set(zipUrl, badZip)
  await assert.rejects(provBad.importAsset(ioBad, { id: 'Plaster001', provider: 'ambientcg' }, signal), /CRC32/)

  // cc0-local works with zero network fetches and renders in Playwright
  const { io: ioLocal, calls: localCalls, files: localFiles, provider: provLocal } = fixture()
  const localHits = await provLocal.search({ query: 'brass', provider: 'cc0-local' }, signal)
  assert.ok(localHits.some(h => h.id === 'local_brushed_brass'))
  const localRes = await provLocal.importAsset(ioLocal, { id: 'local_brushed_brass' }, signal)
  assert.equal(localRes.asset.provider, 'cc0-local')
  assert.equal(localRes.asset.license, 'CC0-1.0')
  assert.deepEqual(localCalls, [])

  const project = await starterFiles('assets', 'interior')
  project.set('public' + localRes.path, localFiles.get('public' + localRes.path))
  project.set('scene.js', "import {loadMaterial} from './external-assets.js'\n" + project.get('scene.js')
    .replace('export function buildScene', 'export async function buildScene')
    .replace('oakFinish(width,depth)', `await loadMaterial('${localRes.path}',{surfaceMeters:[2,2]})
    if (floorFinish.metalness !== 1 || !floorFinish.metalnessMap || !floorFinish.map) throw new Error('Expected cc0-local metal material')`))
  const report = await inspect({ ...projectSnapshot(new Map([...project].map(([p, d]) => [p, Buffer.from(d)]))), preview: false, config: { executablePath: process.env.CHROME_PATH } })
  assert.deepEqual(report.errors, [])
  assert.equal(report.status, 'passed')
  assert.deepEqual(report.checked.assets.attached, [localRes.path])
  void png
})

test('expanded PBR channels (arm, Metal, AO, Mask, col_01) and applyWorldUV render accurately in Playwright', async () => {
  const { io, files, responses, provider, file } = fixture()
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=', 'base64')
  const armMaps = {
    col_01: { '1k': { png: file('col_01.png', png) } },
    Nor_GL: { '1k': { png: file('Nor_GL.png', png) } },
    arm: { '1k': { png: file('arm.png', png) } },
    Mask: { '1k': { png: file('Mask.png', png) } }
  }
  responses.set(api + '/info/arm_panel', { type: 1, name: 'ARM Panel', dimensions: [1000, 1000] })
  responses.set(api + '/files/arm_panel', armMaps)

  const metalMaps = {
    albedo: { '1k': { png: file('albedo.png', png) } },
    Rough: { '1k': { png: file('rough.png', png) } },
    Metallic: { '1k': { png: file('metallic.png', png) } },
    AO: { '1k': { png: file('ao.png', png) } }
  }
  responses.set(api + '/info/metal_sheet', { type: 1, name: 'Metal Sheet', dimensions: [2000, 2000] })
  responses.set(api + '/files/metal_sheet', metalMaps)

  const armRes = await provider.importAsset(io, { id: 'arm_panel' }, signal)
  const metalRes = await provider.importAsset(io, { id: 'metal_sheet' }, signal)
  assert.equal(armRes.measuredSizeMeters, null)
  const armBundle = JSON.parse(files.get('public' + armRes.path))
  assert.ok(armBundle.maps.map && armBundle.maps.normalMap && armBundle.maps.armMap && armBundle.maps.alphaMap)
  assert.equal(armBundle.maps.roughnessMap, undefined)
  const metalBundle = JSON.parse(files.get('public' + metalRes.path))
  assert.ok(metalBundle.maps.map && metalBundle.maps.roughnessMap && metalBundle.maps.metalnessMap && metalBundle.maps.aoMap)

  const project = await starterFiles('assets', 'interior')
  project.set('public' + armRes.path, files.get('public' + armRes.path))
  project.set('public' + metalRes.path, files.get('public' + metalRes.path))
  project.set('scene.js', "import {loadMaterial, applyWorldUV} from './external-assets.js'\n" + project.get('scene.js')
    .replace('export function buildScene', 'export async function buildScene')
    .replace('oakFinish(width,depth)', `await loadMaterial('${armRes.path}',{surfaceMeters:[2,2],roughnessRange:[0.3,0.8]})
    if (!floorFinish.armMap && (!floorFinish.aoMap || !floorFinish.metalnessMap || !floorFinish.roughnessMap || !floorFinish.alphaMap))
      throw new Error('Missing ARM expanded channels')
    if (floorFinish.metalness !== 1 || floorFinish.aoMapIntensity !== 1 || !floorFinish.transparent)
      throw new Error('Incorrect ARM material flags')
    if (floorFinish.roughnessMap === floorFinish.aoMap)
      throw new Error('roughnessRange should clone roughnessMap separately from aoMap')
    const metalMat = await loadMaterial('${metalRes.path}',{surfaceMeters:[2,2]})
    if (metalMat.metalness !== 1 || !metalMat.metalnessMap || !metalMat.aoMap)
      throw new Error('Expected Metal and AO channels with metalness=1')
    const uvBoxA = new T.Mesh(new T.BoxGeometry(2, 1, 1), metalMat)
    uvBoxA.position.set(1, 0.5, 0)
    const uvBoxB = new T.Mesh(uvBoxA.geometry, metalMat)
    uvBoxB.position.set(-1, 0.5, 0)
    const uvGroup = new T.Group()
    uvGroup.add(uvBoxA, uvBoxB)
    applyWorldUV(uvGroup, { scaleMeters: 2, grainAxis: 'v' })
    if (uvBoxA.geometry === uvBoxB.geometry) throw new Error('Expected applyWorldUV to clone shared geometry')
    const uvAttr = uvBoxA.geometry.attributes.uv
    let maxU = -Infinity
    for (let i = 0; i < uvAttr.count; i++) maxU = Math.max(maxU, uvAttr.getX(i))
    if (maxU === 0) throw new Error('Expected non-zero world UVs')`))
  const report = await inspect({ ...projectSnapshot(new Map([...project].map(([p, d]) => [p, Buffer.from(d)]))), preview: false, config: { executablePath: process.env.CHROME_PATH } })
  assert.deepEqual(report.errors, [])
  assert.equal(report.status, 'passed')
})

test('importAsset computes measuredSizeMeters across transforms, supports GLB/Draco/Meshopt and rejects KHR_texture_basisu', async t => {
  const dir = await tempCache(t)
  const { io, files, responses, provider, file } = fixture(dir)
  // Transformed hierarchy glTF: 1x2x1 box scaled [2, 0.5, 3] => [2, 1, 3]
  const rawPos = Float32Array.from([
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 2, 0.5, -0.5, 2, 0.5
  ])
  const binBytes = Buffer.from(rawPos.buffer)
  const scaledGltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ scale: [2, 0.5, 3], mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ uri: 'scaled.bin', byteLength: binBytes.length }],
    bufferViews: [{ buffer: 0, byteLength: binBytes.length }],
    accessors: [{ bufferView: 0, componentType: 5126, type: 'VEC3', count: 4 }]
  }
  const scaledMain = file('scaled.gltf', Buffer.from(JSON.stringify(scaledGltf)))
  scaledMain.include = { 'scaled.bin': file('scaled.bin', binBytes) }
  responses.set(api + '/info/scaled_box', { type: 2, name: 'Scaled Box' })
  responses.set(api + '/files/scaled_box', { gltf: { '1k': { gltf: scaledMain } } })

  const first = await provider.importAsset(io, { id: 'scaled_box' }, signal)
  assert.deepEqual(first.measuredSizeMeters, [2, 1, 3])
  assert.deepEqual(first.asset.measuredSizeMeters, [2, 1, 3])
  const cached = await provider.importAsset(io, { id: 'scaled_box' }, signal)
  assert.equal(cached.reused, true)
  assert.deepEqual(cached.measuredSizeMeters, [2, 1, 3])

  // Fresh project hitting host cache also returns measuredSizeMeters
  const second = fixture(dir)
  second.responses.clear()
  const hostCached = await second.provider.importAsset(second.io, { id: 'scaled_box' }, signal)
  assert.equal(hostCached.reused, false)
  assert.deepEqual(hostCached.measuredSizeMeters, [2, 1, 3])

  // Binary .glb fallback when only glb exists
  const glbPos = Buffer.from(Float32Array.from([-0.25, 0, -0.5, 0.25, 0, -0.5, 0, 0.8, 0.5]).buffer)
  const glbJson = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: glbPos.length }],
    bufferViews: [{ buffer: 0, byteLength: glbPos.length }],
    accessors: [{ bufferView: 0, componentType: 5126, type: 'VEC3', count: 3, min: [-0.25, 0, -0.5], max: [0.25, 0.8, 0.5] }]
  }
  const glbBytes = buildGlb(glbJson, glbPos)
  responses.set(api + '/info/tri_glb', { type: 2, name: 'Tri GLB' })
  responses.set(api + '/files/tri_glb', { glb: { '1k': { glb: file('tri.glb', glbBytes) } } })
  const glbRes = await provider.importAsset(io, { id: 'tri_glb' }, signal)
  assert.deepEqual(glbRes.measuredSizeMeters, [0.5, 0.8, 1])
  const glbBundle = JSON.parse(files.get('public' + glbRes.path))
  assert.ok(glbBundle.glb?.startsWith('data:model/gltf-binary;base64,'))

  // KHR_texture_basisu remains rejected
  const basisuGltf = { ...scaledGltf, extensionsRequired: ['KHR_texture_basisu'] }
  const basisuMain = file('basisu.gltf', Buffer.from(JSON.stringify(basisuGltf)))
  basisuMain.include = { 'scaled.bin': file('scaled.bin', binBytes) }
  responses.set(api + '/info/basisu_model', { type: 2, name: 'Basisu' })
  responses.set(api + '/files/basisu_model', { gltf: { '1k': { gltf: basisuMain } } })
  await assert.rejects(provider.importAsset(io, { id: 'basisu_model' }, signal), /decoder/)
})

test('Playwright loads binary .glb, local /models/*.glb, fitMeters, frontAxis, material tuning, Draco and Meshopt models', async () => {
  const { io, files, responses, provider, file } = fixture()

  // 1. Asymmetric +X-facing wedge in binary .glb: front vertex is at +X (0.8), flat side at -X (-0.2), base y=0..1
  const wedgeVerts = Float32Array.from([
    // base corners (y=0) + apex (y=1) forming asymmetric +X front
    -0.2, 0, -0.4,   0.8, 0.1, -0.4,   0.8, 0.1, 0.4,
    -0.2, 0, -0.4,   0.8, 0.1, 0.4,   -0.2, 0, 0.4,
    -0.2, 0, -0.4,   -0.2, 1.0, 0,     0.8, 0.1, 0
  ])
  const wedgeBin = Buffer.from(wedgeVerts.buffer)
  const wedgeGlb = buildGlb({
    asset: { version: '2.0' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.1, roughnessFactor: 0.8 } }],
    buffers: [{ byteLength: wedgeBin.length }],
    bufferViews: [{ buffer: 0, byteLength: wedgeBin.length }],
    accessors: [{ bufferView: 0, componentType: 5126, type: 'VEC3', count: 9, min: [-0.2, 0, -0.4], max: [0.8, 1.0, 0.4] }]
  }, wedgeBin)
  responses.set(api + '/info/wedge_glb', { type: 2, name: 'Wedge GLB' })
  responses.set(api + '/files/wedge_glb', { glb: { '1k': { glb: file('wedge.glb', wedgeGlb) } } })
  const wedgeBundle = await provider.importAsset(io, { id: 'wedge_glb' }, signal)
  assert.deepEqual(wedgeBundle.measuredSizeMeters, [1, 1, 0.8])

  // 2. Genuine KHR_draco_mesh_compression glTF (1 triangle, sequential uncompressed Draco 2.2 bitstream)
  const dracoPayload = Buffer.from([
    0x44, 0x52, 0x41, 0x43, 0x4f, 2, 2, 1, 0, 0, 0,
    1, 3, 1, 0, 1, 2,
    1, 1, 0, 9, 3, 0, 0, 0,
    ...Buffer.from(Float32Array.from([-0.5, 0, 0, 0.5, 0, 0, 0, 1.0, 0]).buffer)
  ])
  const dracoGltf = {
    asset: { version: '2.0' },
    extensionsUsed: ['KHR_draco_mesh_compression'],
    extensionsRequired: ['KHR_draco_mesh_compression'],
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{
      primitives: [{
        attributes: { POSITION: 0 },
        extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: 0 } } }
      }]
    }],
    buffers: [{ uri: 'mesh.drc.bin', byteLength: dracoPayload.length }],
    bufferViews: [{ buffer: 0, byteLength: dracoPayload.length }],
    accessors: [{ componentType: 5126, type: 'VEC3', count: 3, min: [-0.5, 0, 0], max: [0.5, 1, 0] }]
  }
  const dracoMain = file('draco.gltf', Buffer.from(JSON.stringify(dracoGltf)))
  dracoMain.include = { 'mesh.drc.bin': file('mesh.drc.bin', dracoPayload) }
  responses.set(api + '/info/draco_tri', { type: 2, name: 'Draco Tri' })
  responses.set(api + '/files/draco_tri', { gltf: { '1k': { gltf: dracoMain } } })
  const dracoRes = await provider.importAsset(io, { id: 'draco_tri' }, signal)
  assert.deepEqual(dracoRes.measuredSizeMeters, [1, 1, 0])

  // 3. Genuine EXT_meshopt_compression glTF (compressed TRIANGLES index bufferView + uncompressed POSITION)
  const meshoptPos = Buffer.from(Float32Array.from([-0.3, 0, -0.3, 0.3, 0, -0.3, 0, 0.6, 0.3]).buffer)
  const meshoptIdx = Buffer.from([0xe1, 0xfe, ...new Array(17).fill(0)]) // decodes to [0, 1, 2]
  const meshoptBin = Buffer.concat([meshoptPos, meshoptIdx])
  const meshoptGltf = {
    asset: { version: '2.0' },
    extensionsUsed: ['EXT_meshopt_compression'],
    extensionsRequired: ['EXT_meshopt_compression'],
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [
      { uri: 'meshopt.bin', byteLength: meshoptBin.length },
      { byteLength: 6, extensions: { EXT_meshopt_compression: { fallback: true } } }
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: meshoptPos.length },
      {
        buffer: 1, byteLength: 6,
        extensions: {
          EXT_meshopt_compression: {
            buffer: 0, byteOffset: meshoptPos.length, byteLength: meshoptIdx.length,
            byteStride: 2, count: 3, mode: 'TRIANGLES'
          }
        }
      }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, type: 'VEC3', count: 3, min: [-0.3, 0, -0.3], max: [0.3, 0.6, 0.3] },
      { bufferView: 1, componentType: 5123, type: 'SCALAR', count: 3, min: [0], max: [2] }
    ]
  }
  const meshoptMain = file('meshopt.gltf', Buffer.from(JSON.stringify(meshoptGltf)))
  meshoptMain.include = { 'meshopt.bin': file('meshopt.bin', meshoptBin) }
  responses.set(api + '/info/meshopt_tri', { type: 2, name: 'Meshopt Tri' })
  responses.set(api + '/files/meshopt_tri', { gltf: { '1k': { gltf: meshoptMain } } })
  const meshoptRes = await provider.importAsset(io, { id: 'meshopt_tri' }, signal)
  assert.deepEqual(meshoptRes.measuredSizeMeters, [0.6, 0.6, 0.6])

  // Build Playwright project testing all 4 models + fitMeters + frontAxis + material tuning
  const project = await starterFiles('assets', 'interior')
  project.set('public' + wedgeBundle.path, files.get('public' + wedgeBundle.path))
  project.set('public' + dracoRes.path, files.get('public' + dracoRes.path))
  project.set('public' + meshoptRes.path, files.get('public' + meshoptRes.path))
  project.set('public/models/local_wedge.glb', wedgeGlb)

  const plan = JSON.parse(project.get('scene-plan.json'))
  plan.objects.push(
    { id: 'wedge', mount: { on: 'floor', at: [-1.2, -1.2] } },
    { id: 'local_glb', mount: { on: 'floor', at: [1.2, -1.2] } },
    { id: 'draco_mesh', mount: { on: 'floor', at: [-1.2, 1.2] } },
    { id: 'meshopt_mesh', mount: { on: 'floor', at: [1.2, 1.2] } }
  )
  project.set('scene-plan.json', JSON.stringify(plan))
  project.set('scene.js', "import {loadModel} from './external-assets.js'\n" + project.get('scene.js')
    .replace('export function buildScene', 'export async function buildScene')
    .replace('scene.add(table.body,lamp)', `
      const wedge = await loadModel('${wedgeBundle.path}', {
        name: 'wedge',
        frontAxis: '+x',
        fitMeters: [0.4, null, 0.5],
        fitMode: 'contain',
        floorContacts: true,
        material: { roughness: 0.25, metalness: 0.85, color: '#b87333', doubleSided: true }
      })
      const wBox = new T.Box3().setFromObject(wedge)
      const wSize = wBox.getSize(new T.Vector3())
      // After frontAxis:+x rotation, original X (1.0) maps to Z (depth), original Z (0.8) maps to X (width); contain scale = min(0.4/0.8, 0.5/1.0) = 0.5
      if (Math.abs(wSize.x - 0.4) > 0.01 || Math.abs(wSize.z - 0.5) > 0.01) throw new Error('Unexpected fitMeters/frontAxis size: ' + wSize.toArray())
      wedge.traverse(n => {
        if (n.isMesh && (Math.abs(n.material.roughness - 0.25) > 0.01 || Math.abs(n.material.metalness - 0.85) > 0.01 || n.material.side !== T.DoubleSide)) {
          throw new Error('Material tuning not applied')
        }
      })
      const localGlb = await loadModel('/models/local_wedge.glb', {
        name: 'local_glb', fitMeters: [0.6, 0.4, 0.3], fitMode: 'stretch', baseContact: true
      })
      const lSize = new T.Box3().setFromObject(localGlb).getSize(new T.Vector3())
      if (Math.abs(lSize.x - 0.6) > 0.01 || Math.abs(lSize.y - 0.4) > 0.01 || Math.abs(lSize.z - 0.3) > 0.01) {
        throw new Error('Unexpected stretch fitMeters size: ' + lSize.toArray())
      }
      const dracoMesh = await loadModel('${dracoRes.path}', { name: 'draco_mesh', heightMeters: 0.9, baseContact: true })
      const dSize = new T.Box3().setFromObject(dracoMesh).getSize(new T.Vector3())
      if (Math.abs(dSize.y - 0.9) > 0.01) throw new Error('Draco mesh height mismatch: ' + dSize.y)
      const meshoptMesh = await loadModel('${meshoptRes.path}', { name: 'meshopt_mesh', heightMeters: 0.6, baseContact: true })
      const mSize = new T.Box3().setFromObject(meshoptMesh).getSize(new T.Vector3())
      if (Math.abs(mSize.y - 0.6) > 0.01) throw new Error('Meshopt mesh height mismatch: ' + mSize.y)
      scene.add(table.body, lamp, wedge, localGlb, dracoMesh, meshoptMesh)
    `))

  const report = await inspect({ ...projectSnapshot(new Map([...project].map(([p, d]) => [p, Buffer.from(d)]))), preview: false, config: { executablePath: process.env.CHROME_PATH } })
  assert.deepEqual(report.errors, [])
  // Because frontAxis:'+x' rotated the elevated +0.1 corner to +Z front, front_left & front_right contacts have ~0.05 gap (scaled by 0.5) while back contacts are 0
  const wedgeContacts = report.checked.placements.measurements.filter(r => r.object === 'wedge')
  assert.equal(wedgeContacts.find(c => c.contact === 'back_left').gapMeters, 0)
  assert.equal(wedgeContacts.find(c => c.contact === 'back_right').gapMeters, 0)
  assert.ok(Math.abs(wedgeContacts.find(c => c.contact === 'front_left').gapMeters - 0.05) < 0.002)
  assert.ok(Math.abs(wedgeContacts.find(c => c.contact === 'front_right').gapMeters - 0.05) < 0.002)
  assert.equal(report.checked.placements.measurements.find(r => r.object === 'local_glb').gapMeters, 0)
  assert.equal(report.checked.placements.measurements.find(r => r.object === 'draco_mesh').gapMeters, 0)
  assert.equal(report.checked.placements.measurements.find(r => r.object === 'meshopt_mesh').gapMeters, 0)
  assert.deepEqual(report.checked.assets.attached, [dracoRes.path, meshoptRes.path, wedgeBundle.path])
})
