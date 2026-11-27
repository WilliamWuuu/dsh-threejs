import { readFile } from 'node:fs/promises'
import Schema from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { sceneDirectory, initScene, readScene } from './workspace.js'
import { inspect } from './browser.js'
import { modes, sceneTypes } from './plan.js'
import { starterPlan, readStarter } from './project.js'
import { polyHaven } from './polyhaven.js'
import { previewPasses, shotFilename } from './preview.js'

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
const sceneType = {type:'string',enum:sceneTypes,description:'Choose the starting environment independently of assets: general (neutral, default), interior (room with mounted furniture), landscape (editable terrain).'}
const local = file => readFile(new URL(file,import.meta.url),'utf8')
const catalog = JSON.parse(await local('../assets/catalog.json'))
const contract = [
  'Declare mount:{on:"surface_id",at:[u,v],turn:0} for installed objects. New viewers compute their poses from the actual target mesh; default top/bottom, meters and degrees. For wall mounts use face:"front",from:"back"; ceiling mounts use face:"bottom",from:"top". Mark each physical foot/base mesh once per component via kit.contact(mesh,"local_label"). Keep the support mesh named in plan.objects. Use placementRole:"foundation" for a fixed world reference or "free" for intentionally unattached objects. Check status and checked.placements for missing relations or individual contact gaps.',
  'Choose a sceneType that suits the request. Call scene_init with that type and the chosen asset mode. Edit scene-plan.json and scene.js using DSH write/edit. Block out major forms and design viewpoints for the subject in meters.',
  'Use the examplePlan structure. room=[width,height,depth], origin=floor center, Y up. Each named object must have a unique Object3D.name; supportedBy names its support surface. solid enables walking collisions.',
  'scene.js exports buildScene({THREE,scene,kit,plan}). Add your meshes and lights to scene.',
  'Views have id, eye, target and optional label. Use wide, eye-level and detail views suited to the subject. Walking routes are [x,z] waypoints; use [] for a non-walkable composition.',
  'Use ground.surfaces for named walking meshes, ground.coverage for a required [minX,minZ,maxX,maxZ] area, and grounded:true on individual wheel/foot objects to check contact. Mark a sky dome with userData.sky=true. Set ground.maxSlopeDegrees and ground.contactTolerance (meters) to the intended use.',
  'For geometry review call scene_preview with previewPass=clay. Review silhouettes, scale and gaps, then use beauty for surface detail, repetition and lighting. Use includeImages=true for a vision-capable model. Run scene_check and compare the same views after editing; use its measurements for text-only feedback.',
  'For realistic surfaces or furniture choose assets mode. Search Poly Haven via scene_asset_search using short English terms, inspect candidates and available variants, then scene_asset_import by ID. In async buildScene use loadMaterial(path,{surfaceMeters:[u,v]}) or loadModel(path,{name,floorContacts:true}) from ./external-assets.js. Set tileMeters if the source has no physical size. Use floorContacts for upright rigid furniture on a floor and register its mount in plan.objects. Inspect beauty and run scene_check after importing.',
  'Use standard three and three/addons/... imports. Load local public/models or public/textures from /models or /textures. Each scaffold includes materials.js and landscape.js. kit.asset is available in assets mode.'
]
export function apply(ctx, config) {
  const lifetime = new AbortController()
  ctx.effect(()=>()=>lifetime.abort())
  ctx.tools.register(defineTool({
    name:'scene_catalog', description:'Find procedural components or versioned individual assets and get the scene authoring contract before writing a Three.js world.',
    parameters:{mode:{...mode,required:true},sceneType,query:{...str,description:'Optional keyword such as terrain, 岩石 or cup'},includeExample:{type:'boolean',description:'Include editable code for the chosen starting environment.'}},
    output:{schema:shape({mode,entries:array(object),contract:array(str),examplePlan:object,exampleSource:str}),render:text},
    async execute(args) {
      const term = args.query?.trim().toLowerCase() || ''
      const type = args.sceneType ?? 'general'
      const entries = catalog.filter(e => (args.mode==='assets' || e.kind==='procedural') &&
        (term ? (e.id+' '+e.label).toLowerCase().includes(term) : !e.sceneTypes || e.sceneTypes.includes(type)))
      return {mode:args.mode,entries,contract,examplePlan:await starterPlan(args.mode,type),
        ...(args.includeExample ? {exampleSource:await readStarter(type,'scene.js')} : {})}
    }
  }))

  ctx.tools.register(defineTool({
    name:'scene_init', description:'Create an editable Three.js + Vite scene. Choose general, interior or landscape. Reruns add missing files and preserve existing edits.',
    parameters:{directory:{...str,required:true,description:'Scene folder relative to session cwd'},mode:{...mode,required:true},sceneType},
    output:{schema:shape({directory:str,created:array(str),kept:array(str)}),render:text},
    async execute(args,exec) {
      const signal = AbortSignal.any([exec.signal,lifetime.signal])
      const io = await sceneDirectory(ctx,{...exec,signal},args.directory)
      return initScene(io,args.mode,args.sceneType)
    }
  }))

  const provider = polyHaven()
  const assetSignal = exec => AbortSignal.any([exec.signal,lifetime.signal,AbortSignal.timeout(90000)])
  ctx.tools.register(defineTool({
    name:'scene_asset_search', description:'Search Poly Haven for CC0 PBR materials or furniture models. Use concise English terms and choose a result with a listed variant.',
    parameters:{query:{...str,required:true},kind:{type:'string',enum:['material','model']},limit:{type:'integer',description:'1 to 8 candidates, default 4'},includeImages:{type:'boolean',description:'Return candidate thumbnails as image attachments.'}},
    output:{schema:shape({provider:str,results:array(object)}),render(args,value) {
      const blocks = text(args,value)
      for (const item of value.results) if (item.image) blocks.push({type:'image',attachment:item.image})
      return blocks
    }},
    async execute(args,exec) {
      const signal = assetSignal(exec)
      const results = await provider.search(args,signal)
      if (args.includeImages) for (const item of results) {
        try {
          const data = await provider.thumbnail(item,signal)
          const mediaType = data.toString('ascii',8,12)==='WEBP' ? 'image/webp' : data[0]===0xff ? 'image/jpeg' : 'image/png'
          item.image = await ctx.attachments.saveImage({data,mediaType,name:item.id+'.'+mediaType.split('/')[1]})
        } catch (error) {
          signal.throwIfAborted()
          item.thumbnailError = error.message
        }
      }
      return {provider:'Powered by Poly Haven',results}
    }
  }))
  ctx.tools.register(defineTool({
    name:'scene_asset_import', description:'Import a Poly Haven candidate into an initialized assets project. Returns a project-local path for loadMaterial/loadModel, source, license, dimensions and checksums. Reuses saved assets offline.',
    parameters:{directory:{...str,required:true},id:{...str,required:true},resolution:{type:'string',enum:['1k','2k']}},
    output:{schema:shape({path:str,asset:object,reused:{type:'boolean'}}),render:text},
    async execute(args,exec) {
      const signal = assetSignal(exec)
      const io = await sceneDirectory(ctx,{...exec,signal},args.directory)
      const result = await provider.importAsset(io,args,signal)
      await io.create('external-assets.js',await local('../templates/shared/external-assets.js'))
      return result
    }
  }))

  for (const preview of [true,false]) {
    ctx.tools.register(defineTool({
      name: preview ? 'scene_preview' : 'scene_check',
      description: preview
        ? 'Open the project index.html, render fixed-camera PNGs and return its directory, runtime errors and a content hash. Older two-file scenes return standalone HTML. Paths are on the DSH host.'
        : 'Inspect support, route obstructions, ground hits and slopes, declared ground contacts and sky clipping. Fix issues by object, location or camera.',
      parameters:{
        directory:{...str,required:true,description:'Scene folder relative to session cwd, e.g. my-room'},
        ...(preview ? {previewPass:{type:'string',enum:previewPasses,description:'beauty (default), neutral clay, or both at identical viewpoints.'},includeImages:{type:'boolean',description:'Attach image blocks for a vision-capable model. Default returns text and saved references.'}} : {})
      },
      output:{
        schema:shape({ok:{type:'boolean'},mode,revision:str,errors:array(str),
          ...(preview ? {views:array(object),html:object,projectDirectory:str} : {status:str,issues:array(object),checked:object})}),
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
          const io = await sceneDirectory(ctx,{...exec,signal},args.directory)
          const {plan,html,files,revision} = await readScene(io)
          const {shots,...result} = await inspect({plan,html,files,preview,previewPass:args.previewPass,config,signal})
          const base = {mode:plan.mode,revision,...result}
          if (!preview) return base
          const views = []
          for (const {data,...view} of shots) {
            signal.throwIfAborted()
            const image = await ctx.attachments.saveImage({data,mediaType:'image/png',name:shotFilename(view)})
            views.push({...view,image,path:ctx.attachments.imageHostPath(image) ?? null})
          }
          signal.throwIfAborted()
          if (files) return {...base,views,projectDirectory:io.path}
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
