import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createMounting} from '../examples/bedroom/mounts.js'
import {defaultFovForView} from '../examples/bedroom/viewer.js'
import {createKit} from '../examples/bedroom/kit.js'
import {buildDocument} from '../src/document.js'
import {inspect} from '../src/browser.js'
import {starterFiles} from '../src/project.js'

const mesh = (name,geometry) => Object.assign(new T.Mesh(geometry,new T.MeshStandardMaterial()),{name})
const near = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-5,'expected '+expected+'; got '+actual)
function layout(scene,objects) {
  const plan={objects}
  const named=new Map()
  scene.traverse(o=>{if(o.name) named.set(o.name,o)})
  const engine=createMounting(T)
  const update=engine.bind(scene,plan,named)
  update()
  return {update,check:()=>engine.inspect(scene,plan)}
}

test('a lamp follows the real table top, including a 10 cm lift and a 30 degree rotation',()=>{
  const scene=new T.Scene(), table=new T.Group()
  const top=mesh('top',new T.BoxGeometry(1.5,0.06,0.8))
  const lamp=createKit(null).tableLamp()
  lamp.name='lamp'
  table.add(top)
  table.position.set(2,0.8,-1)
  scene.add(table,lamp)
  const {update,check}=layout(scene,[{id:'lamp',mount:{on:'top',at:[0.3,-0.1]}}])
  table.position.y+=0.1
  table.rotation.y=Math.PI/6
  top.scale.y=2
  update()
  const expected=top.localToWorld(new T.Vector3(0.3,0.03,-0.1))
  near(lamp.position.distanceTo(expected),0)
  near(lamp.scale.y,1)
  near(check().measurements[0].gapMeters,0)
})

test('a mount on a wall or ceiling keeps the chosen face against the support',()=>{
  for (const [face,from,axis,sign] of [['front','back','z',1],['bottom','top','y',-1]]) {
    const scene=new T.Scene(), support=mesh('support',new T.BoxGeometry(4,2,0.3))
    const part=mesh('part',new T.BoxGeometry(0.3,0.4,0.2))
    scene.add(support,part)
    const {check}=layout(scene,[{id:'part',mount:{on:'support',face,from}}])
    const box=new T.Box3().setFromObject(part)
    const contact=sign===1 ? box.min[axis] : box.max[axis]
    near(contact,face==='front' ? 0.15 : -1)
    assert.deepEqual(check().issues,[])
  }
})

test('each support point is measured against actual triangles across a hole',()=>{
  const scene=new T.Scene(), support=mesh('rim',new T.RingGeometry(0.35,2,48))
  support.geometry.rotateX(-Math.PI/2)
  const part=mesh('piece',new T.BoxGeometry(0.15,0.2,0.15))
  scene.add(support,part)
  const result=layout(scene,[{id:'piece',mount:{on:'rim'}}]).check()
  assert.equal(result.issues[0].kind,'mount_outside_surface')
})

test('an indirect cycle through the scene hierarchy is rejected',()=>{
  const scene=new T.Scene(), a=new T.Group(), b=new T.Group()
  a.name='a'; b.name='b'
  a.add(mesh('a_top',new T.BoxGeometry()))
  b.add(mesh('b_top',new T.BoxGeometry()))
  scene.add(a,b)
  assert.throws(()=>layout(scene,[{id:'a',mount:{on:'b_top'}},{id:'b',mount:{on:'a_top'}}]),/Cyclic mount/)
})

const foundation={id:'floor',placementRole:'foundation'}
const pair=`export function buildScene({THREE:T,scene,kit,plan}) {
  const floor=new T.Mesh(new T.BoxGeometry(5,0.2,5));floor.position.y=-0.1;floor.name='floor'
  const unit=new T.Group();unit.name='unit';scene.add(floor,unit)
  for (const [x,label] of [[-0.5,'left'],[0.5,'right']]) {
    const foot=new T.Mesh(new T.BoxGeometry(0.2,1,0.2))
    foot.position.set(x,0.5+plan.lift[label],0);unit.add(foot)
    if(plan.tag) kit.contact(foot,label)
  }
}`
async function checkPair(row,lift,tag) {
  const plan={mode:'procedural',sceneType:'interior',room:[5,4,5],ground:{surfaces:['floor']},
    route:[],objects:[foundation,row],lift,tag,views:[{id:'main',eye:[2,2,2],target:[0,0.6,0]}]}
  return inspect({...await buildDocument(plan,pair),plan,preview:false})
}
test('missing relations, coarse group checks, lifted feet and correct contacts have distinct outcomes',async()=>{
  const raised={left:0,right:0.3}
  const omitted=await checkPair({id:'unit'},{left:0.3,right:0.3},false)
  assert.equal(omitted.status,'unverified')
  assert.equal(omitted.ok,false)
  const coarse=await checkPair({id:'unit',grounded:true},raised,false)
  assert.equal(coarse.status,'unverified')
  for (const relation of [{mount:{on:'floor'}},{grounded:true}]) {
    const failed=await checkPair({id:'unit',...relation},raised,true)
    assert.equal(failed.status,'failed')
    near(failed.issues.find(i=>i.contact==='right').gapMeters,0.3)
    assert.equal(failed.checked.placements.measurements.length,2)
  }
  const fixed=await checkPair({id:'unit',mount:{on:'floor'}},{left:0,right:0},true)
  assert.equal(fixed.status,'passed')
})
test('the complete indoor starter places the table before the lamp independent of declaration order',async()=>{
  const files=new Map([...await starterFiles('procedural','interior')].map(([name,body])=>[name,Buffer.from(body)]))
  const plan=JSON.parse(files.get('scene-plan.json'))
  plan.objects.reverse()
  files.set('scene-plan.json',Buffer.from(JSON.stringify(plan)))
  const report=await inspect({files,plan,preview:false})
  assert.equal(report.status,'passed',JSON.stringify(report))
  assert.equal(report.checked.placements.measurements.length,6)
})

test('mounts.js exempts decor subtrees while still checking descendants with physical declarations',()=>{
  const scene=new T.Scene()
  const floor=mesh('floor',new T.BoxGeometry(4,0.2,4))
  const decorGroup=new T.Group()
  decorGroup.name='decor_cluster'
  decorGroup.userData.role='decor'
  const anonSoft=mesh('',new T.PlaneGeometry(0.3,0.3))
  anonSoft.userData.softFurnishing=true
  const nestedUnnamed=mesh('',new T.PlaneGeometry(0.5,0.5))
  decorGroup.add(nestedUnnamed)
  const solidChild=mesh('solid_child',new T.BoxGeometry(0.2,0.2,0.2))
  decorGroup.add(solidChild)
  const legacyUnmounted=mesh('legacy_chair',new T.BoxGeometry(0.5,0.5,0.5))
  scene.add(floor,decorGroup,anonSoft,legacyUnmounted)

  const plan={
    objects:[
      {id:'floor',placementRole:'foundation'},
      {id:'solid_child',solid:true}
    ]
  }
  const result=createMounting(T).inspect(scene,plan)
  assert.equal(result.anonymous,0)
  assert.ok(result.exempt.some(e=>e.object==='decor_cluster' && e.role==='decor'))
  assert.ok(result.exempt.some(e=>e.role==='decor' && e.object==='PlaneGeometry'))
  assert.ok(result.unverified.some(u=>u.object==='solid_child' && u.reason==='no_relation'))
  assert.ok(result.unverified.some(u=>u.object==='legacy_chair' && u.reason==='no_relation'))
  assert.ok(!result.unverified.some(u=>u.object==='decor_cluster'))
})

test('defaultFovForView resolves scene/shot defaults and honors explicit view.fov overrides',()=>{
  assert.equal(defaultFovForView({sceneType:'interior'},{id:'main',eye:[0,1.5,4],target:[0,1,0],fov:58}),58)
  assert.equal(defaultFovForView({sceneType:'interior'},{id:'main',eye:[0,1.5,4],target:[0,1,0]}),45)
  assert.equal(defaultFovForView({sceneType:'bedroom'},{id:'overview',eye:[0,1.5,4],target:[0,1,0],shot:'wide'}),48)
  assert.equal(defaultFovForView({sceneType:'interior'},{id:'desk',eye:[0,1.2,2.5],target:[0,0.8,0]}),40)
  assert.equal(defaultFovForView({sceneType:'interior'},{id:'main',eye:[0,1.2,1.5],target:[0,0.8,0]}),40)
  assert.equal(defaultFovForView({sceneType:'cutaway' in {} ? 'interior' : 'interior',cutaway:true},{id:'main',eye:[4,4,4],target:[0,0,0]}),40)
  assert.equal(defaultFovForView({sceneType:'interior',cutaway:{enabled:true}},{id:'detail',eye:[2,2,2],target:[0,0,0]}),38)
  assert.equal(defaultFovForView({sceneType:'interior',cutaway:{enabled:false}},{id:'main',eye:[4,4,4],target:[0,0,0]}),45)
  assert.equal(defaultFovForView({sceneType:'landscape'},{id:'vista',eye:[0,5,15],target:[0,0,0]}),50)
  assert.equal(defaultFovForView({sceneType:'landscape'},{id:'detail',eye:[0,1,2],target:[0,0,0]}),42)
  assert.equal(defaultFovForView({sceneType:'landscape'},{id:'detail',eye:[0,3,6],target:[0,0,0]}),50)
  assert.equal(defaultFovForView({sceneType:'general'},{id:'hero',eye:[0,1,3],target:[0,0,0]}),45)
  assert.equal(defaultFovForView({},{id:'close',eye:[0,1,3],target:[0,0,0]}),40)
})

test('viewer generates neutral PMREM environment fallback when unset and honors default FOV + decor exemptions in Playwright',async()=>{
  const sceneSrc=`export function buildScene({THREE:T,scene}) {
    const floor=new T.Mesh(new T.BoxGeometry(5,0.2,5),new T.MeshStandardMaterial({color:'#8a7a66'}))
    floor.name='floor'; floor.position.y=-0.1
    const box=new T.Mesh(new T.BoxGeometry(0.6,0.6,0.6),new T.MeshStandardMaterial({metalness:0.9,roughness:0.2}))
    box.name='metal_box'; box.position.set(0,0.3,0)
    const decor=new T.Mesh(new T.CylinderGeometry(0.25,0.25,0.2,12,1,true),new T.MeshStandardMaterial({side:T.DoubleSide}))
    decor.name='decor_mat'; decor.userData.role='decor'; decor.position.set(0,0.08,0)
    const light=new T.DirectionalLight('#ffffff',1.5); light.position.set(2,4,2)
    scene.add(floor,box,decor,light)
  }`
  const plan={
    mode:'procedural',sceneType:'interior',room:[5,3,5],ground:{surfaces:['floor']},route:[],
    objects:[
      {id:'floor',placementRole:'foundation'},
      {id:'metal_box',mount:{on:'floor',at:[0,0]}}
    ],
    views:[
      {id:'main',eye:[2,1.6,3],target:[0,0.4,0]},
      {id:'custom',eye:[2,1.6,3],target:[0,0.4,0],fov:55}
    ]
  }
  const doc=await buildDocument(plan,sceneSrc)
  const report=await inspect({...doc,plan,preview:true,previewPass:'review',config:{executablePath:process.env.CHROME_PATH}})
  assert.deepEqual(report.errors,[])
  assert.equal(report.physicalStatus,'passed',JSON.stringify(report.summary))
  assert.equal(report.status,'passed')
  assert.equal(report.checked.physical.lighting.environment,true)
  assert.equal(report.checked.physical.coverage.unresolvedPairs,0)
  assert.ok(report.checked.physical.coverage.exemptedOpenDecor>=1)
  assert.ok(report.checked.placements.exempt.some(e=>e.object==='decor_mat' && e.role==='decor'))
  const mainShot=report.shots.find(s=>s.id==='main' && s.pass==='beauty')
  const customShot=report.shots.find(s=>s.id==='custom' && s.pass==='beauty')
  assert.equal(mainShot.fov,45)
  assert.equal(customShot.fov,55)
})
