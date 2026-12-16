import * as T from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

// A distant treeline in an equirectangular sky. Seeded clusters repeat across the seam.
function morningSky() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 1024
  const g = canvas.getContext('2d')
  const sky = g.createLinearGradient(0, 0, 0, canvas.height)
  for (const [stop, color] of [[0,'#94adc2'],[0.40,'#d7e4e9'],[0.54,'#f1e7d5'],[1,'#666f58']]) sky.addColorStop(stop, color)
  g.fillStyle = sky
  g.fillRect(0, 0, canvas.width, canvas.height)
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
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.mapping = T.EquirectangularReflectionMapping
  return texture
}

export function windowLight(scene, {center, width, height, inward=new T.Vector3(0,0,1)}) {
  RectAreaLightUniformsLib.init()
  scene.background = morningSky()
  scene.environment = scene.background
  scene.environmentIntensity = 0.26
  const daylight = new T.RectAreaLight('#dee9ff', 4.2, width, height)
  daylight.position.copy(center)
  const normal=inward.clone().normalize()
  const across=new T.Vector3().crossVectors(daylight.up,normal).normalize()
  daylight.lookAt(center.clone().add(normal))
  daylight.userData.lightRole = 'daylight'
  const fill = new T.HemisphereLight('#d9e4ef','#c4a590',0.38)
  fill.userData.lightRole = 'fill'
  const sun = new T.DirectionalLight('#fff0d6',1.08)
  sun.userData.lightRole = 'daylight'
  sun.position.copy(center).addScaledVector(across,-1.4).addScaledVector(normal,-3)
  sun.position.y+=1.6
  sun.target.position.copy(center)
  sun.castShadow = true
  const reach = Math.max(width,height)
  Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,far:reach*5})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1024,1024)
  sun.shadow.normalBias = 0.003
  scene.add(daylight,fill,sun,sun.target)
}

// Keep the contact radius in world metres so a close-up and a wide shot agree.
export function contactShadows(renderer, scene, camera, {radius=0.14, samples=8, intensity=0.58}={}) {
  const composer = new EffectComposer(renderer)
  // MSAA on the canvas alone does not cover the off-screen beauty pass.
  for (const rt of [composer.renderTarget1,composer.renderTarget2]) {
    rt.samples=Math.min(2,renderer.capabilities.maxSamples)
  }
  composer.addPass(new RenderPass(scene, camera))
  const ao = new GTAOPass(scene,camera,1,1,undefined,{radius,samples},{samples:8})
  ao.blendIntensity = intensity
  composer.addPass(ao)
  composer.addPass(new OutputPass())
  return composer
}

// A sunlit room in metres. Use instead of windowLight. Keep a supplied HDR
// environment or studio background. Aim the sun through the actual opening.
export function daylitInterior(scene, {
  center, width, height, inward=new T.Vector3(0,0,1),
  focus, sunPosition, reach=3.5, bounce
}) {
  RectAreaLightUniformsLib.init()
  const normal = inward.clone().normalize()
  const target = focus ?? center.clone().addScaledVector(normal,2).setY(0)
  if (!scene.environment) {
    scene.environment = morningSky()
    scene.environmentIntensity = 0.22
    scene.background ??= scene.environment
  }
  const area = new T.RectAreaLight('#edf5ff',4.5,width,height)
  area.position.copy(center)
  area.lookAt(center.clone().add(normal))
  area.userData.lightRole = 'daylight'
  scene.add(area)
  if (bounce) {
    const fill = new T.RectAreaLight('#ffdeb6',1.28,bounce.width,bounce.height)
    fill.position.copy(bounce.position)
    fill.lookAt(bounce.target)
    fill.userData.lightRole = 'fill'
    scene.add(fill)
  }
  const sky = new T.HemisphereLight('#f4f5ff','#f9c995',0.29)
  sky.userData.lightRole = 'fill'
  const sun = new T.DirectionalLight('#ffe1b9',4.25)
  sun.position.copy(sunPosition ?? center.clone().lerp(target,-1.5))
  sun.target.position.copy(target)
  sun.userData.lightRole = 'daylight'
  sun.castShadow = true
  sun.shadow.radius = 6
  const far = Math.max(14,sun.position.distanceTo(target)+2*reach)
  Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach+0.4,bottom:-reach+0.4,near:0.2,far})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.normalBias = 0.0025
  scene.add(sky,sun,sun.target)
  return {createComposer:(renderer,world,camera)=>
    contactShadows(renderer,world,camera,{radius:0.32,samples:16,intensity:0.9})}
}
