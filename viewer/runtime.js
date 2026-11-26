import { startViewer } from 'viewer'
import { buildScene } from 'world'
import { plan, cup } from 'inputs'

await startViewer({ buildScene, plan, cup })
