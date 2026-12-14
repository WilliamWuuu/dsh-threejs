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
import { createStudio } from './studio.js'
import { studioProjects } from './studio-projects.js'

export const name = 'three-js-scenes'
export const inject = ['tools', 'fs', 'workingDirectory', 'attachments', 'systemPrompt']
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
const sceneType = {type:'string',enum:sceneTypes,description:'Choose the starting environment independently of assets: general (neutral, default), bedroom (walkable furnished bedroom), interior (other rooms with mounted furniture), landscape (editable terrain).'}
const local = file => readFile(new URL(file,import.meta.url),'utf8')
const catalog = JSON.parse(await local('../assets/catalog.json'))
const sceneWorkflow = [
  'When the user asks for a 3D scene or describes what to build in a 3D scene conversation, build an editable Three.js project in the workspace from their natural-language brief. Choose reasonable defaults for omitted details and follow their requested composition and deliverables.',
  'Choose bedroom for bedrooms, interior for other rooms, landscape for terrain, or general for other scenes. Choose assets when suitable external materials or models would help and the brief allows them, or procedural for a self-contained scene. Call scene_catalog for the editable example and scene_init to scaffold a new project, then use the workspace editing tools to author scene-plan.json and scene.js for the actual brief.',
  'In an assets project, if scene_asset_search and scene_asset_import are available, search for prominent materials and models, compare suitable candidates, and import and apply the selected assets. Request thumbnails if your model supports image input. If the source is unavailable or has no suitable match, build the missing geometry or material directly and disclose any substitution that affects the brief.',
  'Give independently movable props unique plan IDs and their own support even inside furniture groups. For fixed parts such as a drawer front, use joinedTo for a real touching part, and attach the drawer box to its frame. Leave out optional details you cannot build plausibly. Read checked.physical for interpenetration, detached islands, ambiguous internal overlaps and coverage. Resolve or report unverified checks. Use kit.writtenNote(lines) for legible notes with a purpose, or omit them. Set castShadow/receiveShadow explicitly and tag lights via userData.lightRole (daylight, fixture, fill). For interiors compare beauty against fixtures-off at the same exposure with previewPass=lighting.',
  'For bedrooms, start from the bedroom plan. Build a real doorway and hall floor, parent the handle to the door and give the ceiling an attached visible main fixture. Include a route from outside through the doorway. Name sleep pillows and their supporting surface, blanket panels and underlying layers, and trailing plants and their shelf in the bedroom plan. Keep sleep pillows level unless requested otherwise. Shape blankets on the actual fabric beneath and turn vines over the edge before they descend. Preserve the reported unverified status whenever any coverage remains unresolved.',
  'For an interior, choose a focal subject, a motivated light source and a palette before decorating. Check a wide view for hierarchy and a close view for scale, edge highlights and contact. Use the requested camera framing, including exactly one planned view when the user requests one fixed camera. Run scene_check and render clay and beauty with scene_preview at the same planned views. With image input, inspect the renders for composition, scale and material issues. Otherwise use the check report and render diagnostics and say which visual checks remain unverified. Fix issues and rerun the checks and previews at the requested framing.',
  'Deliver the requested final beauty views and the editable project location. Summarize the actual check status and credit any imported assets used. Keep review images out of the final reply unless requested.'
].join('\n\n')
const contract = [
  'For bedroom details see the bedroom examplePlan. entrance.wall is +x/-x/+z/-z, center is the horizontal offset along that wall, width and outsideDepth are in meters. ceiling and ceilingLight name the actual ceiling mesh and lamp assembly. pillows, drapes and foliage list {object,on}; drapes also specify outward normal (+y, +/-x, +/-z). References may be named parts inside groups. Declare each sleeping pillow, supported throw panel and foliage next to solid boards.',
  'Use joinedTo:"part_id" for a fixed mechanical joint. Only that pair permits intentional penetration. Declare separate props even when parented together. Internal overlaps of unnamed pieces require review. userData.rigidPart marks the internal geometry of a single manufactured part, never a shelf with its contents. Give each mesh a meaningful name and inspect reported world coordinates.',
  'Declare mount:{on:"surface_id",at:[u,v],turn:0} for installed objects. New viewers compute their poses from the actual target mesh; default top/bottom, meters and degrees. For wall mounts use face:"front",from:"back"; ceiling mounts use face:"bottom",from:"top". Mark each physical foot/base mesh once per component via kit.contact(mesh,"local_label"). Keep the support mesh named in plan.objects. Use placementRole:"foundation" for a fixed world reference or "free" for intentionally unattached objects. Check status and checked.placements for missing relations or individual contact gaps.',
  'Choose a sceneType that suits the request. Call scene_init with that type and the chosen asset mode. Edit scene-plan.json and scene.js using DSH write/edit. Block out major forms and design viewpoints for the subject in meters.',
  'Use the examplePlan structure. room=[width,height,depth], origin=floor center, Y up. Each named object must have a unique Object3D.name; supportedBy names its support surface. solid enables walking collisions.',
  'scene.js exports buildScene({THREE,scene,kit,plan}). Add your meshes and lights to scene.',
  'Views have id, eye, target and optional label and vertical fov in degrees (default 63). Match the requested framing and view count. Walking routes are [x,z] waypoints; use [] for a non-walkable composition.',
  'Use ground.surfaces for named walking meshes, ground.coverage for a required [minX,minZ,maxX,maxZ] area, and grounded:true on individual wheel/foot objects to check contact. Mark a sky dome with userData.sky=true. Set ground.maxSlopeDegrees and ground.contactTolerance (meters) to the intended use.',
  'For geometry review call scene_preview with previewPass=clay. Review silhouettes, scale and gaps, then use beauty for surface detail, repetition and lighting. Use includeImages=true for a vision-capable model. Run scene_check and compare the same views after editing; use its measurements for text-only feedback.',
  'In assets mode, search Poly Haven via scene_asset_search using short English terms, inspect candidates and available variants, then scene_asset_import by ID. In async buildScene use loadMaterial(path,{surfaceMeters:[u,v]}) or loadModel(path,{name,floorContacts:true}) from ./external-assets.js. Set tileMeters if the source has no physical size. Use floorContacts for upright rigid furniture on a floor and register its mount in plan.objects. Inspect beauty and run scene_check after importing.',
  'Use standard three and three/addons/... imports. Load local public/models or public/textures from /models or /textures. Each scaffold includes materials.js and landscape.js. kit.asset is available in assets mode.'
]
const studioWorkflow = [
  'In Three.js Studio use scene_publish as you build. Publish the first runnable layout early, then publish each distinct visible change before starting the next: one main object at a time, a small group of related details, a placement edit, a material pass, a lighting adjustment, and final fixes. Supply a brief descriptive label in the user’s language each time, e.g. 搭好房间, 加入木桌, 添加台灯, 把台灯移到窗边. Keep hashes, version numbers and internal identifiers out of labels and replies. Never publish an unedited starter as progress. Continue without waiting unless asked to pause.',
  'Use one short action per publication (up to 5 words or 10 Chinese characters). Split independent edits into separate runnable snapshots. Give selectable objects and views short labelEn and labelZh display names in the plan. Before building a new Studio scene, read scene_state. When it includes initialCamera, use that viewpoint as a composition reference, adapting the distance and target to fit the subject and respecting explicit user framing. For Studio feedback marked Scene V or 场景 V read scene_state before editing. Its reference describes the last submitted view and camera. Numbered selections #1, #2, ... correspond to reference.selection in order. Use it only for matching feedback. Follow the user’s description first. Resolve stale references against the latest files, respect user adjustments, and update mount coordinates for mounted objects. Publish the change before resuming the remaining brief. Publishing does not replace scene_check or scene_preview.'
].join('\n')

export function apply(ctx, config) {
  const lifetime = new AbortController()
  ctx.effect(()=>()=>lifetime.abort())
  const studio = createStudio()
  ctx.inject?.(['webServer','connection','sessions','sessionProjections'],async web=>{
    const projects = await web.sessionProjections.register(studioProjects)
    studio.mount(web,id=>{
      const session = web.sessions.get(id)
      const directory = session && projects.stateOf(session).current
      if (!directory) return
      const signal = lifetime.signal
      return {directory,signal,read:async()=>readScene(await sceneDirectory(ctx,{session,signal},directory))}
    })
  })
  ctx.tools.register(defineTool({
    name:'scene_publish', description:'Publish to Three.js Studio after each runnable visual change: each main object, related detail group, placement, material or lighting edit.',
    parameters:{directory:{...str,required:true},label:{...str,required:true,description:'One change only. Up to 5 words or 10 Chinese characters. No hashes, IDs or numbering.'}},
    output:{schema:shape({directory:str,label:str}),render:text},
    async execute(args,exec) {
      const signal = AbortSignal.any([exec.signal,lifetime.signal])
      const read = async()=>readScene(await sceneDirectory(ctx,{...exec,signal},args.directory))
      const {directory,label} = await studio.publish(exec.agent?.id,read,args.directory,args.label,signal)
      return {directory,label}
    }
  }))
  ctx.tools.register(defineTool({
    name:'scene_state', description:'Read the initial grid camera before creating a scene, or the latest Studio snapshot and feedback reference. Workspace edits may be newer.',
    parameters:{},
    output:{schema:shape({published:{type:'boolean'},initialCamera:object,snapshot:object,reference:object}),render:text},
    async execute(_args,exec) {
      const snapshot = studio.history(exec.agent?.id).at(-1)
      const reference = studio.reference(exec.agent?.id)
      if (snapshot) return {published:true,snapshot,...(reference && {reference})}
      const initialCamera = studio.initialCamera(exec.agent?.id)
      return initialCamera ? {published:false,initialCamera} : {published:false}
    }
  }))
  ctx.tools.register(defineTool({
    name:'scene_catalog', description:'Find procedural components or versioned individual assets and get the scene authoring contract before writing a Three.js world.',
    parameters:{mode:{...mode,required:true},sceneType,query:{...str,description:'Optional keyword such as terrain, 岩石 or cup'},includeExample:{type:'boolean',description:'Include editable code for the chosen starting environment.'}},
    output:{schema:shape({mode,entries:array(object),contract:array(str),examplePlan:object,exampleSource:str}),render:text},
    async execute(args) {
      const term = args.query?.trim().toLowerCase() || ''
      const type = args.sceneType ?? 'general'
      const entries = catalog.filter(e => (args.mode==='assets' || e.kind==='procedural') &&
        (term ? (e.id+' '+e.label).toLowerCase().includes(term) : !e.sceneTypes || e.sceneTypes.includes(type==='bedroom' ? 'interior' : type)))
      return {mode:args.mode,entries,contract,examplePlan:await starterPlan(args.mode,type),
        ...(args.includeExample ? {exampleSource:await readStarter(type,'scene.js')} : {})}
    }
  }))

  ctx.tools.register(defineTool({
    name:'scene_init', description:'Create an editable Three.js + Vite scene. Choose general, interior, bedroom or landscape. Reruns add missing files and preserve existing edits.',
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
        : 'Inspect interpenetration, detached parts, mechanical joints, support, physical coverage, routes, lighting inventory and sky clipping. Fix issues by object, location or camera.',
      parameters:{
        directory:{...str,required:true,description:'Scene folder relative to session cwd, e.g. my-room'},
        ...(preview ? {previewPass:{type:'string',enum:previewPasses,description:'beauty (default), neutral clay, both, fixtures-off, or lighting (beauty plus fixtures-off at identical viewpoints).'},includeImages:{type:'boolean',description:'Attach image blocks for a vision-capable model. Default returns text and saved references.'}} : {})
      },
      output:{
        schema:shape({ok:{type:'boolean'},mode,revision:str,environment:object,errors:array(str),
          ...(preview ? {views:array(object),html:object,projectDirectory:str} : {status:str,summary:array(str),issues:array(object),checked:object})}),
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
  ctx.systemPrompt.section({
    name:'three-js-scenes:authoring',
    order:8000,
    text:({scope,toolSet}) => ['scene_catalog','scene_init','scene_check','scene_preview']
      .every(tool => ctx.tools.get(tool,scope,toolSet))
        ? [sceneWorkflow,ctx.get?.('webServer') && ctx.tools.get('scene_publish',scope,toolSet) ? studioWorkflow : ''].join('\n')
        : ''
  })
}
