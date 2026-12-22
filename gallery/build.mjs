import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { worlds } from './public/worlds.mjs'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const read = file => readFileSync(file, 'utf8')
const data = file => JSON.parse(read(file))
const output = resolve('dist')
rmSync(output, {recursive:true, force:true})
cpSync('public', output, {recursive:true})
mkdirSync(output + '/downloads')
const briefs = {}
for (const {id, title} of worlds) {
  const cwd = 'scenes/' + id
  const dest = output + '/' + id
  const run = args => execFileSync('npm', args, {cwd, stdio:'inherit'})
  if (!process.argv.includes('--installed')) run(['ci','--no-audit','--no-fund'])
  run(['run','build'])
  cpSync(cwd + '/dist', dest + '/scene', {recursive:true})
  writeFileSync(dest + '/index.html', read('viewer.html').replaceAll('__ID__', id).replaceAll('__TITLE__', title))
  const {request,intent} = data(cwd + '/scene-brief.json')
  briefs[id] = {text:request+'\n\n'+intent, version:data(cwd+'/package.json').dshScene.templateVersion,
    views:data(cwd + '/scene-plan.json').views.length}
  // Only distribute project inputs, never local dependencies, recordings or build caches.
  const files = readdirSync(cwd, {recursive:false}).filter(f=>/^[\w.-]+\.(js|html|json|md)$/.test(f) && !f.startsWith('.'))
  files.push('public/LICENSE.dsh-threejs')
  if (readdirSync(cwd).includes('tests')) {
    for (const file of readdirSync(cwd+'/tests')) if (file.endsWith('.mjs')) files.push('tests/'+file)
  }
  execFileSync('zip', ['-qX',output+'/downloads/'+id+'.zip',...files.map(f=>id+'/'+f)],{cwd:'scenes'})
}
writeFileSync(output+'/briefs.mjs','export default '+JSON.stringify(briefs))
