import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { buildDocument } from '../src/document.js'
import { inspect } from '../src/browser.js'
import { apply } from '../src/plugin.js'
import { initScene, readScene } from '../src/workspace.js'

const read = file => readFile(new URL('../examples/bedroom/'+file,import.meta.url),'utf8')
const plan = JSON.parse(await read('scene-plan.json'))
const source = await read('scene.js')
async function render(plan,source,preview=false) {
  const doc = await buildDocument(plan,source)
  return inspect({...doc,plan,preview,config:{executablePath:process.env.CHROME_PATH}})
}
test('the registered catalog filters fixed assets and supplies an editable scene contract',async()=>{
  const tools = new Map()
  apply({effect(){},tools:{register(tool){ tools.set(tool.name,tool) }}},{})
  assert.equal(tools.size,4)
  const exec = {signal:new AbortController().signal}
  const run = mode=>tools.get('scene_catalog').execute({mode, query:'cup'},exec)
  const catalog = await run('procedural')
  assert.equal(catalog.entries.length,0)
  assert.equal('interactions' in catalog.examplePlan,false)
  assert.equal((await run('assets')).entries[0].license,'CC0-1.0')
  await assert.rejects(tools.get('scene_check').execute({directory:'../other'},exec),/relative/)
})
test('each content hash identifies mode, plan and source; unresolved references fail early',async()=>{
  const {revision} = await buildDocument(plan,source)
  assert.equal(revision,(await buildDocument(plan,source)).revision)
  assert.notEqual(revision,(await buildDocument(plan,source+'\n')).revision)
  assert.notEqual(revision,(await buildDocument({...plan,mode:'assets'},source)).revision)
  await assert.rejects(buildDocument({...plan,objects:[{id:'lamp',supportedBy:'missing_top'}]},source),/invalid support/)
})
for (const mode of ['procedural','assets']) {
  test(mode + ' bedroom renders, supports its furnishings and has a clear route',async()=>{
    const report = await render({...plan,mode},source)
    assert.deepEqual(report.checked.route,plan.route)
    assert.equal(report.checked.supports,2)
    assert.equal(report.ok,true,JSON.stringify(report))
  })
}
test('a floating lamp and blocked walk produce actionable object IDs',async()=>{
  const broken = source.replace('0,.6425,0,cabinet','0,.7025,0,cabinet')
  const report = await render({...plan,route:[[1.68,2.76],[-1.22,-1.03]]},broken)
  assert.equal(report.ok,false)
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
  assert.equal(report.ok,true,JSON.stringify(report))
  assert.deepEqual(report.checked,{objects:4,supports:0,route:plan.route})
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
    assert.equal(created.includes('public/models/cup.json'),mode==='assets')
    const manifest = JSON.parse(await io.read('package.json'))
    const lock = JSON.parse(await io.read('package-lock.json'))
    assert.equal(lock.packages['node_modules/vite'].version,manifest.devDependencies.vite)
    assert.equal(lock.packages['node_modules/three'].version,manifest.dependencies.three)
    const original = await readScene(io)
    const report = await inspect({...original,preview:false,config:{executablePath:process.env.CHROME_PATH}})
    assert.equal(report.ok,true,JSON.stringify(report))
    // The saved workspace main.js, including subsequent edits, must actually run.
    io.files.set('main.js',Buffer.from("throw new Error('edited project entry')"))
    assert.deepEqual((await initScene(io,mode)).created,[])
    const edited = await readScene(io)
    assert.notEqual(edited.revision,original.revision)
    const failed = await inspect({...edited,preview:true,config:{executablePath:process.env.CHROME_PATH}})
    assert.ok(failed.errors.some(e=>e.includes('edited project entry')))
  })
}
