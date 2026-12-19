import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createKit } from '../examples/bedroom/kit.js'
import {
  transmissiveGlass,
  brushedMetal,
  concrete,
  terrazzo,
  tile,
  applyWorldUV
} from '../templates/shared/materials.js'
import {
  finishMaterial,
  roundTop,
  stonewareCup,
  tailoredCushion,
  taperedLeg,
  buildRoomShell,
  curtains,
  blinds,
  drapedBedding,
  framedArt,
  bookStack,
  vinylStack,
  pottedPlant
} from '../templates/shared/details.js'
import { starterFiles, projectSnapshot } from '../src/project.js'
import { inspect } from '../src/browser.js'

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

test('kit.wood generates 512x256 multi-octave albedo with linear roughnessMap and bumpMap',()=>{
  const kit=createKit(null)
  const mat1=kit.wood('#a47753')
  const mat2=kit.wood('#a47753',{seed:4,knotDensity:0.8,roughness:0.48})
  assert.ok(mat1.isMeshStandardMaterial)
  assert.equal(mat1.map.image.width,512)
  assert.equal(mat1.map.image.height,256)
  assert.equal(mat1.map.colorSpace,T.SRGBColorSpace)
  assert.equal(mat1.roughnessMap.image.width,512)
  assert.equal(mat1.roughnessMap.image.height,256)
  assert.equal(mat1.roughnessMap.colorSpace,T.NoColorSpace)
  assert.equal(mat1.bumpMap.image.width,512)
  assert.equal(mat1.bumpMap.image.height,256)
  assert.equal(mat1.bumpMap.colorSpace,T.NoColorSpace)
  assert.equal(mat2.roughness,0.48)
  assert.notDeepEqual(mat1.map.image.data,mat2.map.image.data)
})

test('new material presets and applyWorldUV produce valid PBR maps and world-space UVs',()=>{
  const glass=transmissiveGlass()
  assert.ok(glass.isMeshPhysicalMaterial)
  assert.ok(glass.transmission>0.8)
  assert.equal(glass.ior,1.5)

  const metal=brushedMetal({direction:'v'})
  assert.ok(metal.isMeshStandardMaterial)
  assert.equal(metal.metalness,0.9)
  assert.equal(metal.bumpMap.colorSpace,T.NoColorSpace)
  assert.equal(metal.roughnessMap.colorSpace,T.NoColorSpace)

  for (const [name,mat] of [
    ['concrete',concrete({formwork:true})],
    ['terrazzo',terrazzo()],
    ['tile',tile({cols:6,rows:3})]
  ]) {
    assert.ok(mat.isMeshStandardMaterial,name)
    assert.equal(mat.map.colorSpace,T.SRGBColorSpace,name)
    assert.equal(mat.bumpMap.colorSpace,T.NoColorSpace,name)
    assert.equal(mat.roughnessMap.colorSpace,T.NoColorSpace,name)
    assert.equal(mat.map.wrapS,T.RepeatWrapping,name)
  }

  const sharedGeo=new T.BoxGeometry(2,1,1)
  const a=new T.Mesh(sharedGeo,concrete())
  const b=new T.Mesh(sharedGeo,concrete())
  b.position.set(3,1.5,2)
  const grp=new T.Group()
  grp.add(a,b)
  applyWorldUV(grp,{scaleMeters:2,grainAxis:'u'})
  assert.notEqual(a.geometry,b.geometry)
  const uvA=a.geometry.attributes.uv
  const uvB=b.geometry.attributes.uv
  assert.notEqual(uvA.getX(0),uvB.getX(0))
  assert.notEqual(uvA.getY(0),uvB.getY(0))
  const beforeU=uvA.getX(0), beforeV=uvA.getY(0)
  applyWorldUV(a,{scaleMeters:2,grainAxis:'v'})
  assert.ok(Math.abs(a.geometry.attributes.uv.getX(0)-beforeV)<1e-6)
  assert.ok(Math.abs(a.geometry.attributes.uv.getY(0)-beforeU)<1e-6)
  assert.throws(()=>applyWorldUV(a,{scaleMeters:0}),/positive/)
  assert.throws(()=>applyWorldUV(a,{grainAxis:'w'}),/u or v/)
})

test('buildRoomShell creates segmented openings, trim, non-shadow-casting glass, and 2-wall cutaway',()=>{
  const full=buildRoomShell({
    room:[5,3,4],
    accentWalls:['-z'],
    crown:true,
    openings:[
      {wall:'-z',kind:'window',center:0,width:1.6,height:1.2,sill:0.9,glass:true},
      {wall:'+z',kind:'door',center:-0.5,width:0.95,height:2.1,sill:0}
    ]
  })
  assert.equal(full.group.name,'shell')
  assert.equal(full.floor.name,'floor')
  assert.equal(full.floor.userData.ground,true)
  assert.equal(full.ceiling.name,'ceiling')
  assert.equal(full.openings.length,2)
  assert.equal(full.openings[0].wall,'-z')
  assert.ok(full.openings[0].center.isVector3 && full.openings[0].inward.isVector3)
  assert.equal(full.openings[0].inward.z,1)
  const glassMesh=full.group.getObjectByName('window_-z_0/glass')
  assert.ok(glassMesh)
  assert.equal(glassMesh.castShadow,false)

  const cut=buildRoomShell({
    room:[4.8,2.8,4.2],
    cutaway:true,
    openings:[{wall:'-z',kind:'window',center:0,width:1.5,height:1.2,sill:0.9,glass:true}]
  })
  assert.equal(cut.ceiling,null)
  const minusXBounds=new T.Box3().setFromObject(cut.walls['-x'],true)
  assert.ok(Math.abs(minusXBounds.max.y-0.12)<1e-4)
  assert.equal(cut.openings.length,1)
})

test('all 7 soft-furnishing and foliage primitives have finite attributes, decor role and shadows',()=>{
  const items=[
    curtains('curtain_both',{openSide:'both'}),
    curtains('curtain_left',{openSide:'left'}),
    curtains('curtain_right',{openSide:'right'}),
    blinds('venetian',{width:1.2,height:1.3}),
    drapedBedding('duvet',{width:1.5,depth:1.2,drop:0.3}),
    framedArt('painting',{palette:['#ede5d8','#495c50','#b86949']}),
    bookStack('books_vert',{count:5,horizontal:false}),
    bookStack('books_flat',{count:4,horizontal:true}),
    vinylStack('records_upright',{count:5,leaning:false}),
    vinylStack('records_leaning',{count:5,leaning:true}),
    pottedPlant('plant_monstera',{style:'monstera'}),
    pottedPlant('plant_ficus',{style:'ficus'}),
    pottedPlant('plant_trailing',{style:'trailing'}),
    pottedPlant('plant_succulent',{style:'succulent'})
  ]
  for (const item of items) {
    assert.equal(item.userData.role,'decor',item.name)
    const box=new T.Box3().setFromObject(item,true)
    assert.ok(!box.isEmpty(),item.name)
    let meshes=0
    item.traverse(node=>{
      if (!node.isMesh) return
      meshes++
      assert.equal(node.castShadow,true,item.name)
      assert.equal(node.receiveShadow,true,item.name)
      for (const attr of Object.values(node.geometry.attributes)) {
        assert.ok(attr.array.every(Number.isFinite),item.name)
      }
    })
    assert.ok(meshes>0,item.name)
  }
  assert.equal(pottedPlant('custom_role',{role:'focal'}).userData.role,'focal')
  assert.throws(()=>pottedPlant('bad_style',{style:'cactus'}),/style/)
})

test('Playwright inspect passes physicalStatus on buildRoomShell 2-wall cutaway, 7 decor primitives and new materials',async()=>{
  const files=await starterFiles('procedural','interior')
  const plan=JSON.parse(files.get('scene-plan.json'))
  plan.cutaway=true
  plan.room=[5.2,3.0,5.2]
  plan.views=[
    {id:'overview',eye:[3.2,2.4,3.4],target:[0,0.7,0]},
    {id:'desk',eye:[1.5,1.2,1.6],target:[0,0.55,-0.5]}
  ]
  plan.objects=[
    {id:'shell',placementRole:'foundation'},
    {id:'floor'},
    {id:'table',solid:true,mount:{on:'floor',at:[0,-0.4]}}
  ]
  plan.route=[[1.2,1.4],[1.2,0.5],[0.9,0.2]]
  files.delete('scene-brief.json')
  files.set('scene-plan.json',JSON.stringify(plan,null,2))
  files.set('scene.js',`
    import { daylitInterior } from './window-light.js'
    import { transmissiveGlass, brushedMetal, concrete, terrazzo, tile, applyWorldUV } from './materials.js'
    import { buildRoomShell, curtains, blinds, drapedBedding, framedArt, bookStack, vinylStack, pottedPlant } from './details.js'

    export function buildScene({ THREE: T, scene, kit, plan }) {
      const floorMat = terrazzo()
      const wallMat = concrete({ formwork: true })
      const trimMat = kit.wood('#b78e66', { seed: 2 })
      const accentMat = tile({ cols: 6, rows: 4 })
      const shell = buildRoomShell({
        room: plan.room,
        cutaway: plan.cutaway,
        floorMaterial: floorMat,
        wallMaterial: wallMat,
        trimMaterial: trimMat,
        accentMaterial: accentMat,
        accentWalls: ['+x'],
        openings: [
          { wall: '-z', kind: 'window', center: 0, width: 1.8, height: 1.35, sill: 0.85, glass: true, glassMaterial: transmissiveGlass() }
        ]
      })
      applyWorldUV(shell.floor, { scaleMeters: 2 })
      scene.add(shell.group)

      const table = kit.table({ width: 1.5, depth: 0.75, height: 0.76 })
      table.body.name = 'table'
      table.top.material = kit.wood('#9b704c', { seed: 5 })
      scene.add(table.body)

      const dr = curtains('curtains_1', { width: 1.95, height: 2.15, rodMaterial: brushedMetal() })
      dr.position.set(0, 0.3, -plan.room[2] / 2 + 0.1)
      scene.add(dr)

      const bl = blinds('blinds_1', { width: 1.72, height: 1.28 })
      bl.position.set(0, 0.88, -plan.room[2] / 2 + 0.04)
      scene.add(bl)

      const art = framedArt('art_1', { width: 0.55, height: 0.72, frameMaterial: brushedMetal() })
      art.position.set(plan.room[0] / 2 - 0.03, 1.55, -0.4)
      art.rotation.y = -Math.PI / 2
      scene.add(art)

      const books = bookStack('books_1', { horizontal: true })
      books.position.set(-0.35, 0.76, -0.4)
      scene.add(books)

      const vinyl = vinylStack('vinyl_1', { leaning: true })
      vinyl.position.set(0.35, 0.76, -0.4)
      scene.add(vinyl)

      const plant = pottedPlant('plant_1', { style: 'monstera', height: 0.65 })
      plant.position.set(-1.5, 0, -1.6)
      scene.add(plant)

      const bedding = drapedBedding('bedding_1', { width: 1.2, depth: 0.9, drop: 0.25 })
      bedding.position.set(1.4, 0.4, -1.5)
      scene.add(bedding)

      return daylitInterior(scene, { ...shell.openings[0], room: plan.room })
    }
  `)
  const project=projectSnapshot(new Map([...files].map(([name,val])=>[name,Buffer.from(val)])))
  const result=await inspect({...project,preview:false,config:{executablePath:process.env.CHROME_PATH}})
  assert.deepEqual(result.errors,[])
  assert.equal(result.physicalStatus,'passed',JSON.stringify(result.summary))
  assert.equal(result.status,'passed',JSON.stringify(result.summary))
  assert.equal(result.checked.placements.anonymous,0)
  assert.deepEqual(result.checked.placements.unverified,[])
})

test('Playwright inspect passes physicalStatus on enclosed buildRoomShell with window, door and daylitInterior',async()=>{
  const files=await starterFiles('procedural','interior')
  const plan=JSON.parse(files.get('scene-plan.json'))
  plan.room=[5.0,3.0,5.0]
  plan.views=[
    {id:'overview',eye:[0.2,1.5,2.1],target:[0,1.0,-2.0]}
  ]
  plan.objects=[
    {id:'shell',placementRole:'foundation'}
  ]
  plan.route=[[0,2.1],[0,0.4]]
  files.delete('scene-brief.json')
  files.set('scene-plan.json',JSON.stringify(plan,null,2))
  files.set('scene.js',`
    import { daylitInterior } from './window-light.js'
    import { buildRoomShell, curtains, pottedPlant } from './details.js'

    export function buildScene({ scene, plan }) {
      const shell = buildRoomShell({
        room: plan.room,
        accentWalls: ['-z'],
        crown: true,
        openings: [
          { wall: '-z', kind: 'window', center: 0, width: 1.8, height: 1.35, sill: 0.85, glass: true },
          { wall: '+z', kind: 'door', center: -0.6, width: 0.95, height: 2.1, sill: 0 }
        ]
      })
      scene.add(shell.group)

      const dr = curtains('curtains_1', { width: 2.0, height: 2.2 })
      dr.position.set(0, 0.25, -plan.room[2] / 2 + 0.12)
      scene.add(dr)

      const plant = pottedPlant('plant_1', { style: 'ficus', height: 0.7 })
      plant.position.set(-1.6, 0, -1.7)
      scene.add(plant)

      return daylitInterior(scene, { ...shell.openings[0], room: plan.room })
    }
  `)
  const project=projectSnapshot(new Map([...files].map(([name,val])=>[name,Buffer.from(val)])))
  const result=await inspect({...project,preview:false,config:{executablePath:process.env.CHROME_PATH}})
  assert.deepEqual(result.errors,[])
  assert.equal(result.physicalStatus,'passed',JSON.stringify(result.summary))
  assert.equal(result.status,'passed',JSON.stringify(result.summary))
  assert.deepEqual(result.checked.daylight.review,[])
})
