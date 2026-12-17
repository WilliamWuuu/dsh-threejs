import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import manifest from '../package.json' with { type: 'json' }
import { validateBrief } from './brief.js'
import { modes, sceneTypes, validatePlan } from './plan.js'

const runtimeFiles = new URL('../examples/bedroom/', import.meta.url)
const shared = new URL('../templates/shared/', import.meta.url)
const entryFiles = ['public/LICENSE.dsh-threejs','scene-plan.json','scene.js','main.js','viewer.js','kit.js','mounts.js','package.json','package-lock.json','index.html']
const assetFiles = ['public/models/cup.json','public/models/LICENSE.txt']

export async function readStarter(sceneType, name) {
  if (!sceneTypes.includes(sceneType)) throw new Error('Unknown scene type: '+sceneType)
  return readFile(new URL('../templates/'+sceneType+'/'+name,import.meta.url),'utf8')
}

export async function starterPlan(mode, sceneType) {
  if (!modes.includes(mode)) throw new Error('Unknown asset mode: '+mode)
  return {...JSON.parse(await readStarter(sceneType,'scene-plan.json')),mode}
}

export async function starterBrief(type) {
  if (type==='bedroom' || type==='interior') return validateBrief(JSON.parse(await readStarter(type,'scene-brief.json')))
}

// A null type is used only when repairing an existing, untyped scene.
export async function starterFiles(mode, sceneType = 'general') {
  const files = new Map()
  const companions = sceneType ? ['materials.js','details.js','landscape.js'] : []
  if (sceneType === 'interior' || sceneType === 'bedroom') companions.push('window-light.js')
  if (mode === 'assets') companions.push('external-assets.js','window-view.js')
  for (const name of [...entryFiles, ...companions, ...(mode === 'assets' ? assetFiles : [])]) {
    const base = companions.includes(name) ? shared : runtimeFiles
    let content = sceneType && (name==='scene.js' || name==='scene-plan.json')
      ? await readStarter(sceneType,name)
      : await readFile(new URL(name,base),'utf8')
    if (name === 'scene-plan.json') content = JSON.stringify({...JSON.parse(content),mode},null,2)+'\n'
    if (name === 'package.json') {
      const project = JSON.parse(content)
      project.dshScene = { templateVersion: manifest.version }
      content = JSON.stringify(project, null, 2) + '\n'
    }
    files.set(name, content)
  }
  const brief = await starterBrief(sceneType)
  if (brief) files.set('scene-brief.json',JSON.stringify(brief,null,2)+'\n')
  return files
}

// Include the same files in the preview budget and its revision hash.
export const projectSizeLimit = 128*1024*1024
export async function* projectEntries(io,folder='') {
  for (const entry of await io.list(folder)) {
    if (entry.name.startsWith('.') || ['dist','node_modules'].includes(entry.name)) continue
    const name = folder ? folder+'/'+entry.name : entry.name
    if (entry.type === 'directory' && (folder || ['src','public'].includes(name))) yield* projectEntries(io,name)
    if (entry.type === 'file' && (folder || name==='scene-brief.json' || name==='art-direction.json' || entryFiles.includes(name) || /\.(?:m?js|css)$/.test(name))) yield {name,size:entry.size}
  }
}

export async function loadProject(io, mode) {
  const files = new Map()
  let total = 0
  for await (const {name} of projectEntries(io)) {
    const data = await io.read(name)
    total += data.length
    if (total > projectSizeLimit) throw new Error('Scene project exceeds 128 MiB')
    files.set(name,data)
  }
  return projectSnapshot(files,mode)
}

export function projectSnapshot(files,mode) {
  for (const name of ['index.html','main.js','scene.js','scene-plan.json','package.json','package-lock.json']) {
    if (!files.has(name)) throw new Error('Missing '+name+' in the scene project. Run scene_init to add missing template files.')
  }
  const plan = JSON.parse(files.get('scene-plan.json').toString('utf8'))
  if (mode !== undefined && mode !== plan.mode) {
    plan.mode = mode
    files.set('scene-plan.json',Buffer.from(JSON.stringify(plan,null,2)+'\n'))
  }
  validatePlan(plan)
  const digest = createHash('sha256')
  for (const name of [...files.keys()].sort()) {
    const value = files.get(name)
    digest.update(JSON.stringify([name,value.length])).update(value)
  }
  return {plan, files, revision:digest.digest('hex')}
}
