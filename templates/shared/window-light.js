import * as T from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

function skyTexture(stops, drawExtras) {
  if (typeof document === 'undefined') return new T.Color(stops[1]?.[1] ?? '#d7e4e9')
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 1024
  const g = canvas.getContext('2d')
  const sky = g.createLinearGradient(0, 0, 0, canvas.height)
  for (const [stop, color] of stops) sky.addColorStop(stop, color)
  g.fillStyle = sky
  g.fillRect(0, 0, canvas.width, canvas.height)
  drawExtras?.(g, canvas)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.mapping = T.EquirectangularReflectionMapping
  return texture
}

// A distant treeline in an equirectangular sky. Seeded clusters repeat across the seam.
function morningSky() {
  return skyTexture([[0,'#94adc2'],[0.40,'#d7e4e9'],[0.54,'#f1e7d5'],[1,'#666f58']], (g, canvas) => {
    let seed = 9241
    function random() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return seed / 4294967296
    }
    for (let layer = 0; layer < 3; layer++) {
      const palette = [['#b0bdb2','#bac5bb'], ['#91a493','#a3b19e'], ['#687f70','#839583']][layer]
      for (let x = 0; x < canvas.width; x += 7) {
        const angle = x / canvas.width * 2 * Math.PI
        const y = 511 + layer * 12 + 17*Math.sin(angle*4+layer) + 10*Math.cos(angle*9) + 5*random()
        for (const offset of [-canvas.width,0,canvas.width]) {
          g.fillStyle = palette[0]
          g.fillRect(x+offset,y+9,8,canvas.height-y)
        }
        for (let leaf = 0; leaf < 40; leaf++) {
          const dx = x+(random()-0.5)*22, dy = y+random()*16, size = 0.4+random()*1.3
          g.fillStyle = palette[leaf%2]
          for (const offset of [-canvas.width,0,canvas.width]) {
            g.beginPath()
            g.arc(dx+offset,dy,size,0,Math.PI*2)
            g.fill()
          }
        }
      }
    }
    // Fine branches of nearby birches frame the distant hills.
    function twig(x,y,length,angle,level) {
      const endX = x+length*Math.cos(angle), endY = y+length*Math.sin(angle)
      g.strokeStyle = level>3 ? '#72776c' : '#808a76'
      g.lineWidth = Math.max(0.45,level*level*0.14)
      g.beginPath()
      g.moveTo(x,y)
      g.quadraticCurveTo(x+length*0.54*Math.cos(angle+0.1), y+length*0.54*Math.sin(angle+0.1), endX,endY)
      g.stroke()
      if (level>0) {
        twig(endX,endY,length*(0.62+0.1*random()),angle-0.15-0.46*random(),level-1)
        twig(endX,endY,length*(0.64+0.12*random()),angle+0.13+0.41*random(),level-1)
      } else {
        g.fillStyle = random()>0.45 ? '#89947b' : '#a0aa8d'
        g.beginPath()
        g.ellipse(endX,endY,1.6,0.78,angle,0,Math.PI*2)
        g.fill()
      }
    }
    for (let x=27;x<canvas.width;x+=72+random()*103) {
      twig(x,540+random()*28,23+random()*23,-1.45-random()*0.3,7)
    }
  })
}

function resolveBoundsBox(boundsOrRoom) {
  if (!boundsOrRoom) return null
  if (boundsOrRoom.isBox3) return boundsOrRoom.clone()
  if (Array.isArray(boundsOrRoom) && boundsOrRoom.length === 3 && boundsOrRoom.every(Number.isFinite)) {
    const [w, h, d] = boundsOrRoom
    return new T.Box3(new T.Vector3(-w / 2, 0, -d / 2), new T.Vector3(w / 2, h, d / 2))
  }
  if (Array.isArray(boundsOrRoom.room)) return resolveBoundsBox(boundsOrRoom.room)
  if (boundsOrRoom.isObject3D) return new T.Box3().setFromObject(boundsOrRoom)
  if (boundsOrRoom.min && boundsOrRoom.max) {
    const min = Array.isArray(boundsOrRoom.min) ? new T.Vector3(...boundsOrRoom.min) : new T.Vector3().copy(boundsOrRoom.min)
    const max = Array.isArray(boundsOrRoom.max) ? new T.Vector3(...boundsOrRoom.max) : new T.Vector3().copy(boundsOrRoom.max)
    return new T.Box3(min, max)
  }
  if (Number.isFinite(boundsOrRoom.reach)) {
    const r = Math.max(0.5, boundsOrRoom.reach)
    const c = boundsOrRoom.center ? new T.Vector3().copy(boundsOrRoom.center) : new T.Vector3(0, r * 0.5, 0)
    return new T.Box3(
      new T.Vector3(c.x - r, Math.min(0, c.y - r), c.z - r),
      new T.Vector3(c.x + r, c.y + r, c.z + r)
    )
  }
  return null
}

// Fit a DirectionalLight's orthographic shadow frustum tightly around a room or bounding box.
export function fitDirectionalShadow(light, boundsOrRoom, { padding = 0.25, minNear = 0.2, minFar = 18 } = {}) {
  const box = resolveBoundsBox(boundsOrRoom)
  const cam = light?.shadow?.camera
  if (!box || box.isEmpty() || !cam) return cam
  light.updateMatrixWorld(true)
  light.target?.updateMatrixWorld(true)
  light.shadow.updateMatrices(light)
  const inv = cam.matrixWorldInverse
  const corner = new T.Vector3()
  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  let minDepth = Infinity, maxDepth = -Infinity
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        corner.set(x, y, z).applyMatrix4(inv)
        if (corner.x < minX) minX = corner.x
        if (corner.x > maxX) maxX = corner.x
        if (corner.y < minY) minY = corner.y
        if (corner.y > maxY) maxY = corner.y
        const depth = -corner.z
        if (depth < minDepth) minDepth = depth
        if (depth > maxDepth) maxDepth = depth
      }
    }
  }
  cam.left = minX - padding
  cam.right = maxX + padding
  cam.bottom = minY - padding
  cam.top = maxY + padding
  cam.near = Math.max(minNear, minDepth - padding)
  cam.far = Math.max(minFar, maxDepth + padding)
  cam.updateProjectionMatrix()
  light.shadow.updateMatrices(light)
  return cam
}

function addFloorBounce(scene, { bounce, defaultPosition, defaultTarget, defaultSize, defaultColor = '#ffe3be', defaultIntensity = 0.7 }) {
  if (bounce === false) return null
  const cfg = (bounce && typeof bounce === 'object') ? bounce : {}
  const w = cfg.width ?? defaultSize
  const h = cfg.height ?? defaultSize
  const fill = new T.RectAreaLight(cfg.color ?? defaultColor, cfg.intensity ?? defaultIntensity, w, h)
  fill.position.copy(cfg.position ?? defaultPosition)
  fill.lookAt(cfg.target ?? defaultTarget)
  fill.userData.lightRole = 'fill'
  scene.add(fill)
  return fill
}

function pushSunOutsideRoom(position, target, normal, room) {
  const box = resolveBoundsBox(room)
  if (!box) return position
  const inside =
    position.x > box.min.x - 0.5 && position.x < box.max.x + 0.5 &&
    position.y > box.min.y && position.y < box.max.y + 0.5 &&
    position.z > box.min.z - 0.5 && position.z < box.max.z + 0.5
  if (!inside) return position
  const dir = position.clone().sub(target)
  if (dir.lengthSq() < 1e-6) dir.copy(normal).negate()
  else dir.normalize()
  if (dir.dot(normal) > 0) dir.copy(normal).negate().setY(Math.max(0.35, Math.abs(dir.y))).normalize()
  const roomSpan = box.getSize(new T.Vector3()).length()
  const step = Math.max(3, roomSpan * 0.65)
  position.copy(target).addScaledVector(dir, step)
  if (position.y < box.max.y + 0.6) position.y = box.max.y + 0.8
  return position
}

export function windowLight(scene, { center, width, height, inward = new T.Vector3(0, 0, 1), room, reach, bounce } = {}) {
  RectAreaLightUniformsLib.init()
  const sky = morningSky()
  scene.background = sky
  scene.environment = sky
  scene.environmentIntensity = 0.26
  const daylight = new T.RectAreaLight('#dee9ff', 4.2, width, height)
  daylight.position.copy(center)
  const normal = inward.clone().normalize()
  const across = new T.Vector3().crossVectors(daylight.up, normal)
  if (across.lengthSq() < 1e-6) across.set(1, 0, 0)
  else across.normalize()
  daylight.lookAt(center.clone().add(normal))
  daylight.userData.lightRole = 'daylight'
  const fill = new T.HemisphereLight('#d9e4ef', '#c4a590', 0.38)
  fill.userData.lightRole = 'fill'
  const sun = new T.DirectionalLight('#fff0d6', 1.08)
  sun.userData.lightRole = 'daylight'
  sun.position.copy(center).addScaledVector(across, -1.4).addScaledVector(normal, -3)
  sun.position.y += 1.6
  sun.target.position.copy(center)
  if (room) pushSunOutsideRoom(sun.position, sun.target.position, normal, room)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.003
  scene.add(daylight, fill, sun, sun.target)
  const bouncePos = center.clone().addScaledVector(normal, 1.8).setY(0.08)
  const bounceTarget = bouncePos.clone().addScaledVector(normal, 1.0).add(new T.Vector3(0, 2.2, 0))
  addFloorBounce(scene, {
    bounce,
    defaultPosition: bouncePos,
    defaultTarget: bounceTarget,
    defaultSize: Math.max(1.2, width * 0.95),
    defaultColor: '#ffe3be',
    defaultIntensity: 0.65
  })
  if (room) {
    fitDirectionalShadow(sun, room)
  } else {
    const r = reach ?? Math.max(width, height, 4.8)
    const dist = sun.position.distanceTo(sun.target.position)
    const far = Math.max(18, dist + 2 * r)
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.2, far })
    sun.shadow.camera.updateProjectionMatrix()
    sun.updateMatrixWorld(true)
    sun.target.updateMatrixWorld(true)
    sun.shadow.updateMatrices(sun)
  }
}

// Keep the contact radius in world metres so a close-up and a wide shot agree.
export function contactShadows(renderer, scene, camera, { radius = 0.14, samples = 8, intensity = 0.58 } = {}) {
  const composer = new EffectComposer(renderer)
  // MSAA on the canvas alone does not cover the off-screen beauty pass.
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
    rt.samples = Math.min(2, renderer.capabilities.maxSamples)
  }
  composer.addPass(new RenderPass(scene, camera))
  const ao = new GTAOPass(scene, camera, 1, 1, undefined, { radius, samples }, { samples: 8 })
  ao.blendIntensity = intensity
  composer.addPass(ao)
  composer.addPass(new OutputPass())
  return composer
}

// A sunlit room in metres. Use instead of windowLight. Keep a supplied HDR
// environment or studio background. Aim the sun through the actual opening.
export function daylitInterior(scene, {
  center, width, height, inward = new T.Vector3(0, 0, 1),
  focus, sunPosition, room, reach = 5.2, bounce
}) {
  RectAreaLightUniformsLib.init()
  const normal = inward.clone().normalize()
  const target = focus ? new T.Vector3().copy(focus) : center.clone().addScaledVector(normal, 2).setY(0)
  if (!scene.environment) {
    scene.environment = morningSky()
    scene.environmentIntensity = 0.22
    scene.background ??= scene.environment
  }
  const area = new T.RectAreaLight('#edf5ff', 4.5, width, height)
  area.position.copy(center)
  area.lookAt(center.clone().add(normal))
  area.userData.lightRole = 'daylight'
  scene.add(area)
  const bouncePos = target.clone().setY(Math.max(0.08, target.y + 0.08))
  const bounceTarget = bouncePos.clone().addScaledVector(normal, 1.2).add(new T.Vector3(0, 2.2, 0))
  addFloorBounce(scene, {
    bounce,
    defaultPosition: bouncePos,
    defaultTarget: bounceTarget,
    defaultSize: Math.max(1.4, width * 1.1),
    defaultColor: '#ffdeb6',
    defaultIntensity: (bounce && typeof bounce === 'object') ? 1.28 : 0.95
  })
  const sky = new T.HemisphereLight('#f4f5ff', '#f9c995', 0.29)
  sky.userData.lightRole = 'fill'
  const sun = new T.DirectionalLight('#ffe1b9', 4.25)
  if (sunPosition) {
    sun.position.copy(sunPosition)
  } else {
    sun.position.copy(center).lerp(target, -1.5)
    if (sun.position.clone().sub(center).dot(normal) > -2.0) {
      sun.position.copy(center).addScaledVector(normal, -3.0)
      sun.position.y = Math.max(sun.position.y, center.y + 1.6)
    }
    if (room) pushSunOutsideRoom(sun.position, target, normal, room)
  }
  sun.target.position.copy(target)
  sun.userData.lightRole = 'daylight'
  sun.castShadow = true
  sun.shadow.radius = 6
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.0025
  scene.add(sky, sun, sun.target)
  if (room) {
    fitDirectionalShadow(sun, room, { minFar: Math.max(18, sun.position.distanceTo(target) + 2 * reach) })
  } else {
    const far = Math.max(18, sun.position.distanceTo(target) + 2 * reach)
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach + 0.4, bottom: -reach + 0.4, near: 0.2, far })
    sun.shadow.camera.updateProjectionMatrix()
    sun.updateMatrixWorld(true)
    sun.target.updateMatrixWorld(true)
    sun.shadow.updateMatrices(sun)
  }
  return {
    createComposer: (renderer, world, camera) =>
      contactShadows(renderer, world, camera, { radius: 0.32, samples: 16, intensity: 0.9 })
  }
}

export const lightingPresets = {
  morning: {
    label: 'Morning Daylight',
    sunColor: '#fff1d8',
    sunIntensity: 1.35,
    sunElevation: 2.0,
    sunOffsetX: -1.4,
    sunDistance: 3.4,
    portalColor: '#e6f0ff',
    portalIntensity: 4.0,
    hemiSky: '#d9e8f5',
    hemiGround: '#c8b099',
    hemiIntensity: 0.42,
    bounceColor: '#ffe8ca',
    bounceIntensity: 0.68,
    environmentIntensity: 0.28,
    backgroundIntensity: 1.0,
    skyStops: [[0, '#94adc2'], [0.40, '#d7e4e9'], [0.54, '#f1e7d5'], [1, '#666f58']]
  },
  goldenHourInterior: {
    label: 'Golden Hour Interior',
    sunColor: '#ffc27a',
    sunIntensity: 2.65,
    sunElevation: 0.95,
    sunOffsetX: -1.8,
    sunDistance: 4.2,
    portalColor: '#ffd9ad',
    portalIntensity: 3.4,
    hemiSky: '#ffdfb8',
    hemiGround: '#82583d',
    hemiIntensity: 0.36,
    bounceColor: '#ffc788',
    bounceIntensity: 1.15,
    environmentIntensity: 0.24,
    backgroundIntensity: 0.9,
    skyStops: [[0, '#5a6f92'], [0.38, '#d99e7e'], [0.53, '#ffcf87'], [1, '#4c3e32']]
  },
  cozyNightInterior: {
    label: 'Cozy Night Interior',
    sunColor: '#5672a8',
    sunIntensity: 0.24,
    sunElevation: 2.2,
    sunOffsetX: 1.1,
    sunDistance: 3.8,
    portalColor: '#4e689c',
    portalIntensity: 0.65,
    hemiSky: '#283654',
    hemiGround: '#4a3726',
    hemiIntensity: 0.24,
    bounceColor: '#ffb56b',
    bounceIntensity: 0.55,
    interiorWarmColor: '#ffba73',
    interiorWarmIntensity: 2.4,
    environmentIntensity: 0.14,
    backgroundIntensity: 0.45,
    skyStops: [[0, '#0a1120'], [0.42, '#17243d'], [0.55, '#25324c'], [1, '#0e131b']]
  },
  studioShowcase: {
    label: 'Studio Showcase',
    sunColor: '#ffffff',
    sunIntensity: 1.85,
    portalColor: '#ffffff',
    portalIntensity: 3.0,
    rimColor: '#dce9ff',
    rimIntensity: 0.85,
    hemiSky: '#f4f7fb',
    hemiGround: '#cfc7bc',
    hemiIntensity: 0.62,
    bounceColor: '#fff8ef',
    bounceIntensity: 0.75,
    environmentIntensity: 0.35,
    backgroundIntensity: 1.0,
    skyStops: [[0, '#dfe4ea'], [0.5, '#eceff3'], [1, '#cfd4dc']]
  }
}

export function applyLightingPreset(scene, presetName, options = {}) {
  const config = lightingPresets[presetName]
  if (!config) {
    throw new Error(`Unknown lighting preset "${presetName}". Choose from: ${Object.keys(lightingPresets).join(', ')}`)
  }
  RectAreaLightUniformsLib.init()
  const room = Array.isArray(options.room) ? options.room : [5.6, 3.0, 5.6]
  const [w, h, d] = room
  const scale = Number.isFinite(options.intensityScale) ? options.intensityScale : 1
  const inward = (options.inward ? new T.Vector3().copy(options.inward) : new T.Vector3(0, 0, 1)).normalize()
  const across = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), inward)
  if (across.lengthSq() < 1e-6) across.set(1, 0, 0)
  else across.normalize()

  const center = options.center
    ? new T.Vector3().copy(options.center)
    : new T.Vector3(0, h * 0.55, -d / 2)
  const width = options.width ?? Math.min(2.4, w * 0.55)
  const height = options.height ?? Math.min(1.6, h * 0.52)
  const focus = options.focus
    ? new T.Vector3().copy(options.focus)
    : (presetName === 'studioShowcase' ? new T.Vector3(0, h * 0.25, 0) : center.clone().addScaledVector(inward, 2.0).setY(0))

  if (options.replaceExisting !== false) {
    const toRemove = []
    scene.traverse(obj => {
      if (obj.isLight && (obj.userData?.lightingPresetManaged || obj.userData?.lightRole === 'daylight' || obj.userData?.lightRole === 'fill')) {
        toRemove.push(obj)
        if (obj.target && obj.target.parent) toRemove.push(obj.target)
      }
    })
    for (const obj of new Set(toRemove)) obj.removeFromParent()
  }

  const created = []
  const manage = obj => {
    obj.userData.lightingPresetManaged = true
    created.push(obj)
    return obj
  }

  if (!options.preserveBackground) {
    const bg = presetName === 'morning' ? morningSky() : skyTexture(config.skyStops)
    scene.background = bg
    scene.backgroundIntensity = config.backgroundIntensity
    if (!scene.environment || options.replaceEnvironment !== false) {
      scene.environment = bg
      scene.environmentIntensity = config.environmentIntensity
    }
  } else if (options.environmentIntensity !== undefined || !scene.environment) {
    scene.environmentIntensity = options.environmentIntensity ?? config.environmentIntensity
  }

  const hemi = manage(new T.HemisphereLight(config.hemiSky, config.hemiGround, config.hemiIntensity * scale))
  hemi.userData.lightRole = 'fill'
  scene.add(hemi)

  const sun = manage(new T.DirectionalLight(config.sunColor, config.sunIntensity * scale))
  sun.userData.lightRole = 'daylight'
  sun.castShadow = options.castShadow !== false
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.0025
  sun.shadow.radius = presetName === 'goldenHourInterior' ? 5 : 4

  if (presetName === 'studioShowcase') {
    const keyPos = options.sunPosition
      ? new T.Vector3().copy(options.sunPosition)
      : new T.Vector3(w * 0.75 + 1.2, h * 1.35 + 1.0, d * 0.75 + 1.2)
    sun.position.copy(keyPos)
    sun.target.position.copy(focus)

    const rim = manage(new T.DirectionalLight(config.rimColor, config.rimIntensity * scale))
    rim.position.set(-w * 0.8 - 1.0, h * 1.1, -d * 0.8 - 1.0)
    rim.target.position.copy(focus)
    rim.userData.lightRole = 'fill'
    scene.add(rim, rim.target)

    const keySoftbox = manage(new T.RectAreaLight(config.portalColor, config.portalIntensity * scale, Math.max(2.0, width), Math.max(1.6, height)))
    keySoftbox.position.set(w * 0.42, h * 0.72, d * 0.42)
    keySoftbox.lookAt(focus)
    keySoftbox.userData.lightRole = 'fill'
    scene.add(keySoftbox)
  } else {
    if (options.sunPosition) {
      sun.position.copy(options.sunPosition)
    } else {
      sun.position.copy(center)
        .addScaledVector(across, config.sunOffsetX)
        .addScaledVector(inward, -config.sunDistance)
      sun.position.y = Math.max(center.y + config.sunElevation, h + 0.35)
      pushSunOutsideRoom(sun.position, focus, inward, room)
    }
    sun.target.position.copy(focus)

    const portal = manage(new T.RectAreaLight(config.portalColor, config.portalIntensity * scale, width, height))
    portal.position.copy(center)
    portal.lookAt(center.clone().add(inward))
    portal.userData.lightRole = 'daylight'
    scene.add(portal)

    if (presetName === 'cozyNightInterior' && options.practical !== false) {
      const warmFill = manage(new T.PointLight(config.interiorWarmColor, config.interiorWarmIntensity * scale, Math.max(w, d) * 1.6, 1.5))
      warmFill.position.set(focus.x * 0.4, Math.min(h - 0.35, 1.85), focus.z * 0.4)
      warmFill.userData.lightRole = 'fill'
      scene.add(warmFill)
    }
  }

  scene.add(sun, sun.target)
  fitDirectionalShadow(sun, room)

  const bouncePos = focus.clone().setY(0.08)
  const bounceTarget = bouncePos.clone().addScaledVector(inward, 1.1).add(new T.Vector3(0, 2.2, 0))
  const bounceLight = addFloorBounce(scene, {
    bounce: options.bounce,
    defaultPosition: bouncePos,
    defaultTarget: bounceTarget,
    defaultSize: Math.max(1.4, width),
    defaultColor: config.bounceColor,
    defaultIntensity: config.bounceIntensity * scale
  })
  if (bounceLight) manage(bounceLight)

  scene.userData.lightingPreset = presetName
  return { preset: presetName, config, lights: created }
}
