// Run in the same task as view() to sample the actual composited canvas before
// WebGL discards it. A small depth-tested ID pass separates occlusion from light.
export function measureView({id,rule,artDirection}) {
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
  const subjectsList=Array.isArray(rule.subjects)?rule.subjects:[]
  const result={view:id,samples:total,subjects:[],issues:[],review:[],stagingReview:[]}
  const mask=new Uint8Array(total*4)
  const targets=subjectsList.map(name=>scene.getObjectByName(name))
  const stats=targets.map(()=>({
    pixels:0,x:0,dark:0,bright:0,lumaSum:0,
    minX:w,minY:h,maxX:-1,maxY:-1,
    edgeLeft:false,edgeRight:false,edgeTop:false,edgeBottom:false,borderTouch:0
  }))
  const fraction=(n,d)=>d?+(n/d).toFixed(4):null
  const order=rule.leftOf?.map(name=>subjectsList.indexOf(name))
  function reversed(hits) {
    if (!order) return false
    const [a,b]=order.map(i=>hits[i])
    return a.pixels>=4 && b.pixels>=4 && a.x/a.pixels>=b.x/b.pixels
  }
  if (targets.length) {
    const target=new T.WebGLRenderTarget(w,h)
    const oldTarget=renderer.getRenderTarget(), bg=scene.background, override=scene.overrideMaterial
    const shadows=renderer.shadowMap.autoUpdate
    const saved=[], materials=new Map(), scratch=new Uint8Array(mask.length), ids=new Map(), occluders=[]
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
      const raycaster=new T.Raycaster()
      const dir=new T.Vector3()
      // Reward legibility of every subject. Additional pixels on an already
      // dominant foreground object should not compensate for an invisible prop.
      const score=hits=>hits.reduce((sum,h)=>sum+Math.log1p(Math.min(h.pixels,128)),0)
      let best=reversed(original)?-1:score(original)
      result.candidatesTested=0
      for (const [dx,dy] of [[0,0],[-1,.35],[1,.35],[0,1]]) {
        cam.position.copy(eye).addScaledVector(right,dx*step)
        cam.position.y+=dy*step
        dir.subVectors(cam.position,center)
        const dist=dir.length()
        if (dist>1e-4) {
          dir.divideScalar(dist)
          raycaster.set(center,dir)
          raycaster.far=dist
          const hits=raycaster.intersectObjects(occluders,false)
          if (hits.length) {
            const safeDist=hits[0].distance-0.22
            if (safeDist<=0.35) continue
            cam.position.copy(center).addScaledVector(dir,safeDist)
          }
        }
        cam.lookAt(center)
        cam.updateMatrixWorld(true)
        const hits=sample(cam,scratch)
        result.candidatesTested++
        if (reversed(hits) || hits.some((h,i)=>h.pixels<Math.max(4,original[i].pixels*.5))) continue
        if (score(hits)<=best+.05) continue
        best=score(hits)
        result.suggestedView={eye:vector(cam.position),target:vector(center),fov:cam.fov,
          subjects:hits.map((hit,i)=>({object:subjectsList[i],pixels:hit.pixels,screenX:fraction(hit.x,hit.pixels*w)}))}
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
        const origMats=Array.isArray(node.material)?node.material:[node.material]
        const isOpaque=!node.userData?.sky && origMats.every(m=>m?.visible && !m.transparent && !(m.transmission>0) && m.opacity>=0.25)
        const isTarget=index>=0
        if (isOpaque && !isTarget) occluders.push(node)
        function paint(original) {
          const key=index+'/'+original.uuid
          if (!materials.has(key)) {
            const m=new T.MeshBasicMaterial({side:original.side,toneMapped:false,fog:false,
              visible:original.visible && original.opacity>0 && !(original.transparent && original.opacity<0.25) && (index>=0 || !(original.transmission>0)),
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
  }
  const lumaGrid=new Float32Array(total)
  const ownerGrid=new Int16Array(total)
  let dark=0, bright=0, totalLuma=0, unionPixels=0, unionX=0, unionY=0
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const p=y*w+x, i=4*p
    const luma=(0.2126*rgba[i]+0.7152*rgba[i+1]+0.0722*rgba[i+2])/255
    lumaGrid[p]=luma
    totalLuma+=luma
    const black=Math.max(rgba[i],rgba[i+1],rgba[i+2])<=8
    const white=Math.min(rgba[i],rgba[i+1],rgba[i+2])>=250
    dark+=black
    bright+=white
    const idx=mask[4*((h-1-y)*w+x)]-1
    const valid=idx>=0 && idx<targets.length
    ownerGrid[p]=valid ? idx : -1
    if (valid) {
      unionPixels++
      unionX+=x+.5
      unionY+=y+.5
      const hit=stats[idx]
      hit.pixels++
      hit.x+=x+.5
      hit.dark+=black
      hit.bright+=white
      hit.lumaSum+=luma
      if (x<hit.minX) hit.minX=x
      if (x>hit.maxX) hit.maxX=x
      if (y<hit.minY) hit.minY=y
      if (y>hit.maxY) hit.maxY=y
      if (x<2) hit.edgeLeft=true
      if (x>=w-2) hit.edgeRight=true
      if (y<2) hit.edgeTop=true
      if (y>=h-2) hit.edgeBottom=true
      if (x<2 || x>=w-2 || y<2 || y>=h-2) hit.borderTouch++
    }
  }
  result.nearBlack=fraction(dark,total)
  result.nearWhite=fraction(bright,total)
  result.meanLuma=fraction(totalLuma,total)
  result.subjectCoverage=+(unionPixels/total).toFixed(4)
  result.centerOfMass=unionPixels>0 ? [+(unionX/(unionPixels*w)).toFixed(4),+(unionY/(unionPixels*h)).toFixed(4)] : null
  result.whitespaceBalance=result.centerOfMass
    ? +Math.max(0,Math.min(1,1-2*Math.max(Math.abs(result.centerOfMass[0]-0.5),Math.abs(result.centerOfMass[1]-0.5)))).toFixed(4)
    : null
  const minSep=artDirection?.palette?.luminanceContrast==='high' ? 0.12
    : artDirection?.palette?.luminanceContrast==='low' ? 0.04 : 0.08
  for (const [i,object] of subjectsList.entries()) {
    const s=stats[i]
    const {pixels,x,dark,bright}=s
    const meanLuma=fraction(s.lumaSum,pixels)
    let borderLuma=null, luminanceSeparation=null
    if (pixels>0) {
      let bSum=0, bCount=0
      const y0=Math.max(0,s.minY-2), y1=Math.min(h-1,s.maxY+2)
      const x0=Math.max(0,s.minX-2), x1=Math.min(w-1,s.maxX+2)
      for (let py=y0;py<=y1;py++) for (let px=x0;px<=x1;px++) {
        const gp=py*w+px
        if (ownerGrid[gp]===i) continue
        let near=false
        for (let dy=-2;dy<=2 && !near;dy++) {
          const ny=py+dy
          if (ny<0 || ny>=h) continue
          for (let dx=-2;dx<=2;dx++) {
            const nx=px+dx
            if (nx>=0 && nx<w && ownerGrid[ny*w+nx]===i) { near=true; break }
          }
        }
        if (near) { bSum+=lumaGrid[gp]; bCount++ }
      }
      if (bCount>0) {
        borderLuma=+(bSum/bCount).toFixed(4)
        luminanceSeparation=+Math.abs(meanLuma-borderLuma).toFixed(4)
      }
    }
    const clippedEdges=[]
    if (s.edgeLeft) clippedEdges.push('left')
    if (s.edgeRight) clippedEdges.push('right')
    if (s.edgeTop) clippedEdges.push('top')
    if (s.edgeBottom) clippedEdges.push('bottom')
    const bbox=pixels>0 ? [+(s.minX/w).toFixed(4),+(s.minY/h).toFixed(4),+((s.maxX+1)/w).toFixed(4),+((s.maxY+1)/h).toFixed(4)] : null
    const row={object,pixels,screenX:fraction(x,pixels*w),nearBlack:fraction(dark,pixels),nearWhite:fraction(bright,pixels),
      bbox,clippedEdges,meanLuma,borderLuma,luminanceSeparation}
    const {isolatedPixels,occlusion,outsideFrame}=s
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

    const isShellOrGround=/^(floor|hall_floor|shell|ceiling|ground|terrain)$/i.test(object) || !!targets[i]?.userData?.ground
    const borderTouchRatio=pixels ? +(s.borderTouch/pixels).toFixed(4) : 0
    if (pixels>=4 && !isShellOrGround && (clippedEdges.length>=2 || borderTouchRatio>0.20)) {
      result.stagingReview.push({
        kind:'subject_edge_clipped',severity:'suggestion',category:'framing',view:id,object,
        message:`${object} is clipped against the viewport border (${clippedEdges.join(', ')}) in view ${id}.`,
        metric:{clippedEdges,borderTouchRatio}
      })
    }
    if (pixels>=16 && luminanceSeparation!==null && luminanceSeparation<minSep) {
      result.stagingReview.push({
        kind:'low_luminance_separation',severity:'suggestion',category:'palette',view:id,object,
        message:`${object} has low local luminance separation (${luminanceSeparation} < ${minSep}) against its surroundings in view ${id}.`,
        metric:{luminanceSeparation,meanLuma,borderLuma,minSeparation:minSep}
      })
    }
  }
  if (subjectsList.length>0) {
    if (result.subjectCoverage<0.04) {
      result.stagingReview.push({
        kind:'framing_too_small',severity:'suggestion',category:'framing',view:id,
        message:`Subject coverage (${result.subjectCoverage}) is very small (< 0.04) in view ${id}.`,
        metric:{subjectCoverage:result.subjectCoverage}
      })
    } else if (result.subjectCoverage>0.78) {
      result.stagingReview.push({
        kind:'framing_overfilled',severity:'suggestion',category:'framing',view:id,
        message:`Subject coverage (${result.subjectCoverage}) overfills the frame (> 0.78) in view ${id}.`,
        metric:{subjectCoverage:result.subjectCoverage}
      })
    }
    if (unionPixels>0 && result.whitespaceBalance<0.45) {
      result.stagingReview.push({
        kind:'composition_imbalance',severity:'suggestion',category:'composition',view:id,
        message:`Subject composition is off-balance (whitespaceBalance=${result.whitespaceBalance} < 0.45) in view ${id}.`,
        metric:{whitespaceBalance:result.whitespaceBalance,centerOfMass:result.centerOfMass}
      })
    }
  }
  if (rule.leftOf) {
    const [left,right]=rule.leftOf.map(name=>result.subjects.find(s=>s.object===name))
    if (left.pixels>=4 && right.pixels>=4 && left.screenX>=right.screenX)
      result.review.push({kind:'screen_order',view:id,expected:rule.leftOf})
  }
  return result
}
