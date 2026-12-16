import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {finishMaterial,roundTop,stonewareCup,tailoredCushion,taperedLeg} from '../templates/shared/details.js'

test('surface presets are deterministic with linear finish data independent of tint',()=>{
  for(const kind of ['ceramic','brass','leather','linen']) {
    const a=finishMaterial(kind), b=finishMaterial(kind,{color:'#454443',repeat:[3,2]})
    assert.deepEqual(a.bumpMap.image.data,b.bumpMap.image.data)
    assert.deepEqual(b.roughnessMap.repeat.toArray(),[3,2])
    assert.equal(b.bumpMap.colorSpace,T.NoColorSpace)
    assert.equal(b.color.getHexString(),'454443')
    assert.ok(b.roughnessMap===b.bumpMap)
  }
  assert.throws(()=>finishMaterial('missing'),/Unknown/)
})

test('detailed components use physical dimensions, real contacts and finite attributes',()=>{
  const wood=finishMaterial('brass')
  const table=roundTop('top',{radius:.45,thickness:.038,material:wood})
  const mug=stonewareCup('mug',{drink:'#231100'})
  const pad=tailoredCushion('pad',{width:.52,height:.09})
  const leg=taperedLeg('front',{top:[.16,.452,.19],foot:[.23,.25],material:wood})
  for (const [obj,h] of [[mug,.085],[pad,.09],[table,.038],[leg,.452]]) {
    const bounds=new T.Box3().setFromObject(obj,true)
    assert.ok(Math.abs(bounds.min.y)<1e-6 && Math.abs(bounds.max.y-h)<1e-6)
    obj.traverse(node=>{
      if(!node.isMesh)return
      for (const a of Object.values(node.geometry.attributes)) assert.ok(a.array.every(Number.isFinite))
    })
  }
  for(const mesh of [leg,mug.children[0]]) {
    const [{vertex}]=mesh.userData.mountVertices
    assert.equal(mesh.geometry.attributes.position.getY(vertex),0)
  }
  assert.ok(mug.getObjectByName('mug/handle') && mug.getObjectByName('mug/drink'))
  assert.ok(pad.getObjectByName('pad/welt'))
  assert.equal(tailoredCushion('nested',{contact:false}).children[0].userData.mountContact,undefined)
  assert.equal(stonewareCup('nested',{contact:false}).children[0].userData.mountVertices,undefined)
  assert.throws(()=>roundTop('bad',{radius:0,material:wood}),/positive/)
  assert.throws(()=>taperedLeg('bad',{top:[1,-1,2],material:wood}),/positive/)
})
