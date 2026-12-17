import plan from './scene-plan.json' with { type: 'json' }
import { buildScene } from './scene.js'
import { startViewer } from './viewer.js'

async function main() {
  let cup = null
  if (plan.mode === 'assets') {
    const response = await fetch('./models/cup.json')
    if (!response.ok) throw new Error('Cannot load models/cup.json (' + response.status + ')')
    cup = await response.json()
  }
  await startViewer({ buildScene, plan, cup })
}

main().catch(error => {
  // Keep the actionable project frames. Avoid dumping data URLs and package internals.
  const frames = []
  for (const line of String(error?.stack ?? '').split('\n').slice(1)) {
    const index = line.indexOf(location.origin+'/')
    if (index<0) continue
    const path = line.slice(index+location.origin.length+1).match(/^([\w./-]+\.m?js)(?:\?[^\s)]*)?:(\d+):(\d+)\)?$/)
    if (!path || /^(?:__three|node_modules)\//.test(path[1])) continue
    frames.push(path[1]+':'+path[2]+':'+path[3])
    if (frames.length===3) break
  }
  document.querySelector('#err').textContent = [error?.message || String(error), ...frames].join('\n')
})
