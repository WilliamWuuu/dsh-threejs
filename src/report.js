// Keep the evidence in checked and issues. These lines point to the first
// concrete example in each category that contributed to the check result.
export function summarizeCheck({status, physicalStatus, aestheticScore, stagingReview, checked, issues = []}, errors = []) {
  const lines = [`Scene check: ${status}`]
  if (physicalStatus) lines.push(`Physical status: ${physicalStatus}`)
  if (Number.isFinite(aestheticScore)) {
    const first = stagingReview?.[0]
    lines.push(first
      ? `Aesthetic score: ${aestheticScore}/100 (${stagingReview.length} note(s); first: ${first.message})`
      : `Aesthetic score: ${aestheticScore}/100`)
  }
  if (errors.length) lines.push(`Rendering error: ${errors[0]}`)
  if (!checked) return lines
  const light=checked.daylight?.review ?? []
  if (light.some(r=>r.kind==='daylight_shadows_disabled')) lines.push('Direct daylight has no shadows. Enable the renderer shadow map and sun.castShadow for a sunlit room.')
  const leaks=light.filter(r=>r.kind==='daylight_wall_leak')
  if (leaks.length) lines.push('Possible direct light through opaque room panels: '+leaks.map(r=>r.object).join(', ')+'. Check checked.daylight sample coordinates. Restore castShadow on solid wall sections around the opening. Brighten shaded areas with window fill or bounce.')
  // Several props off by the same amount often share a bad transform.
  // Keep each measured contact in issues and give one repair hint per surface.
  const offsets=new Map()
  for (const {kind,on,object,gapMeters} of issues) {
    if (kind!=='support_contact' || !Number.isFinite(gapMeters) || !on) continue
    const mm=Math.round(gapMeters*1000)
    const key=on+'/'+mm
    if (!offsets.has(key)) offsets.set(key,{on,mm,props:new Set()})
    offsets.get(key).props.add(object)
  }
  for (const {on,mm,props} of offsets.values()) if (props.size>1) {
    lines.push('Shared support offset: '+[...props].slice(0,4).join(', ')+' sit '+Math.abs(mm)+' mm '+(mm<0?'below ':'above ')+on+'. Check parent scale and convert world coordinates to parent-local space before moving individual props.')
    break
  }
  if (checked.assets) {
    const {notRequested,fetchedOnly}=checked.assets
    if (!checked.assets.attached.length && notRequested.length)
      lines.push('No saved assets attached. For a finish pass, reuse the current camera and brief. Apply the most visible intended import first, save, and review before searching again.')
    else if (notRequested.length) lines.push(`No request for ${notRequested.length} saved asset(s), including ${notRequested[0]}. If intended for this shot, load and apply before searching again.`)
    if (fetchedOnly.length) lines.push(`Attachment unverified for ${fetchedOnly.length} fetched asset(s). Check custom loaders and scene assignments in checked.assets.`)
  }
  if (checked.quality) {
    const {semantic,views}=checked.quality
    if (semantic) lines.push('Local role checks from '+semantic.source+': '+semantic.requirements.length+
      '. Access checks: '+semantic.access.length+'. Review details outside the vocabulary separately.')
    for (const view of views ?? []) if (view.suggestedView)
      lines.push('Alternative framing tested for '+view.view+'. See checked.quality.views for eye, target and subject coverage.')
    for (const item of checked.quality.review.slice(0,5)) lines.push('Review: '+JSON.stringify(item))
  } else lines.push('No scene-brief.json. Intent, dimensions and shot subjects were not verified.')
  const {ground, placements, physical, bedroom} = checked
  if (ground.samples) lines.push(`Ground hits: ${ground.hits}/${ground.samples} samples.`)
  if (issues.length) lines.push(`Reported issues: ${issues.length}. First: ${JSON.stringify(issues[0])}`)
  if (placements.unverified.length) {
    const {object, reason} = placements.unverified[0]
    lines.push(`Placements to review: ${placements.unverified.length}. Inspect ${object} (${reason}) in scene-plan.json and scene.js.`)
  }
  if (placements.anonymous) lines.push(`Unnamed placements to review: ${placements.anonymous}.`)
  const reversed=physical.review.find(item=>item.kind==='negative_box_dimension')
  if (reversed) lines.push(`Check reversed endpoints on ${reversed.object ?? reversed.part} before fixing overlaps. ${reversed.geometry} has negative ${reversed.axis} (${reversed.value}). Use positive lengths and position each part at the midpoint.`)
  if (physical.counts.review) lines.push(`Geometry findings to review: ${physical.counts.review}. First: ${JSON.stringify(physical.review[0])}`)
  const {unresolvedPairs, uncertainExamples, incomplete} = physical.coverage
  if (unresolvedPairs) lines.push(`Unresolved mesh pairs: ${unresolvedPairs}. Example: ${JSON.stringify(uncertainExamples[0])}`)
  if (incomplete) lines.push('Geometry inspection reached its budget. See checked.physical.coverage.')
  if (bedroom?.review.length) lines.push(`Bedroom details to review: ${bedroom.review.length}. First: ${JSON.stringify(bedroom.review[0])}`)
  return lines
}
