import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,readdir,rm,utimes,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {assetCache} from '../src/asset-cache.js'
import {polyHaven} from '../src/polyhaven.js'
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
