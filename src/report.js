// Keep the evidence in checked and issues. These lines point to the first
// concrete example in each category that contributed to the check result.
export function summarizeCheck({status, checked, issues = []}, errors = []) {
  const lines = [`Scene check: ${status}`]
  if (errors.length) lines.push(`Rendering error: ${errors[0]}`)
  if (!checked) return lines
  if (checked.assets) {
    const {notRequested,fetchedOnly}=checked.assets
    if (notRequested.length) lines.push(`No request for ${notRequested.length} saved asset(s), including ${notRequested[0]}. If intended for this shot, load and apply before searching again.`)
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
  if (physical.counts.review) lines.push(`Geometry findings to review: ${physical.counts.review}. First: ${JSON.stringify(physical.review[0])}`)
  const {unresolvedPairs, uncertainExamples, incomplete} = physical.coverage
  if (unresolvedPairs) lines.push(`Unresolved mesh pairs: ${unresolvedPairs}. Example: ${JSON.stringify(uncertainExamples[0])}`)
  if (incomplete) lines.push('Geometry inspection reached its budget. See checked.physical.coverage.')
  if (bedroom?.review.length) lines.push(`Bedroom details to review: ${bedroom.review.length}. First: ${JSON.stringify(bedroom.review[0])}`)
  return lines
}
