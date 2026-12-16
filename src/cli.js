import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { readScene } from './workspace.js'
import { inspect } from './browser.js'
import { shotFilename } from './preview.js'
import { projectSnapshot, starterFiles } from './project.js'

const [command,...args] = process.argv.slice(2)
const starter = args[0]==='--starter'
const [dir='examples/bedroom',mode,previewPass,quality] = starter ? args.slice(1) : args
if (!['build','preview','check'].includes(command)) throw new Error('Usage: node src/cli.js build|preview|check <directory or --starter type> [procedural|assets] [beauty|clay|both|fixtures-off|lighting|review] [standard|final]')
if (quality!==undefined && !['standard','final'].includes(quality)) throw Error('Choose standard or final quality')
const filePath = name => path.join(dir,name)
const io = {
  async exists(name) {
    try { await stat(filePath(name)); return true }
    catch (e) { if (e.code === 'ENOENT') return false; throw e }
  },
  async read(name,limit=32*1024*1024) {
    if ((await stat(filePath(name))).size>limit) throw new Error(name+' exceeds the scene file size limit')
    return readFile(filePath(name))
  },
  async list(folder) {
    const entries = await readdir(filePath(folder),{withFileTypes:true})
    return entries.map(e=>({name:e.name,type:e.isFile()?'file':e.isDirectory()?'directory':'other'}))
  }
}
async function loadStarter() {
  const sources = await starterFiles(mode ?? 'procedural',dir)
  return projectSnapshot(new Map([...sources].map(([name,body])=>[name,Buffer.from(body)])))
}
const {html,files,plan,revision} = starter ? await loadStarter() : await readScene(io,mode)
const out = path.resolve('out',path.basename(path.resolve(dir)),plan.mode,revision.slice(0,12)+(quality==='final'?'-final':''))
await mkdir(out,{recursive:true})
if (files) {
  for (const [name,body] of files) {
    const destination = path.join(out,name)
    await mkdir(path.dirname(destination),{recursive:true})
    await writeFile(destination,body)
  }
  console.log(out)
} else {
  await writeFile(path.join(out,'index.html'),html)
  console.log(path.join(out,'index.html'))
}
if (command !== 'build') {
  const {shots,...result} = await inspect({html,files,plan,preview:command==='preview',previewPass,quality,config:{executablePath:process.env.CHROME_PATH}})
  for (const shot of shots) await writeFile(path.join(out,shotFilename(shot)),shot.data)
  const report = {...result,revision,mode:plan.mode,views:shots.map(({data,...view})=>view)}
  await writeFile(path.join(out,command+'.json'),JSON.stringify(report,null,2))
  if (report.summary) console.error(report.summary.join('\n'))
  console.log(JSON.stringify(report,null,2))
  if (!result.ok) process.exitCode=result.status==='unverified' ? 2 : 1
}
