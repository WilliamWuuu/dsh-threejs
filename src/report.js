// Keep the evidence in checked and issues. These lines point to the first
// concrete example in each category that contributed to the check result.
export function summarizeCheck({status, checked, issues = []}, errors = []) {
  const lines = [`Scene check: ${status}`]
  if (errors.length) lines.push(`Rendering error: ${errors[0]}`)
  if (!checked) return lines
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
