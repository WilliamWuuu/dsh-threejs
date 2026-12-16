import { approachMap } from './reachability.js'
import { analyzeRequest } from './knowledge.js'

const round=value=>+value.toFixed(3)
const dot=([x,z],[a,b])=>x*a+z*b
const offset=([x,z],[a,b])=>[x-a,z-b]
const along=([x,z],[a,b],d)=>[x+a*d,z+b*d]
const right=([x,z])=>[z,-x]
const radius=(box,axis)=>Math.abs(dot(axis,right(box.front)))*box.half[0]+Math.abs(dot(axis,box.front))*box.half[1]
const gap=(a,b)=>Math.hypot(...[0,2].map(i=>Math.max(0,a.min[i]-b.max[i],b.min[i]-a.max[i])))
const height=a=>a.max[1]-a.min[1]

// Project a central approach strip onto both rectangles' axes. Sweep it out
// from the furniture face to the first obstruction, in world meters.
function accessAt(item,{side,width,depth},obstacles,floor,map,explicit) {
  const normal=side.endsWith('x') ? right(item.front) : item.front
  const axis=normal.map(n=>side.startsWith('-')?-n:n)
  const start=along(item.center,axis,radius(item,axis))
  const tangent=right(axis)
  let available=depth, blockedBy
  function restrict(d,id) {
    if (d<available-.005) { available=Math.max(0,d); blockedBy=id }
  }
  if (floor) for (const sign of [-1,1]) {
    const edge=along(start,tangent,sign*width/2)
    for (const [i,k] of [0,2].entries()) {
      if (edge[i]<floor.min[k]-.01 || edge[i]>floor.max[k]+.01) restrict(0,floor.id)
      else if (Math.abs(axis[i])>1e-6)
        restrict(((axis[i]>0?floor.max[k]:floor.min[k])-edge[i])/axis[i],floor.id)
    }
  }
  for (const other of obstacles) {
    if (item===other || (!explicit && item.role==='table' && other.role==='chair')) continue
    if (other.min[1]>=item.min[1]+1.8 || other.max[1]<=item.min[1]+.08) continue
    let enter=0, exit=depth
    for (const a of [axis,tangent,other.front,right(other.front)]) {
      const center=dot(offset(other.center,start),a)
      const half=radius(other,a)+Math.abs(dot(tangent,a))*width/2
      const speed=dot(axis,a)
      if (Math.abs(speed)<1e-6) {
        if (Math.abs(center)>=half-.005) { exit=-1; break }
      } else {
        const lo=(center-half)/speed, hi=(center+half)/speed
        enter=Math.max(enter,Math.min(lo,hi))
        exit=Math.min(exit,Math.max(lo,hi))
      }
    }
    if (exit>enter+.005) restrict(enter,other.id)
  }
  const result={side,width,depth,available:round(available),...(blockedBy && {blockedBy})}
  if (!blockedBy && map && depth>=.35 && width>=.4) {
    result.reachable=false
    for (const d of [.25,(depth+.25)/2,depth]) {
      const point=along(start,axis,d)
      for (const sign of [0,1,-1]) {
        if (map.reachable(along(point,tangent,sign*(width-.4)/2))) result.reachable=true
      }
    }
  }
  return result
}

const accessDefaults={
  bed:[['+x','-x'],.6,.45],table:[['+z'],.55,.55],wardrobe:[['+z'],.55,.6],
  sofa:[['+z'],.5,.35],fridge:[['+z'],.55,.6],shelf:[['+z'],.5,.45],
  stove:[['+z'],.55,.55],sink:[['+z'],.5,.45],toilet:[['+z'],.5,.45]
}
const scale={table:[.55,1.2],chair:[.28,1.65],pillow:[.025,.38],lamp:[.1,1.2],mattress:[.04,.65]}
const detail={
  pillow:'Round and compress the underside, shape the crown and add a seam.',
  sofa:'Separate the frame, seat and back cushions and add rounded edges.',
  chair:'Model the seat, support and back as distinct functional parts.',
  bed:'Separate frame, mattress and bedding.',
  table:'Check the work surface, edge profile and supports.',
  lamp:'Build a base, stem, shade and emitter.'
}

// Unstructured language, labels and bounds are all fallible. Only the explicit
// structured checks in brief.js should turn a mismatch into a hard failure.
export function inspectSemantics(brief,plan,inventory,review) {
  const text=brief.request ?? brief.intent
  const {expected,profiles}=analyzeRequest(text)
  const matches=role=>inventory.filter(item=>item.role===role)
  const requirements=expected.map(rule=>{
    const found=matches(rule.role).map(item=>item.id)
    if (rule.exact!==undefined ? found.length!==rule.exact : found.length<rule.min) {
      const kind=rule.exact===0?'excluded_role_present':found.length?'role_count':
        rule.source==='inferred'?'check_room_function':'role_not_found'
      review.push({kind,...rule,actual:found.length,objects:found.slice(0,8)})
    }
    return {...rule,found}
  })
  const access=[],relations=[]
  const floor=inventory.find(item=>plan.ground?.surfaces?.includes(item.id))
  const obstacles=inventory.filter(item=>item.floor || (item.role && !['window','pillow','blanket','mattress'].includes(item.role)
    && item.min[1]<=(floor?.max[1] ?? 0)+.1))
  const map=(brief.routeTo || brief.objects.some(o=>o.access)) && ['interior','bedroom'].includes(plan.sceneType)
    ? approachMap(floor,obstacles,plan.route) : undefined
  const stylized=/玩具|微缩|抽象|积木|像素|low.poly|miniature|toy|abstract|voxel/i.test(text)
  for (const item of inventory) {
    const {id:object,role}=item
    const rule=brief.objects.find(o=>o.id===object)
    const range=scale[role]
    if (!stylized && range && !rule?.height && (height(item)<range[0] || height(item)>range[1]))
      review.push({kind:'check_object_scale',object,role,height:round(height(item)),typical:range})
    if (!stylized && detail[role] && item.meshes===1 && item.plainBoxes===1)
      review.push({kind:'single_box_subject',object,role,suggestion:detail[role]})
    const defaults=accessDefaults[role]
    if (rule?.access || (!stylized && defaults && item.floor && ['interior','bedroom'].includes(plan.sceneType))) {
      const [sides,width,depth]=defaults ?? []
      const strips=rule?.access ? [rule.access] : sides.map(side=>({side,width,depth}))
      if (Math.hypot(...item.front)<.999) {
        review.push({kind:'access_axis_tilted',object})
      } else {
        const checkPath=rule?.access || brief.routeTo?.object===object
        const checks=strips.map(strip=>accessAt(item,strip,obstacles,floor,checkPath?map:null,!!rule?.access))
        access.push({object,source:rule?.access?'explicit':'inferred',checks})
        if (checks.every(c=>c.blockedBy)) review.push({kind:'access_blocked',object,checks})
        else if (checks.every(c=>c.blockedBy || c.reachable===false))
          review.push({kind:'check_approach_path',object,checks,start:map.start,step:map.step,radius:map.radius})
      }
    }
    function relate(target,kind,measure) {
      const other=matches(target).sort((a,b)=>gap(item,a)-gap(item,b))[0]
      if (!other) return
      const record={kind,object,other:other.id,gap:round(gap(item,other))}
      const problem=measure(record,other)
      relations.push(record)
      if (problem && !stylized) review.push({...record,kind:problem})
    }
    if (role==='pillow' || role==='blanket') relate('mattress','bedding_support',(r,base)=>{
      r.verticalGap=round(item.min[1]-base.max[1])
      r.widthRatio=round(Math.max(...item.half)/Math.max(.001,...base.half))
      if (r.gap>.05 || r.verticalGap>.08 || r.verticalGap<-.12) return 'check_bedding_support'
      if (role==='pillow' && r.widthRatio>1.1) return 'oversized_pillow'
    })
    if (role==='chair' && (profiles.includes('study') || profiles.includes('dining'))) relate('table','seating',(r,table)=>{
      r.widthRatio=round(item.half[0]/Math.max(.001,table.half[0]))
      r.surfaceAboveBase=round(table.max[1]-item.min[1])
      if (r.gap>.85 || r.widthRatio>1.15 || r.surfaceAboveBase<.45 || r.surfaceAboveBase>1.25)
        return 'check_seating_fit'
    })
    if (role==='table' && /窗边|窗旁|窗前|by the window/i.test(text))
      relate('window','window_proximity',r=>r.gap>1.3?'check_window_distance':null)
    if (role==='nightstand') relate('bed','bedside',r=>r.gap>.65?'check_bedside_distance':null)
  }
  return {source:brief.request?'request':'intent',profiles,requirements,relations,access}
}
