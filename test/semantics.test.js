import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { analyzeRequest, aliases } from '../src/knowledge.js'
import { inspectSemantics } from '../src/semantics.js'
import { inspectBrief } from '../src/brief.js'
import { validateDirection, styleGuide, reviewDirection } from '../src/art-direction.js'

const roles=text=>Object.fromEntries(analyzeRequest(text).expected.map(row=>[row.role,row]))
test('bilingual role extraction separates compounds, counts, exclusions and assumptions',()=>{
  const room=roles('卧室，两张床，四个枕头，不要床头柜')
  assert.equal(room.bed.exact,2)
  assert.equal(room.pillow.exact,4)
  assert.equal(room.nightstand.exact,0)
  const study=roles('Home office with two wooden chairs, no desk lamp')
  assert.equal(study.lamp.exact,0)
  assert.equal(study.chair.exact,2)
  assert.equal(study.table.source,'inferred')
  assert.equal(roles('书房，不要椅子').chair.exact,0)
  assert.ok(!roles('站立办公的书房').chair)
  assert.deepEqual(roles('unfurnished bedroom'),{})
  assert.deepEqual(roles('空书房'),{})
  assert.deepEqual(Object.keys(roles('a bedside table')),['nightstand'])
  assert.deepEqual(Object.keys(roles('衣柜、书架和床垫')),['wardrobe','shelf','mattress'])
})

const box=(role,x,z,width,depth,y=0,h=.75)=>({
  id:role,role,center:[x,z],front:[0,1],half:[width/2,depth/2],floor:!y,
  min:[x-width/2,y,z-depth/2],max:[x+width/2,y+h,z+depth/2]
})
const check=(request,inventory,objects=[],review=[])=>({
  semantic:inspectSemantics({request,objects},{sceneType:'interior',ground:{surfaces:['floor']}},inventory,review),review
})

test('approach clearance follows local orientation, lateral overlap and explicit overrides',()=>{
  const desk={...box('table',0,0,1.4,.8),front:[1,0]}
  const obstacle=box('shelf',.7,0,.2,.8)
  const hit=check('书桌',[desk,obstacle]).semantic.access[0].checks[0]
  assert.equal(hit.blockedBy,'shelf')
  assert.equal(hit.available,.2)
  const clear=check('书桌',[desk,obstacle],[{id:'table',access:{side:'-z',width:.5,depth:.8}}])
  assert.equal(clear.semantic.access[0].checks[0].available,.8)
  assert.ok(!clear.review.some(r=>r.object==='table'))
  const floor=box('floor',0,0,1.4,2,-.1,.1)
  assert.equal(check('书桌',[desk,floor]).semantic.access[0].checks[0].blockedBy,'floor')
  assert.ok(!check('书桌',[desk,box('shelf',.7,.9,.2,.8)]).semantic.access[0].checks[0].blockedBy)
})

test('relative scale and support use actual world extents',()=>{
  const table=box('table',0,0,1,.7)
  const chair={...box('chair',0,2,1.8,.3),meshes:1,plainBoxes:1}
  const result=check('书房',[table,chair])
  assert.equal(result.semantic.relations[0].widthRatio,1.8)
  assert.ok(result.review.some(r=>r.kind==='check_seating_fit'))
  assert.ok(result.review.some(r=>r.kind==='single_box_subject'))
  const bedding=[box('pillow',0,0,.8,.5,.7,.15),box('mattress',0,0,1.5,2,.1,.2)]
  assert.ok(check('枕头',bedding).review.some(r=>r.kind==='check_bedding_support'))
})

test('a free approach strip can still be cut off by furniture across the room',()=>{
  const floor=box('floor',0,0,5,6,-.1,.1)
  const table=box('table',0,-2,1.4,.8)
  const wall=box('wardrobe',0,0,5,.4)
  function run(blocker) {
    const review=[]
    const scene=inspectSemantics({request:'书桌',objects:[],routeTo:{object:'table',maxDistance:.7}},
      {sceneType:'interior',ground:{surfaces:['floor']},route:[[0,2.9],[0,-1.2]]},[floor,table,blocker],review)
    return {strip:scene.access[0].checks[0],review}
  }
  const closed=run(wall)
  assert.equal(closed.strip.available,.55)
  assert.equal(closed.strip.reachable,false)
  assert.ok(closed.review.some(r=>r.kind==='check_approach_path'))
  const open=run(box('wardrobe',0,0,2,.4))
  assert.equal(open.strip.reachable,true)
})

test('expanded bilingual vocabulary avoids bare 植物 false match and preserves chair/table compatibility',()=>{
  assert.deepEqual(Object.keys(roles('植物观察工作台')),['table'])
  assert.equal(aliases['植物'],undefined)
  assert.equal(aliases['armchair'],'chair')
  assert.equal(aliases['dining table'],'table')
  assert.equal(aliases['餐桌'],'table')

  const lounge=roles('客厅放一张休闲椅、一个脚凳、边桌、落地灯、地毯、窗帘、盆栽和装饰画')
  for (const r of ['sofa','loungeChair','ottoman','sideTable','floorLamp','rug','curtain','plant','art'])
    assert.ok(lounge[r],`missing role ${r}: ${JSON.stringify(lounge)}`)

  const studyWithLounge=check('书房',[box('table',0,0,1.4,.8),box('loungeChair',0,.7,.7,.7)])
  assert.ok(!studyWithLounge.review.some(r=>r.kind==='check_room_function'))
  assert.ok(studyWithLounge.semantic.relations.some(r=>r.kind==='seating' && r.object==='loungeChair'))

  const dining=roles('餐厅配餐桌和四把餐椅、一盏吊灯和餐边柜')
  assert.equal(dining.table.source,'explicit')
  assert.equal(dining.chair.exact,4)
  assert.equal(dining.pendantLight.exact,1)
  assert.equal(dining.credenza.min,1)

  const outdoor=roles('公园有长椅、灌木、小径、湖面和浴缸、壁炉、玄关桌、吧台凳、黑胶唱片、音箱、百叶窗、花瓶、精装书、斗柜、储物柜、操作台')
  for (const r of ['bench','shrub','path','water','bathtub','fireplace','consoleTable','barStool','vinyl','speaker','blind','vase','book','dresser','cabinet','counter'])
    assert.ok(outdoor[r],`missing expanded role ${r}: ${JSON.stringify(outdoor)}`)
})

test('art-direction schema, styleGuide and reviewDirection support structured zones, hierarchy and palette',()=>{
  const dir={
    style:'miniature',
    rendering:'realistic',
    source:'request',
    concept:'Quiet reading corner',
    focalPoint:'lounge_chair',
    composition:'Three-quarter isometric view',
    lighting:'Warm late afternoon window light',
    zones:[{id:'reading_nook',purpose:'Quiet reading',focal:'lounge_chair',objects:['lounge_chair','floor_lamp']}],
    hierarchy:{tier1:['room shell'],tier2:['lounge_chair'],tier3:['floor_lamp','rug'],tier4:['book_stack','plant']},
    palette:{dominant:'warm plaster',secondary:'oatmeal linen',accent:'terracotta',wood:'oak',metal:'brushed brass',luminanceContrast:'high',temperature:'warm'}
  }
  const parsed=validateDirection(dir)
  assert.deepEqual(parsed.palette,dir.palette)
  assert.throws(()=>validateDirection({...dir,palette:{...dir.palette,extra:'bad'}}),/art-direction/)
  assert.throws(()=>validateDirection({...dir,zones:[{id:'z1',unknown:true}]}),/art-direction/)

  const guide=styleGuide('miniature','realistic','interior')
  assert.ok(guide.staging?.palette?.fields.includes('luminanceContrast'))
  assert.ok(guide.staging?.zones?.fields.includes('focal'))
  assert.ok(guide.staging?.hierarchy?.tier1)

  const files=new Map([['art-direction.json',Buffer.from(JSON.stringify(dir))]])
  const rev=reviewDirection(files,'interior')
  assert.match(rev.review,/Palette: dominant warm plaster/)
  assert.match(rev.review,/Zones \(reading_nook\)/)
  assert.match(rev.review,/Hierarchy \(tier1, tier2, tier3, tier4\)/)
  assert.equal(rev.stagingReview,undefined)

  const sameAccent=new Map([['art-direction.json',Buffer.from(JSON.stringify({...dir,palette:{...dir.palette,accent:'Warm Plaster'}}))]])
  assert.ok(reviewDirection(sameAccent,'interior').stagingReview.some(n=>n.kind==='palette_accent_matches_dominant'))
})

test('inspectBrief augments inventory with elevation, yawDeg, tier and zone',()=>{
  const scene=new T.Scene()
  const floor=new T.Mesh(new T.BoxGeometry(4,.2,4),new T.MeshStandardMaterial())
  floor.name='floor'; floor.position.y=-.1
  const desk=new T.Mesh(new T.BoxGeometry(1.2,.75,.6),new T.MeshStandardMaterial())
  desk.name='desk'; desk.position.set(0,.375,0); desk.rotation.y=Math.PI/2
  const lamp=new T.Mesh(new T.BoxGeometry(.2,.4,.2),new T.MeshStandardMaterial())
  lamp.name='lamp'; lamp.position.set(0,.95,0)
  scene.add(floor,desk,lamp)
  globalThis.window={__dshRenderState:{scene,THREE:T}}
  try {
    const plan={
      mode:'procedural',sceneType:'interior',room:[4,3,4],ground:{surfaces:['floor']},route:[],
      zones:[{id:'study_zone',objects:['desk','lamp']}],
      objects:[
        {id:'floor',placementRole:'foundation',tier:1},
        {id:'desk',solid:true,mount:{on:'floor'},tier:2,zone:'study_zone'},
        {id:'lamp',mount:{on:'desk'},tier:'accent',zone:'study_zone'}
      ],
      views:[{id:'main',eye:[2,1.5,2],target:[0,.5,0]}]
    }
    const brief={intent:'study desk and lamp',objects:[{id:'desk'}],views:[{id:'main',subjects:['desk']}]}
    const res=inspectBrief({brief,plan,measurements:[],aliases})
    const deskItem=res.inventory.find(i=>i.id==='desk')
    const lampItem=res.inventory.find(i=>i.id==='lamp')
    assert.equal(deskItem.elevation,0)
    assert.equal(deskItem.yawDeg,90)
    assert.equal(deskItem.tier,2)
    assert.equal(deskItem.zone,'study_zone')
    assert.equal(lampItem.elevation,0.75)
    assert.equal(lampItem.tier,'accent')
    assert.equal(lampItem.zone,'study_zone')
  } finally {
    delete globalThis.window
  }
})

test('inspectSemantics computes non-blocking staging metrics, orientations, micro-angles, elevation and zones',()=>{
  const floor=box('floor',0,0,6,6,-.1,.1)
  const sparsePlan={
    sceneType:'interior',room:[6,3,6],ground:{surfaces:['floor']},route:[],
    zones:[{id:'z_work',objects:['table']},{id:'z_empty'}],
    objects:[
      {id:'floor',placementRole:'foundation',tier:1},
      {id:'table',mount:{on:'floor'},tier:2,zone:'z_work'},
      {id:'chair',mount:{on:'floor'},tier:3,zone:'z_work'},
      {id:'lamp',mount:{on:'table'},tier:3},
      {id:'book',mount:{on:'table'},tier:4},
      {id:'sofa',mount:{on:'floor'},tier:2},
      {id:'coffee_table',mount:{on:'floor'},tier:3},
      {id:'bed',mount:{on:'floor'},tier:2}
    ]
  }
  const review=[]
  const badInv=[
    floor,
    {...box('table',2,2,.8,.6,0,.75),yawDeg:0,tier:2,zone:'z_work'},
    {...box('chair',2,1.1,.5,.5,0,.85),front:[0,-1],yawDeg:180,tier:3,zone:'z_work'}, // facing away from table (+z vs -z)
    {...box('lamp',2,2,.2,.2,.75,.35),yawDeg:90,tier:3},
    {...box('book',2.2,2,.2,.15,.75,.05),yawDeg:0,tier:4},
    {...box('sofa',1.8,1.2,1.2,.8,0,.8),front:[0,-1],yawDeg:180,tier:2},
    {...box('coffee_table',1.8,2.2,.8,.5,0,.42),role:'coffeeTable',yawDeg:0,tier:3},
    // Bed near -z wall (room z=-3..+3, bed min.z=-2.9, dist=0.1 <= 0.55) but front points INTO -z wall (0,-1)!
    {...box('bed',1.2,-2.1,1.4,1.6,0,.9),front:[0,-1],yawDeg:180,tier:2}
  ]
  const res=inspectSemantics({intent:'study and living room',objects:[]},sparsePlan,badInv,review)
  const noteKinds=res.staging.notes.map(n=>n.kind)
  // Staging notes never pollute hard review array
  assert.ok(!review.some(r=>noteKinds.includes(r.kind)))
  assert.ok(noteKinds.includes('chair_not_facing_table'),JSON.stringify(noteKinds))
  assert.ok(noteKinds.includes('seating_not_facing_focal'),JSON.stringify(noteKinds))
  assert.ok(noteKinds.includes('wall_furniture_misaligned'),JSON.stringify(noteKinds))
  assert.ok(noteKinds.includes('uniform_axis_alignment'),JSON.stringify(noteKinds))
  assert.ok(noteKinds.includes('zone_unpopulated'),JSON.stringify(noteKinds))
  assert.equal(res.staging.hierarchy.tier1,1)
  assert.equal(res.staging.hierarchy.tier2,3)
  assert.equal(res.staging.hierarchy.tier3,3)
  assert.equal(res.staging.hierarchy.tier4,1)

  // Sparse & flat vertical elevation & distribution imbalance
  const flatInv=[
    floor,
    {...box('table',1.5,1.5,.8,.6,0,.75),yawDeg:12},
    {...box('chair',1.5,.7,.5,.5,0,.85),front:[0,1],yawDeg:5},
    {...box('lamp',1.5,1.5,.2,.2,.75,.35),yawDeg:8},
    {...box('chair_2',2.2,1.5,.5,.5,0,.85),role:'chair',front:[0,1],yawDeg:10}
  ]
  const flatRes=inspectSemantics({intent:'study room',objects:[]},{sceneType:'interior',room:[6,3,6],ground:{surfaces:['floor']},route:[],objects:[]},flatInv,[])
  const flatKinds=flatRes.staging.notes.map(n=>n.kind)
  assert.ok(flatKinds.includes('footprint_sparse'),JSON.stringify(flatKinds))
  assert.ok(flatKinds.includes('distribution_imbalance'),JSON.stringify(flatKinds))
  assert.ok(flatKinds.includes('flat_vertical_elevation'),JSON.stringify(flatKinds))
  assert.ok(!flatKinds.includes('uniform_axis_alignment'))

  // Bare room suppresses footprint_sparse, and aligned orientations clear mismatches
  const goodInv=[
    floor,
    {...box('table',0,0,1.4,.8,0,.75),yawDeg:0},
    {...box('chair',0,-.8,.5,.5,0,.85),front:[0,1],yawDeg:7},
    {...box('bed',-1.5,-2.1,1.4,1.6,0,.9),front:[0,1],yawDeg:0},
    {...box('wardrobe',2.3,0,.6,1.2,0,2.0),front:[-1,0],yawDeg:-90}
  ]
  const goodRes=inspectSemantics({intent:'bare bedroom',objects:[]},{sceneType:'bedroom',room:[6,3,6],ground:{surfaces:['floor']},route:[],objects:[]},goodInv,[])
  assert.ok(!goodRes.staging.notes.some(n=>['footprint_sparse','chair_not_facing_table','wall_furniture_misaligned','flat_vertical_elevation'].includes(n.kind)),JSON.stringify(goodRes.staging.notes))
})
