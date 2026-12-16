import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeRequest } from '../src/knowledge.js'
import { inspectSemantics } from '../src/semantics.js'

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
