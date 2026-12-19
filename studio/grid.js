import {PerspectiveCamera, Vector3} from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {defaultFov} from '../shared/studio.js'

// The framing grid also works when WebGL is unavailable.
export function createGrid(canvas,onPose) {
  const ctx = canvas.getContext('2d')
  const camera = new PerspectiveCamera(defaultFov,1,0.05,200)
  camera.position.set(5,4.2,7)
  const controls = new OrbitControls(camera,canvas)
  controls.screenSpacePanning = false
  controls.minDistance = 2
  controls.maxDistance = 28
  controls.maxPolarAngle = Math.PI/2 - 0.06
  controls.minPolarAngle = 0.03
  controls.update()

  let width, height, frame
  const project = p=>{
    p.applyMatrix4(camera.projectionMatrix)
    return [(1+p.x)*width/2,(1-p.y)*height/2]
  }
  const local = (x,z)=>new Vector3(x,0,z).applyMatrix4(camera.matrixWorldInverse)
  function line(a,b) {
    // Clip in camera space before the perspective divide at the horizon.
    const near = -camera.near
    if (a.z>=near && b.z>=near) return
    if (a.z>near) a.lerp(b,(near-a.z)/(b.z-a.z))
    if (b.z>near) b.lerp(a,(near-b.z)/(a.z-b.z))
    ctx.moveTo(...project(a))
    ctx.lineTo(...project(b))
  }

  function drawGrid(ink) {
    const {x,z} = controls.target
    const distance = controls.getDistance()
    const scale = 2**Math.floor(Math.log2(distance/6))
    const step = scale/2
    const extent = distance*(3+camera.aspect)
    const size = Math.ceil(extent/step)
    const column = Math.round(x/step)
    const row = Math.round(z/step)
    ctx.strokeStyle = ink
    for (const major of [false,true]) {
      ctx.globalAlpha = major ? 0.16 : 0.078
      ctx.lineWidth = major ? 1.1 : 0.85
      ctx.beginPath()
      for (let i=-size;i<=size;i++) {
        const u = (column+i)*step
        const v = (row+i)*step
        if (((column+i)%5===0)===major) line(local(u,z-extent),local(u,z+extent))
        if (((row+i)%5===0)===major) line(local(x-extent,v),local(x+extent,v))
      }
      ctx.stroke()
    }

    // The fade tracks the pitch so distant lines disappear before they alias.
    const angle = controls.getPolarAngle()
    const horizon = height/2 - height*camera.projectionMatrix.elements[5]/(2*Math.tan(angle))
    const fade = ctx.createLinearGradient(0,Math.max(-height*0.55,horizon),0,height*0.68)
    fade.addColorStop(0,'transparent')
    fade.addColorStop(0.2,'transparent')
    fade.addColorStop(0.8,'black')
    fade.addColorStop(1,'black')
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = fade
    ctx.fillRect(0,0,width,height)
    ctx.globalCompositeOperation = 'source-over'

    const origin = local(0,0)
    if (origin.z>=-camera.near) return
    ctx.save()
    ctx.translate(...project(origin))
    ctx.globalAlpha = 0.68
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(-8,0)
    ctx.lineTo(8,0)
    ctx.moveTo(0,-8)
    ctx.lineTo(0,8)
    ctx.stroke()
    ctx.restore()
  }

  const worldPoint = (x,y,z)=>new Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse)
  function projectWorld(x,y,z) {
    const p = worldPoint(x,y,z)
    if (p.z >= -camera.near) return null
    return project(p)
  }

  function drawHumanScale(ink) {
    const cx = 0.55, cz = 0
    const camDir = new Vector3(camera.position.x - cx, 0, camera.position.z - cz)
    if (camDir.lengthSq() < 1e-6) camDir.set(0, 0, 1)
    camDir.normalize()
    const right = new Vector3(camDir.z, 0, -camDir.x)
    const pt = (lateral, y) => projectWorld(cx + right.x * lateral, y, cz + right.z * lateral)

    const base = pt(0, 0)
    const top = pt(0, 1.70)
    const eye = pt(0, 1.58)
    if (!base || !top || !eye) return
    const pxHeight = Math.hypot(base[0] - top[0], base[1] - top[1])
    if (pxHeight < 6) return

    // Project a minimal 1.70m architectural figure silhouette in 3D space.
    const profile = [
      [-0.08, 0], [-0.09, 0.45], [-0.13, 0.88], [-0.19, 1.38],
      [-0.06, 1.46], [-0.05, 1.50],
      [-0.09, 1.55], [-0.09, 1.64], [0, 1.70],
      [0.09, 1.64], [0.09, 1.55],
      [0.05, 1.50], [0.06, 1.46],
      [0.19, 1.38], [0.13, 0.88], [0.09, 0.45], [0.08, 0],
      [0.02, 0], [0.02, 0.82], [-0.02, 0.82], [-0.02, 0]
    ]
    const pts = profile.map(([l, y]) => pt(l, y))
    if (pts.some(p => !p)) return

    ctx.save()
    ctx.strokeStyle = ink
    ctx.fillStyle = ink
    ctx.globalAlpha = 0.24
    ctx.beginPath()
    ctx.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
    ctx.closePath()
    ctx.fill()

    ctx.globalAlpha = 0.62
    ctx.lineWidth = 1.2
    ctx.stroke()

    // Height gauge (1.70m) & eye-height tick (1.58m)
    const gBase = pt(0.28, 0)
    const gTop = pt(0.28, 1.70)
    const gEye = pt(0.28, 1.58)
    if (gBase && gTop && gEye) {
      ctx.globalAlpha = 0.56
      ctx.lineWidth = 1.1
      ctx.beginPath()
      ctx.moveTo(gBase[0], gBase[1])
      ctx.lineTo(gTop[0], gTop[1])
      ctx.moveTo(gBase[0] - 4, gBase[1])
      ctx.lineTo(gBase[0] + 4, gBase[1])
      ctx.moveTo(gTop[0] - 4, gTop[1])
      ctx.lineTo(gTop[0] + 4, gTop[1])
      ctx.moveTo(gEye[0] - 5, gEye[1])
      ctx.lineTo(gEye[0] + 2, gEye[1])
      ctx.stroke()

      ctx.globalAlpha = 0.78
      ctx.font = '600 11px system-ui, sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText('1.7m', gTop[0] + 6, gTop[1])
    }
    ctx.restore()
  }

  function drawAxes() {
    const axes = []
    for (const [index,label] of ['X','Y','Z'].entries()) {
      for (const sign of [-1,1]) {
        const p = new Vector3().setComponent(index,sign).transformDirection(camera.matrixWorldInverse)
        axes.push({p,label,positive:sign>0,color:['#d95461','#289764','#417be1'][index]})
      }
    }
    ctx.save()
    ctx.translate(width-58,height-58)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 10px system-ui'
    for (const {p,label,color,positive} of axes.sort((a,b)=>a.p.z-b.p.z)) {
      const x = p.x*32, y = -p.y*32
      ctx.globalAlpha = positive ? 1 : 0.4
      ctx.lineWidth = positive ? 2 : 1
      ctx.strokeStyle = ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(0,0)
      ctx.lineTo(x,y)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x,y,positive?9:3,0,Math.PI*2)
      ctx.fill()
      if (positive) {
        ctx.fillStyle = 'white'
        ctx.fillText(label,x,y+0.5)
      }
    }
    ctx.restore()
  }

  function draw() {
    frame = undefined
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (!width || !height) return
    const ratio = Math.min(devicePixelRatio,2)
    const w = Math.round(width*ratio), h = Math.round(height*ratio)
    if (canvas.width!==w || canvas.height!==h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.clearRect(0,0,width,height)
    camera.aspect = width/height
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const ink = getComputedStyle(canvas).color
    drawGrid(ink)
    drawHumanScale(ink)
    drawAxes()
  }
  const invalidate = ()=>{ frame ??= requestAnimationFrame(draw) }
  const resize = new ResizeObserver(invalidate)
  resize.observe(canvas)
  const theme = new MutationObserver(invalidate)
  theme.observe(document.documentElement,{attributes:true,attributeFilter:['style','class']})
  theme.observe(document.body,{attributes:true,attributeFilter:['style','class','data-dark']})
  let adjusted = false
  controls.addEventListener('start',()=>{ adjusted = false })
  controls.addEventListener('change',()=>{
    adjusted = true
    invalidate()
  })
  controls.addEventListener('end',()=>{
    if (!adjusted) return
    onPose({eye:camera.position.toArray(),target:controls.target.toArray(),fov:camera.fov})
  })
  draw()
  return ()=>{
    resize.disconnect()
    theme.disconnect()
    controls.dispose()
    cancelAnimationFrame(frame)
  }
}
