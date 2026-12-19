// Runs against the rendered world in Chrome, including projects with older viewers.
// Distances are in world meters. Sibling transforms and scene parenting alone do
// not establish either a mechanical joint or permission to occupy the same space.
export function inspectPhysical({plan, state = window.__dshRenderState}) {
  const {THREE:T,scene} = state
  const tolerance = 0.002
  const objects = new Map(plan.objects.map(row=>[row.id,row]))
  const entries = [], issues = [], review = [], lights = [], shadowReview = []
  const shapes = new WeakMap(), doubleSide = new T.MeshBasicMaterial({side:T.DoubleSide})
  const coverage = {meshes:0, testedPairs:0, rigidInternalPairs:0, openOrUnsupported:0, unresolvedPairs:0, exemptedOpenDecor:0, incomplete:false}
  const joins = new Map()
  for (const row of plan.objects) if (row.joinedTo) joins.set(row.id,{target:row.joinedTo,near:false,verified:false})
  const rigidParts=new Map()
  const jointTargets = new Set([...joins.values()].map(j=>j.target))
  const sites = globalThis.__dshPartSites
  let topologyBudget=2000000, rayBudget=18000000
  scene.updateMatrixWorld(true)

  // Weld UV seams for the topology check. A pair of ray hits on a folded sheet
  // is not evidence of occupied volume. Reject boundaries and non-manifold edges.
  function shape(geometry) {
    if (shapes.has(geometry)) return shapes.get(geometry)
    const pos = geometry.attributes.position, index = geometry.index
    const count = index?.count ?? pos.count
    const result = {closed:false, box:false}
    shapes.set(geometry,result)
    if (count>180000 || count>topologyBudget || geometry.drawRange.start!==0 || geometry.drawRange.count<count) return result
    topologyBudget-=count
    const ids = new Map(), edges = new Map(), vertices = []
    const point = new T.Vector3()
    for (let i=0;i<pos.count;i++) {
      point.fromBufferAttribute(pos,i)
      const key = [point.x,point.y,point.z].map(v=>Math.round(v*1e6)).join(',')
      if (!ids.has(key)) ids.set(key,ids.size)
      vertices.push(ids.get(key))
    }
    for (let i=0;i<count;i+=3) {
      const tri=[0,1,2].map(k=>vertices[index ? index.getX(i+k) : i+k])
      if (new Set(tri).size!==3) continue
      for (let k=0;k<3;k++) {
        const a=tri[k], b=tri[(k+1)%3], key=Math.min(a,b)*ids.size+Math.max(a,b)
        // Encode the count and winding balance. A closed oriented edge occurs twice, once each way.
        const edge=edges.get(key) ?? {count:0,sum:0}
        edge.count++
        edge.sum+=a<b ? 1 : -1
        edges.set(key,edge)
      }
    }
    result.closed=edges.size>0 && [...edges.values()].every(e=>e.count===2 && e.sum===0)
    if (result.closed && geometry.type==='BoxGeometry' && ids.size===8) {
      const bounds=geometry.boundingBox
      result.box=Array.from({length:pos.count},(_,i)=>point.fromBufferAttribute(pos,i).toArray().every((v,k)=>
        Math.min(Math.abs(v-bounds.min.getComponent(k)),Math.abs(v-bounds.max.getComponent(k)))<1e-7)).every(Boolean)
    }
    return result
  }

  function isDecorEntry(node, row, bounds, geometryShape, inDecor) {
    if (inDecor) return true
    if (node.isSkinnedMesh || node.morphTargetInfluences?.length) return false
    if (!node.parent || node.parent === scene) return false
    let hasNamedAssembly = false
    for (let p = node.parent; p && p !== scene; p = p.parent) {
      if (p.name) { hasNamedAssembly = true; break }
    }
    if (!hasNamedAssembly) return false
    if (row && (row.solid || row.mount || row.grounded || row.supportedBy || row.joinedTo)) return false
    if (node.userData?.softFurnishing === true || node.userData?.decor === true) return true
    const size = bounds.getSize(new T.Vector3())
    const maxSpan = Math.max(size.x, size.y, size.z)
    return !geometryShape.closed && maxSpan <= 0.45
  }

  function collect(node,path,owner,rigid,inDecor=false) {
    if (!node.visible) return
    if (node.isMesh && node.castShadow && (node.userData.sky ||
        (node.material?.transparent && node.material.opacity<0.25 && node.geometry?.type==='PlaneGeometry'))) {
      shadowReview.push({part:node.name || path,source:sites?.get(node),reason:node.userData.sky?'sky_casts_shadow':'transparent_plane_casts_shadow'})
    }
    if (node.userData.sky) return
    const row=objects.get(node.name)
    const hasPhysicalDecl=!!(row && (row.solid || row.mount || row.grounded || row.supportedBy || row.joinedTo))
    const explicitDecor=node.userData?.role==='decor' || node.userData?.softFurnishing===true ||
      node.userData?.decor===true || row?.role==='decor'
    const nodeInDecor=explicitDecor || (inDecor && !hasPhysicalDecl)
    // A named surface alone (e.g. a table top used by a lamp) belongs to its parent.
    if (row && (!owner || jointTargets.has(row.id) || row.solid || row.mount || row.grounded || row.supportedBy || row.placementRole || row.joinedTo)) {
      owner=row
      rigid=null
    }
    if (node.userData.rigidPart) rigid=node
    if (node.isLight) lights.push({type:node.type,role:node.userData.lightRole ?? 'unspecified',parent:node.parent?.name,castsShadow:node.castShadow})
    if (node.isMesh && node.geometry?.attributes.position) {
      const geometry=node.geometry
      const materials=Array.isArray(node.material)?node.material:[node.material]
      if (materials.some(m=>m?.visible && m.opacity>0)) {
        if (!shapes.has(geometry)) geometry.computeBoundingBox()
        const dynamic=node.isInstancedMesh || node.isSkinnedMesh || node.morphTargetInfluences?.length
        const bounds=dynamic ? new T.Box3().setFromObject(node) : geometry.boundingBox.clone().applyMatrix4(node.matrixWorld)
        const geometryShape=!dynamic && materials.every(m=>m.visible && m.opacity>0 && !m.displacementMap) ? shape(geometry) : {}
        const proxy=new T.Mesh(geometry,doubleSide)
        proxy.matrixWorld.copy(node.matrixWorld)
        const size=bounds.getSize(new T.Vector3())
        const maxSpan=Math.max(size.x,size.y,size.z)
        const decor=isDecorEntry(node,row,bounds,geometryShape,nodeInDecor)
        const entry={node,owner,rigid,decor,maxSpan,path:node.name || path,bounds,proxy,shape:geometryShape,
          source:sites?.get(node) ?? null, normalMatrix:new T.Matrix3().getNormalMatrix(node.matrixWorld), triangleCount:(geometry.index?.count ?? geometry.attributes.position.count)/3}
        if (rigid) rigidParts.set(rigid,(rigidParts.get(rigid) ?? 0)+1)
        entries.push(entry)
        coverage.meshes++
        if (!geometryShape.closed && !decor) coverage.openOrUnsupported++
      }
    }
    node.children.forEach((child,i)=>collect(child,child.name || path+'/'+(child.geometry?.type ?? child.type)+'['+i+']',owner,rigid,nodeInDecor))
  }
  collect(scene,'scene',null,null,false)

  function gap(a,b) {
    const dx=Math.max(0,a.min.x-b.max.x,b.min.x-a.max.x)
    const dy=Math.max(0,a.min.y-b.max.y,b.min.y-a.max.y)
    const dz=Math.max(0,a.min.z-b.max.z,b.min.z-a.max.z)
    return Math.hypot(dx,dy,dz)
  }
  const parent=new Map(entries.map(e=>[e,e]))
  const confirmed=new Map(parent)
  function root(e,links=parent) {
    while (links.get(e)!==e) {
      links.set(e,links.get(links.get(e)))
      e=links.get(e)
    }
    return e
  }
  const anchors=new Set(entries.filter(e=>e.node.userData.mountContact || e.node.userData.mountVertices?.length))
  const external=new Set(), confirmedExternal=new Set()
  const firstRigidMember=new Map()
  for (const e of entries) if (e.rigid) {
    const first=firstRigidMember.get(e.rigid)
    if (!first) firstRigidMember.set(e.rigid,e)
    else { parent.set(e,first); confirmed.set(e,first) }
  }
  const anchoredOwners=new Set([...anchors].map(e=>e.owner).filter(Boolean))
  const checkStructure=e=>anchoredOwners.has(e.owner) && !e.owner.placementRole
  const axes=['x','y','z']
  // Exact separating-axis test for two transformed boxes (also handles shear).
  function boxFrame(entry) {
    if (entry.frame) return entry.frame
    const local=entry.node.geometry.boundingBox
    const size=local.getSize(new T.Vector3()).multiplyScalar(0.5)
    const edges=axes.map((axis,i)=>new T.Vector3().setFromMatrixColumn(entry.node.matrixWorld,i).multiplyScalar(size[axis]))
    const normals=edges.map((edge,i)=>new T.Vector3().crossVectors(edge,edges[(i+1)%3]))
    return entry.frame={center:local.getCenter(new T.Vector3()).applyMatrix4(entry.node.matrixWorld),edges,normals}
  }
  function boxOverlap(a,b) {
    const A=boxFrame(a), B=boxFrame(b), delta=A.center.clone().sub(B.center)
    const normals=[...A.normals,...B.normals]
    for (const u of A.edges) for (const v of B.edges) normals.push(new T.Vector3().crossVectors(u,v))
    let depth=Infinity
    for (const axis of normals) {
      if (axis.lengthSq()<1e-24) continue
      axis.normalize()
      let span=-Math.abs(delta.dot(axis))
      for (const edge of [...A.edges,...B.edges]) span+=Math.abs(edge.dot(axis))
      depth=Math.min(depth,span)
      if (depth < -tolerance) break
    }
    return depth
  }

  const ray=new T.Raycaster()
  function intervals(entry,origin,direction) {
    rayBudget-=entry.triangleCount
    if (rayBudget<0) return []
    ray.set(origin,direction)
    const hits=ray.intersectObject(entry.proxy,false)
    const ranges=[]
    let start, winding=0
    for (let i=0;i<hits.length;) {
      const at=hits[i].distance
      let enter=false, exit=false
      // At a shared edge the same crossing can hit two faces. Opposite
      // orientations at the same distance describe a graze, not an interval.
      do {
        const normal=hits[i].face.normal.clone().applyNormalMatrix(entry.normalMatrix)
        const sign=normal.dot(direction)
        if (sign < -1e-7) enter=true
        if (sign > 1e-7) exit=true
        i++
      } while (i<hits.length && hits[i].distance-at<1e-7)
      if (enter===exit) continue
      if (!winding) start=at
      winding+=enter ? 1 : -1
      if (!winding) ranges.push([start,at])
    }
    return winding ? [] : ranges
  }
  // A shared segment between two entry/exit intervals witnesses intersection
  // inside actual triangles. A missed sample is explicitly inconclusive.
  function probe(a,b) {
    const region=a.bounds.clone().expandByScalar(tolerance).intersect(b.bounds.clone().expandByScalar(tolerance))
    let nearest=-Infinity
    const spans=region.getSize(new T.Vector3())
    const order=[0,1,2].sort((i,j)=>spans[axes[i]]-spans[axes[j]])
    for (const k of order) {
      const axis=axes[k], u=axes[(k+1)%3], v=axes[(k+2)%3]
      const dir=new T.Vector3(); dir[axis]=1
      for (const [x,y] of [[0.5,0.5],[0.26,0.31],[0.74,0.69]]) {
        const origin=region.getCenter(new T.Vector3())
        origin[axis]=Math.min(a.bounds.min[axis],b.bounds.min[axis])-0.01
        origin[u]=T.MathUtils.lerp(region.min[u],region.max[u],x)
        origin[v]=T.MathUtils.lerp(region.min[v],region.max[v],y)
        const A=intervals(a,origin,dir), B=intervals(b,origin,dir)
        for (const [lo,hi] of A) for (const [low,high] of B) {
          const overlap=Math.min(hi,high)-Math.max(lo,low)
          nearest=Math.max(nearest,overlap)
          if (overlap>tolerance) return overlap
        }
      }
    }
    return nearest
  }

  const counts={issues:0,review:0}
  function record(list,item) {
    counts[list===issues?'issues':'review']++
    if (list.length<128) list.push(item)
  }
  // A reversed span can inflate a thin rounded rail to a metre-wide slab.
  // Constructor dimensions are clues only, since geometry can be reshaped.
  const reversed=new Map()
  for (const {node,path,owner,source} of entries) {
    const {type,parameters}=node.geometry
    if (type!=='BoxGeometry' && type!=='RoundedBoxGeometry') continue
    for (const axis of ['width','height','depth']) {
      const value=parameters?.[axis]
      if (!Number.isFinite(value) || value>=0) continue
      const key=JSON.stringify([owner?.id,type,axis])
      const previous=reversed.get(key)
      if (previous) { previous.occurrences++; counts.review++; continue }
      const item={kind:'negative_box_dimension',object:owner?.id ?? null,part:path,source,
        geometry:type,axis,value,occurrences:1}
      reversed.set(key,item)
      record(review,item)
    }
  }
  const ordered=[...entries].sort((a,b)=>a.bounds.min.x-b.bounds.min.x)
  let comparisons=0, candidates=0
  const families=new Map(), uncertainExamples=[]
  function reportOverlap(a,b,depth,boxes) {
    const independent=a.owner && b.owner && a.owner!==b.owner
    if (a.decor || b.decor) {
      if (!independent || a.owner.solid!==true || b.owner.solid!==true) return
    }
    const list=independent ? issues : review
    // Repeated records or fasteners need one actionable example per pair of
    // construction sites, while counts still include every witnessed pair.
    const key=[a,b].map(e=>e.owner?.id+' '+(e.source ?? e.path)).sort().join('|')
    const previous=families.get(key)
    if (previous) {
      previous.occurrences++
      counts[independent?'issues':'review']++
      return
    }
    const item={kind:independent?'interpenetration':'internal_overlap',objects:[a.owner?.id ?? null,b.owner?.id ?? null],
      parts:[a.path,b.path],sources:[a.source ?? null,b.source ?? null],occurrences:1,
      overlapMeters:+depth.toFixed(5),method:boxes?'box_sat':'mesh_chord',
      at:a.bounds.clone().intersect(b.bounds).getCenter(new T.Vector3()).toArray().map(n=>+n.toFixed(4))}
    families.set(key,item)
    record(list,item)
  }
  function uncertain(a,b) {
    coverage.unresolvedPairs++
    if (uncertainExamples.length<8) uncertainExamples.push([a.path,b.path])
  }
  function isSmallOpenOrSoft(e) {
    return !e.node.isSkinnedMesh && !e.node.morphTargetInfluences?.length &&
      e.node.parent && e.node.parent!==scene &&
      (e.node.userData?.softFurnishing===true || (!e.shape.closed && e.maxSpan<=0.45))
  }
  function isParentOrSupportPair(a,b) {
    const isAncestor=(p,c)=>{ for (let n=c.node.parent; n; n=n.parent) if (n===p.node) return true; return false }
    if (isAncestor(a,b) || isAncestor(b,a)) return true
    if (a.owner && b.owner && a.owner===b.owner) return true
    const aSupp=a.owner?.mount?.on ?? a.owner?.supportedBy
    const bSupp=b.owner?.mount?.on ?? b.owner?.supportedBy
    if (aSupp && (b.owner?.id===aSupp || b.node.name===aSupp)) return true
    if (bSupp && (a.owner?.id===bSupp || a.node.name===bSupp)) return true
    return false
  }
  outer: for (let i=0;i<ordered.length;i++) {
    const a=ordered[i]
    for (let j=i+1;j<ordered.length;j++) {
      const b=ordered[j]
      if (b.bounds.min.x>a.bounds.max.x+tolerance+1e-7) break
      if (++comparisons>1200000) { coverage.incomplete=true; break outer }
      if (gap(a.bounds,b.bounds)>tolerance+1e-7) continue
      if (++candidates>30000) { coverage.incomplete=true; break outer }
      if (a.owner===b.owner) parent.set(root(a),root(b))
      else { external.add(a); external.add(b) }
      if (a.rigid && a.rigid===b.rigid) { coverage.rigidInternalPairs++; continue }
      const aid=a.owner?.id, bid=b.owner?.id
      const joint=aid!==bid && (joins.get(aid)?.target===bid ? joins.get(aid) : joins.get(bid)?.target===aid ? joins.get(bid) : null)
      const region=a.bounds.clone().intersect(b.bounds).getSize(new T.Vector3())
      const volumeCandidate=Math.min(region.x,region.y,region.z)>tolerance
      if (!joint && !volumeCandidate && !checkStructure(a) && !checkStructure(b)) continue
      if (!a.shape.closed || !b.shape.closed) {
        if (joint) joint.near=true
        if (volumeCandidate) {
          const smallParentExempt=(isSmallOpenOrSoft(a) || isSmallOpenOrSoft(b)) && isParentOrSupportPair(a,b)
          if (a.decor || b.decor || smallParentExempt) coverage.exemptedOpenDecor++
          else uncertain(a,b)
        }
        continue
      }
      coverage.testedPairs++
      const boxes=a.shape.box && b.shape.box
      const depth=boxes ? boxOverlap(a,b) : probe(a,b)
      const touching=depth>=0 || (depth>=-tolerance-1e-7 && (!boxes || probe(a,b)>=-tolerance-1e-7))
      if (touching) {
        if (a.owner===b.owner) confirmed.set(root(a,confirmed),root(b,confirmed))
        else { confirmedExternal.add(a); confirmedExternal.add(b) }
        if (joint) joint.verified=true
      } else if (joint && (!boxes || depth>=-tolerance-1e-7)) joint.near=true
      if (joint || !volumeCandidate) continue
      if (depth>tolerance) reportOverlap(a,b,depth,boxes)
      else if (!boxes && !a.decor && !b.decor) uncertain(a,b)
    }
  }
  // An isolated chain of joined parts can float together. Follow declared
  // joints and owner ancestry to a positioned body before accepting that chain.
  const groundedRows=new Set(plan.objects.filter(o=>o.mount || o.grounded || o.supportedBy || o.placementRole).map(o=>o.id))
  for (const [object,joint] of joins) {
    const pending=[object], visited=new Set()
    let hasAnchor=false
    while (pending.length && !hasAnchor) {
      const id=pending.pop()
      if (visited.has(id)) continue
      visited.add(id)
      let node=scene.getObjectByName(id)
      for (;node;node=node.parent) if (groundedRows.has(node.name)) { hasAnchor=true; break }
      if (joins.has(id)) pending.push(joins.get(id).target)
      for (const [other,link] of joins) if (link.target===id) pending.push(other)
    }
    if (joint.verified && !hasAnchor) record(review,{kind:'unanchored_joint',object,target:joint.target})
  }
  for (const [object,joint] of joins) if (!joint.verified) {
    record(joint.near || coverage.incomplete ? review : issues,{kind:joint.near || coverage.incomplete?'unverified_joint':'disconnected_joint',object,target:joint.target})
  }

  // Expanded boxes deliberately over-connect: separate islands prove an air gap.
  // Only flag an island if the body has anchors and no nearby external support.
  const supported=new Set([...anchors,...external].map(e=>root(e)))
  const confirmedSupported=new Set([...anchors,...confirmedExternal].map(e=>root(e,confirmed)))
  const unconfirmed=new Set()
  const islands=new Map()
  if (!coverage.incomplete) for (const e of entries) {
    if (!checkStructure(e) || e.decor) continue
    if (supported.has(root(e))) {
      const key=root(e,confirmed)
      if (!confirmedSupported.has(key) && !unconfirmed.has(key)) {
        record(review,{kind:'unverified_connection',object:e.owner.id,part:e.path,source:e.source})
        unconfirmed.add(key)
      }
      continue
    }
    const key=root(e)
    if (!islands.has(key)) islands.set(key,[])
    islands.get(key).push(e)
  }
  for (const parts of islands.values()) {
    const island=new Set(parts)
    let clearance=Infinity
    for (const part of parts) for (const other of entries) if (!island.has(other)) clearance=Math.min(clearance,gap(part.bounds,other.bounds))
    record(issues,{kind:'detached_component',object:parts[0].owner.id,parts:parts.map(p=>p.path).slice(0,16),
      sources:[...new Set(parts.map(p=>p.source).filter(Boolean))],at:parts[0].bounds.getCenter(new T.Vector3()).toArray(),minimumGapMeters:+clearance.toFixed(5)})
  }
  coverage.declaredRigidParts=[...rigidParts].slice(0,32).map(([part,meshes])=>({part:part.name || part.parent?.name || part.type,meshes}))
  coverage.uncertainExamples=uncertainExamples
  coverage.rayBudgetReached=rayBudget<0
  doubleSide.dispose()
  return {issues,review,counts,coverage,lighting:{lights,environment:!!scene.environment,shadowReview}}
}
