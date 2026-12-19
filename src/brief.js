import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'

// Independent of scene-plan.json: a deleted plan row must still be detectable.
const id = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/i)
const notes = z.array(z.string().trim().min(1).max(1000)).max(32)
const distance = z.number().nonnegative()
const unique = rows => new Set(rows.map(row=>row.id)).size === rows.length
const schema = z.strictObject({
  request:z.string().trim().min(1).max(8192).optional(),
  intent:z.string().trim().min(1).max(4096),
  assumptions:notes.optional(),
  unverifiedFacts:notes.optional(),
  objects:z.array(z.strictObject({
    id, on:id.optional(), solid:z.boolean().optional(),
    access:z.strictObject({side:z.enum(['+x','-x','+z','-z']),depth:z.number().positive(),width:z.number().positive()}).optional(),
    contacts:z.number().int().positive().max(256).optional(),
    height:z.tuple([distance,distance]).refine(([min,max])=>min<=max,'expected [min,max] in meters').optional()
  })).max(256).refine(unique,'duplicate object ID'),
  routeTo:z.strictObject({object:id,maxDistance:distance}).optional(),
  viewCount:z.number().int().min(1).max(8).optional(),
  views:z.array(z.strictObject({
    id, subjects:z.array(id).min(1).max(16).refine(a=>new Set(a).size===a.length,'duplicate subject'),
    leftOf:z.tuple([id,id]).optional(),
    locked:z.boolean().optional(),
    exposure:z.enum(['normal','low-key','high-key']).optional()
  }).refine(v=>!v.leftOf || (v.leftOf[0]!==v.leftOf[1] && v.leftOf.every(x=>v.subjects.includes(x))),
    'leftOf needs two different subjects in this view')).max(8).refine(unique,'duplicate view ID')
})

export function validateBrief(value) {
  const result = schema.safeParse(value)
  if (!result.success) throw Error('scene-brief.json: '+z.prettifyError(result.error).slice(0,1500))
  return result.data
}

// Assumptions and unverified facts are expected to evolve. Compare requirements
// by ID so that formatting or reordering the object list does not trigger a warning.
export function briefChanges(initial,current) {
  if (!current) return {missing:true}
  const changes={}
  const fields=['request','intent','viewCount','routeTo'].filter(k=>!isDeepStrictEqual(initial[k],current[k]))
  if (fields.length) changes.fields=fields
  for (const key of ['objects','views']) {
    const before=new Map(initial[key].map(item=>[item.id,item]))
    const after=new Map(current[key].map(item=>[item.id,item]))
    const removed=[],modified=[],added=[]
    for (const [id,item] of before) {
      if (!after.has(id)) removed.push(id)
      else if (!isDeepStrictEqual(item,after.get(id))) modified.push(id)
    }
    for (const id of after.keys()) if (!before.has(id)) added.push(id)
    if (removed.length || modified.length || added.length) changes[key]={removed,modified,added}
  }
  if (Object.keys(changes).length) return changes
}

// Runs inside the inspection browser against actual meshes, not planned sizes.
export function inspectBrief({brief,plan,measurements,aliases}) {
  const {scene,THREE:T}=window.__dshRenderState
  const issues=[], review=[], objects=[]
  const bounds=new Map(), shapes=new Map()
  const named=new Map(), rows=new Map(plan.objects.map(row=>[row.id,row]))
  scene.traverseVisible(node=>{
    if (node.name && !named.has(node.name)) named.set(node.name,node)
  })
  const independent=new Set(plan.objects.filter(o=>o.mount || o.supportedBy || o.grounded).map(o=>o.id))
  scene.updateMatrixWorld(true)
  function box(id) {
    if (bounds.has(id)) return bounds.get(id)
    const result=new T.Box3()
    const root=named.get(id)
    const local=new T.Box3(), inverse=root?.matrixWorld.clone().invert()
    let meshes=0, plainBoxes=0
    root?.traverseVisible(node=>{
      // A monitor mounted under a desk group must not increase the desk height.
      for (let p=node; p!==root; p=p.parent) if (independent.has(p.name)) return
      if (!node.isMesh || (node.isInstancedMesh && !node.count) || node.geometry.drawRange.count===0 || ![node.material].flat().some(m=>m?.visible && m.opacity>0)) return
      const shape=node.isInstancedMesh || node.isSkinnedMesh ? node : node.geometry
      if (shape===node || !shape.boundingBox) shape.computeBoundingBox()
      if (shape.boundingBox.isEmpty()) return
      result.union(shape.boundingBox.clone().applyMatrix4(node.matrixWorld))
      local.union(shape.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,node.matrixWorld)))
      meshes++
      if (shape.type==='BoxGeometry' && shape.attributes.position.count===24) plainBoxes++
    })
    if (!result.isEmpty()) {
      const center=local.getCenter(new T.Vector3()).applyMatrix4(root.matrixWorld)
      const size=local.getSize(new T.Vector3()).multiply(new T.Vector3().setFromMatrixScale(root.matrixWorld))
      const front=new T.Vector3(0,0,1).transformDirection(root.matrixWorld)
      const fixZero=n=>n===0?0:n
      shapes.set(id,{id,min:result.min.toArray(),max:result.max.toArray(),center:[center.x,center.z],
        front:[front.x,front.z],half:[size.x/2,size.z/2],meshes,plainBoxes,
        elevation:fixZero(+result.min.y.toFixed(4)),
        yawDeg:fixZero(+T.MathUtils.radToDeg(Math.atan2(front.x,front.z)).toFixed(1))})
    }
    bounds.set(id,result)
    return result
  }
  if (!brief.views.length) review.push({kind:'no_shot_subjects'})
  for (const rule of brief.objects) {
    const object=rule.id, row=plan.objects.find(o=>o.id===object)
    const actual=box(object)
    if (actual.isEmpty() || !row) {
      issues.push({kind:'required_object_missing',object,declared:!!row,visibleGeometry:!actual.isEmpty()})
      continue
    }
    const height=+(actual.max.y-actual.min.y).toFixed(4)
    const readings=measurements.filter(r=>r.object===object)
    objects.push({object,height,contacts:readings.length})
    if (rule.height && (height<rule.height[0] || height>rule.height[1]))
      issues.push({kind:'object_height',object,height,expected:rule.height})
    if (rule.solid!==undefined && row.solid!==rule.solid)
      issues.push({kind:'collision_policy',object,expectedSolid:rule.solid})
    if (rule.contacts!==undefined && readings.length!==rule.contacts)
      issues.push({kind:'contact_count',object,expected:rule.contacts,measured:readings.length})
    if (rule.on) {
      if ((row.mount?.on ?? row.supportedBy)!==rule.on)
        issues.push({kind:'required_support',object,expected:rule.on})
      else if (!readings.some(r=>r.on===rule.on && r.gapMeters!==null))
        review.push({kind:'support_not_measured',object,on:rule.on})
    }
  }
  // A missing solid flag can make walkRoute silently ignore furniture.
  // Check floor-supported assemblies against the *entire* route in XZ.
  // Bounds are conservative, so this produces a review rather than a collision.
  const floors=new Set(plan.ground?.surfaces ?? [])
  for (const row of plan.objects) {
    if (!plan.route.length || row.solid!==undefined || (!row.grounded && !floors.has(row.mount?.on ?? row.supportedBy))) continue
    const volume=box(row.id)
    if (volume.isEmpty() || volume.max.y-volume.min.y<.08) continue
    const origin=new T.Vector3(),direction=new T.Vector3()
    const envelope=volume.clone().expandByScalar(.2)
    envelope.min.y=-1
    envelope.max.y=1
    for (let i=1;i<plan.route.length;i++) {
      const [x,z]=plan.route[i-1], [endX,endZ]=plan.route[i]
      origin.set(x,0,z)
      direction.set(endX-x,0,endZ-z)
      const length=direction.length()
      const hit=length && new T.Ray(origin,direction.normalize()).intersectBox(envelope,new T.Vector3())
      if (envelope.containsPoint(origin) || (hit && origin.distanceTo(hit)<=length)) {
        review.push({kind:'route_obstacle_unclassified',object:row.id,segment:i})
        break
      }
    }
  }
  if (brief.viewCount && brief.viewCount!==plan.views.length)
    issues.push({kind:'view_count',expected:brief.viewCount,actual:plan.views.length})
  for (const view of brief.views) if (!plan.views.some(v=>v.id===view.id))
    issues.push({kind:'required_view_missing',view:view.id})
  let endpoint
  if (brief.routeTo) {
    const {object,maxDistance}=brief.routeTo
    const end=plan.route.at(-1), target=box(object)
    if (!end || target.isEmpty()) issues.push({kind:'route_target_missing',object})
    else {
      const [x,z]=end
      const distance=Math.hypot(Math.max(target.min.x-x,0,x-target.max.x),Math.max(target.min.z-z,0,z-target.max.z))
      endpoint={object,end,distance:+distance.toFixed(4),maxDistance}
      if (distance>maxDistance+1e-6) issues.push({kind:'route_too_far',...endpoint})
    }
  }
  for (const fact of brief.unverifiedFacts ?? []) review.push({kind:'unverified_fact',fact})
  const inventory=[]
  function roleOf(value) {
    if (typeof value!=='string') return
    const key=value.toLowerCase().replace(/[_-]+/g,' ').replace(/^(left|right|main) /,'')
      .replace(/(?: (?:left|right)|\d+)$/,'').trim()
    if (Object.hasOwn(aliases,key)) return aliases[key]
  }
  const roles=new Map()
  for (const [id,node] of named) {
    const row=rows.get(id)
    const role=[node.userData.sceneRole,row?.role,row?.labelZh,row?.labelEn,row?.label,id].map(roleOf).find(Boolean)
    if (role) roles.set(id,role)
  }
  for (const [id,node] of named) {
    const row=rows.get(id), role=roles.get(id)
    if (!role && !row) continue
    if (!role && row.placementRole==='foundation') continue
    // Count a named assembly once, even if its child meshes have similar labels.
    let nested=false
    for (let p=node.parent; role && p; p=p.parent) if (roles.get(p.name)===role) nested=true
    if (nested || box(id).isEmpty()) continue
    if (inventory.length>=512) { review.push({kind:'semantic_inventory_limit'}); break }
    inventory.push({...shapes.get(id),role,floor:!!(row?.grounded || floors.has(row?.mount?.on ?? row?.supportedBy)),
      tier:row?.tier ?? null,zone:row?.zone ?? null})
  }
  return {issues,review,objects,...(endpoint && {endpoint}),inventory}
}
