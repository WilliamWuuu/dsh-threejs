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

main().catch(error => { document.querySelector('#err').textContent = error.message })
