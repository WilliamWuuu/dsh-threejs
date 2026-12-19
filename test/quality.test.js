import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { inspect } from '../src/browser.js'
import { summarizeCheck } from '../src/report.js'
import { starterFiles, starterPlan, projectSnapshot } from '../src/project.js'
import { validateBrief } from '../src/brief.js'
import { inspectDaylight } from '../src/spatial.js'
import { inspectBedroom } from '../src/bedroom.js'
import { fitDirectionalShadow, windowLight, daylitInterior, lightingPresets, applyLightingPreset } from '../templates/shared/window-light.js'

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

test('fitDirectionalShadow and default floor bounce work in windowLight and daylitInterior',()=>{
  const scene=new T.Scene()
  windowLight(scene,{center:new T.Vector3(0,1.57,-2.05),width:1.6,height:1.3})
  const wlLights=[]
  scene.traverse(o=>{if(o.isLight) wlLights.push(o)})
  const wlSun=wlLights.find(l=>l.isDirectionalLight)
  assert.ok(wlSun.shadow.camera.right>=4.8 && wlSun.shadow.camera.far>=18)
  assert.ok(wlLights.some(l=>l.isRectAreaLight && l.userData.lightRole==='fill'))

  const customScene=new T.Scene()
  daylitInterior(customScene,{
    center:new T.Vector3(0,1.6,-3),width:2.0,height:1.4,
    room:[6.4,3.2,7.2],
    bounce:{position:new T.Vector3(0.4,0.12,-1.1),target:new T.Vector3(0.4,2.4,-0.2),width:1.8,height:1.5}
  })
  const customBounce=[]
  customScene.traverse(o=>{if(o.isRectAreaLight && o.userData.lightRole==='fill') customBounce.push(o)})
  assert.equal(customBounce.length,1)
  assert.equal(customBounce[0].width,1.8)
  assert.equal(customBounce[0].height,1.5)
  assert.ok(customBounce[0].position.distanceTo(new T.Vector3(0.4,0.12,-1.1))<1e-6)

  const noBounceScene=new T.Scene()
  daylitInterior(noBounceScene,{center:new T.Vector3(0,1.6,-3),width:2.0,height:1.4,bounce:false})
  const noBounceFill=[]
  noBounceScene.traverse(o=>{if(o.isRectAreaLight && o.userData.lightRole==='fill') noBounceFill.push(o)})
  assert.equal(noBounceFill.length,0)

  const fitSun=new T.DirectionalLight('#ffffff',1)
  fitSun.position.set(-2,6,-7)
  fitSun.target.position.set(0,0,0)
  fitDirectionalShadow(fitSun,[6.4,3.2,7.2])
  const pv=new T.Matrix4().multiplyMatrices(fitSun.shadow.camera.projectionMatrix,fitSun.shadow.camera.matrixWorldInverse)
  const p=new T.Vector3()
  for(const cx of [-3.2,3.2]) for(const cy of [0,3.2]) for(const cz of [-3.6,3.6]) {
    p.set(cx,cy,cz).applyMatrix4(pv)
    assert.ok(Math.abs(p.x)<=1+1e-6 && Math.abs(p.y)<=1+1e-6 && Math.abs(p.z)<=1+1e-6)
  }
})

test('inspectDaylight detects clipped shadow frustums and sun inside non-cutaway rooms',()=>{
  const makeScene=(sunPos,reach,far)=>{
    const scene=new T.Scene()
    const sun=new T.DirectionalLight('#fff',2)
    sun.name='bad_sun'
    sun.userData.lightRole='daylight'
    sun.castShadow=true
    sun.position.copy(sunPos)
    sun.target.position.set(0,0,0)
    Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:0.2,far})
    scene.add(sun,sun.target)
    return scene
  }
  const clipped=inspectDaylight(
    {room:[6,3,6],sceneType:'interior'},
    {THREE:T,scene:makeScene(new T.Vector3(-2,5,-6),1.2,5),renderer:{shadowMap:{enabled:true}}}
  )
  const clipFinding=clipped.review.find(r=>r.kind==='daylight_shadow_frustum_clipped')
  assert.ok(clipFinding,JSON.stringify(clipped.review))
  assert.ok(clipFinding.coverage<0.85)
  assert.ok(clipFinding.suggestedReach>3)
  assert.ok(clipFinding.suggestedFar>=18)

  const inside=inspectDaylight(
    {room:[6,3,6],sceneType:'interior'},
    {THREE:T,scene:makeScene(new T.Vector3(0.5,1.8,0.5),5,20),renderer:{shadowMap:{enabled:true}}}
  )
  assert.ok(inside.review.some(r=>r.kind==='daylight_sun_inside_room' && r.light==='bad_sun'),JSON.stringify(inside.review))

  const cutawayDisabled=inspectDaylight(
    {room:[6,3,6],sceneType:'interior',cutaway:{enabled:false}},
    {THREE:T,scene:makeScene(new T.Vector3(0.5,1.8,0.5),5,20),renderer:{shadowMap:{enabled:true}}}
  )
  assert.ok(cutawayDisabled.review.some(r=>r.kind==='daylight_sun_inside_room'))

  const cutawayEnabled=inspectDaylight(
    {room:[6,3,6],sceneType:'interior',cutaway:true},
    {THREE:T,scene:makeScene(new T.Vector3(0.5,1.8,0.5),5,20),renderer:{shadowMap:{enabled:true}}}
  )
  assert.ok(!cutawayEnabled.review.some(r=>r.kind==='daylight_sun_inside_room'))
})

test('all four lighting presets render cleanly in Playwright without shadow clipping',async()=>{
  const presetNames=Object.keys(lightingPresets)
  assert.deepEqual(presetNames,['morning','goldenHourInterior','cozyNightInterior','studioShowcase'])
  const beautyByPreset=new Map()
  for(const presetName of presetNames) {
    const result=await run((plan,_brief,files)=>{
      files.set('scene.js',files.get('scene.js')
        .replace('contactShadows, windowLight','contactShadows, applyLightingPreset')
        .replace('windowLight(scene,{center:new T.Vector3(0,(sill+lintel)/2,back+thickness/2),width:opening,height:lintel-sill})',
          `applyLightingPreset(scene,${JSON.stringify(presetName)},{room:plan.room,center:new T.Vector3(0,(sill+lintel)/2,back+thickness/2),width:opening,height:lintel-sill})`))
    },true)
    assert.equal(result.status,'passed',presetName+' '+JSON.stringify(result.summary))
    assert.equal(result.checked.daylight?.review.length ?? 0,0,presetName+' '+JSON.stringify(result.checked.daylight))
    const shot=result.shots.find(s=>s.id==='overview' && s.pass==='beauty')
    assert.ok(shot && shot.data.length>0)
    beautyByPreset.set(presetName,shot.data)
  }
  assert.ok(!beautyByPreset.get('morning').equals(beautyByPreset.get('goldenHourInterior')))
  assert.ok(!beautyByPreset.get('morning').equals(beautyByPreset.get('cozyNightInterior')))
  assert.ok(!beautyByPreset.get('morning').equals(beautyByPreset.get('studioShowcase')))
})

test('ensureNeutralEnvironment populates scene.environment via PMREM without clobbering existing HDRIs',async()=>{
  const files=await starterFiles('assets','interior')
  const sceneSrc=files.get('scene.js')
    .replace("import { contactShadows, windowLight } from './window-light.js'",
      "import { contactShadows } from './window-light.js'\nimport { ensureNeutralEnvironment } from './window-view.js'")
    .replace('windowLight(scene,{center:new T.Vector3(0,(sill+lintel)/2,back+thickness/2),width:opening,height:lintel-sill})',`
      const light=new T.DirectionalLight('#fff',1.2)
      light.position.set(0,4,-6)
      light.castShadow=true
      scene.add(light,light.target)
    `)
    .replace('return {createComposer:contactShadows}',`
      return {createComposer:(renderer,world,camera)=>{
        const env=ensureNeutralEnvironment(world,renderer)
        if (!env || !world.environment?.isTexture || Math.abs(world.environmentIntensity-0.35)>1e-6)
          throw new Error('Expected neutral PMREM environment fallback')
        const custom=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1)
        custom.needsUpdate=true
        world.environment=custom
        const kept=ensureNeutralEnvironment(world,renderer)
        if (kept!==custom || world.environment!==custom)
          throw new Error('Expected ensureNeutralEnvironment to preserve existing environment')
        return contactShadows(renderer,world,camera)
      }}`)
  files.set('scene.js',sceneSrc)
  const project=projectSnapshot(new Map([...files].map(([name,value])=>[name,Buffer.from(value)])))
  const result=await inspect({...project,preview:false,config:{executablePath:process.env.CHROME_PATH}})
  assert.deepEqual(result.errors,[])
  assert.equal(result.status,'passed',JSON.stringify(result.summary))
})

test('inspectBedroom tolerates cutaway walls and ceiling while respecting explicit overrides',async()=>{
  const basePlan=await starterPlan('procedural','bedroom')
  const scene=new T.Scene()
  const mat=new T.MeshStandardMaterial({color:'#ffffff'})
  const makeBox=(name,w,h,d,x,y,z)=>{
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat)
    mesh.name=name
    mesh.position.set(x,y,z)
    scene.add(mesh)
    return mesh
  }
  makeBox('mattress',1.55,0.23,2,0,0.425,0)
  makeBox('sleep_pillow',0.72,0.16,0.44,0,0.62,-0.64)
  makeBox('throw_top',1.44,0.014,1.06,0,0.547,0.39)
  globalThis.window={__dshRenderState:{THREE:T,scene}}
  try {
    // Cutaway skips missing ceiling fixture and cutaway entrance (+z is in default ['-x', '+z'])
    const cutawayDefault=inspectBedroom({...basePlan,cutaway:true,route:[[0,0],[0,1]]})
    assert.deepEqual(cutawayDefault.issues,[])

    // Missing entrance is also skipped in cutaway mode
    const noEntrancePlan={...basePlan,cutaway:{enabled:true},bedroom:{...basePlan.bedroom,entrance:undefined},route:[[0,0],[0,1]]}
    assert.deepEqual(inspectBedroom(noEntrancePlan).issues,[])

    // When ceiling: true is explicitly requested in cutaway, missing ceiling fixture is still flagged
    const keepCeiling=inspectBedroom({...basePlan,cutaway:{enabled:true,ceiling:true},route:[[0,0],[0,1]]})
    assert.ok(keepCeiling.issues.some(i=>i.kind==='bedroom_ceiling_fixture_missing'))
    assert.ok(!keepCeiling.issues.some(i=>i.kind==='bedroom_route_misses_threshold'))

    // When entrance wall (+z) is NOT in cutaway.walls, entrance checks still run
    const keepEntranceWall=inspectBedroom({...basePlan,cutaway:{enabled:true,walls:['-x']},route:[[0,0],[0,1]]})
    assert.ok(keepEntranceWall.issues.some(i=>i.kind==='bedroom_route_misses_threshold'))
    assert.ok(!keepEntranceWall.issues.some(i=>i.kind==='bedroom_ceiling_fixture_missing'))

    // cutaway: { enabled: false } enforces all bedroom checks
    const disabledCutaway=inspectBedroom({...basePlan,cutaway:{enabled:false},route:[[0,0],[0,1]]})
    assert.ok(disabledCutaway.issues.some(i=>i.kind==='bedroom_route_misses_threshold'))
    assert.ok(disabledCutaway.issues.some(i=>i.kind==='bedroom_ceiling_fixture_missing'))
  } finally {
    delete globalThis.window
  }
})

test('real bedroom cutaway scene passes Playwright inspection without ceiling or +z/-x entrance walls',async()=>{
  const files=await starterFiles('procedural','bedroom')
  const plan=JSON.parse(files.get('scene-plan.json'))
  const brief=JSON.parse(files.get('scene-brief.json'))
  plan.cutaway=true
  plan.ground={surfaces:['floor']}
  plan.route=[[0.8,1.4],[0.55,0.25]]
  plan.views=plan.views.filter(v=>v.id!=='entrance')
  brief.views=brief.views.filter(v=>v.id!=='entrance')
  files.set('scene-plan.json',JSON.stringify(plan))
  files.set('scene-brief.json',JSON.stringify(brief))
  let sceneSrc=files.get('scene.js')
  sceneSrc=sceneSrc
    .replace("  box(shell,'ceiling',0,h+.06,0,w,.12,d,wall)\n",'')
    .replace("  for(const side of [-1,1]) box(shell,'',side*(w+.12)/2,h/2,0,.12,h,d,wall)\n","  box(shell,'',(w+.12)/2,h/2,0,.12,h,d,wall)\n")
    .replace(/  const left=e\.center-e\.width\/2[\s\S]*?light\.position\.y=-\.105\n  lamp\.add\(light\)\n/,'')
    .replace('windowLight(scene,{center:new T.Vector3(0,1.57,z+.06),width:1.6,height:1.3})',
      'windowLight(scene,{center:new T.Vector3(0,1.57,z+.06),width:1.6,height:1.3,room:plan.room})')
  files.set('scene.js',sceneSrc)
  const project=projectSnapshot(new Map([...files].map(([name,value])=>[name,Buffer.from(value)])))
  const result=await inspect({...project,preview:false,config:{executablePath:process.env.CHROME_PATH}})
  assert.deepEqual(result.errors,[])
  assert.equal(result.status,'passed',JSON.stringify({issues:result.issues,summary:result.summary}))
  assert.deepEqual(result.checked.bedroom.issues,[])
  assert.equal(result.checked.daylight?.review.length ?? 0,0)
})
