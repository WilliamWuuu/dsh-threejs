import path from 'node:path'
import { readFile } from 'node:fs/promises'
import Schema from '@deepseek-ai/schemastery'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { buildDocument } from './document.js'
import { inspect } from './browser.js'
import { modes } from './plan.js'

export const name = 'three-js-scenes'
export const inject = ['tools', 'fs', 'workingDirectory', 'attachments']
export const Config = Schema.object({
  channel: Schema.string().default('chrome').description('Playwright Chromium channel.'),
  executablePath: Schema.string().description('Optional absolute path to a Chromium executable.'),
  timeoutMs: Schema.number().min(1000).max(180000).default(45000)
})
const text = (_args, value) => [{type:'text', text:JSON.stringify(value)}]
const str = {type:'string'}
const object = {type:'object', additionalProperties:true}
const array = items => ({type:'array', items})
const shape = properties => ({type:'object', additionalProperties:false, properties})
const mode = {type:'string', enum:modes}
const local = file => readFile(new URL(file,import.meta.url),'utf8')
const catalog = JSON.parse(await local('../assets/catalog.json'))
const example = JSON.parse(await local('../examples/bedroom/scene-plan.json'))
const contract = [
  'Use DSH write/edit to create scene-plan.json and scene.js in one session directory. Start with a layout in meters, then materials, then interactions.',
  'Use the examplePlan structure. room=[width,height,depth], origin=floor center, Y up. Each named object must have a unique Object3D.name; supportedBy names its support surface. solid enables walking collisions.',
  'scene.js exports buildScene({THREE,scene,kit,plan,interact}). Add your meshes and lights to scene. Register interact(objectName, callback) for a reversible pointer action.',
  'views have id, eye, target and optional label; route is [x,z] waypoints. Interaction kind light measures a named light intensity; slide measures world position. Declare a camera with line of sight to the clickable object.',
  'Only offline imports three, three/rounded and three/orbit are provided. kit.asset is available only in assets mode. Call scene_preview then scene_check; edit reported object IDs and repeat with the same views.'
]
async function sceneInput(ctx, exec, dir) {
  if (typeof dir !== 'string' || !dir.trim() || path.isAbsolute(dir) || dir.split(/[\\/]/).includes('..'))
    throw new ToolArgsError(['directory must be relative to the current session directory'])
  const cwd = exec.agent ? await ctx.workingDirectory.ensure(exec.agent, exec.signal) : undefined
  const read = async (file, limit) => {
    const target = await ctx.fs.resolve(path.join(dir,file), {cwd,signal:exec.signal})
    const info = await ctx.fs.stat(target,exec.signal)
    if (info?.type !== 'file' || info.size > limit) throw new ToolArgsError([file + ' is missing, not a file or too large'])
    const source = await ctx.fs.readText(target,exec.signal)
    if (Buffer.byteLength(source)>limit) throw new ToolArgsError([file+' exceeds the size limit'])
    return source
  }
  const [json, source] = await Promise.all([read('scene-plan.json',65536),read('scene.js',1024*1024)])
  try {
    const plan = JSON.parse(json)
    return {plan, ...await buildDocument(plan,source)}
  } catch (e) { throw new ToolArgsError([e.message]) }
}

export function apply(ctx, config) {
  const lifetime = new AbortController()
  ctx.effect(()=>()=>lifetime.abort())
  ctx.tools.register(defineTool({
    name:'scene_catalog', description:'Find procedural components or versioned individual assets and get the scene authoring contract before writing a Three.js world.',
    parameters:{mode:{...mode,required:true},query:{...str,description:'Optional keyword such as oak, 木纹 or cup'},includeExample:{type:'boolean',description:'Include the full editable bedroom JS example.'}},
    output:{schema:shape({mode,entries:array(object),contract:array(str),examplePlan:object,exampleSource:str}),render:text},
    async execute(args) {
      const term = args.query?.trim().toLowerCase() || ''
      const entries = catalog.filter(e=>(args.mode==='assets' || e.kind==='procedural') && (e.id+' '+e.label).toLowerCase().includes(term))
      return {mode:args.mode,entries,contract,examplePlan:{...example,mode:args.mode},
        ...(args.includeExample ? {exampleSource:await local('../examples/bedroom/scene.js')} : {})}
    }
  }))

  for (const preview of [true,false]) {
    ctx.tools.register(defineTool({
      name: preview ? 'scene_preview' : 'scene_check',
      description: preview
        ? 'Render scene.js and scene-plan.json offline. Return fixed-camera PNGs, an interactive HTML, runtime errors and a content hash. Paths are on the DSH host.'
        : 'Run the scene in Chrome. Measure object support, walk the planned route with collisions, click declared objects twice and measure the reversible light/slide effect. Fix issues by object ID.',
      parameters:{
        directory:{...str,required:true,description:'Scene folder relative to session cwd, e.g. my-room'},
        ...(preview ? {includeImages:{type:'boolean',description:'Attach image blocks for a vision-capable model. Default returns text and saved references.'}} : {})
      },
      output:{
        schema:shape({ok:{type:'boolean'},mode,revision:str,errors:array(str),
          ...(preview ? {views:array(object),html:object} : {issues:array(object),interactions:array(object),checked:object})}),
        render(args,value) {
          const blocks = text(args,value)
          if (args.includeImages && value.views) for (const view of value.views) blocks.push({type:'image',attachment:view.image})
          return blocks
        }
      },
      async execute(args,exec) {
        const signal = AbortSignal.any([exec.signal,lifetime.signal])
        try {
          signal.throwIfAborted()
          const {plan,html,revision} = await sceneInput(ctx,exec,args.directory)
          const {shots,...result} = await inspect({plan,html,preview,config,signal})
          const base = {mode:plan.mode,revision,...result}
          if (!preview) return base
          const views = []
          for (const {id,eye,target,data} of shots) {
            signal.throwIfAborted()
            const image = await ctx.attachments.saveImage({data,mediaType:'image/png',name:id+'.png'})
            views.push({id,eye,target,image,path:ctx.attachments.imageHostPath(image) ?? null})
          }
          signal.throwIfAborted()
          const ref = await ctx.attachments.saveFile({name:'scene-'+revision.slice(0,12)+'.html',data:Buffer.from(html)})
          return {...base,views,html:{...ref,path:ctx.attachments.fileHostPath(ref) ?? null}}
        } catch (e) {
          signal.throwIfAborted()
          if (e instanceof HarnessError) throw e
          throw new HarnessError(e.message, 'SCENE_RENDER_FAILED', {cause:e})
        }
      }
    }))
  }
}
