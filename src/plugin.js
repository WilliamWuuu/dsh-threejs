import { visualStyles, renderings, directionSources, styleGuide, reviewDirection } from './art-direction.js'
import { briefChanges, validateBrief } from './brief.js'
import { analyzeRequest } from './knowledge.js'
import { readFile } from 'node:fs/promises'
import Schema from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { sceneDirectory, initScene, readScene } from './workspace.js'
import { inspect } from './browser.js'
import { modes, sceneTypes, validatePlan } from './plan.js'
import { starterPlan, starterBrief, readStarter } from './project.js'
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
const visualStyle = {...str,enum:visualStyles,description:'Selected art direction. Omit to list references. Use custom for other styles. Pass any requested rendering treatment separately in scene_catalog and artDirection. For a finish-only edit, keep the layout and cameras and change rendering without discarding the reference style.'}
const rendering = {...str,enum:renderings,description:'Optional surface and lighting treatment, independent of the reference style. Preserve a requested realistic finish even in a miniature.'}
const directionParameter = {
  ...shape({
    style:{...visualStyle,required:true},rendering,source:{...str,enum:directionSources,required:true},
    concept:{...str,required:true},focalPoint:{...str,required:true},
    composition:{...str,required:true},lighting:{...str,required:true},preserve:array(str),
    zones:array(shape({id:{...str,required:true},purpose:str,focal:str,objects:array(str)})),
    hierarchy:shape({tier1:array(str),tier2:array(str),tier3:array(str),tier4:array(str)}),
    palette:shape({
      dominant:{...str,required:true},secondary:{...str,required:true},accent:{...str,required:true},
      wood:str,metal:str,
      luminanceContrast:{...str,enum:['low','medium','high']},
      temperature:{...str,enum:['warm','neutral','cool','mixed']}
    })
  }),
  description:'Project-specific visual decisions for art-direction.json. Mark the source of the style as request, answer or assumption.'
}
const briefParameter = {
  ...shape({
    request:str, intent:{...str,required:true}, assumptions:array(str), unverifiedFacts:array(str),
    objects:{description:'Only required scene subjects. Start with {id}. Add on, solid, contacts, height or access only for known constraints. Put all construction and attachment details in the plan later.',...array(shape({id:{...str,required:true},on:str,access:shape({side:{...str,enum:['+x','-x','+z','-z'],required:true},depth:{type:'number',required:true},width:{type:'number',required:true}}),solid:{type:'boolean'},contacts:{type:'integer'},height:array({type:'number'})})),required:true},
    routeTo:shape({object:{...str,required:true},maxDistance:{type:'number',required:true}}),
    viewCount:{type:'integer'},
    views:{description:'Each shot needs {id,subjects}. Optional leftOf, locked, exposure. Save display names and camera coordinates later.',...array(shape({id:{...str,required:true},subjects:{...array(str),required:true},leftOf:{...array(str),description:'Optional single pair [leftId,rightId]. Both distinct IDs must be in subjects. Omit unless the order is required.'},locked:{type:'boolean'},exposure:{type:'string',enum:['normal','low-key','high-key']}})),required:true}
  }),
  description:'Use exampleBrief for acceptance criteria. Record only explicit constraints here. Put implementation choices in scene-plan.json after initialization. Preserve existing briefs.'
}
const local = file => readFile(new URL(file,import.meta.url),'utf8')
const catalog = JSON.parse(await local('../assets/catalog.json'))
const curatedAssets = JSON.parse(await local('../assets/finishes/index.json'))
const firstDraft = 'Write the first runnable scene now. Use the file tools to save scene.js and a matching scene-plan.json for the requested subject, main forms, lighting and first camera. Start with a compact layout, one motivated light and the essential objects. Save and call scene_check before optional imports, texture work or decoration. For a custom shape, save a simple version before expanding its geometry. A plan alone leaves the example geometry in place.'
const sceneWorkflow = [
  'When the user asks for a 3D scene or describes what to build in a 3D scene conversation, build an editable Three.js project in the workspace from their natural-language brief. Choose reasonable defaults for omitted details and follow their requested composition and deliverables.',
  'Choose bedroom for bedrooms, interior for other rooms, landscape for terrain, or general for other scenes. Choose assets when suitable external materials or models would help and the brief allows them, or procedural for a self-contained scene. Call scene_catalog with request set to the original scene description for requirements, guidance and the editable example and scene_init to scaffold a new project, then use the workspace editing tools to author scene-plan.json and scene.js for the actual brief.',
  'For a new scene only, if a major visual choice is genuinely open, use scene_catalog options to ask one short question in chat before scene_init. Describe relevant looks in plain language, allow a custom answer or delegation, then wait. Skip this if the user provided a direction, delegated design, wants immediate generation, already answered, or cannot interact. Never ask during an ordinary edit.',
  'Call scene_catalog with visualStyle for the selected look and the original request. Use custom for other styles. Pass any requested rendering treatment separately in scene_catalog and artDirection. For delegated furnished interiors with no contrary cues, assume realistic and record that choice. With vision, request includeImages=true for realistic rooms and compare the finish examples to the actual scene_preview images. For a finish-only edit, keep the layout and cameras and change rendering without discarding the reference style. Adapt the principle, never copy example props or override a fixed camera. Pass artDirection to scene_init. Keep explicit preferences in brief.intent and design guesses in brief.assumptions. On review compare the first impression with the artDirection and preserve user choices. On edits read the saved direction first and update it only as needed.',
  'Before modeling, pass a brief to scene_init. Keep only the original scene description in brief.request (omit unrelated private context), separate from your interpretation. Check catalog analysis against the user, overriding inferred defaults as appropriate. Capture explicit quantities, exclusions, units, directions and framing in intent. Assign stable IDs to required objects and shot subjects. Put inferred design choices in assumptions. For real reconstructions use supplied references, request essential missing measurements or mark estimates in unverifiedFacts. Never present guesses as measured facts.',
  'Even for one sentence infer a use, scale, focal subject, light direction and coherent palette. Compare two rough layouts mentally for access, sightlines, scale and negative space. Build the stronger layout first. Then refine silhouettes, small bevels, joints, fabric weight, grain direction and material roughness at the actual camera distance. Only add details that support the requested activity. Respect minimalism and intentional fantasy.',
  'Keep scene-brief.json independent of implementation edits. Update it only for a changed requirement or corrected interpretation. On follow-ups preserve untouched objects, camera, style and constraints. Never delete checks to get a pass.',
  'For a new scene, initialize promptly after the brief. '+firstDraft+' Work in small saved edits. Keep a renderable version if time runs short. Respect any user-provided assets or mandatory references from the start.',
  'After the first check, reserve one finish pass for a realistic room. Keep the framing. Choose the largest flat-looking surface and one focal object. Tune grain scale and reflected light, shape an edge or joint and verify contact. Use scene_catalog art.finish.tools where applicable. Review the same view before adding decor.',
  'In an assets project, build fitted parts in code. Prefer a suitable model for complex upholstery, food or foliage. Check art.finish.curated and art.finish.styleKits first and import matching IDs with scene_asset_import (supporting polyhaven, ambientcg, and cc0-local providers). Use scene_asset_search for other needs (supports styleHint, softMatch fallback, and collage thumbnails). Apply each import before expanding the search. For a prominent daylight window with a natural outlook, prefer a suitable hdri view over a painted plane. After importing an hdri use await loadWindowView(scene,path,{rotation:0,intensity:1}) from ./window-view.js. Rotation is in radians. Keep opaque walls casting shadows. Check checked.assets for unused files. Stop when the focal subject reads well. Request thumbnails if your model supports image input. If the source is unavailable or has no suitable match, build the missing geometry or material directly and disclose any substitution that affects the brief.',
  'Give independently movable functional props unique plan IDs and their own support even inside furniture groups. For fixed parts such as a drawer front, use joinedTo for a real touching part, and attach the drawer box to its frame. Mark lightweight decorative or soft-furnishing props with userData.role = "decor" (or plan role: "decor") so open decorative geometry does not cause unverified placement penalties. Leave out optional details you cannot build plausibly. Read checked.physical for interpenetration, detached islands, ambiguous internal overlaps and coverage, and inspect physicalStatus separately from aestheticScore and stagingReview. Use kit.writtenNote(lines) for legible notes with a purpose, or omit them. Set castShadow/receiveShadow explicitly and tag lights via userData.lightRole (daylight, fixture, fill). For interiors compare beauty against fixtures-off at the same exposure in the review.',
  'For an interior, plan spatial zones, a 4-tier hierarchy (hero shell, furniture anchors, supporting soft furnishings, micro-decor accents), a focal subject, a motivated light source and a structured 60/30/10 palette before decorating. Add 3°–15° micro-angles on movable chairs and props and vary vertical heights. Use scene-appropriate FOV defaults (45° indoor/general, 40° detail/cutaway, 50° landscape; override via view.fov), native 2-wall cutaway when appropriate, and scaffold helpers (buildRoomShell, soft furnishings, landscape primitives, material presets, applyLightingPreset, loadModel, applyWorldUV). Check a wide view for hierarchy and a close view for scale, edge highlights and contact. Use the requested camera framing, including exactly one planned view when the user requests one fixed camera. Use scene_check for early layout checks. For final review call scene_preview with previewPass=review once per revision to check and capture matched passes together. Inspect physicalStatus, aestheticScore, stagingReview, checked.quality, issues and coverage. Compare intent with the result yourself, including counts, exclusions and facts beyond the local vocabulary. With image input, inspect the renders for composition, scale and material issues. Otherwise use the check report and render diagnostics and say which visual checks remain unverified. Fix the specific causes, starting with missing requirements and function, then camera and lighting. Recheck after each repair. Limit automatic review retries to two. If only unverified coverage or optional refinements remain, deliver the best usable version with those limitations. Do not repeat previews of unchanged files.',
  'Deliver the requested final beauty views and the editable project location. Summarize the actual check status and credit any imported assets used. Keep review images out of the final reply unless requested.'
].join('\n\n')
const contract = [
  'For bedrooms, start from the bedroom plan. Build a real doorway and hall floor, parent the handle to the door and give the ceiling an attached visible main fixture. Include a route from outside through the doorway. Name sleep pillows and their supporting surface, blanket panels and underlying layers, and trailing plants and their shelf in the bedroom plan. Keep sleep pillows level unless requested otherwise. Shape blankets on the actual fabric beneath and turn vines over the edge before they descend. Preserve the reported unverified status whenever any coverage remains unresolved.',
  'For bedroom details see the scaffolded bedroom plan. entrance.wall is +x/-x/+z/-z, center is the horizontal offset along that wall, width and outsideDepth are in meters. ceiling and ceilingLight name the actual ceiling mesh and lamp assembly. pillows, drapes and foliage list {object,on}; drapes also specify outward normal (+y, +/-x, +/-z). References may be named parts inside groups. Declare each sleeping pillow, supported throw panel and foliage next to solid boards.',
  'After scene_init, save a working scene.js and matching plan before searching for optional assets. Each refinement should leave a runnable main view.',
  'Keep exampleBrief and examplePlan separate. For scene_init.brief use objects like {"id":"desk","on":"floor"} and views like {"id":"hero","subjects":["desk"]}. Put placementRole, mount, supportedBy, ground, label, eye, target and fov in scene-plan.json only. Only use leftOf for an explicit ordering of two listed subjects.',
  'In scene-plan.json use joinedTo:"part_id" for a fixed mechanical joint. Only that pair permits intentional penetration. Declare separate props even when parented together. Internal overlaps of unnamed pieces require review. userData.rigidPart marks the internal geometry of a single manufactured part, never a shelf with its contents. Give each mesh a meaningful name and inspect reported world coordinates.',
  'In scene-plan.json declare mount:{on:"surface_id",at:[u,v],turn:0} for installed objects. New viewers compute their poses from the actual target mesh; default top/bottom, meters and degrees. For wall mounts use face:"front",from:"back"; ceiling mounts use face:"bottom",from:"top". Mark each physical foot/base mesh once per component via kit.contact(mesh,"local_label"). Keep the support mesh named in plan.objects. Use placementRole:"foundation" for a fixed world reference or "free" for intentionally unattached objects, or role:"decor" (and userData.role="decor") on lightweight decorative/soft-furnishing props. Optional plan fields: zones ([{id,role?,bounds?,center?,radius?,objects?}]), objects[].tier (1..4 or hero|anchor|secondary|accent|decor), objects[].zone, and cutaway (true or {enabled,walls,style,curbHeight,ceiling}) for 2-wall cutaway dioramas. Check physicalStatus, status and checked.placements for missing relations or individual contact gaps.',
  'Choose a sceneType that suits the request. Call scene_init with that type and the chosen asset mode. Edit scene-plan.json and scene.js using DSH write/edit. Block out major forms and design viewpoints for the subject in meters.',
  'Follow the structure of the scaffolded scene-plan.json. room=[width,height,depth], origin=floor center, Y up. Each named object must have a unique Object3D.name; supportedBy names its support surface. solid enables walking collisions.',
  'scene.js exports buildScene({THREE,scene,kit,plan}). Add your meshes and lights to scene.',
  'Views have id, eye, target and optional label, shot ("wide"|"detail") and vertical fov in degrees (defaults: 45° indoor/general, 40° detail or cutaway, 50° landscape; override per view via fov). Match the requested framing and view count. Walking routes are [x,z] waypoints; use [] for a non-walkable composition.',
  'Use ground.surfaces for named walking meshes, ground.coverage for a required [minX,minZ,maxX,maxZ] area, and grounded:true on individual wheel/foot objects to check contact. Mark a sky dome with userData.sky=true. Set ground.maxSlopeDegrees and ground.contactTolerance (meters) to the intended use.',
  'Pass brief:{request,intent,assumptions,unverifiedFacts,objects,views,routeTo?,viewCount?} to scene_init. Each required object {id,on?,solid?,contacts?,height?} must be a named plan object. height=[min,max] is world Y extent in meters. Include expected foot counts and solid:true for walking obstacles. routeTo:{object,maxDistance} measures horizontal distance to bounds. End outside furniture on its usable side.',
  'Inspect checked.quality.semantic for missing roles, counts, relative dimensions, approach clearance, and staging metrics (floorFootprintRatio, distributionBalance, functional orientation, micro-angles, vertical elevation). Use clear names or set userData.sceneRole on each named assembly to a role in analysis.expected. Model usable fronts facing local +Z. Override via brief.objects[].access:{side:"+x"|"-x"|"+z"|"-z",width,depth} in meters. Treat bounds and inferred roles as hints. Check measured blockers before moving anything.',
  'For each view declare {id,subjects:[meshOrGroupName,...],leftOf?:[left,right],locked?,exposure?}. Use low-key or high-key only for intentional dark or bright treatments. Check subject pixel coverage, edge clipping, whitespace balance, luminance separation and nearBlack/nearWhite in review. A missed sample may mean occlusion, out-of-frame or a tiny detail. Set locked:true for user-fixed shots. Test suggestedView only for unlocked views and verify lighting after changes. Use includeImages=true with vision.',
  'In assets mode, prioritize a focal object and large surfaces. Use scene_asset_search (with optional styleHint, softMatch, collage) for one noun or a short phrase at a time. Check variants and import by ID (measuredSizeMeters returns [w,h,d] for models). Build the main scene before searching for optional decor. Model simple details directly. In async buildScene use loadMaterial(path,{surfaceMeters:[u,v],tileMeters?,roughnessRange?}), loadModel(path,{name,heightMeters?,fitMeters?,fitMode?,frontAxis?,material?,floorContacts?,baseContact?}) (supports .json bundles, .glb/.gltf with Draco/Meshopt, and /models/*.glb), or applyWorldUV(object3D,{scaleMeters,grainAxis}) from ./external-assets.js. Use floorContacts for upright rigid furniture on a floor and register its mount in plan.objects. Review after importing.',
  'Use standard three and three/addons/... imports. Load local public/models or public/textures from /models or /textures. Scaffolds include ./materials.js (oakFinish, plaster, wovenFabric, boardGrain, transmissiveGlass, brushedMetal, concrete, terrazzo, tile, applyWorldUV), ./details.js (buildRoomShell with openings/casings/baseboards/cutaway, curtains, blinds, drapedBedding, framedArt, bookStack, vinylStack, pottedPlant), ./landscape.js (createTerrain, scatterRocks, createWater, scatterFoliage, createPath, createAtmosphericSky), and ./window-light.js (windowLight, daylitInterior, lightingPresets, applyLightingPreset for morning, goldenHourInterior, cozyNightInterior, studioShowcase). kit.asset is available in assets mode.'
]
const designNotes = {
  interior:'Plan the entrance, circulation and use zones together. In a study pair the work surface with a seat, knee and pull-back clearance and reading light. In living rooms face seating toward the focal point. Keep cabinet swing and access clear. Place window lights on real openings, using inward for the world-space normal. Avoid copying sample props into unrelated rooms.',
  bedroom:'Test bedside access and clearance for doors and drawers. Use a complete bed assembly with a supported, compressed pillow underside, soft crown and fabric edges that follow the mattress. Preserve the entrance and ceiling checks.',
  landscape:'Choose a continuous terrain feature, drainage direction and walkable profile before scattering. Vary rock scale, clustering and slope by zone. Keep paths clear of instances. Compose a foreground reference, middle distance and atmospheric horizon.',
  general:'For an exhibit, model the defining silhouette, support, thickness and assembly before decoration. Frame the whole subject, check the reverse side and separate it from the background with motivated lighting. For other subjects adapt scale and physical relations to their purpose.'
}
function authoringContract(type,mode) {
  return [designNotes[type],...contract.filter(line=>(type==='bedroom' || !line.startsWith('For bedroom')) &&
    (mode==='assets' || !line.startsWith('In assets mode')))]
}

// A new author needs one copyable schema at a time. Keep the complete
// structured catalog for clients and explicit example requests.
function catalogMessage(args,value) {
  if (!args.request || args.query || args.includeExample || !value.exampleBrief) return value
  const {examplePlan,contract:instructions,...message}=value
  return {...message,contract:[
    instructions[0],
    'Next use scene_init with the original scene request, artDirection and your own brief following exampleBrief. Include only required objects and shot subjects. Keep estimated design choices in assumptions. The build contract and editable camera plan follow initialization. Use includeExample=true for the full example now.',
    'For a required table and one shot, the brief rows are objects:[{"id":"table"}], views:[{"id":"hero","subjects":["table"]}]. Use locked only for a user-fixed camera.'
  ]}
}

const studioWorkflow = [
  'In Three.js Studio use scene_publish as you build. Publish the first usable layout early. Publish meaningful stages (layout, major subjects, finishes, lighting, user edits). Group small related changes into one runnable snapshot. Supply a brief descriptive label in the user’s language each time, e.g. 搭好房间, 加入木桌, 添加台灯, 把台灯移到窗边. Keep hashes, version numbers and internal identifiers out of labels and replies. Never publish an unedited starter as progress. Once building, continue without waiting unless asked to pause.',
  'Use one short action per publication (up to 5 words or 10 Chinese characters). Split independent edits into separate runnable snapshots. Give selectable objects and views short labelEn and labelZh display names in the plan. Before building a new Studio scene, read scene_state. When it includes initialCamera, use that viewpoint as a composition reference, adapting the distance and target to fit the subject and respecting explicit user framing. For Studio feedback marked Scene V or 场景 V read scene_state before editing. Its reference describes the last submitted view and camera. Numbered selections #1, #2, ... correspond to reference.selection in order. Use it only for matching feedback. Follow the user’s description first. Resolve stale references against the latest files, respect user adjustments, and update mount coordinates for mounted objects. Publish the change before resuming the remaining brief. Publishing does not replace scene_check or scene_preview.'
].join('\n')

export function apply(ctx, config) {
  const lifetime = new AbortController()
  ctx.effect(()=>()=>lifetime.abort())
  const studio = createStudio()
  // Keep only explicitly supplied briefs until the agent finishes this activity.
  const briefs=new WeakMap()
  function rememberBrief(agent,path,brief) {
    if (!agent?.whenIdle) return
    if (!briefs.has(agent)) {
      briefs.set(agent,new Map())
      const clear=()=>briefs.delete(agent)
      agent.whenIdle().then(clear,clear)
    }
    briefs.get(agent).set(path,validateBrief(brief))
  }
  ctx.inject?.(['webServer','connection','sessions','sessionProjections'],async web=>{
    const projects = await web.sessionProjections.register(studioProjects)
    studio.mount(web,id=>{
      const session = web.sessions.get(id)
      const directory = session && projects.stateOf(session).current
      if (!directory) return
      const signal = lifetime.signal
      const open = () => sceneDirectory(ctx,{session,signal},directory)
      return {
        directory,
        signal,
        read:async()=>readScene(await open()),
        async writeMount(objectId, {at, turn}) {
          const io = await open()
          const plan = JSON.parse((await io.read('scene-plan.json', 65536)).toString('utf8'))
          const obj = plan.objects?.find(o => o.id === objectId)
          if (!obj?.mount) throw new Error('Object is not mounted: ' + objectId)
          const clean = (val, decimals) => {
            const n = Number(val.toFixed(decimals))
            return Object.is(n, -0) ? 0 : n
          }
          const roundedAt = [clean(at[0], 4), clean(at[1], 4)]
          const roundedTurn = turn !== undefined ? clean(turn, 2) : (obj.mount.turn ?? 0)
          if (!roundedAt.every(Number.isFinite) || !Number.isFinite(roundedTurn)) {
            throw new Error('Invalid mount coordinates')
          }
          obj.mount = { ...obj.mount, at: roundedAt, turn: roundedTurn }
          validatePlan(plan)
          await io.write('scene-plan.json', JSON.stringify(plan, null, 2) + '\n')
          const scene = await readScene(io)
          return { scene, mount: obj.mount }
        }
      }
    })
  })
  ctx.tools.register(defineTool({
    name:'scene_publish', description:'Publish a runnable Studio milestone or user edit. Group related details.',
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
    parameters:{mode:{...mode,required:true},sceneType,visualStyle,rendering,request:{...str,description:'Original scene description for independent local requirement and room checks'},query:{...str,description:'Optional keyword such as terrain, 岩石 or cup'},includeExample:{type:'boolean',description:'Show the full plan and editable code now. By default, room requests receive the brief first and building guidance at initialization.'},includeImages:{type:'boolean',description:'Attach wide and detail finish references for realistic interior or bedroom scenes.'}},
    output:{schema:shape({mode,analysis:object,art:object,entries:array(object),contract:array(str),examplePlan:object,exampleBrief:object,exampleSource:str}),render(args,value) {
      const blocks=text(args,catalogMessage(args,value))
      for (const item of value.art.finish?.views ?? []) if (item.image) blocks.push({type:'image',attachment:item.image})
      return blocks
    }},
    async execute(args) {
      const term = args.query?.trim().toLowerCase() || ''
      const type = args.sceneType ?? 'general'
      const entries = catalog.filter(e => (args.mode==='assets' || e.kind==='procedural') &&
        (term ? (e.id+' '+e.label).toLowerCase().includes(term) : !e.sceneTypes || e.sceneTypes.includes(type==='bedroom' ? 'interior' : type)))
      const exampleBrief=await starterBrief(type)
      const art=styleGuide(args.visualStyle,args.rendering,type)
      if (art.finish && args.mode==='assets') {
        art.finish.curated = curatedAssets.defaultAssets
        art.finish.styleKits = curatedAssets.styleKits
      }
      if (args.includeImages && art.finish) {
        art.finish.views=[]
        for (const view of ['wide','detail']) {
          const name='interior-'+view+'.png'
          try {
            const data=await readFile(new URL('../assets/references/'+name,import.meta.url))
            const image=await ctx.attachments.saveImage({data,mediaType:'image/png',name})
            art.finish.views.push({view,image})
          } catch {
            art.finish.views.push({view,warning:'Image unavailable. Use the written finish cues.'})
          }
        }
      }
      return {mode:args.mode,entries,art,...(args.request && {analysis:analyzeRequest(args.request)}),contract:authoringContract(type,args.mode),examplePlan:await starterPlan(args.mode,type),
        ...(exampleBrief && {exampleBrief}),
        ...(args.includeExample ? {exampleSource:await readStarter(type,'scene.js')} : {})}
    }
  }))

  ctx.tools.register(defineTool({
    name:'scene_init', description:'Create an editable Three.js + Vite scene. Choose general, interior, bedroom or landscape. Reruns add missing files and preserve existing edits.',
    parameters:{directory:{...str,required:true,description:'Scene folder relative to session cwd'},mode:{...mode,required:true},sceneType,brief:briefParameter,artDirection:directionParameter},
    output:{schema:shape({directory:str,created:array(str),kept:array(str),nextStep:str,buildContract:array(str)}),render:text},
    async execute(args,exec) {
      const signal = AbortSignal.any([exec.signal,lifetime.signal])
      const io = await sceneDirectory(ctx,{...exec,signal},args.directory)
      const result=await initScene(io,args.mode,args.sceneType,args.brief,args.artDirection)
      if (args.brief && result.created.includes('scene-brief.json')) rememberBrief(exec.agent,io.path,args.brief)
      if (!result.created.includes('scene.js')) return result
      const room=args.sceneType==='interior' || args.sceneType==='bedroom'
      return {...result,...(room && {buildContract:authoringContract(args.sceneType,args.mode)}),nextStep:firstDraft}
    }
  }))

  const provider = polyHaven()
  const assetSignal = exec => AbortSignal.any([exec.signal,lifetime.signal,AbortSignal.timeout(90000)])
  ctx.tools.register(defineTool({
    name:'scene_asset_search', description:'Search Poly Haven (or cc0-local style kits) for CC0 PBR materials, furniture models or HDR panoramas. Supports stemming, synonyms, styleHint, softMatch fallback and collage thumbnails.',
    parameters:{
      query:{...str,required:true},
      kind:{type:'string',enum:['material','model','hdri']},
      limit:{type:'integer',description:'1 to 8 candidates, default 4'},
      styleHint:{...str,description:'Optional style hint (e.g. mid-century, nordic, japandi, minimalist, rustic, industrial) to boost matching assets.'},
      softMatch:{type:'boolean',description:'Allow partial matches when strict matching finds none (defaults to true fallback; pass false for strict-only).'},
      provider:{type:'string',enum:['polyhaven','ambientcg','cc0-local'],description:'Optional provider filter (e.g. cc0-local for built-in style-kit materials).'},
      includeImages:{type:'boolean',description:'Return candidate thumbnails as image attachments.'},
      collage:{type:'boolean',description:'When true with includeImages, attach a single labeled 2-column PNG collage image.'}
    },
    output:{schema:shape({provider:str,results:array(object),softMatched:{type:'boolean'},collageImage:object,suggestedQueries:array(str),hint:str}),render(args,value) {
      const blocks = text(args,value)
      if (value.collageImage) blocks.push({type:'image',attachment:value.collageImage})
      else for (const item of value.results) if (item.image) blocks.push({type:'image',attachment:item.image})
      return blocks
    }},
    async execute(args,exec) {
      const signal = assetSignal(exec)
      let results = await provider.search({...args, softMatch: args.softMatch === true}, signal)
      if (!results.length && args.softMatch !== false) {
        results = await provider.search({...args, softMatch: true}, signal)
      }
      const softMatched = results.some(item => item.matchType === 'soft')
      let collageImage
      if (args.includeImages && results.length) {
        if (args.collage) {
          try {
            const data = await provider.collage(results, signal, config)
            collageImage = await ctx.attachments.saveImage({data,mediaType:'image/png',name:'asset-search-collage.png'})
          } catch (error) {
            signal.throwIfAborted()
          }
        }
        if (!collageImage) {
          for (const item of results) {
            try {
              const data = await provider.thumbnail(item,signal)
              const mediaType = data.toString('ascii',8,12)==='WEBP' ? 'image/webp' : data[0]===0xff ? 'image/jpeg' : 'image/png'
              item.image = await ctx.attachments.saveImage({data,mediaType,name:item.id+'.'+mediaType.split('/')[1]})
            } catch (error) {
              signal.throwIfAborted()
              item.thumbnailError = error.message
            }
          }
        }
      }
      return {
        provider:'Powered by Poly Haven',
        results,
        softMatched,
        ...(collageImage && {collageImage}),
        ...(!results.length && {
          suggestedQueries:provider.suggestQueries(args),
          hint:'No asset matched all words. Try one relevant shorter query for a focal asset or model it directly. Suggestions are separate searches, not import IDs.'
        })
      }
    }
  }))
  ctx.tools.register(defineTool({
    name:'scene_asset_import', description:'Import an art.finish.curated / styleKit ID or a search result into an initialized assets project. Returns a project-local path for loadMaterial/loadModel/loadWindowView, source, license, measuredSizeMeters, dimensions and checksums.',
    parameters:{
      directory:{...str,required:true},
      id:{...str,required:true},
      resolution:{type:'string',enum:['1k','2k']},
      provider:{type:'string',enum:['polyhaven','ambientcg','cc0-local'],description:'Optional asset provider (defaults to curated style-kit provider or polyhaven).'}
    },
    output:{schema:shape({path:str,asset:object,measuredSizeMeters:{oneOf:[array({type:'number'}),{type:'null'}]},usage:str,reused:{type:'boolean'}}),render:text},
    async execute(args,exec) {
      const signal = assetSignal(exec)
      const io = await sceneDirectory(ctx,{...exec,signal},args.directory)
      const result = await provider.importAsset(io,args,signal)
      // Older projects keep their own external-assets.js. The standalone
      // window helper can be added without replacing their existing loader.
      if (result.asset.kind==='hdri' || !await io.exists('external-assets.js'))
        await io.create('window-view.js',await local('../templates/shared/window-view.js'))
      await io.create('external-assets.js',await local('../templates/shared/external-assets.js'))
      if (result.asset.kind==='hdri')
        return {...result,usage:"Import {loadWindowView} from './window-view.js'. In async buildScene, after lighting, await loadWindowView(scene,path,{rotation:0,intensity:1}). Remove scenery cards hiding the sky. This changes only the background."}
      return result
    }
  }))

  for (const preview of [true,false]) {
    ctx.tools.register(defineTool({
      name: preview ? 'scene_preview' : 'scene_check',
      description: preview
        ? 'Open the project index.html, render fixed-camera PNGs and return its directory, runtime errors and a content hash. Older two-file scenes return standalone HTML. Paths are on the DSH host.'
        : 'Inspect missing roles, access, occlusion, framing, interpenetration, detached parts, joints, support, routes, lighting and sky clipping. Fix issues by object, location or camera.',
      parameters:{
        directory:{...str,required:true,description:'Scene folder relative to session cwd, e.g. my-room'},
        ...(preview ? {quality:{type:'string',enum:['standard','final'],description:'Standard 960x640, or final 1920x1280 at identical framing for high-resolution delivery.'},previewPass:{type:'string',enum:previewPasses,description:'review (checks + beauty, clay and indoor fixtures-off in one run), beauty (default), neutral clay, both, fixtures-off, or lighting (beauty plus fixtures-off at identical viewpoints).'},includeImages:{type:'boolean',description:'Attach image blocks for a vision-capable model. Default returns text and saved references.'}} : {})
      },
      output:{
        schema:shape({ok:{type:'boolean'},mode,revision:str,environment:object,errors:array(str),
          status:str,physicalStatus:str,aestheticScore:{type:'number'},stagingReview:array(object),
          summary:array(str),issues:array(object),checked:object,artDirection:object,authoringNote:str,
          ...(preview && {views:array(object),html:object,projectDirectory:str})}),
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
          const {shots,...result} = await inspect({plan,html,files,preview,previewPass:args.previewPass,quality:args.quality,config,signal})
          const initial=briefs.get(exec.agent)?.get(io.path)
          if (initial && result.checked) {
            const body=files?.get('scene-brief.json')
            const changes=briefChanges(initial,body && validateBrief(JSON.parse(body.toString())))
            if (changes) {
              result.checked.briefChanges=changes
              result.summary.splice(1,0,'Requirements changed since scene_init. This check covers only the current files. Inspect checked.briefChanges, restore omitted user requirements and explain any revised estimates.')
            }
          }
          const artDirection = reviewDirection(files,plan.sceneType)
          const starter=files && plan.sceneType && files.get('scene.js')?.toString('utf8')===await readStarter(plan.sceneType,'scene.js')
          const base = {mode:plan.mode,revision,
            ...(starter && {authoringNote:'scene.js still matches the starter. If a custom scene was requested, implement its geometry before delivery. A changed plan or imported files alone do not create it.'}),
            ...result,...(artDirection && {artDirection})}
          if (!preview) return base
          if (!result.checked && !result.errors.length && (plan.sceneType==='interior' || plan.sceneType==='bedroom'))
            base.summary=['Image only. For final checks use previewPass=review once. Reuse its beauty images for delivery. Avoid repeating unchanged previews.']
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
    text:({scope,toolSet,toolStep}) => {
      const has = tool => {
        const def = ctx.tools.get(tool,scope,toolSet)
        return !!(def && (!toolStep || toolStep.declares(def)))
      }
      return ['scene_catalog','scene_init','scene_check','scene_preview'].every(has)
        ? [sceneWorkflow,ctx.get?.('webServer') && has('scene_publish') ? studioWorkflow : ''].join('\n')
        : ''
    }
  })
}
