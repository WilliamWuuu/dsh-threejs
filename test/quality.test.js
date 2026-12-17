import test from 'node:test'
import assert from 'node:assert/strict'
import { inspect } from '../src/browser.js'
import { summarizeCheck } from '../src/report.js'
import { starterFiles, projectSnapshot } from '../src/project.js'
import { validateBrief } from '../src/brief.js'

async function run(edit,preview=false) {
  const files=await starterFiles('procedural','interior')
  const plan=JSON.parse(files.get('scene-plan.json'))
  const brief=JSON.parse(files.get('scene-brief.json'))
  edit?.(plan,brief,files)
  files.set('scene-plan.json',JSON.stringify(plan))
  files.set('scene-brief.json',JSON.stringify(brief))
  const project=projectSnapshot(new Map([...files].map(([name,value])=>[name,Buffer.from(value)])))
  const result=await inspect({...project,preview,previewPass:'review',config:{executablePath:process.env.CHROME_PATH}})
  // A browser error can prevent checks from producing any issues or measurements.
  assert.deepEqual(result.errors,[])
  const {shots,...report}=result
  assert.deepEqual(report,JSON.parse(JSON.stringify(report)), 'DSH requires lossless JSON for diagnostics')
  return result
}

test('independent constraints survive missing props, support labels and collision flags',async()=>{
  const result=await run((plan,brief,files)=>{
    plan.objects=plan.objects.filter(o=>o.id!=='lamp')
    delete plan.objects.find(o=>o.id==='table').solid
    plan.route=[[0,0],[-2,-1]]
    files.set('scene.js',files.get('scene.js')
      .replace('kit.table()','kit.table({height:2.1})')
      .replace('scene.add(table.body,lamp)','delete table.body.children[1].userData.mountContact;scene.add(table.body)'))
  })
  assert.equal(result.status,'failed',JSON.stringify(result.summary))
  for (const kind of ['object_height','contact_count','collision_policy','required_object_missing','route_too_far'])
    assert.ok(result.issues.some(i=>i.kind===kind),kind+' '+JSON.stringify(result.issues))
})

test('review checks and returns exactly one matched set per camera',async()=>{
  const result=await run(undefined,true)
  assert.equal(result.status,'passed',JSON.stringify(result.summary))
  assert.equal(result.shots.length,9)
  for(const {view,subjects,fixtures} of result.checked.quality.views) {
    assert.equal(fixtures.lights,1)
    assert.ok(fixtures.brightenedFraction>0,JSON.stringify(fixtures))
    assert.ok(subjects.every(s=>s.isolatedPixels>=s.pixels && s.occlusion>=0))
    const shots=result.shots.filter(s=>s.id===view)
    assert.deepEqual(shots.map(s=>s.pass),['beauty','clay','fixtures-off'])
    assert.equal(shots[2].fixturesDisabled,1)
    assert.ok(!shots[0].data.equals(shots[2].data))
    assert.ok(subjects.every(s=>s.pixels>0 && s.nearBlack<.85))
  }
})

test('an empty camera and an unlit subject are different diagnoses',async()=>{
  const result=await run((plan,brief,files)=>{
    plan.views.find(v=>v.id==='opening').target=[-2.6,1.29,-.65]
    brief.views.find(v=>v.id==='overview').exposure='low-key'
    files.set('scene.js',files.get('scene.js').replace('return {createComposer',
      'scene.traverse(o=>{if(o.isLight)o.intensity=0});scene.environmentIntensity=0;return {createComposer'))
  })
  assert.equal(result.status,'unverified',JSON.stringify(result.summary))
  const opening=result.checked.quality.views.find(v=>v.view==='opening')
  assert.ok(opening.suggestedTarget.every(Number.isFinite))
  assert.ok(opening.suggestedView?.subjects.every(s=>s.pixels>=4),JSON.stringify(opening))
  assert.ok(result.checked.quality.review.some(r=>r.reason==='outside_frame'))
  const review=result.checked.quality.review
  assert.ok(review.some(r=>r.view==='opening' && r.kind==='subject_not_sampled'))
  assert.ok(review.some(r=>r.view==='desk' && r.kind==='subject_underexposed'))
  assert.ok(!review.some(r=>r.view==='overview' && r.kind==='subject_underexposed'))
})

test('brief validation rejects invalid ranges, ambiguous camera rules and duplicate IDs',()=>{
  const base={intent:'work desk',objects:[],views:[]}
  for(const invalid of [{objects:[{id:'desk',height:[2,1]}]}, {objects:[{id:'desk'},{id:'desk'}]},
    {views:[{id:'main',subjects:['a'],leftOf:['a','b']}]}, {routeTo:{object:'desk',maxDistance:-1}}])
    assert.throws(()=>validateBrief({...base,...invalid}),/scene-brief/)
})

test('flags undeclared route blockers, uncertain facts and reversed screen order without moving the camera',async()=>{
  const result=await run((plan,brief)=>{
    plan.route=[[1.5,-.4],[1.5,-2.4]]
    delete plan.objects.find(o=>o.id==='table').solid
    delete brief.objects.find(o=>o.id==='table').solid
    brief.views.find(v=>v.id==='desk').leftOf=['lamp','journal']
    brief.unverifiedFacts=['window dimensions are approximate']
  })
  assert.equal(result.status,'unverified',JSON.stringify(result.summary))
  const kinds=result.checked.quality.review.map(r=>r.kind)
  for (const kind of ['route_obstacle_unclassified','unverified_fact','screen_order']) assert.ok(kinds.includes(kind),kinds.join())
})

test('final delivery uses double pixel density without changing camera framing',async()=>{
  const files=await starterFiles('procedural','general')
  const project=projectSnapshot(files)
  const result=await inspect({...project,preview:true,quality:'final',config:{executablePath:process.env.CHROME_PATH}})
  const [shot]=result.shots
  assert.equal(result.ok,true,JSON.stringify(result.errors))
  assert.equal(shot.data.readUInt32BE(16),1920)
  assert.equal(shot.data.readUInt32BE(20),1280)
  assert.deepEqual(shot.eye,project.plan.views[0].eye)
  assert.deepEqual(shot.target,project.plan.views[0].target)
})

test('raw request is checked even if both the brief list and plan omitted an object',async()=>{
  const result=await run((plan,brief,files)=>{
    brief.request='书房，两盏台灯，不要笔记本，靠窗放一张椅子和一个书架。'
    files.set('scene.js',files.get('scene.js').replace('scene.add(journal)',[
      'scene.add(journal)',
      'const chair=new T.Mesh(new T.BoxGeometry(.4,.5,.4),cover.material)',
      'chair.name="chair_1";chair.visible=false;scene.add(chair)',
      'const shelf=new T.Mesh(new T.BoxGeometry(.6,1,.15),cover.material)',
      'shelf.name="custom";shelf.userData.sceneRole="shelf";shelf.position.set(1.62,.5,-1.74);scene.add(shelf)'
    ].join('\n')))
  })
  const {semantic,review}=result.checked.quality
  assert.equal(semantic.source,'request')
  assert.deepEqual(semantic.requirements.find(r=>r.role==='shelf').found,['custom'])
  assert.ok(review.some(r=>r.kind==='access_blocked' && r.object==='table' && r.checks[0].blockedBy==='custom'),JSON.stringify(review))
  assert.ok(review.some(r=>r.kind==='role_not_found' && r.role==='chair'))
  assert.ok(review.some(r=>r.kind==='role_count' && r.role==='lamp' && r.actual===1))
  assert.ok(review.some(r=>r.kind==='excluded_role_present' && r.role==='notebook'))
})

test('isolated masks distinguish occlusion from clipping and respect locked cameras',async()=>{
  const result=await run((plan,brief,files)=>{
    brief.views=[{id:'opening',subjects:['lamp'],locked:true}]
    files.set('scene.js',files.get('scene.js').replace('scene.add(journal)',[
      'scene.add(journal)',
      'const screen=new T.Mesh(new T.BoxGeometry(1.5,1.4,.02),cover.material)',
      'screen.position.set(.4,1.2,-1.05);scene.add(screen)'
    ].join('\n')))
  })
  const {views,review}=result.checked.quality
  const [row]=views[0].subjects
  assert.equal(row.occlusion,1,JSON.stringify(row))
  assert.ok(row.isolatedPixels>4)
  assert.ok(review.some(r=>r.kind==='subject_occluded' && r.object==='lamp'))
  assert.ok(!views[0].suggestedTarget && !views[0].suggestedView && !views[0].candidatesTested)
})

test('the daylight finish works without downloaded assets in a different room',async()=>{
  const result=await run((_plan,brief,files)=>{
    delete brief.routeTo
    const source=files.get('scene.js')
      .replace('contactShadows, windowLight','daylitInterior')
      .replace('windowLight(scene,','const finish = daylitInterior(scene,')
      .replace('  return {createComposer:contactShadows}',`
        if (!scene.background?.isTexture || scene.background !== scene.environment)
          throw Error('A flat background hides the window view')
        return finish`)
    assert.match(source,/const finish = daylitInterior\(scene,/)
    files.set('scene.js',source)
  },true)
  assert.equal(result.status,'passed',JSON.stringify(result.issues))
  assert.equal(result.shots.filter(s=>s.pass==='beauty').length,3)
})

test('daylight review locates an opaque wall with shadows disabled while ignoring glazing',async()=>{
  const result=await run((_plan,_brief,files)=>{
    files.set('scene.js',files.get('scene.js')
      .replace('slab(width, sill, thickness, 0, sill/2, back, wall)',`
        const low=slab(width, sill, thickness, 0, sill/2, back, wall)
        low.name='sill_wall'
        low.castShadow=false
        const pane=slab(opening,lintel-sill,.01,0,(lintel+sill)/2,back,new T.MeshPhysicalMaterial({transmission:1}))
        pane.castShadow=false
      `))
  })
  assert.equal(result.status,'unverified')
  const [leak]=result.checked.daylight.review
  assert.equal(leak.kind,'daylight_wall_leak')
  assert.equal(leak.object,'sill_wall')
  assert.equal(result.checked.daylight.review.length,1)
  assert.ok(leak.rays>0 && leak.sample.length===3)
  assert.match(result.summary.join(' '),/Restore castShadow/)
})

test('support hints distinguish a shared offset from several contacts on one prop',()=>{
  const report={status:'failed',checked:{ground:{},placements:{unverified:[]},physical:{counts:{},review:[],coverage:{}}},
    issues:['cup','cup'].map(object=>({object,kind:'support_contact',on:'desk',gapMeters:-.06159}))}
  const hint=()=>summarizeCheck(report).find(line=>line.startsWith('Shared support'))
  assert.equal(hint(),undefined)
  report.issues.push({...report.issues[0],object:'book'})
  assert.match(hint(),/cup, book sit 62 mm below desk/)
  report.issues[2].on='shelf'
  assert.equal(hint(),undefined)
  report.issues[2].on='desk'
  report.issues[2].gapMeters=null
  assert.equal(hint(),undefined)
})
