import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { chromium } from 'playwright-core'
import { build } from 'esbuild-wasm'
import { starterFiles, projectSnapshot } from '../src/project.js'
import { createStudio } from '../src/studio.js'
import { studioProjects } from '../src/studio-projects.js'
import { bundleScene } from '../src/studio-bundle.js'
import { defaultFov } from '../shared/studio.js'
import { validatePlan } from '../src/plan.js'

test('Project links require successful scene tools and follow workspace changes',()=>{
  let state = studioProjects.init()
  const apply = (type,data)=>{state = studioProjects.apply(state,{type,data})}
  const call = (name,callId)=>apply('tool/call',{name,callId,arguments:'{"directory":"room"}'})
  const result = (toolCallId,isError)=>apply('tool/result',{message:{toolCallId,isError}})
  call('write','one')
  result('one',false)
  call('scene_publish','two')
  result('two',true)
  assert.equal(studioProjects.wire.view(state),null)
  call('scene_init','three')
  result('three',false)
  assert.equal(studioProjects.wire.view(state),'room')
  apply('working-directory/change',{cwd:'/elsewhere'})
  assert.equal(studioProjects.wire.view(state),null)
})

function setup(t,projectFor) {
  const studio = createStudio()
  let handler,dispose
  const browserPeer = {}
  studio.mount({
    connection:{browserPeer,admit:req=>req.auth ? {peer:browserPeer} : {rejection:401}},
    effect:fn=>{dispose=fn()},
    webServer:{register:route=>{handler=route.handler;return ()=>{}}}
  },projectFor)
  t.after(dispose)
  async function request(url,auth=true,body,peer) {
    const response = Object.assign(new EventEmitter(),{
      setHeader(){},
      writeHead(status){this.status=status;return this},
      write(data){this.data=data},
      end(data){this.data=data}
    })
    await handler({url,auth,method:body?'POST':'GET',headers:{'content-type':'application/json'},
      async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body))}
    },response,peer)
    return response
  }
  return {studio,request}
}

test('An empty Studio only shares the adjusted camera until a scene arrives or the session closes',async t=>{
  const {studio,request} = setup(t)
  const path = '/threejs-studio/'
  const events = await request(path+'events?session=a')
  assert.equal(events.data,'data: []\n\n')
  assert.equal((await request(path+'example?session=a')).status,404)
  const camera = {eye:[4,3,7],target:[0,0,0],fov:45}
  const adjust = body=>request(path+'camera?session=a',true,body)
  assert.equal((await adjust({camera:{}})).status,400)
  assert.equal((await adjust({camera})).status,204)
  assert.deepEqual(studio.initialCamera('a'),camera)
  assert.equal(studio.initialCamera('b'),undefined)
  events.emit('close')
  assert.equal(studio.initialCamera('a'),undefined)
  await request(path+'events?session=a')
  await adjust({camera})
  const files = await starterFiles('procedural','general')
  await studio.publish('a',()=>projectSnapshot(files),'room','Room',new AbortController().signal)
  await adjust({camera})
  assert.equal(studio.initialCamera('a'),undefined)
})

test('Studio accepts the Desktop owner admitted by DSH 0.3 and denies other peers',async t=>{
  const {studio,request} = setup(t)
  const owner = {principal:{kind:'owner'}}
  const guest = {principal:{kind:'device'}}
  const events = '/threejs-studio/events?session=desktop'
  // No legacy browser credential. The route already received an admitted owner.
  assert.equal((await request(events,false)).status,401)
  const stream = await request(events,false,undefined,owner)
  assert.equal(stream.status,200)
  assert.equal(stream.data,'data: []\n\n')
  assert.equal((await request(events,true,undefined,guest)).status,403)

  const files = await starterFiles('procedural','general')
  const scene = await studio.publish('desktop',()=>projectSnapshot(files),'room','Room',new AbortController().signal)
  assert.equal(JSON.parse(stream.data.slice('data: '.length))[0].id,scene.id)
  const snapshot = '/threejs-studio/snapshot?session=desktop&id='+scene.id
  assert.ok(JSON.parse((await request(snapshot,false,undefined,owner)).data).source)
  assert.equal((await request(snapshot,true,undefined,guest)).status,403)

  const reference = '/threejs-studio/reference?session=desktop&id='+scene.id
  const body = {selection:[]}
  assert.equal((await request(reference,true,body,guest)).status,403)
  assert.equal((await request(reference,false,body,owner)).status,204)
  assert.equal(studio.reference('desktop').revision,scene.revision)
})

test('Studio restores only a known session project and ignores browser paths',async t=>{
  const files = await starterFiles('procedural','interior')
  const project = {directory:'desk',read:()=>projectSnapshot(files),signal:new AbortController().signal}
  const {studio,request} = setup(t,id=>id==='a'?project:null)
  const restore = (session,auth=true)=>request('/threejs-studio/restore?session='+session,auth,{directory:'other'})
  assert.equal((await restore('a',false)).status,401)
  assert.equal((await restore('b')).status,404)
  assert.equal((await restore('a')).status,204)
  assert.equal((await restore('a')).status,204)
  assert.deepEqual(studio.history('a').map(row=>row.directory),['desk'])
})

test('Studio keeps version order, rejects bad imports and isolates sessions',async t=>{
  const {studio,request} = setup(t)
  const files = await starterFiles('procedural','general')
  const scene = projectSnapshot(files)
  const signal = new AbortController().signal
  const publish = read=>studio.publish('a',read,'room','layout',signal)
  const first = await publish(()=>scene)
  assert.equal((await publish(()=>scene)).id, first.id)
  assert.deepEqual(studio.history('b'),[])
  const changed = new Map(files)
  changed.set('scene.js',"import '../../absent.js'")
  await assert.rejects(publish(()=>projectSnapshot(changed)),/Missing scene import/)
  assert.deepEqual(studio.history('a'),[first])

  const url = session=>'/threejs-studio/snapshot?session='+session+'&id='+first.id
  assert.equal((await request(url('a'),false)).status,401)
  assert.equal((await request(url('b'))).status,404)
  assert.ok(JSON.parse((await request(url('a'))).data).source)
  const second = projectSnapshot(new Map(files).set('scene.js',files.get('scene.js')+'\n'))
  await Promise.all([publish(()=>second),publish(()=>scene)])
  assert.deepEqual(studio.history('a').map(v=>v.revision),[scene.revision,second.revision,scene.revision])
  assert.deepEqual(studio.history('a').map(v=>v.number),[1,2,3])
})

test('Studio keeps feedback context out of labels and scopes it to a session and snapshot',async t=>{
  const {studio,request} = setup(t)
  const files = await starterFiles('procedural','interior')
  const publish = label=>studio.publish('a',()=>projectSnapshot(files),'room',label,new AbortController().signal)
  const first = await publish('加入木桌 · 0c9207f')
  assert.equal(first.label,'加入木桌')
  files.set('scene.js',files.get('scene.js')+'\n')
  const next = await publish('把台灯移到窗边')
  const url = (session,id=first.id)=>'/threejs-studio/reference?session='+session+'&id='+id
  const body = {selected:'lamp',camera:{eye:[1,2,3],target:[0,0,0],fov:45}}
  assert.equal((await request(url('a'),false,body)).status,401)
  assert.equal((await request(url('b'),true,body)).status,404)
  assert.equal((await request(url('a'),true,{selected:'missing'})).status,400)
  assert.equal((await request(url('a'),true,{selection:['lamp','lamp']})).status,400)
  assert.equal((await request(url('a'),true,{selection:['lamp','journal']})).status,204)
  assert.deepEqual(studio.reference('a').selection,['lamp','journal'])
  assert.equal((await request(url('a'),true,{camera:{}})).status,400)
  assert.equal((await request(url('a'),true,body)).status,204)
  assert.equal(studio.reference('b'),undefined)
  assert.deepEqual(studio.reference('a'),{...body,selection:['lamp'],label:first.label,directory:'room',revision:first.revision})
  assert.equal(studio.history('a').at(-1).id,next.id)
  assert.equal((await request(url('a',next.id),true,{selected:null})).status,204)
  assert.equal(studio.reference('a').selected,null)
  assert.equal(studio.reference('a').revision,next.revision)
})

test('The Studio welcome bear renders locally, orbits and resets in a sized pane',async t=>{
  const browser = await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']})
  t.after(()=>browser.close())
  const page = await browser.newPage()
  const result = await build({entryPoints:['studio/bear.js'],format:'iife',globalName:'art',
    loader:{'.svg':'text'},bundle:true,write:false})
  await page.setContent('<canvas style="width:360px;height:460px;color:black"></canvas>')
  await page.addScriptTag({content:result.outputFiles[0].text})
  await page.evaluate(()=>{
    window.bear = art.createBear(document.querySelector('canvas'),()=>window.failed=true)
  })
  const canvas = page.locator('canvas')
  await page.waitForFunction(()=>window.failed || document.querySelector('canvas').width>360)
  assert.equal(await page.evaluate(()=>!!window.failed),false)
  const initial = await canvas.screenshot()
  await page.mouse.move(190,230)
  await page.mouse.down()
  await page.mouse.move(70,200)
  await page.mouse.up()
  assert.notDeepEqual(await canvas.screenshot(),initial)
  await page.evaluate(()=>bear.reset())
  assert.deepEqual(await canvas.screenshot(),initial)
  await page.evaluate(()=>bear.dispose())
  assert.equal(await page.evaluate(()=>!!window.failed),false)
})

test('Studio preserves a selected object and camera and keeps the good frame on failure',async t=>{
  const browser = await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH,chromiumSandbox:true,
    args:['--enable-unsafe-swiftshader']})
  t.after(()=>browser.close())
  const page = await browser.newPage()
  const {studio,request} = setup(t)
  const files = await starterFiles('assets','interior')
  const signal = new AbortController().signal
  const publish = ()=>studio.publish('a',()=>projectSnapshot(files),'room','layout',signal)
  await page.route('**/*',async route=>{
    const url = new URL(route.request().url())
    if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:'<div id="preview"></div>'})
    if (['/studio/viewport.js','/shared/studio.js'].includes(url.pathname)) {
      const body = await readFile(new URL('..'+url.pathname,import.meta.url))
      return route.fulfill({contentType:'text/javascript',body})
    }
    if (url.pathname !== '/threejs-studio/snapshot') return route.abort()
    const {data} = await request(url.href)
    return route.fulfill({contentType:'application/json',body:data})
  })
  await page.goto('https://studio.invalid/')
  await page.evaluate(async()=>{
    const {createViewport} = await import('/studio/viewport.js')
    window.viewer = createViewport(document.querySelector('#preview'),state=>window.scene=state,status=>window.statusInfo=status)
  })
  const show = async meta=>{
    await page.evaluate(meta=>viewer.show('a',meta),meta)
    await page.waitForFunction(()=>!window.statusInfo.loading)
  }
  await show(await publish())
  assert.equal(await page.evaluate(()=>window.statusInfo.error),undefined)
  await page.evaluate(()=>{viewer.view('desk');viewer.select('lamp')})
  await page.waitForFunction(()=>window.scene.selected==='lamp')
  await page.evaluate(()=>viewer.select(['lamp','journal']))
  await page.waitForFunction(()=>window.scene.selection.length===2)
  const markers = page.frameLocator('iframe').locator('.studio-marker')
  assert.deepEqual(await markers.allTextContents(),['1','2'])
  const camera = await page.evaluate(()=>viewer.camera())
  const plan = JSON.parse(files.get('scene-plan.json'))
  plan.objects.find(o=>o.id==='lamp').mount.at=[-.43,-.18]
  files.set('scene-plan.json',JSON.stringify(plan))
  const next = await publish()
  await show(next)
  assert.equal(await page.evaluate(()=>window.scene.meta.id),next.id)
  assert.equal(await page.evaluate(()=>window.scene.selected),'lamp')
  assert.deepEqual(await page.evaluate(()=>window.scene.selection),['lamp','journal'])
  await page.evaluate(()=>viewer.select(['journal']))
  await page.waitForFunction(()=>window.scene.selected==='journal')
  assert.deepEqual(await markers.allTextContents(),['1'])
  const restored = await page.evaluate(()=>viewer.camera())
  assert.deepEqual(restored.target,camera.target)
  assert.ok(restored.eye.every((value,i)=>Math.abs(value-camera.eye[i])<1e-6))
  files.set('scene.js','export function buildScene(){throw Error("bad stage")}')
  await show(await publish())
  assert.match(await page.evaluate(()=>window.statusInfo.error),/bad stage/)
  assert.equal(await page.locator('iframe').count(),1)
  assert.equal(await page.evaluate(()=>window.scene.meta.id),next.id)
  await page.evaluate(()=>viewer.destroy())
  assert.equal(await page.locator('iframe').count(),0)
})

test('Studio shares assets across revisions and releases them when the last reference expires',async()=>{
  const files=await starterFiles('procedural','general')
  const studio=createStudio(3500000)
  const publish=async (value,label)=>{
    files.set('public/texture.png',Buffer.alloc(1000000,value))
    files.set('scene.js',files.get('scene.js')+'\n')
    return studio.publish('room',()=>projectSnapshot(files),'scene',label,new AbortController().signal)
  }
  await publish(0,'initial')
  await publish(0,'same assets')
  assert.equal(studio.history('room').length,2)
  await publish(1,'different assets')
  assert.deepEqual(studio.history('room').map(s=>s.number),[3])
  await publish(1,'next edit')
  assert.deepEqual(studio.history('room').map(s=>s.number),[3,4])
})

test('Studio grid aligns default FOV to 45 degrees and renders a 1.7m human scale reference',async t=>{
  assert.equal(defaultFov,45)
  const browser = await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']})
  t.after(()=>browser.close())
  const page = await browser.newPage()
  const result = await build({entryPoints:['studio/grid.js'],format:'iife',globalName:'studioGrid',bundle:true,write:false})
  await page.setContent('<canvas style="width:480px;height:360px;color:#111"></canvas>')
  await page.addScriptTag({content:result.outputFiles[0].text})
  await page.evaluate(()=>{
    window.drawnTexts = []
    const origFillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function(text, ...rest) {
      window.drawnTexts.push(String(text))
      return origFillText.call(this, text, ...rest)
    }
    window.poses = []
    window.disposeGrid = studioGrid.createGrid(document.querySelector('canvas'), pose => window.poses.push(pose))
  })
  await page.waitForFunction(()=>window.drawnTexts.includes('1.7m'))
  const texts = await page.evaluate(()=>window.drawnTexts)
  assert.ok(texts.includes('1.7m'))
  await page.mouse.move(240,180)
  await page.mouse.down()
  await page.mouse.move(160,160,{steps:4})
  await page.mouse.up()
  await page.waitForFunction(()=>window.poses.length > 0)
  const pose = await page.evaluate(()=>window.poses.at(-1))
  assert.equal(pose.fov,45)
  await page.evaluate(()=>window.disposeGrid())
})

test('Studio TransformControls drag writes back mount.at and turn to scene-plan.json without SSE reload',async t=>{
  const browser = await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH,chromiumSandbox:true,
    args:['--enable-unsafe-swiftshader']})
  t.after(()=>browser.close())
  const page = await browser.newPage({viewport:{width:960,height:640}})
  const files = await starterFiles('procedural','interior')
  // Add a wall-mounted front-face plaque alongside the top-mounted lamp to verify multi-face math.
  const initialPlan = JSON.parse(files.get('scene-plan.json'))
  initialPlan.objects.push(
    {id:'wall_back', placementRole:'foundation'},
    {id:'plaque', mount:{on:'wall_back', face:'front', from:'back', at:[0.1, -0.2], turn:25}}
  )
  files.set('scene-plan.json', JSON.stringify(initialPlan, null, 2))
  files.set('scene.js', String(files.get('scene.js')).replace(
    'scene.add(table.body,lamp)',
    `const wallBack = new T.Mesh(new T.BoxGeometry(3, 2, 0.2), new T.MeshStandardMaterial({color:'#ddd'}))
     wallBack.name = 'wall_back'
     wallBack.position.set(0, 1.2, -1.8)
     const plaque = new T.Mesh(new T.BoxGeometry(0.4, 0.3, 0.05), new T.MeshStandardMaterial({color:'#b85'}))
     plaque.name = 'plaque'
     scene.add(table.body, lamp, wallBack, plaque)`
  ))

  const signal = new AbortController().signal
  const project = {
    directory:'room',
    signal,
    read:()=>projectSnapshot(files),
    async writeMount(id, {at, turn}) {
      const plan = JSON.parse(files.get('scene-plan.json'))
      const obj = plan.objects.find(o=>o.id===id)
      if (!obj?.mount) throw new Error('Object is not mounted: '+id)
      const clean = (v,d)=>{ const n=Number(v.toFixed(d)); return Object.is(n,-0)?0:n }
      obj.mount = {...obj.mount, at:[clean(at[0],4), clean(at[1],4)], turn:clean(turn ?? 0, 2)}
      validatePlan(plan)
      files.set('scene-plan.json', JSON.stringify(plan, null, 2))
      return {scene:projectSnapshot(files), mount:obj.mount}
    }
  }
  const {studio, request} = setup(t, id => id==='a' ? project : null)
  const published = await studio.publish('a', ()=>project.read(), 'room', 'layout', signal)
  assert.ok(published.mounts.lamp && published.mounts.plaque)

  // Open SSE stream to assert POST /mount does NOT emit a reload event.
  const sseChunks = []
  const sseRes = await request('/threejs-studio/events?session=a')
  sseRes.write = chunk => sseChunks.push(chunk)
  t.after(() => sseRes.emit('close'))
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/') return route.fulfill({contentType:'text/html', body:'<style>body{margin:0}#preview{width:800px;height:560px}#preview iframe{width:100%;height:100%;border:0}</style><div id="preview"></div>'})
    if (['/studio/viewport.js','/shared/studio.js'].includes(url.pathname)) {
      const body = await readFile(new URL('..'+url.pathname, import.meta.url))
      return route.fulfill({contentType:'text/javascript', body})
    }
    if (url.pathname === '/threejs-studio/snapshot') {
      const {data} = await request(url.href)
      return route.fulfill({contentType:'application/json', body:data})
    }
    if (url.pathname === '/threejs-studio/mount' && route.request().method() === 'POST') {
      const postBody = JSON.parse(route.request().postData() || '{}')
      const res = await request(url.href, true, postBody)
      return route.fulfill({status:res.status, contentType:'application/json', body:res.data || '{}'})
    }
    return route.abort()
  })

  await page.goto('https://studio.invalid/')
  await page.evaluate(async () => {
    const {createViewport} = await import('/studio/viewport.js')
    window.transforms = []
    window.viewer = createViewport(
      document.querySelector('#preview'),
      state => window.scene = state,
      status => window.statusInfo = status,
      ev => window.transforms.push(ev)
    )
  })
  await page.evaluate(meta => window.viewer.show('a', meta), published)
  await page.waitForFunction(() => !window.statusInfo.loading)
  await page.evaluate(() => { window.viewer.view('desk'); window.viewer.select('lamp'); window.viewer.setTransformMode('translate') })
  await page.waitForFunction(() => window.scene?.selected === 'lamp')
  await page.waitForTimeout(80)

  // Compute screen coordinates for the X-axis TransformControls handle on `lamp`.
  const frameEl = page.frameLocator('iframe')
  const box = await page.locator('iframe').boundingBox()
  const handleScreen = await frameEl.locator('canvas').evaluate(canvas => {
    const {THREE:T, camera, scene} = window.studio.getRenderState()
    const lamp = scene.getObjectByName('lamp')
    const wp = lamp.getWorldPosition(new T.Vector3())
    const dist = wp.distanceTo(camera.position)
    const factor = dist * 1.9 * Math.tan(Math.PI * camera.fov / 360)
    const offset = 0.35 * factor / 4
    const p1 = wp.clone().add(new T.Vector3(offset, 0, 0)).project(camera)
    const rect = canvas.getBoundingClientRect()
    return {
      startX: rect.left + (p1.x + 1) * rect.width / 2,
      startY: rect.top + (1 - p1.y) * rect.height / 2,
      endX: rect.left + (p1.x + 1) * rect.width / 2 + 70,
      endY: rect.top + (1 - p1.y) * rect.height / 2
    }
  })

  const origLampAt = [...published.mounts.lamp.at]
  await page.mouse.move(box.x + handleScreen.startX, box.y + handleScreen.startY)
  await page.mouse.down()
  await page.mouse.move(box.x + handleScreen.endX, box.y + handleScreen.endY, {steps:6})
  await page.mouse.up()
  await page.waitForFunction(() => window.transforms.length === 1)

  // Selection must remain intact after releasing gizmo handle (pointerup guard).
  assert.deepEqual(await page.evaluate(() => window.scene.selection), ['lamp'])
  const dragged = await page.evaluate(() => window.transforms[0])
  assert.equal(dragged.id, 'lamp')
  assert.ok(Math.hypot(dragged.mount.at[0] - origLampAt[0], dragged.mount.at[1] - origLampAt[1]) > 0.03)

  // Persist via POST /threejs-studio/mount and verify snapshot + scene-plan.json sync without SSE reload.
  const saveRes = await page.evaluate(async ({id, mount, snapId}) => {
    const res = await fetch('/threejs-studio/mount?session=a&id=' + snapId, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id, at:mount.at, turn:mount.turn})
    })
    return {status:res.status, body:await res.json()}
  }, {id:'lamp', mount:dragged.mount, snapId:published.id})
  assert.equal(saveRes.status, 200)
  assert.deepEqual(saveRes.body.mount.at, studio.history('a')[0].mounts.lamp.at)
  const savedPlan = JSON.parse(files.get('scene-plan.json'))
  assert.deepEqual(savedPlan.objects.find(o=>o.id==='lamp').mount.at, saveRes.body.mount.at)
  assert.equal(studio.history('a')[0].revision, saveRes.body.revision)
  assert.equal(sseChunks.length, 0)

  // Verify front-face wall-mounted plaque drag preserves turn=25 and updates [u, v].
  await page.evaluate(() => { window.viewer.view('overview'); window.viewer.select('plaque'); window.viewer.setTransformMode('translate') })
  await page.waitForFunction(() => window.scene?.selected === 'plaque')
  await page.waitForTimeout(80)
  const plaqueHandle = await frameEl.locator('canvas').evaluate(canvas => {
    const {THREE:T, camera, scene} = window.studio.getRenderState()
    const plaque = scene.getObjectByName('plaque')
    const wp = plaque.getWorldPosition(new T.Vector3())
    const dist = wp.distanceTo(camera.position)
    const factor = dist * 1.9 * Math.tan(Math.PI * camera.fov / 360)
    const offset = 0.35 * factor / 4
    const p1 = wp.clone().add(new T.Vector3(offset, 0, 0)).project(camera)
    const rect = canvas.getBoundingClientRect()
    return {
      startX: rect.left + (p1.x + 1) * rect.width / 2,
      startY: rect.top + (1 - p1.y) * rect.height / 2,
      endX: rect.left + (p1.x + 1) * rect.width / 2 + 55,
      endY: rect.top + (1 - p1.y) * rect.height / 2
    }
  })
  await page.mouse.move(box.x + plaqueHandle.startX, box.y + plaqueHandle.startY)
  await page.mouse.down()
  await page.mouse.move(box.x + plaqueHandle.endX, box.y + plaqueHandle.endY, {steps:5})
  await page.mouse.up()
  await page.waitForFunction(() => window.transforms.length === 2)
  const plaqueDrag = await page.evaluate(() => window.transforms[1])
  assert.equal(plaqueDrag.id, 'plaque')
  assert.ok(Math.abs(plaqueDrag.mount.at[0] - 0.1) > 0.03)
  assert.ok(Math.abs(plaqueDrag.mount.turn - 25) < 0.1, 'expected turn~25, got '+plaqueDrag.mount.turn)

  // Endpoint admission & validation checks
  const mountUrl = '/threejs-studio/mount?session=a&id=' + published.id
  assert.equal((await request(mountUrl, false, {id:'lamp', at:[0,0], turn:0})).status, 401)
  assert.equal((await request(mountUrl, true, {id:'lamp', at:[0], turn:0})).status, 400)
  assert.equal((await request(mountUrl, true, {id:'shell', at:[0,0], turn:0})).status, 400)
  assert.equal((await request('/threejs-studio/mount?session=a&id=missing', true, {id:'lamp', at:[0,0], turn:0})).status, 404)
  await page.evaluate(() => window.viewer.destroy())
})

test('Studio bundles Draco and Meshopt models with /__draco/draco_decoder.js under viewport CSP',async t=>{
  const plainFiles = await starterFiles('assets','interior')
  const plainBundle = await bundleScene({files:new Map([...plainFiles].map(([k,v])=>[k,Buffer.from(v)]))})
  assert.equal(plainBundle.assets['/__draco/draco_decoder.js'], undefined)

  // Genuine Draco 2.2 sequential triangle + genuine EXT_meshopt_compression triangle
  const dracoPayload = Buffer.from([
    0x44, 0x52, 0x41, 0x43, 0x4f, 2, 2, 1, 0, 0, 0,
    1, 3, 1, 0, 1, 2,
    1, 1, 0, 9, 3, 0, 0, 0,
    ...Buffer.from(Float32Array.from([-0.4, 0, 0, 0.4, 0, 0, 0, 0.8, 0]).buffer)
  ])
  const dracoGltf = {
    asset:{version:'2.0'},
    extensionsUsed:['KHR_draco_mesh_compression'],
    extensionsRequired:['KHR_draco_mesh_compression'],
    scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}, extensions:{KHR_draco_mesh_compression:{bufferView:0, attributes:{POSITION:0}}}}]}],
    buffers:[{uri:'data:application/octet-stream;base64,'+dracoPayload.toString('base64'), byteLength:dracoPayload.length}],
    bufferViews:[{buffer:0, byteLength:dracoPayload.length}],
    accessors:[{componentType:5126, type:'VEC3', count:3, min:[-0.4, 0, 0], max:[0.4, 0.8, 0]}]
  }
  const meshoptPos = Buffer.from(Float32Array.from([-0.3, 0, -0.3, 0.3, 0, -0.3, 0, 0.6, 0.3]).buffer)
  const meshoptIdx = Buffer.from([0xe1, 0xfe, ...new Array(17).fill(0)])
  const meshoptBin = Buffer.concat([meshoptPos, meshoptIdx])
  const meshoptGltf = {
    asset:{version:'2.0'},
    extensionsUsed:['EXT_meshopt_compression'],
    extensionsRequired:['EXT_meshopt_compression'],
    scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}, indices:1}]}],
    buffers:[
      {uri:'data:application/octet-stream;base64,'+meshoptBin.toString('base64'), byteLength:meshoptBin.length},
      {byteLength:6, extensions:{EXT_meshopt_compression:{fallback:true}}}
    ],
    bufferViews:[
      {buffer:0, byteOffset:0, byteLength:meshoptPos.length},
      {buffer:1, byteLength:6, extensions:{EXT_meshopt_compression:{buffer:0, byteOffset:meshoptPos.length, byteLength:meshoptIdx.length, byteStride:2, count:3, mode:'TRIANGLES'}}}
    ],
    accessors:[
      {bufferView:0, componentType:5126, type:'VEC3', count:3, min:[-0.3, 0, -0.3], max:[0.3, 0.6, 0.3]},
      {bufferView:1, componentType:5123, type:'SCALAR', count:3, min:[0], max:[2]}
    ]
  }
  const files = await starterFiles('assets','interior')
  const dracoJson = {asset:{id:'draco_tri', kind:'model', resolution:'1k'}, gltf:dracoGltf}
  const meshoptJson = {asset:{id:'meshopt_tri', kind:'model', resolution:'1k'}, gltf:meshoptGltf}
  files.set('public/assets/polyhaven/draco_tri/1k.json', JSON.stringify(dracoJson))
  files.set('public/assets/polyhaven/meshopt_tri/1k.json', JSON.stringify(meshoptJson))
  const plan = JSON.parse(files.get('scene-plan.json'))
  plan.objects.push({id:'draco_mesh', mount:{on:'floor', at:[-1, 0.5]}}, {id:'meshopt_mesh', mount:{on:'floor', at:[1, 0.5]}})
  files.set('scene-plan.json', JSON.stringify(plan))
  files.set('scene.js', "import {loadModel} from './external-assets.js'\n" + String(files.get('scene.js'))
    .replace('export function buildScene', 'export async function buildScene')
    .replace('scene.add(table.body,lamp)', `
      const dracoMesh = await loadModel('/assets/polyhaven/draco_tri/1k.json', {name:'draco_mesh', heightMeters:0.8, baseContact:true})
      const meshoptMesh = await loadModel('/assets/polyhaven/meshopt_tri/1k.json', {name:'meshopt_mesh', heightMeters:0.6, baseContact:true})
      scene.add(table.body, lamp, dracoMesh, meshoptMesh)`))

  const bundled = await bundleScene({files:new Map([...files].map(([k,v])=>[k,Buffer.from(v)]))})
  assert.ok(bundled.assets['/__draco/draco_decoder.js']?.startsWith('data:text/javascript;base64,'))

  const browser = await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH,chromiumSandbox:true,
    args:['--enable-unsafe-swiftshader']})
  t.after(()=>browser.close())
  const page = await browser.newPage()
  const {studio, request} = setup(t)
  const meta = await studio.publish('a', ()=>projectSnapshot(files), 'room', 'models', new AbortController().signal)
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/') return route.fulfill({contentType:'text/html', body:'<div id="preview" style="width:640px;height:480px"></div>'})
    if (['/studio/viewport.js','/shared/studio.js'].includes(url.pathname)) {
      const body = await readFile(new URL('..'+url.pathname, import.meta.url))
      return route.fulfill({contentType:'text/javascript', body})
    }
    if (url.pathname !== '/threejs-studio/snapshot') return route.abort()
    const {data} = await request(url.href)
    return route.fulfill({contentType:'application/json', body:data})
  })
  await page.goto('https://studio.invalid/')
  await page.evaluate(async () => {
    const {createViewport} = await import('/studio/viewport.js')
    window.viewer = createViewport(document.querySelector('#preview'), state=>window.scene=state, status=>window.statusInfo=status)
  })
  await page.evaluate(m => window.viewer.show('a', m), meta)
  await page.waitForFunction(() => !window.statusInfo.loading)
  assert.equal(await page.evaluate(() => window.statusInfo.error), undefined)
  assert.ok(await page.frameLocator('iframe').locator('canvas').evaluate(() => {
    const {scene} = window.studio.getRenderState()
    return Boolean(scene.getObjectByName('draco_mesh') && scene.getObjectByName('meshopt_mesh'))
  }))
  await page.evaluate(() => window.viewer.destroy())
})

test('Studio title bar clears DSH collapsed-sidebar leading controls without double-indenting web drawer',async t=>{
  const css = await readFile(new URL('../studio/studio.css', import.meta.url), 'utf8')
  const browser = await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH,chromiumSandbox:true,
    args:['--enable-unsafe-swiftshader']})
  t.after(()=>browser.close())
  const page = await browser.newPage({viewport:{width:1024,height:640}})
  await page.setContent(`<!doctype html>
    <style>
      body{margin:0}
      .frame{position:relative;height:640px}
      html[data-platform=darwin]{--dsh-frame-top-clearance:48px}
      [data-platform=darwin] .frame[data-sidebar-collapsed]{--dsh-frame-leading-clearance:160px}
      [data-platform=darwin][data-fullscreen] .frame[data-sidebar-collapsed]{--dsh-frame-leading-clearance:84px}
      .frame[data-sidebar-drawer]{--dsh-frame-leading-clearance:84px}
      html:not([data-platform]) .frame[data-sidebar-drawer]{--dsh-frame-leading-clearance:48px}
      .frame[data-sidebar-drawer] .main[data-global-panel]{padding-top:max(0px, calc(48px - var(--dsh-frame-top-clearance,0px)))}
      .leading{position:absolute;top:11px;left:88px;width:64px;height:28px}
      [data-platform=darwin][data-fullscreen] .leading,.frame[data-sidebar-drawer] .leading{left:12px}
      [data-platform=darwin] .frame[data-sidebar-drawer]{--dsh-frame-leading-clearance:160px}
      [data-platform=darwin] .frame[data-sidebar-drawer] .leading{left:88px}
      [data-platform=darwin][data-fullscreen] .frame[data-sidebar-drawer]{--dsh-frame-leading-clearance:84px}
      [data-platform=darwin][data-fullscreen] .frame[data-sidebar-drawer] .leading{left:12px}
      ${css}
    </style>
    <div class="frame" id="frame">
      <div class="main" data-global-panel="true">
        <div class="three-studio">
          <div class="studio-title" data-window-drag="">
            <strong>Three.js Studio</strong>
            <button>Back to chat</button>
          </div>
        </div>
      </div>
      <div class="leading" id="leading"></div>
    </div>`)

  const measure = async ({platform, fullscreen, collapsed, drawer}) => page.evaluate(({platform, fullscreen, collapsed, drawer}) => {
    const html = document.documentElement
    if (platform) html.dataset.platform = platform
    else delete html.dataset.platform
    if (fullscreen) html.dataset.fullscreen = ''
    else delete html.dataset.fullscreen
    const frame = document.getElementById('frame')
    if (collapsed) frame.dataset.sidebarCollapsed = ''
    else delete frame.dataset.sidebarCollapsed
    if (drawer) frame.dataset.sidebarDrawer = ''
    else delete frame.dataset.sidebarDrawer
    const titleBar = document.querySelector('.studio-title').getBoundingClientRect()
    const heading = document.querySelector('.studio-title strong').getBoundingClientRect()
    const leading = document.getElementById('leading').getBoundingClientRect()
    return {titleBar, heading, leading}
  }, {platform, fullscreen, collapsed, drawer})

  // macOS Desktop windowed + sidebar collapsed
  const darwinWindowed = await measure({platform:'darwin', fullscreen:false, collapsed:true, drawer:false})
  assert.ok(darwinWindowed.heading.left >= darwinWindowed.leading.right + 8)
  assert.equal(darwinWindowed.heading.left, 160)
  assert.ok(darwinWindowed.titleBar.height >= 48)

  // macOS Desktop fullscreen + sidebar collapsed (matches user report)
  const darwinFullscreen = await measure({platform:'darwin', fullscreen:true, collapsed:true, drawer:false})
  assert.ok(darwinFullscreen.heading.left >= darwinFullscreen.leading.right + 8)
  assert.equal(darwinFullscreen.heading.left, 84)
  assert.ok(darwinFullscreen.titleBar.height >= 48)

  // macOS Desktop expanded sidebar
  const darwinExpanded = await measure({platform:'darwin', fullscreen:false, collapsed:false, drawer:false})
  assert.equal(darwinExpanded.heading.left, 14)

  // Web narrow drawer (host already applies 48px top padding to [data-global-panel])
  const webDrawer = await measure({platform:null, fullscreen:false, collapsed:true, drawer:true})
  assert.ok(webDrawer.titleBar.top >= webDrawer.leading.bottom)
  assert.equal(webDrawer.heading.left, 14)

  // macOS Desktop narrow drawer (host top padding is 0px, so leading clearance still applies)
  const darwinDrawer = await measure({platform:'darwin', fullscreen:false, collapsed:true, drawer:true})
  assert.equal(darwinDrawer.titleBar.top, 0)
  assert.equal(darwinDrawer.heading.left, 160)
})
