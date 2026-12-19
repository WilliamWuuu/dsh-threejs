import { measureView } from './visual.js'

export const previewPasses = ['review', 'beauty', 'clay', 'both', 'fixtures-off', 'lighting']

export const shotFilename = ({id, pass}) => pass === 'clay' || pass === 'fixtures-off' ? id+'.'+pass+'.png' : id+'.png'

// This function runs inside the preview browser. Its return value is kept as a
// handle so the same objects can be restored after taking the screenshot.
function applyClayPreview() {
  const state = window.__dshRenderState
  if (!state) throw new Error('Clay preview needs a Three.js scene, camera and renderer.')
  const {scene, camera, renderer, THREE: T} = state
  const saved = []
  const materials = new Map()
  const lights = []
  function set(target, key, value) {
    saved.push([target, key, target[key]])
    target[key] = value
  }
  function restore() {
    scene.remove(...lights)
    for (const [target, key, value] of saved.reverse()) target[key] = value
    for (const material of materials.values()) material.dispose()
    if (state.render) state.render()
    else renderer.render(scene, camera)
  }
  function clayMaterial(original, object) {
    const kind = object.isMesh ? 'mesh' : object.isSprite ? 'sprite' : object.isPoints ? 'points' : 'line'
    const key = original.uuid + kind
    if (materials.has(key)) return materials.get(key)
    const clay = kind === 'mesh' ? new T.MeshStandardMaterial({roughness: 1}) :
      kind === 'sprite' ? new T.SpriteMaterial() :
      kind === 'points' ? new T.PointsMaterial() : new T.LineBasicMaterial()
    clay.color.setHex(0xbcbcbc)
    for (const prop of ['side','visible','opacity','transparent','alphaTest','alphaMap','depthWrite','depthTest',
      'polygonOffset','polygonOffsetFactor','polygonOffsetUnits','flatShading','wireframe','size','sizeAttenuation',
      'rotation','displacementMap','displacementScale','displacementBias']) {
      if (prop in original && prop in clay) clay[prop] = original[prop]
    }
    // Keep cutout silhouettes (foliage, decals) without importing their color.
    if (original.map && (original.alphaTest > 0 || original.transparent) && 'map' in clay) {
      clay.map = original.map
      const chunk = kind === 'points' ? 'map_particle_fragment' : 'map_fragment'
      clay.onBeforeCompile = shader => {
        const include = '#include <' + chunk + '>'
        shader.fragmentShader = shader.fragmentShader.replace(include,
          'vec3 clayBase = diffuseColor.rgb;\n' + include + '\ndiffuseColor.rgb = clayBase;')
      }
    }
    materials.set(key, clay)
    return clay
  }
  try {
    set(scene, 'background', new T.Color(0x858585))
    set(scene, 'environment', null)
    set(scene, 'fog', null)
    set(scene, 'overrideMaterial', null)
    set(renderer, 'toneMappingExposure', 1)
    scene.traverseVisible(object => {
      if (object.isLight) set(object, 'intensity', 0)
      if (!object.material || !(object.isMesh || object.isLine || object.isPoints || object.isSprite)) return
      const original = object.material
      const white = Array.isArray(original) ? original.map(m => clayMaterial(m, object)) : clayMaterial(original, object)
      set(object, 'material', white)
      if (object.isInstancedMesh && object.instanceColor) set(object, 'instanceColor', null)
    })
    const fill = new T.HemisphereLight(0xffffff, 0x888888, 1.3)
    const key = new T.DirectionalLight(0xffffff, 2.2)
    key.position.set(-0.6, 0.85, 1).applyQuaternion(camera.getWorldQuaternion(new T.Quaternion()))
    lights.push(fill, key)
    scene.add(...lights)
    renderer.info.reset()
    renderer.render(scene, camera)
    return restore
  } catch (error) {
    restore()
    throw error
  }
}

// Prefer the author's light role. Older scenes often attach the bulb and its
// spot/point lights directly to a planned lamp or other movable fixture.
function switchOffFixtures({plan,measure}) {
  const {scene,camera,renderer, render = () => renderer.render(scene,camera)} = window.__dshRenderState
  const movable = new Set(plan.objects.filter(o=>o.mount || o.grounded || o.supportedBy).map(o=>o.id))
  const disabled = []
  const emissive = new Map()
  scene.traverseVisible(node=>{
    if (node.userData.fixtureGlow && node.material?.emissive && !emissive.has(node.material)) {
      emissive.set(node.material,node.material.emissiveIntensity)
      node.material.emissiveIntensity=0
    }
    if (!node.isLight) return
    let fixture = node.userData.lightRole === 'fixture'
    if (!node.userData.lightRole && (node.isSpotLight || node.isPointLight)) {
      for (let p=node.parent;p;p=p.parent) if (movable.has(p.name)) fixture=true
    }
    if (fixture) disabled.push(node)
  })
  for (const light of disabled) light.visible=false
  function sample() {
    const canvas=document.createElement('canvas')
    canvas.width=144
    canvas.height=96
    const ctx=canvas.getContext('2d')
    ctx.drawImage(renderer.domElement,0,0,144,96)
    return ctx.getImageData(0,0,144,96).data
  }
  let off
  const restore = ()=>{
    for (const [material,intensity] of emissive) material.emissiveIntensity=intensity
    for (const light of disabled) light.visible=true
    render()
    if (!off) return
    const on=sample()
    let gain=0, changed=0
    for (let i=0;i<on.length;i+=4) {
      const diff=.2126*(on[i]-off[i])+.7152*(on[i+1]-off[i+1])+.0722*(on[i+2]-off[i+2])
      gain+=diff
      if (diff>=5) changed++
    }
    const total=on.length/4
    return {lights:disabled.length,glowMaterials:emissive.size,
      meanLumaGain:+(gain/total/255).toFixed(5),brightenedFraction:+(changed/total).toFixed(5)}
  }
  try { render(); if (measure) off=sample() }
  catch (error) { restore(); throw error }
  return {count:disabled.length,restore}
}

function readRenderStats() {
  const info = window.__dshRenderState?.renderer?.info.render
  if (!info) return undefined
  return {draws:info.calls, triangles:info.triangles, points:info.points, lines:info.lines}
}

export async function captureViews(page, plan, previewPass = 'beauty', timeout, audit) {
  if (!previewPasses.includes(previewPass)) throw new Error('Unknown preview pass: '+previewPass)
  await page.addStyleTag({content:'header, footer {display:none!important}'})
  const passes = previewPass==='review'
    ? ['beauty','clay',...(['interior','bedroom'].includes(plan.sceneType)?['fixtures-off']:[])]
    : previewPass === 'both' ? ['beauty','clay'] : previewPass==='lighting' ? ['beauty','fixtures-off'] : [previewPass]
  const shots = []
  for (const {id,eye,target} of plan.views) {
    const result=await page.evaluate(measureView,{
      id,
      rule:audit?.rules.find(row=>row.id===id) ?? (audit ? {id,subjects:[]} : undefined),
      artDirection:audit?.artDirection
    })
    if (result) audit.views.push(result)
    for (const pass of passes) {
      const off = pass==='fixtures-off' ? await page.evaluateHandle(switchOffFixtures,{plan,measure:!!result}) : null
      const restore = pass === 'clay' ? await page.evaluateHandle(applyClayPreview) : null
      try {
        const renderStats = await page.evaluate(readRenderStats)
        const data = await page.screenshot({type:'png', timeout})
        shots.push({id, eye, target, fov:await page.evaluate(()=>window.__dshRenderState.camera.fov), pass, renderStats, data, ...(off ? {fixturesDisabled:await off.evaluate(o=>o.count)} : {})})
      } finally {
        if (off) {
          try {
            const contribution=await off.evaluate(o=>o.restore())
            if (result) result.fixtures=contribution
          } finally { await off.dispose() }
        }
        if (restore) {
          try { await restore.evaluate(fn => fn()) }
          finally { await restore.dispose() }
        }
      }
    }
  }
  return shots
}
