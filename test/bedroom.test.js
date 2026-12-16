import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { inspectBedroom } from '../src/bedroom.js'
import { starterPlan, starterFiles, projectSnapshot } from '../src/project.js'
import { inspect } from '../src/browser.js'

test('the bedroom starter verifies in the real viewer; the door, lamp, handle and textiles are checked independently', async()=>{
  const files=await starterFiles('procedural','bedroom')
  const snapshot=()=>projectSnapshot(new Map([...files].map(([k,v])=>[k,Buffer.from(v)])))
  const config={executablePath:process.env.CHROME_PATH}
  const good=await inspect({...snapshot(),config})
  assert.deepEqual(good.errors,[])
  assert.equal(good.status,'passed',JSON.stringify(good.summary))
  const source=files.get('scene.js').replace('  const lamp=new',`
  box(shell,'wall_across_opening',e.center,1,-z,e.width,2,.12,wall)
  scene.attach(door.getObjectByName('handle'))
  const lamp=new`).replace('lamp.position.set(0,h,0)','lamp.position.set(0,h-.3,0)')
    .replace("box(bed,'sleep_pillow',","const pillow=box(bed,'sleep_pillow',")
    .replace("  box(bed,'throw_top',0,.5475", "  pillow.rotation.x=.3\n  box(bed,'throw_top',0,.61")
  const plan=JSON.parse(files.get('scene-plan.json'))
  plan.bedroom.foliage=[{object:'test_plant',on:'test_shelf'}]
  files.set('scene-plan.json',JSON.stringify(plan))
  files.set('scene.js',source.replace('  windowLight(scene,',`
  box(shell,'test_shelf',-1.9,1.1,0,.3,.06,.40,oak)
  const plant=new T.Group()
  plant.name='test_plant'
  plant.position.set(-1.9,1.1,0)
  shell.add(plant)
  for (const opaque of [true,false]) {
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d')
    if (opaque) ctx.fillRect(0,0,canvas.width,canvas.height)
    const leaf=new T.Mesh(new T.PlaneGeometry(.16,.20),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),alphaTest:.5}))
    plant.add(leaf)
  }
  windowLight(scene,`))
  const broken=await inspect({...snapshot(),config})
  assert.deepEqual(broken.errors,[])
  assert.equal(broken.checked.bedroom.measurements.find(m=>m.object==='test_plant')?.leavesInside,1)
  const kinds=broken.issues.map(i=>i.kind)
  for(const k of ['bedroom_handle_detached','bedroom_doorway_blocked','bedroom_ceiling_fixture_detached','bedroom_sleep_pillow_tilt','bedroom_fabric_contact'])
    assert.ok(kinds.includes(k),k+': '+kinds)
})

test('the inspector flags a missing ceiling lamp and an inside-only route',async()=>{
  const plan=await starterPlan('procedural','bedroom')
  plan.route=[[0,0],[0,1]]
  globalThis.window={__dshRenderState:{THREE:T,scene:new T.Scene()}}
  try {
    const {issues}=inspectBedroom(plan)
    assert.ok(issues.some(i=>i.kind==='bedroom_route_misses_threshold'))
    assert.ok(issues.some(i=>i.kind==='bedroom_ceiling_fixture_missing'))
  } finally {delete globalThis.window}
})
