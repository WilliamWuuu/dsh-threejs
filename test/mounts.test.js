import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createMounting} from '../examples/bedroom/mounts.js'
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
