import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { EventEmitter } from 'node:events'
import { chromium } from 'playwright-core'
import { build } from 'esbuild-wasm'
import { starterFiles, projectSnapshot } from '../src/project.js'
import { createStudio } from '../src/studio.js'
import { studioProjects } from '../src/studio-projects.js'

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
  async function request(url,auth=true,body) {
    const response = Object.assign(new EventEmitter(),{
      setHeader(){},
      writeHead(status){this.status=status;return this},
      write(data){this.data=data},
      end(data){this.data=data}
    })
    await handler({url,auth,method:body?'POST':'GET',headers:{'content-type':'application/json'},
      async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body))}
    },response)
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
