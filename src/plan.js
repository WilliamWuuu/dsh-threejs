export const modes = ['procedural', 'assets']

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
      if (!id(row?.id) || names.has(row.id)) fail('Invalid or duplicate ' + field + ' ID: ' + row?.id)
      names.add(row.id)
    }
    return names
  }
  if (!plan || typeof plan !== 'object' || !modes.includes(plan.mode)) fail('mode must be procedural or assets')
  if (!vector(plan.room, 3) || plan.room.some(n => n <= 0)) fail('room must be positive [width,height,depth] in meters')
  const views = ids(plan.views, 'views')
  if (!views.size || views.size > 8) fail('provide 1 to 8 views')
  for (const v of plan.views) {
    if (!vector(v.eye, 3) || !vector(v.target, 3) || v.eye.every((n, i) => n === v.target[i])) fail('invalid camera ' + v.id)
  }
  const objects = ids(plan.objects, 'objects')
  for (const obj of plan.objects) {
    if (obj.supportedBy !== undefined && (!objects.has(obj.supportedBy) || obj.supportedBy === obj.id)) fail('invalid support for ' + obj.id)
    if (obj.solid !== undefined && typeof obj.solid !== 'boolean') fail('solid must be boolean on ' + obj.id)
  }
  if (!Array.isArray(plan.route) || plan.route.length < 2 || plan.route.length > 64 || !plan.route.every(p => vector(p, 2))) fail('route needs 2 to 64 [x,z] waypoints')
  ids(plan.interactions, 'interactions')
  for (const a of plan.interactions) {
    if (!views.has(a.view) || !objects.has(a.object) || !objects.has(a.probe)) fail('unknown interaction reference on ' + a.id)
    if (!['light', 'slide'].includes(a.kind)) fail('unknown interaction kind on ' + a.id)
  }
  return plan
}
