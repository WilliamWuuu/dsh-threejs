import pluginManifest from '../package.json' with { type: 'json' }
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { buildDocument } from '../src/document.js'
import { inspect } from '../src/browser.js'
import { apply } from '../src/plugin.js'
import { initScene, readScene } from '../src/workspace.js'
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
function registerScenePlugin() {
  const tools = new Map()
  const sections = new Map()
  apply({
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
