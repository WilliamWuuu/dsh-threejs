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
export function inspectSemantics(brief,plan,inventory,review,options={}) {
  const text=brief?.request ?? brief?.intent ?? ''
  const {expected,profiles}=analyzeRequest(text)
  const matches=(role,allowLounge=false)=>inventory.filter(item=>
    item.role===role || (allowLounge && role==='chair' && item.role==='loungeChair'))
  const requirements=expected.map(rule=>{
    const found=matches(rule.role,rule.role==='chair' && rule.source==='inferred').map(item=>item.id)
    if (rule.exact!==undefined ? found.length!==rule.exact : found.length<rule.min) {
      const kind=rule.exact===0?'excluded_role_present':found.length?'role_count':
        rule.source==='inferred'?'check_room_function':'role_not_found'
      review.push({kind,...rule,actual:found.length,objects:found.slice(0,8)})
    }
    return {...rule,found}
  })
  const access=[],relations=[]
  const floor=inventory.find(item=>plan?.ground?.surfaces?.includes(item.id))
  const obstacles=inventory.filter(item=>item.floor || (item.role && !['window','pillow','blanket','mattress'].includes(item.role)
    && item.min[1]<=(floor?.max[1] ?? 0)+.1))
  const briefObjects=brief?.objects ?? []
  const map=(brief?.routeTo || briefObjects.some(o=>o.access)) && ['interior','bedroom'].includes(plan?.sceneType)
    ? approachMap(floor,obstacles,plan.route) : undefined
  const stylized=/玩具|微缩|抽象|积木|像素|low.poly|miniature|toy|abstract|voxel/i.test(text)
  for (const item of inventory) {
    const {id:object,role}=item
    const rule=briefObjects.find(o=>o.id===object)
    const range=scale[role]
    if (!stylized && range && !rule?.height && (height(item)<range[0] || height(item)>range[1]))
      review.push({kind:'check_object_scale',object,role,height:round(height(item)),typical:range})
    if (!stylized && detail[role] && item.meshes===1 && item.plainBoxes===1)
      review.push({kind:'single_box_subject',object,role,suggestion:detail[role]})
    const defaults=accessDefaults[role]
    if (rule?.access || (!stylized && defaults && item.floor && ['interior','bedroom'].includes(plan?.sceneType))) {
      const [sides,width,depth]=defaults ?? []
      const strips=rule?.access ? [rule.access] : sides.map(side=>({side,width,depth}))
      if (Math.hypot(...item.front)<.999) {
        review.push({kind:'access_axis_tilted',object})
      } else {
        const checkPath=rule?.access || brief?.routeTo?.object===object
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
    if ((role==='chair' || (role==='loungeChair' && !matches('coffeeTable').length && !matches('tv').length)) &&
        (profiles.includes('study') || profiles.includes('dining'))) relate('table','seating',(r,table)=>{
      r.widthRatio=round(item.half[0]/Math.max(.001,table.half[0]))
      r.surfaceAboveBase=round(table.max[1]-item.min[1])
      if (r.gap>.85 || r.widthRatio>1.15 || r.surfaceAboveBase<.45 || r.surfaceAboveBase>1.25)
        return 'check_seating_fit'
    })
    if (role==='table' && /窗边|窗旁|窗前|by the window/i.test(text))
      relate('window','window_proximity',r=>r.gap>1.3?'check_window_distance':null)
    if (role==='nightstand') relate('bed','bedside',r=>r.gap>.65?'check_bedside_distance':null)
  }

  // Non-blocking aesthetic/staging diagnostics (never emitted to review).
  const stagingNotes=[]
  const floorIds=new Set(plan?.ground?.surfaces ?? [])
  const floorItems=inventory.filter(item=>item.floor===true && !floorIds.has(item.id) &&
    !['floor','rug','window','wall','ceiling','shell'].includes(item.role))
  const itemArea=item=>4*Math.max(0,item.half?.[0] ?? 0)*Math.max(0,item.half?.[1] ?? 0)
  const furnitureArea=floorItems.reduce((sum,item)=>sum+itemArea(item),0)
  const roomArea=Array.isArray(plan?.room) && plan.room[0]>0 && plan.room[2]>0
    ? plan.room[0]*plan.room[2] : (floor ? itemArea(floor) : 0)
  const floorFootprintRatio=roomArea>0 ? round(furnitureArea/roomArea) : null
  const bare=/空房|空的|空荡|空(?:卧室|书房|客厅|餐厅|厨房|卫生间)|毛坯|无家具|没有家具|不要家具|只要|只放|仅有|\b(?:empty|unfurnished|bare|only|without furniture)\b/i.test(text)
  if (['interior','bedroom'].includes(plan?.sceneType) && floorFootprintRatio!==null) {
    if (floorItems.length>=2 && !bare && floorFootprintRatio<0.12) {
      stagingNotes.push({
        kind:'footprint_sparse',severity:'suggestion',category:'staging',
        message:`Floor furniture footprint ratio (${floorFootprintRatio}) is sparse (< 0.12); consider adding anchor or secondary furnishings.`,
        metric:{floorFootprintRatio,furnitureCount:floorItems.length}
      })
    } else if (floorFootprintRatio>0.68) {
      stagingNotes.push({
        kind:'footprint_crowded',severity:'warning',category:'staging',
        message:`Floor furniture footprint ratio (${floorFootprintRatio}) is crowded (> 0.68); leave clearer circulation.`,
        metric:{floorFootprintRatio,furnitureCount:floorItems.length}
      })
    }
  }

  const [cx,cz]=floor?.center ?? [0,0]
  const quadrants=[0,0,0,0]
  for (const item of floorItems) {
    const qi=(item.center[0]>=cx?0:1)+(item.center[1]>=cz?0:2)
    quadrants[qi]+=itemArea(item)
  }
  const totalQuadArea=quadrants.reduce((s,v)=>s+v,0)
  const maxQuadrantShare=totalQuadArea>0 ? Math.max(...quadrants)/totalQuadArea : 0
  const distributionBalance=totalQuadArea>0 ? round(Math.max(0,Math.min(1,1-(maxQuadrantShare-0.25)/0.75))) : 1
  if (floorItems.length>=3 && maxQuadrantShare>0.75) {
    stagingNotes.push({
      kind:'distribution_imbalance',severity:'suggestion',category:'staging',
      message:`Over 75% of floor furniture footprint sits in one quadrant (${round(maxQuadrantShare)}); distribute mass more evenly.`,
      metric:{distributionBalance,maxQuadrantShare:round(maxQuadrantShare),quadrants:quadrants.map(round)}
    })
  }

  const norm2=([x,z])=>{
    const len=Math.hypot(x,z)
    return len>1e-6 ? [x/len,z/len] : null
  }
  const orientations=[]
  for (const item of inventory) {
    const f=norm2(item.front)
    if (!f) continue
    if (item.role==='chair' || (item.role==='loungeChair' && !matches('coffeeTable').length && !matches('tv').length &&
        (profiles.includes('study') || profiles.includes('dining')))) {
      const table=matches('table').sort((a,b)=>gap(item,a)-gap(item,b))[0]
      if (table && gap(item,table)<=1.5) {
        const toTarget=norm2([table.center[0]-item.center[0],table.center[1]-item.center[1]])
        if (toTarget) {
          const d=round(dot(f,toTarget))
          const aligned=d>=0.35
          orientations.push({rule:'chair_to_table',object:item.id,target:table.id,dot:d,aligned})
          if (!aligned) stagingNotes.push({
            kind:'chair_not_facing_table',severity:'suggestion',category:'staging',object:item.id,
            message:`${item.id} is within 1.5m of ${table.id} but not facing it (dot=${d} < 0.35).`,
            metric:{target:table.id,dot:d,minDot:0.35}
          })
        }
      }
    }
    if (item.role==='sofa' || item.role==='loungeChair') {
      let target=options.focalPointId ? inventory.find(o=>o.id===options.focalPointId && o!==item) : undefined
      if (!target && item.zone) {
        const zone=(plan?.zones ?? []).find(z=>z.id===item.zone)
        if (zone?.focal) target=inventory.find(o=>o.id===zone.focal && o!==item)
      }
      if (!target) {
        target=inventory.filter(o=>o!==item && ['coffeeTable','tv','fireplace'].includes(o.role))
          .sort((a,b)=>gap(item,a)-gap(item,b))[0]
      }
      if (target) {
        const toTarget=norm2([target.center[0]-item.center[0],target.center[1]-item.center[1]])
        if (toTarget) {
          const d=round(dot(f,toTarget))
          const aligned=d>=0.30
          orientations.push({rule:'seating_to_focal',object:item.id,target:target.id,dot:d,aligned})
          if (!aligned) stagingNotes.push({
            kind:'seating_not_facing_focal',severity:'suggestion',category:'staging',object:item.id,
            message:`${item.id} is not oriented toward focal object ${target.id} (dot=${d} < 0.30).`,
            metric:{target:target.id,dot:d,minDot:0.30}
          })
        }
      }
    }
    if (['bed','wardrobe','shelf'].includes(item.role) && Array.isArray(plan?.room) && plan.room[0]>0 && plan.room[2]>0) {
      const hx=plan.room[0]/2, hz=plan.room[2]/2
      const walls=[
        {wall:'+x',dist:Math.abs(hx-item.max[0]),normal:[1,0]},
        {wall:'-x',dist:Math.abs(item.min[0]+hx),normal:[-1,0]},
        {wall:'+z',dist:Math.abs(hz-item.max[2]),normal:[0,1]},
        {wall:'-z',dist:Math.abs(item.min[2]+hz),normal:[0,-1]}
      ].filter(w=>w.dist<=0.55).sort((a,b)=>a.dist-b.dist)
      if (walls.length) {
        const back=[-f[0],-f[1]]
        const chosen=walls.find(w=>dot(back,w.normal)>=0.75) ?? walls[0]
        const d=round(dot(back,chosen.normal))
        const aligned=d>=0.75
        orientations.push({rule:'wall_furniture',object:item.id,wall:chosen.wall,distance:round(chosen.dist),dot:d,aligned})
        if (!aligned) stagingNotes.push({
          kind:'wall_furniture_misaligned',severity:'suggestion',category:'staging',object:item.id,
          message:`${item.id} is within 0.55m of wall ${chosen.wall} but its front does not face inward into the room (dot=${d} < 0.75).`,
          metric:{wall:chosen.wall,distance:round(chosen.dist),dot:d,minDot:0.75}
        })
      }
    }
  }

  const movableRoles=new Set(['chair','loungeChair','barStool','ottoman','lamp','floorLamp','book','notebook','plant','pillow','vase'])
  const movable=inventory.filter(item=>movableRoles.has(item.role))
  const orthogonalCount=movable.filter(item=>{
    const yaw=Number.isFinite(item.yawDeg) ? item.yawDeg : Math.atan2(item.front[0],item.front[1])*180/Math.PI
    const mod=((yaw%90)+90)%90
    return Math.min(mod,90-mod)<=0.5
  }).length
  const microAngle={movableCount:movable.length,orthogonalCount,allOrthogonal:movable.length>=3 && orthogonalCount===movable.length}
  if (microAngle.allOrthogonal) {
    stagingNotes.push({
      kind:'uniform_axis_alignment',severity:'suggestion',category:'staging',
      message:'All movable props and chairs are orthogonally axis-aligned; add 3°–15° micro-angles for natural staging.',
      metric:microAngle
    })
  }

  const floorY=floor?.max?.[1] ?? 0
  const elevItems=inventory.filter(item=>!floorIds.has(item.id) && !['floor','wall','ceiling','shell','window'].includes(item.role))
  const bands={low:0,mid:0,high:0}
  for (const item of elevItems) {
    const top=(item.max?.[1] ?? 0)-floorY
    if (top<0.45) bands.low++
    else if (top<=1.15) bands.mid++
    else bands.high++
  }
  const populatedBands=Object.values(bands).filter(n=>n>0).length
  const verticalElevation={bands,populatedBands,itemCount:elevItems.length}
  if (['interior','bedroom'].includes(plan?.sceneType) && elevItems.length>=4 && populatedBands===1) {
    stagingNotes.push({
      kind:'flat_vertical_elevation',severity:'suggestion',category:'staging',
      message:'Furnishings populate only one vertical elevation band; layer objects across low (<0.45m), mid (0.45–1.15m), and high (>1.15m) heights.',
      metric:verticalElevation
    })
  }

  const planObjects=plan?.objects ?? []
  const zones=(plan?.zones ?? []).map(z=>{
    const ids=new Set()
    for (const obj of planObjects) if (obj.zone===z.id) ids.add(obj.id)
    for (const item of inventory) if (item.zone===z.id) ids.add(item.id)
    for (const zid of z.objects ?? []) {
      if (planObjects.some(o=>o.id===zid) || inventory.some(i=>i.id===zid)) ids.add(zid)
    }
    if (z.bounds || (z.center && z.radius)) {
      for (const item of floorItems) {
        const [ix,iz]=item.center
        const inBounds=z.bounds && ix>=z.bounds[0] && ix<=z.bounds[2] && iz>=z.bounds[1] && iz<=z.bounds[3]
        const inRadius=z.center && z.radius && Math.hypot(ix-z.center[0],iz-z.center[1])<=z.radius
        if (inBounds || inRadius) ids.add(item.id)
      }
    }
    if (ids.size===0) {
      stagingNotes.push({
        kind:'zone_unpopulated',severity:'suggestion',category:'staging',
        message:`Declared zone "${z.id}" has no populated scene objects.`,
        metric:{zone:z.id}
      })
    }
    return {id:z.id,...(z.role && {role:z.role}),count:ids.size,objects:[...ids]}
  })

  const normalizeTier=tier=>{
    if (tier===1 || tier==='hero') return 'tier1'
    if (tier===2 || tier==='anchor') return 'tier2'
    if (tier===3 || tier==='secondary') return 'tier3'
    if (tier===4 || tier==='accent' || tier==='decor') return 'tier4'
    return 'unassigned'
  }
  const hierarchy={tier1:0,tier2:0,tier3:0,tier4:0,unassigned:0}
  const seenIds=new Set()
  for (const obj of planObjects) { seenIds.add(obj.id); hierarchy[normalizeTier(obj.tier)]++ }
  for (const item of inventory) if (!seenIds.has(item.id)) hierarchy[normalizeTier(item.tier)]++

  return {
    source:brief?.request?'request':'intent',profiles,requirements,relations,access,
    staging:{
      floorFootprintRatio,distributionBalance,quadrants:quadrants.map(round),
      orientations,microAngle,verticalElevation,zones,hierarchy,notes:stagingNotes
    }
  }
}
