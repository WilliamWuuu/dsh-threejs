import pluginManifest from '../package.json' with { type: 'json' }
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { buildDocument } from '../src/document.js'
import { inspect } from '../src/browser.js'
import { briefChanges } from '../src/brief.js'
import { apply } from '../src/plugin.js'
import { initScene, readScene, sceneDirectory } from '../src/workspace.js'
import { validateJsonSchemaValue } from '@deepseek-ai/dsh-tools'
import { validatePlan } from '../src/plan.js'
import { shotFilename } from '../src/preview.js'
import { createTerrain, scatterRocks } from '../templates/shared/landscape.js'
import { Raycaster, Vector3 } from 'three'

const read = file => readFile(new URL('../examples/bedroom/'+file,import.meta.url),'utf8')
const bedroomPlan = JSON.parse(await read('scene-plan.json'))
// Synthetic and legacy scenes below use only the common plan fields.
const {bedroom,ground,sceneType,...plan} = bedroomPlan
plan.route = plan.route.slice(1)
const source = await read('scene.js')
async function render(plan,source,preview=false) {
  const doc = await buildDocument(plan,source)
  return inspect({...doc,plan,preview,config:{executablePath:process.env.CHROME_PATH}})
}
function registerScenePlugin(attachments,services={}) {
  const tools = new Map()
  const sections = new Map()
  apply({
    attachments,
    ...services,
    effect(){},
    tools:{register(tool){ tools.set(tool.name,tool) },get(name,_scope,toolSet){ return (toolSet ?? tools).get(name) }},
    systemPrompt:{section(section){ sections.set(section.name,section) }}
  },{})
  return {tools,sections}
}

test('the initial model prompt supplies the scene workflow when the tools are available',()=>{
  const {tools,sections} = registerScenePlugin()
  const {text} = sections.get('three-js-scenes:authoring')
  const prompt = text({toolSet:tools})
  for (const step of ['natural-language brief','scene_init','scene_asset_import','scene_check','scene_preview','final beauty views']) {
    assert.ok(prompt.includes(step),step)
  }
  assert.equal(text({toolSet:new Map()}),'')
  assert.ok(text({toolStep:{declares:def=>tools.get(def.name)===def}}).includes('scene_init'))
  assert.equal(text({toolStep:{declares:()=>false}}),'')
})

test('the registered catalog filters fixed assets and supplies an editable scene contract',async()=>{
  const {tools} = registerScenePlugin()
  assert.ok(tools.has('scene_asset_search') && tools.has('scene_asset_import'))
  const exec = {signal:new AbortController().signal}
  const run = mode=>tools.get('scene_catalog').execute({mode, query:'cup'},exec)
  const analysis=(await tools.get('scene_catalog').execute({mode:'procedural',request:'书房，两把椅子'},exec)).analysis
  assert.ok(analysis.expected.some(r=>r.role==='chair' && r.exact===2))
  const catalog = await run('procedural')
  assert.equal(catalog.entries.length,0)
  assert.equal('interactions' in catalog.examplePlan,false)
  assert.equal(catalog.examplePlan.sceneType,'general')
  const outdoor = await tools.get('scene_catalog').execute({mode:'procedural',sceneType:'landscape',includeExample:true},exec)
  assert.ok(outdoor.entries.some(e=>e.id==='terrain'))
  assert.ok(!outdoor.entries.some(e=>e.id==='nightstand'))
  assert.match(outdoor.exampleSource,/createTerrain/)
  assert.equal((await run('assets')).entries[0].license,'CC0-1.0')
  await assert.rejects(tools.get('scene_check').execute({directory:'../other'},exec),/relative/)
})
test('each content hash identifies mode, plan and source; unresolved references fail early',async()=>{
  const {revision,html} = await buildDocument(plan,source)
  assert.ok(html.includes(await readFile(new URL('../LICENSE',import.meta.url),'utf8')))
  assert.equal(revision,(await buildDocument(plan,source)).revision)
  assert.notEqual(revision,(await buildDocument(plan,source+'\n')).revision)
  assert.notEqual(revision,(await buildDocument({...plan,mode:'assets'},source)).revision)
  await assert.rejects(buildDocument({...plan,objects:[{id:'lamp',supportedBy:'missing_top'}]},source),/invalid support/)
})
for (const mode of ['procedural','assets']) {
  test(mode + ' bedroom renders, supports its furnishings and has a clear route',async()=>{
    const report = await render({...bedroomPlan,mode},source)
    assert.deepEqual(report.checked.route,bedroomPlan.route)
    assert.equal(report.checked.supports,2)
    assert.deepEqual(report.issues,[])
    assert.equal(report.status,'unverified')
    assert.ok(report.summary.some(line=>line.startsWith('Placements to review:')))
    assert.ok(report.summary.some(line=>line.startsWith('Unresolved mesh pairs:')))
    assert.equal(report.ok,false)
  })
}
test('a floating lamp and blocked walk produce actionable object IDs',async()=>{
  const broken = source.replace('0,.6425,0,cabinet','0,.7025,0,cabinet')
  const report = await render({...plan,route:[[1.68,2.76],[-1.22,-1.03]]},broken)
  assert.equal(report.ok,false)
  assert.equal(report.summary[0],'Scene check: failed')
  assert.ok(report.issues.some(i=>i.object==='lamp' && i.kind==='support' && Math.abs(i.gapMeters-.06)<.001))
  assert.ok(report.issues.some(i=>i.object==='bed' && i.kind==='route'))
})
test('older furniture and registrations still render as a static scene',async()=>{
  const ids = ['nightstand','drawer','front','pull']
  const legacyPlan = {...plan, objects:ids.map(id=>({id})),
    interactions:[{id:'open_drawer',view:'bedside',object:'front',probe:'drawer',kind:'slide'}]}
  const legacyScene = `
    export function buildScene({ scene, kit, interact }) {
      const n = kit.nightstand()
      n.body.name = 'nightstand'
      n.drawer.name = 'drawer'
      n.front.name = 'front'
      n.pull.name = 'pull'
      interact('front', n.toggle)
      scene.add(n.body)
    }`
  const report = await render(legacyPlan,legacyScene)
  assert.equal(report.status,'unverified')
  assert.deepEqual(report.issues,[])
  assert.ok(report.checked.placements.unverified.some(r=>r.object==='nightstand'))
  assert.equal('interactions' in report,false)
})
test('a scene JS error is returned to the author',async()=>{
  const result=await render(plan,'export function buildScene(){ throw new Error("missing bed geometry") }',true)
  assert.equal(result.ok,false)
  assert.ok(result.errors.some(e=>e.includes('missing bed geometry')))
})

function sceneMemory() {
  const files = new Map()
  return {
    files, path:'room', exists:async name=>files.has(name), read:async name=>files.get(name),
    async create(name,content) {
      if (files.has(name)) return false
      files.set(name,Buffer.from(content))
      return true
    },
    async list(folder) {
      const children = new Map()
      const prefix = folder ? folder+'/' : ''
      for (const file of files.keys()) {
        if (!file.startsWith(prefix)) continue
        const [name,...rest] = file.slice(prefix.length).split('/')
        children.set(name,{name,type:rest.length ? 'directory' : 'file'})
      }
      return [...children.values()]
    }
  }
}
for (const mode of ['procedural','assets']) {
  test(mode+' scaffold is locked, runs its own entry and preserves user edits',async()=>{
    const io = sceneMemory()
    const {created} = await initScene(io,mode)
    assert.ok(created.includes('index.html'))
    const license = await readFile(new URL('../LICENSE',import.meta.url),'utf8')
    assert.equal((await io.read('public/LICENSE.dsh-threejs')).toString(),license)
    assert.equal(created.includes('public/models/cup.json'),mode==='assets')
    const manifest = JSON.parse(await io.read('package.json'))
    const lock = JSON.parse(await io.read('package-lock.json'))
    assert.equal(lock.packages['node_modules/vite'].version,manifest.devDependencies.vite)
    assert.equal(lock.packages['node_modules/three'].version,manifest.dependencies.three)
    const original = await readScene(io)
    assert.ok(original.files.has('public/LICENSE.dsh-threejs'))
    const report = await inspect({...original,preview:false,config:{executablePath:process.env.CHROME_PATH}})
    assert.equal(report.ok,true,JSON.stringify(report))
    assert.equal(manifest.dshScene.templateVersion,pluginManifest.version)
    assert.equal(report.environment.pluginVersion,pluginManifest.version)
    assert.ok(report.environment.browserVersion.length > 0)
    assert.equal(report.summary[0],'Scene check: passed')
    // The saved workspace main.js, including subsequent edits, must actually run.
    io.files.set('main.js',Buffer.from("throw new Error('edited project entry')"))
    assert.deepEqual((await initScene(io,mode)).created,[])
    const edited = await readScene(io)
    assert.notEqual(edited.revision,original.revision)
    const failed = await inspect({...edited,preview:true,config:{executablePath:process.env.CHROME_PATH}})
    assert.ok(failed.errors.some(e=>e.includes('edited project entry')))
  })
}

test('typed scaffolds resume using the saved type, and reject conflicting inputs before other writes',async()=>{
  const io=sceneMemory()
  await initScene(io,'assets','interior')
  assert.equal(JSON.parse(await io.read('scene-plan.json')).sceneType,'interior')
  io.files.delete('scene.js')
  await assert.rejects(initScene(io,'assets','landscape'),/Existing scene type/)
  await assert.rejects(initScene(io,'procedural'),/Existing scene mode/)
  assert.equal(await io.exists('scene.js'),false)
  assert.deepEqual((await initScene(io,'assets')).created,['scene.js'])
  assert.match((await io.read('scene.js')).toString(),/plaster/)
})

test('route, slope, coverage and contact options are validated',()=>{
  assert.doesNotThrow(()=>validatePlan({...plan,route:[]}))
  for (const ground of [{maxSlopeDegrees:-1},{coverage:[1,1,0,0]},{contactTolerance:-1},{surfaces:['a','a']}]) {
    assert.throws(()=>validatePlan({...plan,ground}),/ground/)
  }
})

test('landscape checks its surface and renders distinct registered passes at matching cameras',async()=>{
  const io=sceneMemory()
  await initScene(io,'procedural','landscape')
  const project = await readScene(io)
  const checked=await inspect({...project,preview:false})
  assert.deepEqual(checked.issues,[])
  assert.equal(checked.status,'unverified')
  assert.ok(checked.checked.placements.unverified.some(o=>o.object==='rock_scatter'))
  assert.equal(checked.checked.ground.hits,checked.checked.ground.samples)
  assert.equal(checked.checked.ground.coverageSamples,25)
  const preview=await inspect({...project,preview:true,previewPass:'both'})
  assert.equal(preview.ok,true,JSON.stringify(preview.errors))
  assert.equal(preview.shots.length,project.plan.views.length*2)
  for (let i=0;i<preview.shots.length;i+=2) {
    const [beauty,clay]=preview.shots.slice(i,i+2)
    assert.equal(beauty.id,clay.id)
    assert.deepEqual(beauty.eye,clay.eye)
    assert.equal(shotFilename(beauty),beauty.id+'.png')
    assert.equal(shotFilename(clay),clay.id+'.clay.png')
    assert.ok(!beauty.data.equals(clay.data))
    assert.ok(beauty.renderStats.triangles>0)
  }
})

test('an untagged collapsed legacy terrain and clipped sky fail, and the corrected geometry passes',async()=>{
  const old={...plan,room:[8,4,10],views:[{id:'start',eye:[0,1,4],target:[0,1,-10]}],objects:[],route:[[0,4],[0,-2]]}
  const source=`
    export function buildScene({THREE:T,scene}) {
      const plane=new T.PlaneGeometry(12,12,8,8)
      const pos=plane.attributes.position
      for(let i=0;i<pos.count;i++) pos.setY(i,0)
      const terrain=new T.Mesh(plane,new T.MeshBasicMaterial())
      terrain.rotation.x=-Math.PI/2
      scene.add(terrain,new T.Mesh(new T.SphereGeometry(99,64,32),new T.MeshBasicMaterial({side:T.BackSide})))
    }`
  // Use a saved Vite viewer that predates the render state hook.
  const io=sceneMemory()
  await initScene(io,'procedural')
  io.files.set('scene-plan.json',Buffer.from(JSON.stringify(old)))
  io.files.set('viewer.js',Buffer.from(`import * as T from 'three'
    export async function startViewer({buildScene,plan}) {
      const scene=new T.Scene(), camera=new T.PerspectiveCamera(63,1.5,0.025,100)
      const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas')})
      buildScene({THREE:T,scene})
      window.studio={geometryIssues:()=>[],walkRoute:()=>[],view(){
        camera.position.fromArray(plan.views[0].eye)
        camera.lookAt(...plan.views[0].target)
        renderer.render(scene,camera)
      }}
      studio.view()
    }`))
  async function checkSource(code) {
    io.files.set('scene.js',Buffer.from(code))
    return inspect({...await readScene(io),preview:false,config:{executablePath:process.env.CHROME_PATH}})
  }
  const result=await checkSource(source)
  assert.equal(result.checked.ground.source,'inferred')
  assert.ok(result.issues.some(i=>i.kind==='ground_missing' && i.where==='route'))
  assert.ok(result.issues.some(i=>i.kind==='sky_clipping' && i.view==='start'))
  const corrected=await checkSource(source.replace('pos.setY(i,0)','pos.setZ(i,0)').replace('SphereGeometry(99','SphereGeometry(80'))
  assert.deepEqual(corrected.issues,[])
  assert.equal(corrected.status,'unverified') // The old test mesh has no mounting declaration.
})

test('walking height follows the rendered triangles; rock placement is repeatable',()=>{
  const terrain=createTerrain({width:10,depth:8,segments:6,elevation:(x,z)=>x*z*0.2})
  const ray=new Raycaster()
  for (const [x,z] of [[0.22,0.92],[-1.4,0.21],[5,4]]) {
    ray.set(new Vector3(x,10,z),new Vector3(0,-1,0))
    const actual=ray.intersectObject(terrain.mesh)[0].point.y
    assert.ok(Math.abs(actual-terrain.heightAt(x,z))<1e-6)
  }
  assert.equal(terrain.heightAt(6,0),undefined)
  const rocks=seed=>scatterRocks({terrain,count:8,seed}).children[0].instanceMatrix.array
  assert.deepEqual(rocks(21),rocks(21))
  assert.notDeepEqual(rocks(21),rocks(22))
})

test('walkable slope, off-route coverage and contact checks report their own measurements',async()=>{
  const steep={...plan, ground:{surfaces:['slope'],maxSlopeDegrees:15,contactTolerance:0.02,coverage:[-4,-4,4,4]},
    route:[[0,0],[0,0.5]],objects:[{id:'foot',grounded:true}]}
  const result=await render(steep,`export function buildScene({THREE:T,scene}) {
    const floor=new T.Mesh(new T.PlaneGeometry(4,4),new T.MeshStandardMaterial())
    floor.name='slope';floor.rotation.x=-Math.PI/3;scene.add(floor)
    const foot=new T.Mesh(new T.BoxGeometry(0.1,0.1,0.1));foot.name='foot';foot.position.y=1;scene.add(foot)
  }`)
  assert.ok(result.issues.some(i=>i.kind==='ground_slope' && i.slopeDegrees===30))
  assert.ok(result.issues.some(i=>i.kind==='ground_missing' && i.where==='coverage'))
  assert.ok(result.issues.some(i=>i.kind==='ground_contact' && i.object==='foot' && i.gapMeters>0.9))
})

test('custom briefs are validated before writes and hashed independently of plan changes',async()=>{
  const io=sceneMemory()
  const brief={intent:'a single desk',objects:[{id:'desk'}],views:[{id:'hero',subjects:['desk']}]}
  await assert.rejects(initScene(io,'procedural','interior',{...brief,viewCount:0}),/scene-brief/)
  assert.equal(io.files.size,0)
  await initScene(io,'procedural','interior',brief)
  const first=await readScene(io)
  assert.deepEqual(JSON.parse(first.files.get('scene-brief.json')),brief)
  await initScene(io,'procedural','interior',{...brief,intent:'other'})
  assert.equal((await readScene(io)).revision,first.revision)
  io.files.set('scene-brief.json',Buffer.from(JSON.stringify({...brief,intent:'new intent'})))
  assert.notEqual((await readScene(io)).revision,first.revision)
  io.files.delete('scene-brief.json')
  await initScene(io,'procedural','interior')
  assert.equal(io.files.has('scene-brief.json'),false)
})

test('catalog offers approved references and keeps art guidance separate from requirements',async()=>{
  const {tools}=registerScenePlugin()
  const catalog=visualStyle=>tools.get('scene_catalog').execute({mode:'procedural',request:'空房，只要一个机位',...(visualStyle && {visualStyle})})
  const base=await catalog()
  assert.deepEqual(base.art.options.map(o=>o.id),['M1','R1','L5'])
  for (const {style,id} of base.art.options) {
    const item=await catalog(style)
    assert.equal(item.art.reference.id,id)
    assert.ok(item.art.reference.review)
    assert.deepEqual(item.analysis,base.analysis)
    assert.deepEqual(item.entries,base.entries)
  }
  const low=await catalog('low-poly')
  assert.equal(low.art.reference.title,'Autumn House')
  assert.match(low.art.reference.review,/primitives/)
  assert.equal((await catalog('custom')).art.reference,undefined)
})

test('art direction survives edits and participates in revision checks without changing a brief',async()=>{
  const {reviewDirection}=await import('../src/art-direction.js')
  const io=sceneMemory()
  const art={style:'miniature',source:'answer',concept:'reading nook',focalPoint:'desk',composition:'locked front',lighting:'side light',preserve:['camera']}
  await assert.rejects(initScene(io,'procedural','interior',undefined,{...art,source:'unknown'}),/art-direction/)
  assert.equal(io.files.size,0)
  await initScene(io,'procedural','interior',undefined,art)
  const first=await readScene(io)
  assert.deepEqual(reviewDirection(first.files).direction,art)
  assert.ok(reviewDirection(first.files).review)
  await initScene(io,'procedural','interior',undefined,{...art,style:'custom'})
  assert.equal((await readScene(io)).revision,first.revision)
  io.files.set('art-direction.json',Buffer.from(JSON.stringify({...art,lighting:'sunset'})))
  const next=await readScene(io)
  assert.notEqual(next.revision,first.revision)
  assert.deepEqual(next.files.get('scene-brief.json'),first.files.get('scene-brief.json'))
  io.files.set('art-direction.json',Buffer.from('{'))
  assert.ok(reviewDirection((await readScene(io)).files).warning)
  io.files.delete('art-direction.json')
  assert.equal(reviewDirection((await readScene(io)).files),undefined)
})

test('a miniature keeps its composition guide when the rendering treatment changes',async()=>{
  const {tools}=registerScenePlugin()
  const query={mode:'assets',sceneType:'interior',visualStyle:'miniature',request:'微缩唱片室'}
  const catalog=tools.get('scene_catalog')
  const before=await catalog.execute(query)
  const realistic=await catalog.execute({...query,rendering:'realistic'})
  const stylized=await catalog.execute({...query,rendering:'stylized'})
  assert.equal(before.art.treatment,undefined)
  assert.deepEqual(realistic.art.reference,before.art.reference)
  assert.deepEqual(realistic.analysis,before.analysis)
  assert.notEqual(realistic.art.treatment.build,stylized.art.treatment.build)
  const {reviewDirection}=await import('../src/art-direction.js')
  const io=sceneMemory()
  const art={style:'miniature',source:'request',rendering:'realistic',concept:'listening room',
    focalPoint:'chair',composition:'isometric',lighting:'window',preserve:['layout','camera']}
  await assert.rejects(initScene(io,'assets','interior',undefined,{...art,rendering:'unsupported'}),/art-direction/)
  assert.equal(io.files.size,0)
  await initScene(io,'assets','interior',undefined,art)
  const {direction,review}=reviewDirection((await readScene(io)).files)
  assert.deepEqual(direction,art)
  assert.ok(review.includes(realistic.art.reference.review))
  assert.ok(review.includes(realistic.art.treatment.review))
  assert.equal((await catalog.execute(query)).art.treatment,undefined)
})

test('room finish examples are opt-in, scoped and usable without image attachments',async()=>{
  const saved=[]
  const {tools}=registerScenePlugin({async saveImage({name,mediaType,data}){
    saved.push({name,mediaType,signature:data.toString('ascii',1,4)})
    return {name}
  }})
  const catalog=tools.get('scene_catalog')
  const args={mode:'procedural',sceneType:'interior',rendering:'realistic',includeImages:true}
  for(const change of [{sceneType:'landscape'},{rendering:'stylized'},{sceneType:'general'}]) {
    assert.equal((await catalog.execute({...args,...change})).art.finish,undefined)
  }
  const plain=await catalog.execute({...args,includeImages:false})
  assert.equal(plain.art.finish.views,undefined)
  assert.equal(saved.length,0)
  const result=await catalog.execute(args)
  assert.deepEqual(saved,['wide','detail'].map(view=>({name:'interior-'+view+'.png',mediaType:'image/png',signature:'PNG'})))
  assert.deepEqual(catalog.output.render(args,result).map(block=>block.type),['text','image','image'])
  assert.deepEqual(result.examplePlan,plain.examplePlan)
  assert.ok(!plain.art.finish.views)
  const offline=registerScenePlugin({async saveImage(){throw Error('no storage')}}).tools.get('scene_catalog')
  const fallback=await offline.execute({...args,sceneType:'bedroom'})
  assert.ok(fallback.art.finish.views.every(v=>v.warning))
  assert.equal(fallback.art.finish.review,plain.art.finish.review)
  assert.equal(offline.output.render(args,fallback).length,1)
  const {reviewDirection}=await import('../src/art-direction.js')
  const art={style:'custom',rendering:'realistic',source:'answer',concept:'a room',focalPoint:'bed',composition:'locked',lighting:'night'}
  const files=new Map([['art-direction.json',Buffer.from(JSON.stringify(art))]])
  assert.ok(reviewDirection(files,'bedroom').review.includes(plain.art.finish.review))
  assert.ok(!reviewDirection(files,'general').review.includes(plain.art.finish.review))
})

test('board UVs follow the long face dimension and retain metre scale',async()=>{
  const {boardGrain}=await import('../templates/shared/materials.js')
  const {BoxGeometry}=await import('three')
  for (const dimensions of [[2,.1,.4],[.1,2,.4],[.4,.1,2]]) {
    const board=new BoxGeometry(...dimensions)
    const {position,uv}=board.attributes
    const original=position.array.slice()
    for (const along of ['u','v']) {
      boardGrain(board,{along,offset:[1,1]})
      const long=new Set(), short=new Set()
      for(let i=0;i<uv.count;i++){
        long.add(along==='v'?uv.getY(i):uv.getX(i))
        short.add(along==='v'?uv.getX(i):uv.getY(i))
      }
      assert.equal(Math.max(...long)-Math.min(...long),2)
      assert.ok(Math.abs(Math.max(...short)-Math.min(...short)-.4)<1e-6)
      assert.equal(Math.min(...long),0)
      assert.deepEqual(position.array,original)
    }
  }
})

test('initialization distinguishes the brief from the plan and preserves strict fields',async()=>{
  const {tools}=registerScenePlugin()
  const catalog=await tools.get('scene_catalog').execute({mode:'assets',sceneType:'interior'})
  assert.ok(catalog.contract.some(line=>line.includes('exampleBrief') && line.includes('placementRole')))
  const init=tools.get('scene_init')
  const brief={intent:'small room',objects:[{id:'shell',placementRole:'foundation'}],views:[]}
  await assert.rejects(init.execute({mode:'assets',directory:'room',brief}),/placementRole/)
  assert.match(init.parameters.properties.brief.description,/scene-plan.json/)
})

test('brief comparison distinguishes requirement changes from estimates or object reordering',()=>{
  const initial={intent:'desk',objects:[{id:'desk',on:'floor'},{id:'book'}],views:[{id:'hero',subjects:['desk']}]}
  assert.equal(briefChanges(initial,{...initial,assumptions:['oak'],objects:[...initial.objects].reverse()}),undefined)
  assert.deepEqual(briefChanges(initial,undefined),{missing:true})
  assert.deepEqual(briefChanges(initial,{intent:'table',objects:[{id:'desk'},{id:'pen'}],views:[]}),{
    fields:['intent'],objects:{removed:['book'],modified:['desk'],added:['pen']},
    views:{removed:['hero'],modified:[],added:[]}
  })
})

function registeredWorkspace(io) {
  const name=path=>path.slice('room/'.length)
  const fs={
    resolve:p=>p, contains:()=>true, processPath:p=>p,
    stat:path=>io.exists(name(path)), lstat:async()=>({type:'directory'}),
    writeText:async(path,content)=>{await io.create(name(path),content);return {version:'1'}},
    listDir:path=>io.list(name(path)),readBytes:path=>io.read(name(path))
  }
  return registerScenePlugin(undefined,{fs,get(){},emit(){},workingDirectory:{ensure:async()=>''}}).tools
}

test('an HDR import equips older projects without overwriting their loaders',async()=>{
  const io=sceneMemory(), tools=registeredWorkspace(io)
  await initScene(io,'assets','interior')
  io.files.delete('window-view.js')
  io.files.set('external-assets.js',Buffer.from('// existing loader'))
  const content={panorama:'data:image/vnd.radiance;base64,AA=='}
  const asset={kind:'hdri',id:'woods',resolution:'2k',
    contentSha256:createHash('sha256').update(JSON.stringify(content)).digest('hex')}
  io.files.set('public/assets/polyhaven/woods/2k.json',Buffer.from(JSON.stringify({asset,...content})))
  const load=()=>tools.get('scene_asset_import').execute({directory:'room',id:'woods',resolution:'2k'},
    {signal:new AbortController().signal})
  assert.match((await load()).usage,/window-view.js/)
  assert.match(String(await io.read('window-view.js')),/export async function loadWindowView/)
  assert.equal(String(await io.read('external-assets.js')),'// existing loader')
  io.files.set('window-view.js',Buffer.from('// custom window'))
  await load()
  assert.equal(String(await io.read('window-view.js')),'// custom window')
})

test('only the initializing agent sees brief changes until idle, even after reinitialization',async()=>{
  const io=sceneMemory(),tools=registeredWorkspace(io)
  const {promise,resolve}=Promise.withResolvers()
  const agent={whenIdle:()=>promise},signal=new AbortController().signal
  const args={directory:'room',mode:'procedural',brief:{intent:'original',objects:[],views:[]}}
  const init=()=>tools.get('scene_init').execute(args,{agent,signal})
  await init()
  args.brief.intent='edited'
  io.files.set('scene-brief.json',Buffer.from(JSON.stringify(args.brief)))
  await init()
  const check=agent=>tools.get('scene_check').execute({directory:'room'},{agent,signal})
  const result=await check(agent)
  assert.deepEqual(result.checked.briefChanges,{fields:['intent']})
  assert.match(result.summary[1],/current files/)
  assert.equal((await check({})).checked.briefChanges,undefined)
  resolve()
  await promise
  assert.equal((await check(agent)).checked.briefChanges,undefined)
})

test('the registered tools distinguish an unchanged starter from an authored draft',async()=>{
  const io=sceneMemory(),tools=registeredWorkspace(io)
  const exec={signal:new AbortController().signal}
  const args={directory:'room',mode:'procedural',sceneType:'general'}
  const init=()=>tools.get('scene_init').execute(args,exec)
  assert.match((await init()).nextStep,/scene.js/)
  assert.equal((await init()).nextStep,undefined)
  const check=()=>tools.get('scene_check').execute({directory:'room'},exec)
  const before=await check()
  assert.match(before.authoringNote,/matches the starter/)
  assert.deepEqual(before,JSON.parse(JSON.stringify(before)))
  io.files.set('scene.js',Buffer.from((await io.read('scene.js')).toString()+'\n// authored revision\n'))
  assert.equal((await check()).authoringNote,undefined)
})

test('realistic rooms offer hand-built details in both modes and curated suggestions only for assets',async()=>{
  const catalog=registerScenePlugin().tools.get('scene_catalog')
  for(const mode of ['procedural','assets']){
    const {art}=await catalog.execute({mode,sceneType:'interior',rendering:'realistic'})
    assert.match(art.finish.tools.join(' '),/stonewareCup/)
    if(mode==='assets'){
      assert.equal(art.finish.curated.filter(o=>o.provider==='polyhaven' && o.resolution==='1k').length,4)
      assert.ok(art.finish.curated.some(o=>o.kind==='hdri' && o.resolution==='2k' && o.use.includes('loadWindowView')))
    }
    else assert.equal(art.finish.curated,undefined)
    assert.equal(art.finish.offline,undefined)
    const io=sceneMemory()
    await initScene(io,mode,'interior')
    assert.match(String(await io.read('details.js')),/tailoredCushion/)
    io.files.set('details.js',Buffer.from('// user edits'))
    await initScene(io,mode,'interior')
    assert.equal(String(await io.read('details.js')),'// user edits')
  }
})

test('a room request shows one brief schema before exposing construction examples',async()=>{
  const {tools}=registerScenePlugin()
  const catalog=tools.get('scene_catalog')
  for (const sceneType of ['interior','bedroom']) {
    const args={sceneType,mode:'assets',rendering:'realistic',request:'做一个拟真的室内场景'}
    const result=await catalog.execute(args)
    const message=JSON.parse(catalog.output.render(args,result)[0].text)
    assert.equal(message.examplePlan,undefined)
    assert.deepEqual(message.exampleBrief,result.exampleBrief)
    assert.deepEqual(message.analysis,result.analysis)
    assert.deepEqual(message.art.finish.curated,result.art.finish.curated)
    assert.ok(!message.contract.join(' ').includes('placementRole'))
    assert.ok(result.examplePlan.views.length)
    for (const change of [{includeExample:true},{query:'wood'},{request:""}]) {
      const full={...args,...change}
      const response=await catalog.execute(full)
      assert.deepEqual(JSON.parse(catalog.output.render(full,response)[0].text).examplePlan,result.examplePlan)
    }
  }
})

test('plan diagnostics identify multiple bad mount targets in one attempt',()=>{
  const objects=[{id:'left_art',mount:{on:'wall.left'}},{id:'right_art',mount:{on:'wall_right'}}]
  assert.throws(()=>validatePlan({...plan,objects}),/left_art.*wall\.left.*right_art.*wall_right/)
  for (const mount of [null,{}, {on:'base',face:'x'}, {on:'base',from:'y'}, {on:'base',at:[0]}, {on:'base',turn:'90'}]) {
    assert.throws(()=>validatePlan({...plan,objects:[{id:'base'},{id:'item',mount}]}),/invalid mount on item/)
  }
})

test('startup errors identify the authored module and distinguish an invalid support group',async()=>{
  const io=sceneMemory()
  await initScene(io,'procedural','interior')
  const run=async source=>{
    io.files.set('scene.js',Buffer.from(source))
    const report=await inspect({...await readScene(io),preview:false,config:{executablePath:process.env.CHROME_PATH}})
    assert.equal(report.status,'failed')
    return report.errors.join('\n')
  }
  const source=(await io.read('scene.js')).toString()
  const error=await run('export function buildScene(){\n  const item={}\n  item.position.set(0,0,0)\n}')
  assert.match(error,/scene\.js:3:\d+/)
  assert.doesNotMatch(error,/https:|data:|__three/)
  const bad=await run(source.replace("floor.name = 'floor'", "const g=new T.Group(); g.name='floor'; scene.add(g)"))
  assert.match(bad,/table on floor \(Group\)/)
})

test('sceneDirectory.write uses ifVersion preconditions, emits fs/observed and confines writes',async()=>{
  const files = new Map([['scene-plan.json', Buffer.from('{"a":1}')]])
  const versions = new Map([['scene-plan.json', 'v1']])
  const observed = []
  const writeCalls = []
  const ctx = {
    workingDirectory:{get:()=>''},
    get:()=>{},
    emit(event, dest, info) { observed.push({event, dest, info}) },
    fs:{
      resolve:file=>path.posix.resolve('/ws', file),
      contains:(root,target)=>target === root || target.startsWith(root.endsWith('/') ? root : root + '/'),
      processPath:p=>p,
      stat:async dest=>{
        const rel = path.posix.relative('/ws/room', dest)
        return files.has(rel) ? {version:versions.get(rel)} : null
      },
      writeText:async(dest,content,precondition)=>{
        writeCalls.push({dest,precondition})
        const rel = path.posix.relative('/ws/room', dest)
        files.set(rel, Buffer.from(content))
        const nextVer = 'v2'
        versions.set(rel, nextVer)
        return {version:nextVer}
      },
      readBytes:async dest=>files.get(path.posix.relative('/ws/room', dest))
    }
  }
  const io = await sceneDirectory(ctx, {session:{}, signal:new AbortController().signal}, 'room')
  await io.write('scene-plan.json', '{"a":2}')
  assert.deepEqual(writeCalls[0].precondition, {kind:'ifVersion', version:'v1'})
  assert.deepEqual(observed[0], {event:'fs/observed', dest:'/ws/room/scene-plan.json', info:{kind:'present', version:'v2'}})
  await assert.rejects(io.write('../escape.json', '{}'), /leaves the workspace/)
})

test('plugin tools honor strict output schemas, styleKits, structured artDirection and updated authoring prompt',async()=>{
  const io = sceneMemory()
  const savedImages = []
  const attachments = {
    async saveImage(img){ savedImages.push(img); return {id:'img_'+savedImages.length, name:img.name} },
    imageHostPath:img=>'/tmp/'+img.name,
    fileHostPath:f=>'/tmp/'+f.name,
    async saveFile(f){ return {id:'file_1', name:f.name} }
  }
  const name = path=>path.slice('room/'.length)
  const fs = {
    resolve:p=>p, contains:()=>true, processPath:p=>p,
    stat:async p=>io.files.has(name(p)) ? {version:'1'} : null,
    lstat:async()=>({type:'directory'}),
    writeText:async(p,content)=>{ io.files.set(name(p), Buffer.from(content)); return {version:'2'} },
    listDir:p=>io.list(name(p)),
    readBytes:p=>io.read(name(p))
  }
  const {tools, sections} = registerScenePlugin(attachments, {fs, get(){}, emit(){}, workingDirectory:{ensure:async()=>''}})
  const exec = {signal:new AbortController().signal}

  // 1. Authoring prompt reflects M1-M5 capabilities and FOV defaults
  const prompt = sections.get('three-js-scenes:authoring').text({toolSet:tools})
  for (const token of ['45°', '40°', '50°', 'cutaway', 'zones', 'buildRoomShell', 'applyLightingPreset', 'loadModel', 'applyWorldUV', 'decor', 'styleKits']) {
    assert.ok(prompt.includes(token), 'Missing authoring prompt token: '+token)
  }

  // 2. scene_catalog exposes both curated defaultAssets and styleKits
  const catTool = tools.get('scene_catalog')
  const catOut = await catTool.execute({mode:'assets', sceneType:'interior', rendering:'realistic'}, exec)
  assert.deepEqual(validateJsonSchemaValue(catTool.output.schema, catOut, ''), [])
  assert.equal(catOut.art.finish.curated.filter(o=>o.provider==='polyhaven' && o.resolution==='1k').length, 4)
  assert.ok(catOut.art.finish.styleKits.warmModern && catOut.art.finish.styleKits.industrialStudio)

  // 3. scene_init accepts zones, hierarchy, palette in artDirection
  const initTool = tools.get('scene_init')
  const artDirection = {
    style:'custom', rendering:'realistic', source:'request',
    concept:'warm modern study', focalPoint:'desk', composition:'3/4 view', lighting:'morning window',
    zones:[{id:'study', purpose:'work area', focal:'desk', objects:['desk','chair']}],
    hierarchy:{tier1:['shell'], tier2:['desk'], tier3:['chair'], tier4:['lamp']},
    palette:{dominant:'#e6dfd5', secondary:'#6b4c35', accent:'#b88a4a', wood:'#704d34', metal:'#b89656', luminanceContrast:'medium', temperature:'warm'}
  }
  const initOut = await initTool.execute({directory:'room', mode:'assets', sceneType:'interior', artDirection}, exec)
  assert.deepEqual(validateJsonSchemaValue(initTool.output.schema, initOut, ''), [])

  // 4. scene_asset_search (cc0-local + styleHint) & scene_asset_import (measuredSizeMeters: null for material)
  const searchTool = tools.get('scene_asset_search')
  const searchOut = await searchTool.execute({query:'brass', kind:'material', provider:'cc0-local', styleHint:'mid-century'}, exec)
  assert.deepEqual(validateJsonSchemaValue(searchTool.output.schema, searchOut, ''), [])
  assert.ok(searchOut.results.some(r=>r.id==='local_brushed_brass'))
  assert.equal(searchOut.softMatched, false)

  const importTool = tools.get('scene_asset_import')
  const importOut = await importTool.execute({directory:'room', id:'local_brushed_brass', provider:'cc0-local'}, exec)
  assert.deepEqual(validateJsonSchemaValue(importTool.output.schema, importOut, ''), [])
  assert.equal(importOut.measuredSizeMeters, null)

  // 5. scene_check & scene_preview (review and beauty) conform strictly to output.schema
  const checkTool = tools.get('scene_check')
  const checkOut = await checkTool.execute({directory:'room'}, exec)
  assert.deepEqual(validateJsonSchemaValue(checkTool.output.schema, checkOut, ''), [])
  assert.equal(checkOut.physicalStatus, 'passed')
  assert.equal(typeof checkOut.aestheticScore, 'number')
  assert.ok(Array.isArray(checkOut.stagingReview))

  const previewTool = tools.get('scene_preview')
  const reviewOut = await previewTool.execute({directory:'room', previewPass:'review', includeImages:true}, exec)
  assert.deepEqual(validateJsonSchemaValue(previewTool.output.schema, reviewOut, ''), [])
  assert.equal(reviewOut.physicalStatus, 'passed')
  assert.ok(previewTool.output.render({directory:'room', includeImages:true}, reviewOut).some(b=>b.type==='image'))

  const beautyOut = await previewTool.execute({directory:'room', previewPass:'beauty'}, exec)
  assert.deepEqual(validateJsonSchemaValue(previewTool.output.schema, beautyOut, ''), [])
  assert.equal(beautyOut.physicalStatus, undefined)
})
