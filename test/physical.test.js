import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {inspectPhysical} from '../src/physical.js'

function box(parent,name,x,y,z,w,h,d) {
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d))
  mesh.name=name
  mesh.position.set(x,y,z)
  parent.add(mesh)
  return mesh
}
function cabinet() {
  const scene=new T.Scene(), cabinet=new T.Group()
  cabinet.name='cabinet'
  scene.add(cabinet)
  const foot=box(cabinet,'',0,0.38,0,1.5,0.76,0.5)
  foot.userData.mountContact='base'
  const top=box(cabinet,'top',0,0.79,0,1.5,0.06,0.5)
  const sleeve=box(cabinet,'sleeve',0,0.827,0,0.31,0.014,0.31)
  const amp=new T.Group(); amp.name='amp'; cabinet.add(amp)
  box(amp,'case',0,0.882,0,0.46,0.12,0.28)
  const objects=[{id:'cabinet',solid:true},{id:'top'}]
  return {scene,cabinet,top,sleeve,amp,objects,check:()=>inspectPhysical({state:{THREE:T,scene},plan:{objects}})}
}
test('old furniture exposes overlap inside a shared parent, including a contained sleeve',()=>{
  const {check}=cabinet()
  assert.ok(check().review.some(r=>r.kind==='internal_overlap' && r.parts.includes('sleeve') && r.parts.includes('case')))
})
test('independent pieces collide even under one rotated parent, but may stand beside or on one another',()=>{
  const {objects,cabinet:body,check,amp}=cabinet()
  body.rotation.y=0.43
  objects.push({id:'amp',supportedBy:'top'},{id:'sleeve',supportedBy:'top'})
  assert.ok(check().issues.some(r=>r.kind==='interpenetration' && r.parts.includes('case') && r.parts.includes('sleeve')))
  amp.position.y=0.012
  assert.deepEqual(check().issues,[])
  amp.position.set(0.46,0,0)
  assert.deepEqual(check().issues,[])
})
test('floating panel and handle are reported as one detached island; a real drawer box bridges the gap',()=>{
  const {cabinet:body,objects,check}=cabinet()
  const panel=box(body,'front',0,0.70,0.34,0.42,0.15,0.02)
  box(body,'pull',0,0.70,0.355,0.08,0.02,0.02)
  assert.ok(check().issues.some(r=>r.kind==='detached_component' && r.parts.includes(panel.name)))
  box(body,'drawer_box',0,0.70,0.29,0.4,0.12,0.08)
  objects.push({id:'front',joinedTo:'drawer_box'},{id:'drawer_box',joinedTo:'cabinet'})
  assert.ok(!check().issues.some(r=>r.kind==='detached_component' || r.kind==='disconnected_joint'))
  panel.position.z+=0.09
  assert.ok(check().issues.some(r=>r.kind==='disconnected_joint' && r.object==='front'))
})

test('rotated parallel pieces can have overlapping world bounds and separated solid geometry',()=>{
  const scene=new T.Scene()
  const a=box(scene,'first',0,1,0,1.0,0.4,0.05)
  const b=box(scene,'second',0.1,1,0.1,1.0,0.4,0.05)
  a.rotation.y=b.rotation.y=Math.PI/4
  const plan={objects:[{id:'first',placementRole:'free'},{id:'second',joinedTo:'first'}]}
  const audit=()=>inspectPhysical({state:{THREE:T,scene},plan})
  assert.ok(audit().issues.some(r=>r.kind==='disconnected_joint'))
  delete plan.objects[1].joinedTo
  assert.equal(audit().issues.length,0)
  b.position.copy(a.position)
  assert.ok(audit().issues.some(r=>r.kind==='interpenetration'))
})

test('a hollow mesh does not turn its empty center into a collision; an open sheet has no solid volume',()=>{
  const scene=new T.Scene()
  const ring=new T.Mesh(new T.TorusGeometry(0.5,0.06,8,24))
  ring.name='ring'
  scene.add(ring)
  box(scene,'center',0,0,0,0.1,0.1,0.1)
  const plan={objects:[{id:'center',placementRole:'free'},{id:'ring',placementRole:'free'}]}
  const audit=()=>inspectPhysical({state:{THREE:T,scene},plan})
  assert.deepEqual(audit().issues,[])
  scene.children[1].position.x=0.5
  assert.ok(audit().issues.some(i=>i.kind==='interpenetration'))
  ring.geometry=new T.PlaneGeometry(2,2)
  assert.deepEqual(audit().issues,[])
})

test('declaring a joint alone does not anchor floating furniture',()=>{
  const scene=new T.Scene()
  box(scene,'leg',0,3,0,0.3,0.3,0.3)
  box(scene,'rail',0,3.3,0,0.3,0.3,0.3)
  const result=inspectPhysical({state:{THREE:T,scene},plan:{objects:[{id:'leg',joinedTo:'rail'},{id:'rail'}]}})
  assert.ok(result.review.some(r=>r.kind==='unanchored_joint'))
})

test('viewer keeps glass shadow overrides, writes content on a note, and renders a same-camera fixture comparison',async()=>{
  const {starterFiles,projectSnapshot}=await import('../src/project.js')
  const {inspect}=await import('../src/browser.js')
  const {shotFilename}=await import('../src/preview.js')
  const files=await starterFiles('procedural','interior')
  const plan=JSON.parse(files.get('scene-plan.json'))
  plan.views=plan.views.slice(0,1)
  files.set('scene-plan.json',JSON.stringify(plan))
  files.set('scene.js',files.get('scene.js').replace('scene.add(table.body,lamp)',`scene.add(table.body,lamp)
    const note=kit.writtenNote(['工单 017','检查唱针'])
    const canvas=note.material.map.image
    const bytes=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
    if (!bytes.some((value,index)=>index%4===0 && value<100)) throw new Error('Note has no ink')
    const glass=new T.Mesh(new T.PlaneGeometry(0.1,0.1),new T.MeshBasicMaterial({transparent:true,opacity:0.1}))
    glass.position.set(0,1,0); glass.castShadow=false; glass.receiveShadow=false
    glass.userData.sky=true
    scene.add(glass)
    const bulb=new T.PointLight(0xffffff,18,8); bulb.position.set(0,1.5,-2); bulb.userData.lightRole='fixture';scene.add(bulb)
    scene.onBeforeRender=()=>{ if (glass.castShadow || glass.receiveShadow) throw new Error('Glass shadows overwritten') }`))
  const snapshot=projectSnapshot(new Map([...files].map(([p,v])=>[p,Buffer.from(v)])))
  const result=await inspect({...snapshot,preview:true,previewPass:'lighting'})
  assert.deepEqual(result.errors,[])
  const [on,off]=result.shots
  assert.equal(on.fov,plan.views[0].fov)
  assert.equal(off.fov,on.fov)
  assert.ok(on.renderStats.draws > 1)
  assert.deepEqual(on.eye,off.eye)
  assert.deepEqual(on.target,off.target)
  assert.equal(off.fixturesDisabled,2)
  assert.equal(shotFilename(off),off.id+'.fixtures-off.png')
  assert.ok(!on.data.equals(off.data))
})

test('negative box spans identify the source of inflated trim without penalizing mirrored transforms',()=>{
  const scene=new T.Scene()
  const bench=new T.Group()
  bench.name='bench'
  scene.add(bench)
  for (const x of [-2,2]) {
    const rail=new T.Mesh(new RoundedBoxGeometry(.018,.055,-.95,3,.004))
    rail.position.x=x
    bench.add(rail)
  }
  box(bench,'body',0,0,0,.4,.5,.6).scale.x=-1
  const report=inspectPhysical({state:{THREE:T,scene},plan:{objects:[{id:'bench'}]}})
  const review=report.review.filter(r=>r.kind==='negative_box_dimension')
  assert.equal(review.length,1)
  assert.equal(review[0].object,'bench')
  assert.equal(review[0].axis,'depth')
  assert.equal(review[0].occurrences,2)
  assert.equal(review[0].value,-.95)
  assert.deepEqual(report.issues,[])
})
