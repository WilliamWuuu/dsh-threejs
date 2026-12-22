// Also instantiated by the host inspector against the scene actually rendered.
// Keep dependencies inside this factory so old project viewers can be inspected.
export const supportsVertexContacts = true

export function createMounting(T) {
  const axes = {top:[0,1,0], bottom:[0,-1,0], front:[0,0,1], back:[0,0,-1], right:[1,0,0], left:[-1,0,0]}
  const opposite = {bottom:'top', top:'bottom', back:'front', front:'back', left:'right', right:'left'}
  const ray = new T.Raycaster()
  const boundsCache = new WeakMap()

  function geometryBox(mesh) {
    const geometry = mesh.geometry
    const pos = geometry.attributes.position
    const cache = boundsCache.get(geometry)
    if (cache?.pos !== pos || cache.version !== pos.version) {
      geometry.computeBoundingBox()
      geometry.computeBoundingSphere()
      boundsCache.set(geometry,{pos, version:pos.version})
    }
    return geometry.boundingBox
  }
  function bounds(mesh) {
    return geometryBox(mesh).clone().applyMatrix4(mesh.matrixWorld)
  }
  // U,V are the face's tangent axes. For a top face they are local X,Z.
  function frame(face, matrix) {
    const n = new T.Vector3(...axes[face])
    const u = new T.Vector3(...(n.x ? [0,0,1] : [1,0,0]))
    if (matrix) {
      n.applyNormalMatrix(new T.Matrix3().getNormalMatrix(matrix))
      u.transformDirection(matrix)
    }
    const v = new T.Vector3().crossVectors(u,n).normalize()
    const rotation = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(u,n,v))
    return {n,u,v,rotation}
  }
  function hit(mesh, through, outward) {
    const box = bounds(mesh)
    const reach = box.getCenter(new T.Vector3()).distanceTo(through) + box.getSize(new T.Vector3()).length() + 1
    ray.set(through.clone().addScaledVector(outward,reach),outward.clone().negate())
    return ray.intersectObject(mesh,false)[0]?.point
  }
  function contacts(root, independent) {
    const parts = []
    function visit(node) {
      if (!node.visible || (node !== root && independent.has(node))) return
      if (node.isMesh && node.userData.mountContact) parts.push({mesh:node, label:node.userData.mountContact})
      if (node.isMesh && Array.isArray(node.userData.mountVertices)) {
        for (const {label,vertex} of node.userData.mountVertices) parts.push({mesh:node,label,vertex})
      }
      for (const child of node.children) visit(child)
    }
    visit(root)
    if (!parts.length && root.isMesh) {
      let compound = false
      for (const child of root.children) child.traverseVisible(node=>{ if (node.isMesh) compound = true })
      if (!compound) parts.push({mesh:root,label:'base'})
    }
    return parts
  }
  function independentObjects(scene,plan) {
    return new Set(plan.objects.filter(o=>o.mount || o.supportedBy || o.grounded).map(o=>scene.getObjectByName(o.id)))
  }
  function usableMesh(o) {
    if (!o?.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry?.attributes.position) return false
    for (let node=o; node; node=node.parent) if (!node.visible) return false
    return (Array.isArray(o.material) ? o.material : [o.material]).some(m=>m?.visible)
  }
  function contactPosition(mesh,n,vertex) {
    if (!usableMesh(mesh)) return undefined
    if (vertex !== undefined) {
      const positions = mesh.geometry.attributes.position
      if (!Number.isInteger(vertex) || vertex<0 || vertex>=positions.count) return undefined
      return mesh.localToWorld(new T.Vector3().fromBufferAttribute(positions,vertex))
    }
    return hit(mesh,bounds(mesh).getCenter(new T.Vector3()),n.clone().negate())
  }
  function measure(parts,object,on,n,sample) {
    return parts.map(({mesh,label,vertex})=>{
      const point = contactPosition(mesh,n,vertex)
      const surface = point && sample(point)
      const gap = surface ? point.clone().sub(surface).dot(n) : null
      return {object,contact:label,on,gapMeters:gap===null ? null : +gap.toFixed(5)}
    })
  }
  function mountTarget(surface, mount) {
    const face = mount.face ?? 'top'
    const local = frame(face)
    const [u,v] = mount.at ?? [0,0]
    const origin = geometryBox(surface).getCenter(new T.Vector3())
      .addScaledVector(local.u,u).addScaledVector(local.v,v)
    const world = frame(face,surface.matrixWorld)
    const point = hit(surface,surface.localToWorld(origin),world.n)
    return {...world,point}
  }
  function setPose(object, parentInverse, position, orientation, scale) {
    object.matrix.compose(position,orientation,scale).premultiply(parentInverse)
    // Retain a possible shear relative to a non-uniformly scaled parent.
    object.matrixAutoUpdate = false
    object.matrix.decompose(object.position,object.quaternion,object.scale)
    object.updateMatrixWorld(true)
  }
  function orientation(target,mount) {
    const base = frame(opposite[mount.from ?? 'bottom'])
    const twist = new T.Quaternion().setFromAxisAngle(target.n,T.MathUtils.degToRad(mount.turn ?? 0))
    return twist.multiply(target.rotation).multiply(base.rotation.invert())
  }
  function bind(scene, plan, named) {
    const entries = new Map()
    const independent = independentObjects(scene,plan)
    scene.updateMatrixWorld(true)
    for (const {id,mount} of plan.objects) {
      if (!mount) continue
      const object = named.get(id), surface = named.get(mount.on)
      if (!object) throw new Error('Missing mounted object '+id+' in the scene. Set its name and add it before returning from buildScene.')
      if (!surface) throw new Error('Missing support '+mount.on+' for '+id+'. Name the actual support mesh in scene.js.')
      if (!usableMesh(surface)) throw new Error('Cannot mount '+id+' on '+mount.on+' ('+surface.type+'). Target a visible, non-instanced mesh with position data and visible material.')
      entries.set(object,{object,surface,mount,scale:object.getWorldScale(new T.Vector3())})
    }
    const order = [], active = new Set(), done = new Set()
    function schedule(entry) {
      if (done.has(entry)) return
      if (active.has(entry)) throw new Error('Cyclic mount at '+entry.object.name)
      active.add(entry)
      for (let node of [entry.surface,entry.object.parent]) {
        for (;node;node=node.parent) if (entries.has(node)) schedule(entries.get(node))
      }
      active.delete(entry)
      done.add(entry)
      entry.parts = contacts(entry.object,independent)
      if (new Set(entry.parts.map(p=>p.label)).size !== entry.parts.length) {
        throw new Error('Duplicate contact label on '+entry.object.name)
      }
      order.push(entry)
    }
    for (const entry of entries.values()) schedule(entry)
    return function update() {
      if (!order.length) return
      scene.updateMatrixWorld(true)
      for (const entry of order) {
        const {object,surface,mount,parts,scale} = entry
        const pos = surface.geometry.attributes.position
        if (entry.transform?.equals(surface.matrixWorld) && entry.parent?.equals(object.parent.matrixWorld) &&
            entry.pos === pos && entry.version === pos.version) continue
        entry.transform = surface.matrixWorld.clone()
        entry.parent = object.parent.matrixWorld.clone()
        entry.pos = pos
        entry.version = pos.version
        const target = mountTarget(surface,mount)
        if (!target.point || !parts.length) continue // Measured and reported by inspect().
        const rotation = orientation(target,mount)
        const inverse = object.parent.matrixWorld.clone().invert()
        setPose(object,inverse,target.point,rotation,scale)
        const gaps = measure(parts,object.name,surface.name,target.n,p=>hit(surface,p,target.n))
          .map(r=>r.gapMeters).filter(gap=>gap!==null)
        if (gaps.length) {
          const origin = target.point.clone().addScaledVector(target.n,-Math.min(...gaps))
          setPose(object,inverse,origin,rotation,scale)
        }
      }
    }
  }

  function inspect(scene,plan,groundReadings=[]) {
    scene.updateMatrixWorld(true)
    const issues = [], measurements = [], unverified = [], exempt = []
    const objects = new Map(plan.objects.map(row=>[row.id,row]))
    const independent = independentObjects(scene,plan)
    const targets = new Set(plan.objects.map(row=>row.mount?.on ?? row.supportedBy ?? row.joinedTo).filter(Boolean))
    const reviewed = new Set()
    for (const row of plan.objects) {
      const object = scene.getObjectByName(row.id)
      if (!object) continue
      if (row.mount) {
        reviewed.add(object)
        const targetMesh = scene.getObjectByName(row.mount.on)
        if (!usableMesh(targetMesh)) { issues.push({kind:'missing_mount_surface',object:row.id,on:row.mount.on}); continue }
        const target = mountTarget(targetMesh,row.mount)
        if (!target.point) { issues.push({kind:'mount_outside_surface',object:row.id,on:row.mount.on}); continue }
        const parts = contacts(object,independent)
        if (!parts.length) {
          unverified.push({object:row.id,reason:'no_contact_meshes'})
          continue
        }
        const delta = object.getWorldPosition(new T.Vector3()).sub(target.point)
        const lateral = delta.addScaledVector(target.n,-delta.dot(target.n)).length()
        if (lateral>0.015) issues.push({kind:'mount_offset',object:row.id,on:row.mount.on,distanceMeters:lateral})
        const angle = T.MathUtils.radToDeg(object.getWorldQuaternion(new T.Quaternion()).angleTo(orientation(target,row.mount)))
        if (angle>0.1) issues.push({kind:'mount_orientation',object:row.id,on:row.mount.on,angleDegrees:angle})
        for (const reading of measure(parts,row.id,row.mount.on,target.n,p=>hit(targetMesh,p,target.n))) {
          measurements.push(reading)
          if (reading.gapMeters===null || Math.abs(reading.gapMeters)>0.015) issues.push({kind:'mount_contact',...reading})
        }
      } else if (row.joinedTo) {
        reviewed.add(object) // The host checks the joint against the rendered geometry.
      } else if (row.placementRole) {
        exempt.push({object:row.id,role:row.placementRole})
        reviewed.add(object)
      } else if (row.grounded || row.supportedBy) {
        reviewed.add(object)
        const up = new T.Vector3(0,1,0)
        const support = row.supportedBy && scene.getObjectByName(row.supportedBy)
        const parts = contacts(object,independent)
        const readings = row.grounded ? groundReadings.filter(r=>r.object===row.id) :
          usableMesh(support) ? measure(parts,row.id,row.supportedBy,up,p=>hit(support,p,up)) : []
        if (!readings.length) unverified.push({object:row.id,reason:'aggregate_bounds_only'})
        measurements.push(...readings)
        if (!row.grounded) for (const r of readings) {
          if (r.gapMeters===null || Math.abs(r.gapMeters)>0.015) issues.push({kind:'support_contact',...r})
        }
      }
    }
    // Audit assembly roots, including meshes left out of the plan. Descendants
    // belong to their assembly unless the plan gives them a separate relation.
    let anonymous = 0
    const anonymousExamples = []
    function visit(node,insideAssembly,inDecor=false) {
      if (!node.visible || node.isLight || node.isCamera || node.userData.sky) return
      const row = objects.get(node.name)
      const hasPhysicalDecl = !!(row && (row.solid || row.mount || row.supportedBy || row.grounded || row.joinedTo))
      const explicitDecor = node.userData?.role === 'decor' || node.userData?.softFurnishing === true ||
        node.userData?.decor === true || row?.role === 'decor'
      const isDecor = explicitDecor || (inDecor && !hasPhysicalDecl)
      const hasGeometry = node.isMesh || node.isGroup
      const isUnit = hasGeometry && (!insideAssembly || objects.has(node.name))
      if (isUnit && (!insideAssembly || !targets.has(node.name)) && !reviewed.has(node)) {
        if (isDecor) {
          if (exempt.length<64) exempt.push({object:node.name || node.geometry?.type || node.type,role:'decor'})
        } else if (node.name) unverified.push({object:node.name,reason:'no_relation'})
        else {
          anonymous++
          if (anonymousExamples.length<8) anonymousExamples.push({
            geometry:node.geometry?.type ?? node.type,at:node.getWorldPosition(new T.Vector3()).toArray()
          })
        }
      }
      for (const child of node.children) visit(child,insideAssembly || isUnit,isDecor)
    }
    for (const child of scene.children) visit(child,false,false)
    return {issues,measurements,unverified,anonymous,anonymousExamples,exempt}
  }
  return {bind,inspect,contacts,measure,independentObjects}
}
