// This function runs against the rendered scene, including saved projects with older viewers.
export function inspectBedroom(plan) {
  const {THREE:T,scene} = window.__dshRenderState
  const b = plan.bedroom ?? {}, issues = [], review = [], measurements = []
  scene.updateMatrixWorld(true)
  const bounds = o => new T.Box3().setFromObject(o,true)
  const center = box => box.getCenter(new T.Vector3())
  const visible = new Set()
  scene.traverseVisible(o=>{ if (!o.isMesh || [o.material].flat().some(m=>m?.visible && m.opacity>0)) visible.add(o) })
  const lookup = id => {
    const obj = id && scene.getObjectByName(id)
    return visible.has(obj) ? obj : null
  }
  const proxyMaterial = new T.MeshBasicMaterial({side:T.DoubleSide})
  const proxies = new Map()
  function surfaces(root) {
    const result = []
    root?.traverseVisible(o=>{
      if (!o.isMesh || !visible.has(o)) return
      if (!proxies.has(o)) {
        const mesh = new T.Mesh(o.geometry,proxyMaterial)
        mesh.matrixWorld.copy(o.matrixWorld)
        proxies.set(o,mesh)
      }
      result.push(proxies.get(o))
    })
    return result
  }
  const ray = new T.Raycaster()
  const v = (x,y,z)=>new T.Vector3(x,y,z)
  function cast(origin,direction,targets,range=Infinity) {
    ray.set(origin,direction)
    ray.far=range
    return ray.intersectObjects(targets,false)[0]
  }
  const isCutaway = plan.cutaway === true || (!!plan.cutaway && typeof plan.cutaway === 'object' && plan.cutaway.enabled !== false)
  const cutawayWalls = isCutaway ? (Array.isArray(plan.cutaway?.walls) ? plan.cutaway.walls : ['-x', '+z']) : []
  const cutawayCeiling = isCutaway && plan.cutaway?.ceiling !== true
  const entry=b.entrance
  const skipEntrance = isCutaway && (!entry || cutawayWalls.includes(entry.wall))
  if (!skipEntrance) {
    if (!entry) issues.push({kind:'bedroom_entrance_missing'})
    else {
      const alongX=entry.wall.endsWith('x'), sign=entry.wall[0]==='+' ? 1 : -1
      const edge=plan.room[alongX ? 0 : 2]/2
      const normal=alongX ? v(sign,0,0) : v(0,0,sign)
      const threshold=alongX ? v(sign*edge,0,entry.center) : v(entry.center,0,sign*edge)
      const tangent=alongX ? v(0,0,1) : v(1,0,0)
      const route=plan.route.map(([x,z])=>v(x,0,z).sub(threshold))
      const crosses=route.some((p,i)=>{
        if (!i) return false
        const a=route[i-1].dot(normal), z=p.dot(normal)
        if (a*z>0 || a===z) return false
        const at=route[i-1].clone().lerp(p,-a/(z-a))
        return Math.abs(at.dot(tangent))+.2<=entry.width/2+1e-6
      })
      if (!crosses || !route.some(p=>p.dot(normal)>=.2-1e-6) || !route.some(p=>p.dot(normal)<=-.2+1e-6))
        issues.push({kind:'bedroom_route_misses_threshold'})
      const passage=new T.Box3().setFromCenterAndSize(threshold.clone().setY(.94),
        alongX ? v(.8,1.82,entry.width) : v(entry.width,1.82,.8))
      const obstacles=[...visible].filter(o=>o.isMesh && bounds(o).intersectsBox(passage))
      let blocker
      for (const side of [-.19,0,.19]) for (const height of [.09,.45,1.05,1.5,1.8]) {
        const start=threshold.clone().addScaledVector(tangent,side).addScaledVector(normal,-.4).setY(height)
        const hit=cast(start,normal,obstacles,.8) ?? cast(start.addScaledVector(normal,.8),normal.clone().negate(),obstacles,.8)
        if (hit && !blocker) blocker={kind:'bedroom_doorway_blocked',object:hit.object.name || hit.object.parent?.name,at:hit.point.toArray()}
      }
      if (blocker) issues.push(blocker)
      const leaf=lookup(entry.door), handle=lookup(entry.handle)
      let attached=false
      leaf?.traverseVisible(o=>{if(o===handle && o!==leaf) attached=true})
      if (attached && leaf.isMesh && surfaces(handle).length) {
        leaf.geometry.computeBoundingBox()
        const handleBox=new T.Box3(), inverse=leaf.matrixWorld.clone().invert()
        for (const part of surfaces(handle)) {
          part.geometry.computeBoundingBox()
          handleBox.union(part.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(part.matrixWorld)))
        }
        attached=leaf.geometry.boundingBox.clone().expandByScalar(.015).intersectsBox(handleBox)
      } else attached=false
      if (!attached) issues.push({kind:'bedroom_handle_detached',object:entry.handle,on:entry.door})
    }
  }
  if (!cutawayCeiling) {
    const ceiling=lookup(b.ceiling), fixture=lookup(b.ceilingLight)
    let emitter=false
    fixture?.traverseVisible(o=>{if ((o.isPointLight || o.isSpotLight || o.isRectAreaLight) && o.userData.lightRole==='fixture') emitter=true})
    const lampParts=surfaces(fixture)
    if (!ceiling || !lampParts.length || !emitter || ceiling===fixture) issues.push({kind:'bedroom_ceiling_fixture_missing'})
    else {
      const partBounds=lampParts.map(mesh=>{
        mesh.geometry.computeBoundingBox()
        return mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)
      })
      const cap=partBounds.sort((a,c)=>c.max.y-a.max.y)[0], top=cap.max.y
      const origin=center(cap).setY(top-.04)
      const hit=cast(origin,v(0,1,0),surfaces(ceiling),.08)
      if (!hit || Math.abs(hit.point.y-top)>.015 || Math.abs(hit.point.y-plan.room[1])>.12)
        issues.push({kind:'bedroom_ceiling_fixture_detached',object:b.ceilingLight,on:b.ceiling})
    }
  }
  function measureFabric(row,pillow) {
    const item=lookup(row.object), support=lookup(row.on)
    if (!item || !support) {issues.push({kind:'bedroom_part_missing',...row});return}
    const axis=pillow?'y':row.normal[1], sign=pillow || row.normal[0]==='+' ? 1 : -1
    const dir=v(0,0,0);dir[axis]=sign
    if (pillow) {
      const up=v(0,1,0).transformDirection(item.matrixWorld)
      const degrees=T.MathUtils.radToDeg(up.angleTo(v(0,1,0)))
      if (degrees>6) issues.push({kind:'bedroom_sleep_pillow_tilt',object:row.object,degrees})
    }
    const box=bounds(item), targetBox=bounds(support), sides=['x','y','z'].filter(a=>a!==axis)
    const layers=surfaces(item), under=surfaces(support), gaps=[]
    for(let i=0;i<7;i++) for(let j=0;j<7;j++) {
      const point=v(0,0,0)
      sides.forEach((a,k)=>{
        const t=(pillow ? .30 : .06)+(k?j:i)/6*(pillow ? .40 : .88)
        point[a]=T.MathUtils.lerp(box.min[a],box.max[a],t)
      })
      point[axis]=(sign>0 ? Math.max(box.max[axis],targetBox.max[axis]) : Math.min(box.min[axis],targetBox.min[axis]))+sign*.1
      const down=dir.clone().negate(), supportHit=cast(point,down,under)
      point[axis]=sign>0 ? box.min[axis]-.1 : box.max[axis]+.1
      const hit=cast(point,dir,layers)
      if(hit && supportHit) gaps.push((hit.point[axis]-supportHit.point[axis])*sign)
    }
    if(gaps.length<9){review.push({kind:'bedroom_contact_insufficient_samples',...row,samples:gaps.length});return}
    const reading={...row,samples:gaps.length,minGap:Math.min(...gaps),maxGap:Math.max(...gaps)}
    measurements.push(reading)
    if(reading.minGap < -.01 || reading.maxGap > .018) issues.push({kind:'bedroom_fabric_contact',...reading})
  }
  if (!b.pillows?.length) review.push({kind:'bedroom_sleep_pillows_unspecified'})
  for(const row of b.pillows ?? []) measureFabric(row,true)
  for(const row of b.drapes ?? []) measureFabric(row,false)
  // Sample opaque texels only, in the board's local space so rotated shelves also work.
  const pixels=new Map()
  function leafPixels(map) {
    if(pixels.has(map)) return pixels.get(map)
    let result=null
    try {
      const c=document.createElement('canvas');c.width=c.height=128
      const ctx=c.getContext('2d');ctx.drawImage(map.image,0,0,128,128)
      result=ctx.getImageData(0,0,128,128).data
    } catch {}
    pixels.set(map,result)
    return result
  }
  for(const row of b.foliage ?? []) {
    const plant=lookup(row.object),board=lookup(row.on)
    if(!plant || !board){issues.push({kind:'bedroom_part_missing',...row});continue}
    if(board.geometry?.type!=='BoxGeometry'){review.push({kind:'bedroom_foliage_unsupported_board',...row});continue}
    board.geometry.computeBoundingBox()
    const wood=board.geometry.boundingBox.clone().expandByScalar(-.001)
    const inverse=board.matrixWorld.clone().invert()
    let tested=0,inside=0,unsupported=0
    plant.traverseVisible(leaf=>{
      const m=leaf.material
      if(!leaf.isMesh || !visible.has(leaf) || !m?.alphaTest) return
      if(leaf.geometry.type!=='PlaneGeometry' || m.alphaMap || !m.map || m.map.channel!==0){unsupported++;return}
      const rgba=leafPixels(m.map)
      if(!rgba){unsupported++;return}
      tested++
      if(!bounds(leaf).intersectsBox(bounds(board))) return
      const transform=inverse.clone().multiply(leaf.matrixWorld), size=leaf.geometry.parameters
      const uv=new T.Vector2(), p=new T.Vector3()
      for(let i=1;i<25;i++) for(let j=1;j<25;j++){
        const u=i/25,w=j/25
        if(!wood.containsPoint(p.set((u-.5)*size.width,(w-.5)*size.height,0).applyMatrix4(transform)))continue
        m.map.transformUv(uv.set(u,w))
        const alpha=rgba[(Math.min(127,Math.floor(uv.y*128))*128+Math.min(127,Math.floor(uv.x*128)))*4+3]/255
        if(alpha*m.opacity>=m.alphaTest){inside++;return}
      }
    })
    measurements.push({...row,leavesSampled:tested,leavesInside:inside})
    if(inside)issues.push({kind:'bedroom_leaf_inside_board',...row,count:inside})
    if(!tested || unsupported)review.push({kind:'bedroom_foliage_incomplete',...row,unsupported})
  }
  proxyMaterial.dispose()
  return {issues,review,measurements}
}
