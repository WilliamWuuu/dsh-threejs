import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {polyHaven} from '../src/polyhaven.js'
import {starterFiles, projectSnapshot, projectSizeLimit} from '../src/project.js'
import {inspect} from '../src/browser.js'

const signal = new AbortController().signal
const api = 'https://api.polyhaven.com'
const args = {id:'oak'}
const jpg = Buffer.from([0xff,0xd8,0xff,0xd9])
function fixture() {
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
  })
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

test('imported material renders locally with physical UV repeats and linear normal/roughness maps',async()=>{
  const {io,files,provider,maps,file}=fixture()
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=','base64')
  for (const role of Object.keys(maps)) maps[role]['1k']={png:file(role+'.png',png)}
  const {path}=await provider.importAsset(io,args,signal)
  const project=await starterFiles('assets','interior')
  project.set('public'+path,files.get('public'+path))
  project.set('scene.js',"import {loadMaterial} from './external-assets.js'\n"+project.get('scene.js')
    .replace('export function buildScene','export async function buildScene')
    .replace("plaster({color:'#ada395', relief:0.002})", `await loadMaterial('${path}',{surfaceMeters:[6,3]})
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

test('a self-contained imported model measures an elevated corner on the rendered mesh',async()=>{
  const {file,provider,io,responses,files}=fixture()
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
  responses.set(api+'/files/chair',{gltf:{'1k':{gltf:main}}})
  responses.set(api+'/info/chair',{type:2,name:'Chair'})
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
