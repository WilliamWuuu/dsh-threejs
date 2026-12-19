// These functions execute in the offline preview page through Playwright.
export async function captureRenderer(viewId) {
  if (window.studio.getRenderState) {
    window.__dshRenderState = window.studio.getRenderState()
    return
  }
  // Pre-0.4 viewers only expose camera presets. Observe a real screen draw
  // using Three's public render hook, without rewriting the saved project.
  const THREE = await import('three')
  const previous = THREE.Scene.prototype.onBeforeRender
  THREE.Scene.prototype.onBeforeRender = function(renderer, scene, camera, renderTarget) {
    previous.call(this, renderer, scene, camera, renderTarget)
    if (!renderTarget) window.__dshRenderState = {THREE, scene, camera, renderer}
  }
  try { window.studio.view(viewId) }
  finally { THREE.Scene.prototype.onBeforeRender = previous }
}

export function inspectGround({plan,engine}) {
  const {THREE:T, scene} = window.__dshRenderState
  scene.updateMatrixWorld(true)
  const surfaces = new Set()
  const visibleMeshes = new Set()
  scene.traverseVisible(o => {
    if (o.isMesh && (Array.isArray(o.material) ? o.material : [o.material]).some(m=>m.visible)) visibleMeshes.add(o)
  })
  const issues = []
  const options = plan.ground ?? {}
  function addSurface(object) {
    object.traverseVisible(o => { if (visibleMeshes.has(o)) surfaces.add(o) })
  }
  let source = 'declared'
  if (options.surfaces) {
    for (const id of options.surfaces) {
      const obj = scene.getObjectByName(id)
      if (obj) addSurface(obj)
      else issues.push({kind:'missing_ground_surface', object:id})
    }
  } else {
    scene.traverseVisible(o => { if (o.userData.ground === true) addSurface(o) })
    // Older worlds have no tags. Identify subdivided, horizontal terrain planes
    // by their design dimensions even when a bad displacement collapsed them.
    if (!surfaces.size) {
      source = 'inferred'
      const up = new T.Vector3(0,0,1)
      for (const mesh of visibleMeshes) {
        if (mesh.geometry.type !== 'PlaneGeometry') continue
        const p = mesh.geometry.parameters
        const scale = mesh.getWorldScale(new T.Vector3())
        const normal = up.clone().transformDirection(mesh.matrixWorld)
        if (Math.abs(normal.y) > 0.85 && p.widthSegments > 1 && p.heightSegments > 1 &&
            Math.min(p.width*Math.abs(scale.x), p.height*Math.abs(scale.y)) >= Math.min(plan.room[0],plan.room[2])*0.8) surfaces.add(mesh)
      }
    }
  }
  const contacts = plan.objects.filter(o => o.grounded)
  const required = options.surfaces || options.coverage || contacts.length || (plan.sceneType && plan.route.length)
  if (!surfaces.size) {
    if (required) issues.push({kind:'ground_missing', reason:'no walkable surface found'})
    return {issues, ground:{source:'none', samples:0, hits:0}}
  }
  const targets = [...surfaces]
  const bounds = new T.Box3()
  for (const mesh of targets) bounds.union(new T.Box3().setFromObject(mesh))
  const ray = new T.Raycaster()
  ray.ray.direction.set(0,-1,0)
  const checked = {source, samples:0, hits:0, coverageSamples:0, contacts:0,
    bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()}}
  const reported = new Set()
  const normalMatrix = new T.Matrix3()
  const minUp = Math.cos((options.maxSlopeDegrees ?? 35) * Math.PI/180)
  function hitAt(x,z) {
    ray.ray.origin.set(x, bounds.max.y + 1, z)
    return ray.intersectObjects(targets,false)[0]
  }
  function sample(x,z,where) {
    checked.samples++
    const hit = hitAt(x,z)
    if (hit) checked.hits++
    let kind, slopeDegrees
    if (!hit) kind = 'ground_missing'
    else if (where === 'route' && hit.face) {
      let transform = hit.object.matrixWorld
      if (hit.instanceId !== undefined) {
        const local = new T.Matrix4()
        hit.object.getMatrixAt(hit.instanceId,local)
        transform = transform.clone().multiply(local)
      }
      const normal = hit.face.normal.clone().applyNormalMatrix(normalMatrix.getNormalMatrix(transform))
      if (normal.y + 1e-6 < minUp) {
        kind = 'ground_slope'
        slopeDegrees = Math.round(T.MathUtils.radToDeg(Math.acos(T.MathUtils.clamp(normal.y,-1,1)))*10)/10
      }
    }
    const key = where + ':' + kind
    if (kind && !reported.has(key)) {
      issues.push({kind, where, at:[x,z], ...(slopeDegrees !== undefined ? {slopeDegrees} : {})})
      reported.add(key)
    }
  }
  for (let i=0; i<plan.route.length; i++) {
    const [x,z] = plan.route[i]
    if (!i) { sample(x,z,'route'); continue }
    const [px,pz] = plan.route[i-1]
    const steps = Math.min(256, Math.ceil(Math.hypot(x-px,z-pz)/0.25))
    for (let j=1; j<=steps; j++) sample(px+(x-px)*j/steps, pz+(z-pz)*j/steps, 'route')
  }
  if (options.coverage) {
    const [x0,z0,x1,z1] = options.coverage
    for (let row=0; row<5; row++) for (let col=0; col<5; col++) {
      sample(x0+(x1-x0)*col/4,z0+(z1-z0)*row/4,'coverage')
      checked.coverageSamples++
    }
  }
  const readings = []
  const independent = engine.independentObjects(scene,plan)
  for (const {id} of contacts) {
    const obj = scene.getObjectByName(id)
    if (!obj) continue // The object check already reports this.
    const points = engine.contacts(obj,independent)
    if (points.length) {
      const measured = engine.measure(points,id,'ground',new T.Vector3(0,1,0),p=>hitAt(p.x,p.z)?.point)
      checked.contacts += measured.length
      readings.push(...measured)
      for (const r of measured) {
        if (r.gapMeters===null || Math.abs(r.gapMeters)>(options.contactTolerance ?? 0.05)) issues.push({kind:'ground_contact',...r})
      }
      continue
    }
    const box = new T.Box3().setFromObject(obj,true)
    if (box.isEmpty()) { issues.push({kind:'empty_bounds',object:id}); continue }
    const {x,z} = box.getCenter(new T.Vector3())
    const hit = hitAt(x,z)
    checked.contacts++
    const gap = hit ? box.min.y-hit.point.y : null
    if (gap === null || Math.abs(gap) > (options.contactTolerance ?? 0.05)) {
      issues.push({kind:'ground_contact', object:id, at:[x,z], gapMeters:gap})
    }
  }
  return {issues, ground:checked,readings}
}

export function inspectSky(viewId) {
  const {THREE:T,scene,camera} = window.__dshRenderState
  const skies = [], blockers = []
  scene.traverseVisible(o => {
    if (!o.isMesh) return
    const materials = Array.isArray(o.material) ? o.material : [o.material]
    if (!o.layers.test(camera.layers) || !materials.some(m=>m.visible)) return
    const inferredDome = o.geometry.type === 'SphereGeometry' && materials.every(m=>m.side===T.BackSide) &&
      o.geometry.parameters.radius * o.getWorldScale(new T.Vector3()).length()/Math.sqrt(3) > 10
    if (o.userData.sky || inferredDome) skies.push(o)
    else if (materials.every(m=>m.visible && !m.transparent && !m.alphaTest)) blockers.push(o)
  })
  if (!skies.length) return null
  window.studio.view(viewId)
  const ray = new T.Raycaster()
  for (const y of [0,0.45,0.9]) for (const x of [0,-0.9,0.9,-0.45,0.45]) {
    ray.setFromCamera({x,y},camera)
    const sky = ray.intersectObjects(skies,false)[0]
    if (!sky) continue
    const depth = -sky.point.clone().applyMatrix4(camera.matrixWorldInverse).z
    if (depth <= camera.far) continue
    const blocker = ray.intersectObjects(blockers,false)[0]
    if (blocker && -blocker.point.clone().applyMatrix4(camera.matrixWorldInverse).z <= camera.far) continue
    return {kind:'sky_clipping',view:viewId, atNdc:[x,y], far:camera.far, depthMeters:+depth.toFixed(2)}
  }
  return null
}

// Look for sunlight passing through a solid wall around an opening. This
// samples the room perimeter in plan coordinates, not the finished pixels.
// Limit the test to broad, upright panels near the four outer walls.
export function inspectDaylight({room,sceneType,cutaway}, state=window.__dshRenderState) {
  if (sceneType!=='interior' && sceneType!=='bedroom') return null
  const {THREE:T,scene,renderer}=state
  const [w,h,d]=room
  const isCutaway=cutaway===true || (!!cutaway && typeof cutaway==='object' && cutaway.enabled!==false)
  const lights=[],panels=[]
  scene.updateMatrixWorld(true)
  scene.traverseVisible(node=>{
    if (node.isDirectionalLight && node.userData.lightRole==='daylight' && node.intensity>0) lights.push(node)
    if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh || node.userData.sky) return
    const materials=[node.material].flat()
    if (!materials.every(m=>m?.visible && !m.transparent && !m.transmission && !m.alphaTest &&
        !m.alphaMap && m.opacity===1 && !m.isMeshBasicMaterial)) return
    const shape=node.geometry
    if (shape.attributes.position?.count>2048) return
    if (!shape.boundingBox) shape.computeBoundingBox()
    const box=shape.boundingBox.clone().applyMatrix4(node.matrixWorld)
    const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3())
    if (size.y<.35 || box.min.y>=h || box.max.y<=0) return
    if ((size.x>=.35 && size.z<.45 && Math.abs(Math.abs(center.z)-d/2)<.25) ||
        (size.z>=.35 && size.x<.45 && Math.abs(Math.abs(center.x)-w/2)<.25)) panels.push(node)
  })
  if (!lights.length) return null
  const review=[]
  const projView=new T.Matrix4()
  const samplePoint=new T.Vector3()
  for (const sun of lights.slice(0,4)) {
    sun.updateMatrixWorld(true)
    sun.target.updateMatrixWorld(true)
    const sunPos=sun.getWorldPosition(new T.Vector3())
    const targetPos=sun.target.getWorldPosition(new T.Vector3())
    const dir=sunPos.clone().sub(targetPos).normalize()
    const lightName=sun.name || 'daylight'
    if (!renderer.shadowMap.enabled || !sun.castShadow) {
      review.push({kind:'daylight_shadows_disabled',light:lightName})
      continue
    }
    if (!isCutaway &&
        Math.abs(sunPos.x)<w/2-0.05 && sunPos.y>0 && sunPos.y<h-0.05 && Math.abs(sunPos.z)<d/2-0.05) {
      review.push({kind:'daylight_sun_inside_room',light:lightName,
        position:sunPos.toArray().map(v=>Math.round(v*1000)/1000)})
    }
    if (sun.shadow?.camera) {
      sun.shadow.camera.updateProjectionMatrix()
      sun.shadow.updateMatrices?.(sun)
      sun.shadow.camera.updateMatrixWorld(true)
      projView.multiplyMatrices(sun.shadow.camera.projectionMatrix, sun.shadow.camera.matrixWorldInverse)
      let inside=0, total=0
      for (let ix=0; ix<9; ix++) for (let iz=0; iz<9; iz++) {
        samplePoint.set(w*(ix/8-0.5), 0, d*(iz/8-0.5)).applyMatrix4(projView)
        total++
        if (Math.abs(samplePoint.x)<=1 && Math.abs(samplePoint.y)<=1 && Math.abs(samplePoint.z)<=1) inside++
      }
      const coverage=Math.round((inside/total)*1000)/1000
      if (coverage<0.85) {
        let maxXY=0, maxDepth=0
        for (const cx of [-w/2, w/2]) for (const cy of [0, h]) for (const cz of [-d/2, d/2]) {
          samplePoint.set(cx, cy, cz).applyMatrix4(sun.shadow.camera.matrixWorldInverse)
          maxXY=Math.max(maxXY, Math.abs(samplePoint.x), Math.abs(samplePoint.y))
          maxDepth=Math.max(maxDepth, -samplePoint.z)
        }
        review.push({
          kind:'daylight_shadow_frustum_clipped',
          light:lightName,
          coverage,
          suggestedReach:Math.ceil((maxXY+0.25)*10)/10,
          suggestedFar:Math.ceil(Math.max(18, maxDepth+0.5)*10)/10
        })
      }
    }
    if (dir.y<=0) continue
    if (!panels.some(panel=>!panel.castShadow)) continue
    const ray=new T.Raycaster(new T.Vector3(),dir)
    const gaps=new Map()
    for (let x=0;x<12;x++) for (let z=0;z<12;z++) {
      ray.ray.origin.set(w*((x+.5)/12-.5),.01,d*((z+.5)/12-.5))
      const hits=ray.intersectObjects(panels,false)
      if (!hits.length || hits.some(hit=>hit.object.castShadow)) continue
      const panel=hits[0].object
      if (!gaps.has(panel)) gaps.set(panel,{kind:'daylight_wall_leak',object:panel.name||panel.parent?.name||'unnamed panel',
        sample: hits[0].point.toArray().map(v=>Math.round(v*100)/100),rays:0})
      gaps.get(panel).rays++
    }
    review.push(...[...gaps.values()].sort((a,b)=>b.rays-a.rays).slice(0,6))
  }
  return {review}
}
