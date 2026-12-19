export const modes = ['procedural', 'assets']
export const sceneTypes = ['general', 'interior', 'bedroom', 'landscape']
const tiers = [1, 2, 3, 4, 'hero', 'anchor', 'secondary', 'accent', 'decor']
const cutawayStyles = ['2-wall', 'diorama', 'open']
const wallSides = ['+x', '-x', '+z', '-z']

// The plan is shared by the viewer and the inspector. Reject ambiguous IDs early
// so that a reported measurement always points back to exactly one declaration.
export function validatePlan(plan) {
  const fail = message => { throw new Error('scene-plan.json: ' + message) }
  const vector = (v, length) => Array.isArray(v) && v.length === length && v.every(Number.isFinite)
  const id = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,63}$/i.test(value)
  function ids(rows, field) {
    if (!Array.isArray(rows) || rows.length > 256) fail(field + ' must be an array of at most 256 entries')
    const names = new Set()
    for (const row of rows) {
      if (!id(row?.id)) fail('Invalid '+field+' ID: '+row?.id+'. Start with a letter and use up to 64 letters, digits, underscores or hyphens. Update all references and scene names together.')
      if (names.has(row.id)) fail('Duplicate '+field+' ID: '+row.id)
      names.add(row.id)
    }
    return names
  }
  if (!plan || typeof plan !== 'object' || !modes.includes(plan.mode)) fail('mode must be procedural or assets')
  if (plan.sceneType !== undefined && !sceneTypes.includes(plan.sceneType)) fail('unknown sceneType')
  if (!vector(plan.room, 3) || plan.room.some(n => n <= 0)) fail('room must be positive [width,height,depth] in meters')
  const views = ids(plan.views, 'views')
  if (!views.size || views.size > 8) fail('provide 1 to 8 views')
  for (const v of plan.views) {
    if (v.fov !== undefined && (!Number.isFinite(v.fov) || v.fov <= 0 || v.fov >= 180)) fail('invalid vertical fov for '+v.id)
    if (!vector(v.eye, 3) || !vector(v.target, 3) || v.eye.every((n, i) => n === v.target[i])) fail('invalid camera ' + v.id)
  }
  let zones
  if (plan.zones !== undefined) {
    if (!Array.isArray(plan.zones) || plan.zones.length > 32) fail('zones must be an array of at most 32 entries')
    zones = ids(plan.zones, 'zones')
    for (const z of plan.zones) {
      if (z.role !== undefined && (typeof z.role !== 'string' || !z.role.trim() || z.role.length > 64)) fail('invalid role on zone ' + z.id)
      if (z.label !== undefined && (typeof z.label !== 'string' || !z.label.trim() || z.label.length > 128)) fail('invalid label on zone ' + z.id)
      if (z.bounds !== undefined && (!vector(z.bounds, 4) || z.bounds[0] >= z.bounds[2] || z.bounds[1] >= z.bounds[3])) fail('zone ' + z.id + ' bounds must be [minX,minZ,maxX,maxZ] with minX < maxX and minZ < maxZ')
      if (z.center !== undefined && !vector(z.center, 2)) fail('invalid center on zone ' + z.id)
      if (z.radius !== undefined && (!Number.isFinite(z.radius) || z.radius <= 0)) fail('invalid radius on zone ' + z.id)
      if (z.objects !== undefined && (!Array.isArray(z.objects) || z.objects.length > 64 || !z.objects.every(id))) fail('invalid objects list on zone ' + z.id)
    }
  }
  if (plan.cutaway !== undefined) {
    const c = plan.cutaway
    if (typeof c !== 'boolean') {
      if (!c || typeof c !== 'object' || Array.isArray(c)) fail('cutaway must be a boolean or object')
      if (c.enabled !== undefined && typeof c.enabled !== 'boolean') fail('cutaway.enabled must be boolean')
      if (c.walls !== undefined && (!Array.isArray(c.walls) || c.walls.length > 4 || !c.walls.every(w => wallSides.includes(w)) || new Set(c.walls).size !== c.walls.length)) {
        fail('cutaway.walls must be unique entries from +x, -x, +z, -z')
      }
      if (c.style !== undefined && !cutawayStyles.includes(c.style)) fail('invalid cutaway.style')
      if (c.curbHeight !== undefined && (!Number.isFinite(c.curbHeight) || c.curbHeight < 0)) fail('cutaway.curbHeight must be a nonnegative number')
      if (c.ceiling !== undefined && typeof c.ceiling !== 'boolean') fail('cutaway.ceiling must be boolean')
    }
  }
  const objects = ids(plan.objects, 'objects')
  const faces = ['top','bottom','front','back','left','right']
  // Report related bad references together, before launching a browser.
  const badMounts=[]
  for (const {id:name,mount:m} of plan.objects) {
    if (m===undefined) continue
    let reason
    if (!id(m?.on)) reason='mount.on '+String(m?.on).slice(0,70)+' must be a valid ID. Start with a letter, then letters, digits, _ or -. Match the mesh name in scene.js'
    else if (!objects.has(m.on)) reason='missing support '+m.on+'. Declare the named support mesh in objects'
    else if (m.on===name) reason='cannot mount an object on itself'
    else if (m.face!==undefined && !faces.includes(m.face)) reason='choose face from '+faces.join(', ')
    else if (m.from!==undefined && !faces.includes(m.from)) reason='mount.from must be one of '+faces.join(', ')
    else if (m.at!==undefined && !vector(m.at,2)) reason='at must be [u,v] in metres'
    else if (m.turn!==undefined && !Number.isFinite(m.turn)) reason='turn must be a number in degrees'
    if (reason) badMounts.push('invalid mount on '+name+': '+reason)
  }
  if (badMounts.length) fail(badMounts.slice(0,6).join(' · ')+(badMounts.length>6?' · '+(badMounts.length-6)+' more invalid mounts':''))

  for (const obj of plan.objects) {
    if (obj.placementRole !== undefined && !['foundation','free'].includes(obj.placementRole)) fail('invalid placementRole on '+obj.id)
    if (obj.placementRole && (obj.mount || obj.supportedBy || obj.grounded)) fail('conflicting placement declarations on '+obj.id)
    if (obj.joinedTo !== undefined && (!objects.has(obj.joinedTo) || obj.joinedTo===obj.id ||
        obj.mount || obj.supportedBy || obj.grounded || obj.placementRole)) fail('invalid joint on '+obj.id)
    if (obj.mount && (obj.supportedBy || obj.grounded))
      fail('invalid mount on '+obj.id+': choose a single placement relation')
    if (obj.supportedBy !== undefined && (!objects.has(obj.supportedBy) || obj.supportedBy === obj.id)) fail('invalid support for ' + obj.id)
    if (obj.solid !== undefined && typeof obj.solid !== 'boolean') fail('solid must be boolean on ' + obj.id)
    if (obj.grounded !== undefined && typeof obj.grounded !== 'boolean') fail('grounded must be boolean on ' + obj.id)
    if (obj.role !== undefined && (typeof obj.role !== 'string' || !obj.role.trim() || obj.role.length > 64)) fail('invalid role on ' + obj.id)
    if (obj.tier !== undefined && !tiers.includes(obj.tier)) fail('invalid tier on ' + obj.id)
    if (obj.zone !== undefined) {
      if (!id(obj.zone)) fail('invalid zone on ' + obj.id)
      if (zones && !zones.has(obj.zone)) fail('unknown zone ' + obj.zone + ' on ' + obj.id)
    }
  }
  if (plan.bedroom !== undefined) {
    const b = plan.bedroom, e = b?.entrance
    if (!b || typeof b !== 'object' || Array.isArray(b)) fail('bedroom must describe the entrance and lighting')
    if (e !== undefined) {
      if (!e || !['+x','-x','+z','-z'].includes(e.wall) || !Number.isFinite(e.center) ||
          !Number.isFinite(e.width) || e.width < 0.45 || !Number.isFinite(e.outsideDepth) || e.outsideDepth < 0.45 ||
          Math.abs(e.center) + e.width/2 > plan.room[e.wall.endsWith('x') ? 2 : 0]/2 ||
          !id(e.door) || !id(e.handle)) fail('invalid bedroom entrance or door part IDs')
    }
    for (const key of ['ceiling','ceilingLight']) if (b[key] !== undefined && !id(b[key])) fail('invalid bedroom '+key)
    for (const key of ['pillows','drapes','foliage']) {
      if (b[key] === undefined) continue
      if (!Array.isArray(b[key]) || b[key].length > 32 || !b[key].every(r=>id(r?.object) && id(r.on) && r.object !== r.on &&
          (key !== 'drapes' || ['+y','+x','-x','+z','-z'].includes(r.normal)))) fail('invalid bedroom '+key)
    }
  }
  if (plan.ground !== undefined) {
    const ground = plan.ground
    if (!ground || typeof ground !== 'object' || Array.isArray(ground)) fail('ground must be an object')
    if (ground.surfaces !== undefined && (!Array.isArray(ground.surfaces) || !ground.surfaces.length ||
        ground.surfaces.length > 256 || !ground.surfaces.every(id) || new Set(ground.surfaces).size !== ground.surfaces.length)) {
      fail('ground.surfaces must list unique surface IDs')
    }
    if (ground.maxSlopeDegrees !== undefined && (!Number.isFinite(ground.maxSlopeDegrees) || ground.maxSlopeDegrees < 0 || ground.maxSlopeDegrees > 90)) fail('ground.maxSlopeDegrees must be between 0 and 90')
    if (ground.contactTolerance !== undefined && (!Number.isFinite(ground.contactTolerance) || ground.contactTolerance < 0)) fail('ground.contactTolerance must be a nonnegative distance in meters')
    if (ground.coverage !== undefined && (!vector(ground.coverage,4) || ground.coverage[0] >= ground.coverage[2] || ground.coverage[1] >= ground.coverage[3])) fail('ground.coverage must be [minX,minZ,maxX,maxZ] in meters with positive area')
  }
  if (!Array.isArray(plan.route) || plan.route.length === 1 || plan.route.length > 64 || !plan.route.every(p => vector(p, 2))) fail('route must be empty or contain 2 to 64 [x,z] waypoints')
  return plan
}
