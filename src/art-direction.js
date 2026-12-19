import { z } from 'zod'

// Design references only. Never add example props to the independent brief.
const references = [
  {
    id:'M1', style:'miniature', title:'Tiny Isometric Room', author:'3DECraft',
    url:'https://sketchfab.com/3d-models/tiny-isometric-room-6db0b351424141099e30834c6115f40a',
    principle:'Read a small world at a glance: frame a coherent silhouette and connect adjacent areas with a shared pool of light.',
    build:'Test the cutaway or elevated view in clay when appropriate. Give visible edges thickness and keep a clear sightline into each area. The example uses baked light. Check live shadows and retain highlight detail.',
    review:'Can you read both the outer shape and the focal activity at thumbnail size? Check contact shadows, edge highlights and separation between adjacent forms.'
  },
  {
    id:'R1', style:'stylized-realism', title:'Autumn Nest', author:'kennethtzh',
    url:'https://sketchfab.com/3d-models/autumn-nest-9ff48b4830e2418f92e1b75afb160a52',
    principle:'Lead the eye from a quieter foreground toward a grounded subject. Repeat a restrained accent near the focus.',
    build:'Shape the approach with existing edges or terrain. Frame the subject asymmetrically without cutting through its silhouette. Give materials a consistent real-world scale and vary wear at contact points.',
    review:'Does the eye reach the subject before the surroundings? Check silhouette tangencies, texture scale and repetition. Preserve separation when viewed small.'
  },
  {
    id:'L5', style:'low-poly', title:'Autumn House', author:'Zhenya',
    url:'https://sketchfab.com/3d-models/autumn-house-52772448c62348e0a4951b51758d5587',
    principle:'Keep the main silhouette simple and invest detail where parts meet. Let a smaller, quieter form balance the focal mass.',
    build:'Use real depth at key openings and overhangs. For a building, recess windows and give eaves thickness. Elsewhere use the same idea at seams, rims or joints. Group colors and reserve fine variation for focal surfaces.',
    review:'At thumbnail size check the silhouette and visual balance. At full size look for unfinished primitives, paper-thin edges and flat painted seams. Check contact shadows at the actual camera distance.'
  }
]

export const visualStyles = [...references.map(r=>r.style),'custom']
export const directionSources = ['request','answer','assumption']

// Presentation (e.g. a miniature cutaway) and rendering treatment vary independently.
const treatments = {
  realistic: {
    build:'Use believable proportions, material-specific roughness, real edge thickness and plausible light sources. Preserve the selected layout. Prefer suitable real-world assets if permitted.',
    review:'Inspect scale, contact shadow, grain direction, repeated textures, flat highlights and plastic-looking surfaces in the main and detail views.'
  },
  stylized: {
    build:'Choose a consistent degree of shape simplification and a deliberate palette. Preserve the selected layout.',
    review:'Check that simplified shapes remain legible and the color and edge treatment are consistent.'
  }
}
export const renderings=Object.keys(treatments)

function realisticRoom(sceneType,rendering) {
  return rendering==='realistic' && (sceneType==='interior' || sceneType==='bedroom')
}

const finishReview='Compare the actual shot to the finish reference. At thumbnail size check that light leads to the focal silhouette. At full size check one important joint, one contact shadow and whether adjacent surfaces respond differently to light. Use crops of the same frame for locked views. Check window scenery at full size. Trace direct sun patches back through the actual opening and look for leaks behind curtains or below the sill. Identify and repair the most visible mismatch first.'

export function styleGuide(style,rendering,sceneType) {
  const guide=referenceGuide(style)
  if (renderings.includes(rendering)) guide.treatment={rendering,...treatments[rendering]}
  if (realisticRoom(sceneType,rendering)) guide.finish={
    scope:'Match the level of finish only. Follow the brief for subject, palette, time of day, camera and room layout.',
    wide:'A broad cool window reflection and warm directional shadows separate the focal forms from quiet walls. Ground the furniture without crushing the shadows.',
    detail:'Recesses and narrow bevels catch light at joins. Grain follows each board. Soft upholstery, brushed metal and wood have distinct highlights. Adapt to the materials actually requested.',
    tools:[
      'From ./details.js in new projects: finishMaterial("ceramic"|"brass"|"leather"|"linen",{color,repeat:[u,v]}), stonewareCup(name,{material,drink}), tailoredCushion(name,{width,depth,height,material}), roundTop(name,{radius,thickness,material}). Dimensions in metres. Place by bottom centre. For angled legs use taperedLeg(name,{foot:[x,z],top:[x,y,z],material}) with distinct names on a common base. Set contact:false for cups or pads inside another mounted assembly. Cup drink is a colour or null. Top uses metre UVs with grain along V. Use only relevant parts and register separate props in the plan.',
      'For soft furnishings look for a soft crown and a seam turning the corner. For cabinetry align grain and leave a recessed reveal. For vessels show wall thickness and a foot. For curtains vary fold depth and show the hem. Choose details visible in the actual shot.',
      'For sun through a real window, replace the starter windowLight and composer return with return daylitInterior(scene,{center,width,height,inward,focus}) from ./window-light.js. Use world-space Vector3s, opening dimensions in metres and a floor focus inside. Adjust reach to cover the room. Skip this preset for other lighting. Keep castShadow on opaque wall sections, frames and opaque curtains. Keep clear glass non-casting. If too dark, use bounce or adjust sun direction through the opening. Leave the built-in sky visible unless you have an appropriate panorama. Avoid painted scenery cards and oversized bokeh.',
      'For individual wooden panels with repeating grain, use boardGrain(mesh.geometry,{along:"v",offset:[u,v]}) from ./materials.js on unique geometry in metres. Set along to the texture grain axis, u for oakFinish(1,1,{planks:false}). Use surfaceMeters:[1,1] with imported materials. Vary offsets deterministically.'
    ],
    review:finishReview
  }
  guide.staging={
    palette:{
      guidance:'Establish a 60/30/10 dominant, secondary and accent value/hue hierarchy with explicit wood and metal finishes and local luminance contrast around focal subjects.',
      fields:['dominant','secondary','accent','wood','metal','luminanceContrast','temperature']
    },
    zones:{
      guidance:'Cluster functional assemblies into named zones (e.g. sleep, study, lounge, dining) with clear circulation paths between zones.',
      fields:['id','purpose','focal','objects']
    },
    hierarchy:{
      tier1:'Architectural shell, openings, and primary hero focal assembly',
      tier2:'Major functional furniture anchors (bed, sofa, desk, dining table, wardrobe)',
      tier3:'Supporting furniture and soft furnishings (chairs, rug, curtains, lamps, pillows, bedding)',
      tier4:'Micro-decor and surface accents (books, vinyl, framed art, plants, tableware)'
    }
  }
  return guide
}

function referenceGuide(style) {
  if (!style) return {options:references.map(({style,title,url,id,author})=>({style,title,url,id,author}))}
  const reference=references.find(r=>r.style===style)
  if (reference) return {reference}
  return {build:'Describe the requested look in the project concept and choose subject-specific visual cues.'}
}

const phrase=z.string().trim().min(1).max(600)
const label=z.string().trim().min(1).max(64)
const zoneDirection=z.strictObject({
  id:label,
  purpose:phrase.optional(),
  focal:label.optional(),
  objects:z.array(label).max(32).optional()
})
const hierarchyDirection=z.strictObject({
  tier1:z.array(phrase).max(16).optional(),
  tier2:z.array(phrase).max(32).optional(),
  tier3:z.array(phrase).max(32).optional(),
  tier4:z.array(phrase).max(64).optional()
})
const paletteDirection=z.strictObject({
  dominant:label,
  secondary:label,
  accent:label,
  wood:label.optional(),
  metal:label.optional(),
  luminanceContrast:z.enum(['low','medium','high']).optional(),
  temperature:z.enum(['warm','neutral','cool','mixed']).optional()
})
const schema=z.strictObject({
  style:z.enum(visualStyles), rendering:z.enum(renderings).optional(), source:z.enum(directionSources),
  concept:phrase, focalPoint:phrase, composition:phrase, lighting:phrase,
  preserve:z.array(phrase).max(12).optional(),
  zones:z.array(zoneDirection).max(16).optional(),
  hierarchy:hierarchyDirection.optional(),
  palette:paletteDirection.optional()
})

export function validateDirection(value) {
  const result=schema.safeParse(value)
  if (!result.success) throw Error('art-direction.json: '+z.prettifyError(result.error).slice(0,1500))
  return result.data
}

export function reviewDirection(files,sceneType) {
  const data=files?.get('art-direction.json')
  if (!data) return
  let direction
  try {
    direction=validateDirection(JSON.parse(data.toString('utf8')))
  } catch {
    // A broken optional design note must not hide valid geometry diagnostics.
    return {warning:'Cannot read art-direction.json. Check the JSON and fields before assessing the design.'}
  }
  const guide=styleGuide(direction.style,direction.rendering,sceneType)
  const cues={
    palette:direction.palette ?? guide.staging.palette,
    zones:direction.zones ?? guide.staging.zones,
    hierarchy:direction.hierarchy ?? guide.staging.hierarchy
  }
  const stagingNotes=[]
  const parts=[guide.reference?.review,guide.treatment?.review,guide.finish?.review]
  if (direction.palette) {
    const p=direction.palette
    parts.push(`Palette: dominant ${p.dominant}, secondary ${p.secondary}, accent ${p.accent}${p.wood?`, wood ${p.wood}`:''}${p.metal?`, metal ${p.metal}`:''}. Check ${p.luminanceContrast ?? 'medium'} luminance contrast${p.temperature?` and ${p.temperature} color temperature`:''}.`)
    if (p.dominant.toLowerCase()===p.accent.toLowerCase()) {
      stagingNotes.push({
        kind:'palette_accent_matches_dominant',
        severity:'suggestion',
        category:'palette',
        message:'Palette accent matches dominant tone; distinguish the accent color or value for focal contrast.'
      })
    }
  }
  if (direction.zones?.length) {
    parts.push(`Zones (${direction.zones.map(z=>z.id).join(', ')}): verify spatial clustering and unobstructed circulation between zones.`)
  }
  if (direction.hierarchy) {
    const tiers=['tier1','tier2','tier3','tier4'].filter(t=>direction.hierarchy[t]?.length)
    if (tiers.length) parts.push(`Hierarchy (${tiers.join(', ')}): check visual weight progression from shell and anchors to accents.`)
  }
  const review=parts.filter(Boolean).join(' ')
  return {direction,cues,...(review && {review}),...(stagingNotes.length && {stagingReview:stagingNotes})}
}
