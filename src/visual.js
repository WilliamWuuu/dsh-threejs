// Run in the same task as view() to sample the actual composited canvas before
// WebGL discards it. A small depth-tested ID pass separates occlusion from light.
export function measureView({id,rule}) {
  window.studio.view(id)
  if (!rule) return
  const {THREE:T,scene,renderer,camera}=window.__dshRenderState
  const w=144,h=96, total=w*h
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  const ctx=canvas.getContext('2d')
  ctx.drawImage(renderer.domElement,0,0,w,h)
  const rgba=ctx.getImageData(0,0,w,h).data
  const result={view:id,samples:total,subjects:[],issues:[],review:[]}
  const target=new T.WebGLRenderTarget(w,h)
  const oldTarget=renderer.getRenderTarget(), bg=scene.background, override=scene.overrideMaterial
  const shadows=renderer.shadowMap.autoUpdate
  const saved=[], materials=new Map(), mask=new Uint8Array(total*4)
  const targets=rule.subjects.map(name=>scene.getObjectByName(name))
  const stats=targets.map(()=>({pixels:0,x:0,dark:0,bright:0}))
  const fraction=(n,d)=>d?+(n/d).toFixed(4):null
  const scratch=new Uint8Array(mask.length)
  const ids=new Map()
  function sample(cam,data) {
    renderer.clear()
    renderer.render(scene,cam)
    renderer.readRenderTargetPixels(target,0,0,w,h,data)
    const hits=targets.map(()=>({pixels:0,x:0}))
    for (let i=0;i<total;i++) {
      const hit=hits[data[4*i]-1]
      if (hit) { hit.pixels++; hit.x+=i%w+.5 }
    }
    return hits
  }
  const order=rule.leftOf?.map(name=>rule.subjects.indexOf(name))
  function reversed(hits) {
    if (!order) return false
    const [a,b]=order.map(i=>hits[i])
    return a.pixels>=4 && b.pixels>=4 && a.x/a.pixels>=b.x/b.pixels
  }
  function candidates(original) {
    if (rule.locked || targets.some(t=>!t) || !camera.isPerspectiveCamera) return
    const bounds=new T.Box3()
    for (const object of targets) bounds.expandByObject(object)
    if (bounds.isEmpty()) return
    const center=bounds.getCenter(new T.Vector3())
    const vector=v=>v.toArray().map(n=>+n.toFixed(4))
    result.suggestedTarget=vector(center)
    const eye=camera.getWorldPosition(new T.Vector3())
    const right=new T.Vector3().subVectors(center,eye).cross(camera.up).normalize()
    const step=Math.min(.75,eye.distanceTo(center)*.32)
    const cam=camera.clone(false)
    // Reward legibility of every subject. Additional pixels on an already
    // dominant foreground object should not compensate for an invisible prop.
    const score=hits=>hits.reduce((sum,h)=>sum+Math.log1p(Math.min(h.pixels,128)),0)
    let best=reversed(original)?-1:score(original)
    result.candidatesTested=0
    for (const [dx,dy] of [[0,0],[-1,.35],[1,.35],[0,1]]) {
      cam.position.copy(eye).addScaledVector(right,dx*step)
      cam.position.y+=dy*step
      cam.lookAt(center)
      const hits=sample(cam,scratch)
      result.candidatesTested++
      if (reversed(hits) || hits.some((h,i)=>h.pixels<Math.max(4,original[i].pixels*.5))) continue
      if (score(hits)<=best+.05) continue
      best=score(hits)
      result.suggestedView={eye:vector(cam.position),target:vector(center),fov:cam.fov,
        subjects:hits.map((hit,i)=>({object:rule.subjects[i],pixels:hit.pixels,screenX:fraction(hit.x,hit.pixels*w)}))}
    }
  }
  const count=renderer.info.render
  const before={calls:count.calls,triangles:count.triangles,points:count.points,lines:count.lines}
  try {
    renderer.shadowMap.autoUpdate=false
    scene.background=new T.Color(0)
    scene.overrideMaterial=null
    scene.traverseVisible(node=>{
      if (!node.material) return
      saved.push([node,node.material,node.visible])
      if (!node.isMesh) { node.visible=false; return }
      let index=-1
      for (let p=node; p && index<0; p=p.parent) index=targets.indexOf(p)
      function paint(original) {
        const key=index+'/'+original.uuid
        if (!materials.has(key)) {
          const m=new T.MeshBasicMaterial({side:original.side,toneMapped:false,fog:false,
            visible:original.visible && original.opacity>0 && !(original.transparent && original.opacity<0.25),
            alphaMap:original.alphaMap,alphaTest:original.alphaTest,map:original.alphaTest ? original.map : null})
          // Replace RGB after alpha testing, ignoring vertex/instance colors.
          m.onBeforeCompile=shader=>{
            shader.uniforms.subjectId={value:(index+1)/255}
            shader.fragmentShader='uniform float subjectId;\n'+shader.fragmentShader.replace(
              '#include <opaque_fragment>', 'gl_FragColor = vec4(subjectId,0.,0.,1.);')
          }
          ids.set(m,{index,visible:m.visible})
          materials.set(key,m)
        }
        return materials.get(key)
      }
      node.material=Array.isArray(node.material)?node.material.map(paint):paint(node.material)
    })
    renderer.setRenderTarget(target)
    const original=sample(camera,mask)
    // Bound the extra work for complex shots. Prioritize missing and tiny
    // subjects and report no ratio when a silhouette wasn't measured.
    const priority=original.map((hit,i)=>i).filter(i=>targets[i])
      .sort((a,b)=>original[a].pixels-original[b].pixels)
    for (const i of priority.slice(0,4)) {
      for (const [m,row] of ids) m.visible=row.visible && row.index===i
      const isolated=sample(camera,scratch)[i].pixels
      stats[i].isolatedPixels=isolated
      stats[i].occlusion=isolated ? fraction(Math.max(0,isolated-original[i].pixels),isolated) : null
      if (!isolated && !original[i].pixels) {
        const box=new T.Box3().setFromObject(targets[i])
        const frustum=new T.Frustum().setFromProjectionMatrix(
          new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
        stats[i].outsideFrame=!box.isEmpty() && !frustum.intersectsBox(box)
      }
    }
    for (const [m,row] of ids) m.visible=row.visible
    if (original.some((hit,i)=>hit.pixels<4 || stats[i].occlusion>.85) || reversed(original)) candidates(original)
  } finally {
    renderer.setRenderTarget(oldTarget)
    renderer.shadowMap.autoUpdate=shadows
    scene.background=bg
    scene.overrideMaterial=override
    for (const [node,material,visible] of saved) { node.material=material; node.visible=visible }
    for (const m of materials.values()) m.dispose()
    target.dispose()
    Object.assign(count,before)
  }
  let dark=0, bright=0
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const i=4*(y*w+x)
    const black=Math.max(rgba[i],rgba[i+1],rgba[i+2])<=8
    const white=Math.min(rgba[i],rgba[i+1],rgba[i+2])>=250
    dark+=black
    bright+=white
    const hit=stats[mask[4*((h-1-y)*w+x)]-1]
    if (hit) {
      hit.pixels++
      hit.x+=x+.5
      hit.dark+=black
      hit.bright+=white
    }
  }
  result.nearBlack=fraction(dark,total)
  result.nearWhite=fraction(bright,total)
  for (const [i,object] of rule.subjects.entries()) {
    const {pixels,x,dark,bright}=stats[i]
    const row={object,pixels,screenX:fraction(x,pixels*w),nearBlack:fraction(dark,pixels),nearWhite:fraction(bright,pixels)}
    const {isolatedPixels,occlusion,outsideFrame}=stats[i]
    if (isolatedPixels!==undefined) Object.assign(row,{isolatedPixels,occlusion})
    result.subjects.push(row)
    if (!targets[i]) result.issues.push({kind:'view_object_missing',view:id,object})
    else if (occlusion>.85 && isolatedPixels>=4)
      result.review.push({kind:'subject_occluded',view:id,object,occlusion,pixels,isolatedPixels})
    else if (!pixels) result.review.push({kind:'subject_not_sampled',view:id,object,
      reason:outsideFrame?'outside_frame':'unresolved_silhouette'})
    else if (pixels<4) result.review.push({kind:'subject_tiny',view:id,object,pixels})
    else if (rule.exposure!=='low-key' && row.nearBlack>.85)
      result.review.push({kind:'subject_underexposed',view:id,object,nearBlack:row.nearBlack})
    else if (rule.exposure!=='high-key' && row.nearWhite>.85)
      result.review.push({kind:'subject_overexposed',view:id,object,nearWhite:row.nearWhite})
  }
  if (rule.leftOf) {
    const [left,right]=rule.leftOf.map(name=>result.subjects.find(s=>s.object===name))
    if (left.pixels>=4 && right.pixels>=4 && left.screenX>=right.screenX)
      result.review.push({kind:'screen_order',view:id,expected:rule.leftOf})
  }
  return result
}
