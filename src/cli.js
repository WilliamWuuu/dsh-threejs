import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { buildDocument } from './document.js'
import { inspect } from './browser.js'

const [command, dir='examples/bedroom', mode] = process.argv.slice(2)
if (!['build','preview','check'].includes(command)) throw new Error('Usage: node src/cli.js build|preview|check <scene-directory> [procedural|assets]')
const plan = JSON.parse(await readFile(path.join(dir,'scene-plan.json'),'utf8'))
if (mode) plan.mode=mode
const source = await readFile(path.join(dir,'scene.js'),'utf8')
const {html, revision} = await buildDocument(plan,source)
const out = path.resolve('out',path.basename(path.resolve(dir)),plan.mode,revision.slice(0,12))
await mkdir(out,{recursive:true})
await writeFile(path.join(out,'index.html'),html)
console.log(path.join(out,'index.html'))
if (command !== 'build') {
  const {shots,...result} = await inspect({html,plan,preview:command==='preview',config:{executablePath:process.env.CHROME_PATH}})
  for (const shot of shots) await writeFile(path.join(out,shot.id+'.png'),shot.data)
  const report = {...result,revision,mode:plan.mode,views:shots.map(({data,...view})=>view)}
  await writeFile(path.join(out,command+'.json'),JSON.stringify(report,null,2))
  console.log(JSON.stringify(report,null,2))
  if (!result.ok) process.exitCode=1
}
