// Bundled with a project and executed only inside the opaque preview frame.
import { DefaultLoadingManager, BoxHelper, Matrix3, Matrix4, Quaternion, Raycaster, Vector2, Vector3 } from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { channel, validCamera } from '../shared/studio.js'

const NativeURL = globalThis.URL
globalThis.URL = class extends NativeURL {
  constructor(url, base) {
    if (base === undefined) super(url)
    else super(url, base === 'about:srcdoc' || String(base).startsWith('blob:null/') ? 'https://scene.invalid/' : base)
  }
}

const {assets, objects, views, mounts = {}} = window.sceneInput
const currentMounts = new Map(Object.entries(mounts))
const send = data => parent.postMessage({channel,...data}, '*')
const resolve = url => {
  const path = new URL(url,'https://scene.invalid/')
  return path.origin === 'https://scene.invalid' ? assets[decodeURIComponent(path.pathname)] ?? url : url
}
const fetchData = window.fetch.bind(window)
window.fetch = (url, options) => fetchData(resolve(url instanceof Request ? url.url : url),options)
DefaultLoadingManager.setURLModifier(resolve)
globalThis.__dshDracoPath = '/__draco/'

// DSH briefly hides the embedded panel during some conversation transitions.
// Avoid resizing the project's render targets to zero, including older viewers.
const visibleSize = ()=>innerWidth>0 && innerHeight>0
window.addEventListener('resize',event=>{
  if (!visibleSize()) event.stopImmediatePropagation()
},true)
while (!visibleSize()) await new Promise(resolve=>setTimeout(resolve,50))
await import('./main.js')
const error = document.querySelector('#err')
// The next frame stays hidden while asynchronous assets load. Browsers may
// suspend animation frames there until the parent receives our ready message.
while (!window.studio && !error.textContent) await new Promise(resolve=>setTimeout(resolve,25))
if (error.textContent) throw Error(error.textContent)
const {camera, controls, renderer, scene, render} = window.studio.getRenderState()
const canvas = renderer.domElement
const ids = new Set(objects)
let selection = []
const markers = []
let view = views[0]
let transformMode = 'none'
let gizmoActive = false

const mountAxes = {top:[0,1,0], bottom:[0,-1,0], front:[0,0,1], back:[0,0,-1], right:[1,0,0], left:[-1,0,0]}
const oppositeFace = {bottom:'top', top:'bottom', back:'front', front:'back', left:'right', right:'left'}
function mountFrame(face, matrix) {
  const n = new Vector3(...(mountAxes[face] ?? mountAxes.top))
  const u = new Vector3(...(n.x ? [0,0,1] : [1,0,0]))
  if (matrix) {
    n.applyNormalMatrix(new Matrix3().getNormalMatrix(matrix))
    u.transformDirection(matrix)
  }
  const v = new Vector3().crossVectors(u, n).normalize()
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(u, n, v))
  return {n, u, v, rotation}
}
function cleanNumber(value, decimals) {
  const n = Number(value.toFixed(decimals))
  return Object.is(n, -0) ? 0 : n
}
function computeMountPose(object, mount) {
  const surface = scene.getObjectByName(mount.on)
  if (!surface?.geometry) return null
  surface.updateMatrixWorld(true)
  object.updateMatrixWorld(true)
  if (!surface.geometry.boundingBox) surface.geometry.computeBoundingBox()
  const face = mount.face ?? 'top'
  const local = mountFrame(face)
  const world = mountFrame(face, surface.matrixWorld)
  const localCenter = surface.geometry.boundingBox.getCenter(new Vector3())
  const localPos = surface.worldToLocal(object.getWorldPosition(new Vector3())).sub(localCenter)
  const at = [cleanNumber(localPos.dot(local.u), 4), cleanNumber(localPos.dot(local.v), 4)]
  const base = mountFrame(oppositeFace[mount.from ?? 'bottom'])
  const qObj = object.getWorldQuaternion(new Quaternion())
  const qRel = qObj.clone().multiply(base.rotation).multiply(world.rotation.clone().invert())
  const sinHalf = qRel.x * world.n.x + qRel.y * world.n.y + qRel.z * world.n.z
  let deg = (2 * Math.atan2(sinHalf, qRel.w)) * 180 / Math.PI
  deg = ((deg + 180) % 360 + 360) % 360 - 180
  const turn = cleanNumber(deg, 2)
  return {...mount, at, turn}
}

const transformControls = new TransformControls(camera, canvas)
const gizmoHelper = transformControls.getHelper()
gizmoHelper.visible = false
scene.add(gizmoHelper)

function syncGizmo() {
  const id = selection.length === 1 ? selection[0] : null
  const object = id && transformMode !== 'none' && currentMounts.has(id) ? scene.getObjectByName(id) : null
  if (object) {
    transformControls.setMode(transformMode)
    transformControls.attach(object)
    gizmoHelper.visible = true
  } else {
    transformControls.detach()
    gizmoHelper.visible = false
  }
}

transformControls.addEventListener('mouseDown', () => {
  gizmoActive = true
  if (controls) controls.enabled = false
  if (transformControls.object) transformControls.object.matrixAutoUpdate = true
})
transformControls.addEventListener('dragging-changed', event => {
  if (controls) controls.enabled = !event.value
  if (event.value) gizmoActive = true
})
transformControls.addEventListener('objectChange', () => {
  const object = transformControls.object
  if (!object) return
  object.updateMatrixWorld(true)
  for (const {highlight} of markers) highlight.update()
  render()
  positionMarkers()
})
transformControls.addEventListener('mouseUp', () => {
  const object = transformControls.object
  if (object) {
    object.updateMatrixWorld(true)
    const id = object.name
    const prevMount = currentMounts.get(id)
    if (prevMount) {
      const nextMount = computeMountPose(object, prevMount)
      if (nextMount) {
        currentMounts.set(id, nextMount)
        send({type:'transform', id, mount:nextMount})
      }
    }
    for (const {highlight} of markers) highlight.update()
    render()
    positionMarkers()
  }
  setTimeout(() => { gizmoActive = false }, 0)
})

function cameraState() {
  return {eye:camera.position.toArray(), target:controls?.target.toArray() ?? view.target, fov:camera.fov}
}

function positionMarkers() {
  camera.updateMatrixWorld()
  const p = new Vector3()
  for (const {highlight,badge} of markers) {
    const corners = highlight.geometry.attributes.position
    let right = -Infinity, top = -Infinity, left = Infinity, bottom = Infinity
    for (let i=0;i<corners.count;i++) {
      p.fromBufferAttribute(corners,i).project(camera)
      if (Math.abs(p.z)>1) continue
      right = Math.max(right,p.x)
      top = Math.max(top,p.y)
      left = Math.min(left,p.x)
      bottom = Math.min(bottom,p.y)
    }
    badge.hidden = right < -1 || left > 1 || top < -1 || bottom > 1
    if (!badge.hidden) {
      badge.style.left = Math.max(14,Math.min(innerWidth-14,(1+right)*innerWidth/2))+'px'
      badge.style.top = Math.max(14,Math.min(innerHeight-14,(1-top)*innerHeight/2))+'px'
    }
  }
}
function select(list) {
  for (const {highlight,badge} of markers) {
    badge.remove()
    scene.remove(highlight)
    highlight.geometry.dispose()
    highlight.material.dispose()
  }
  markers.length = 0
  selection = []
  for (const id of new Set(list)) {
    const object = ids.has(id) && scene.getObjectByName(id)
    if (!object) continue
    selection.push(id)
    const highlight = new BoxHelper(object, 0x2ed8ba)
    highlight.material.depthTest = false
    highlight.renderOrder = 1000
    scene.add(highlight)
    const badge = document.createElement('span')
    badge.className = 'studio-marker'
    badge.textContent = selection.length
    document.body.append(badge)
    markers.push({highlight,badge})
  }
  syncGizmo()
  render()
  positionMarkers()
  send({type:'selection', selection, camera:cameraState()})
}

let start
canvas.addEventListener('pointerdown', e => { start = [e.clientX, e.clientY] })
canvas.addEventListener('pointerup', e => {
  if (transformControls.dragging || gizmoActive) return
  if (!start || e.button !== 0 || Math.hypot(e.clientX-start[0], e.clientY-start[1]) > 5) return
  const ray = new Raycaster()
  ray.setFromCamera(new Vector2(e.clientX/innerWidth*2-1, 1-e.clientY/innerHeight*2), camera)
  const pickables = scene.children.filter(c => c !== gizmoHelper && !markers.some(m => m.highlight === c))
  let object = ray.intersectObjects(pickables,true).find(hit=>hit.object.isMesh)?.object
  while (object && !ids.has(object.name)) object = object.parent
  const id = object?.name
  select(!id ? [] : selection.includes(id) ? selection.filter(item=>item!==id) : [...selection,id])
})

controls?.addEventListener('change', () => {
  positionMarkers()
  send({type:'camera',camera:cameraState()})
})
window.addEventListener('resize',positionMarkers)
window.addEventListener('message', ({source,data}) => {
  if (source !== parent || data?.channel !== channel) return
  if (data.type === 'restore') {
    const pose = data.camera
    if (validCamera(pose)) {
      camera.position.fromArray(pose.eye)
      camera.fov = pose.fov
      camera.updateProjectionMatrix()
      if (controls) {
        controls.target.fromArray(pose.target)
        controls.update()
      } else camera.lookAt(...pose.target)
    }
    if (data.transformMode) {
      transformMode = data.transformMode === 'translate' || data.transformMode === 'rotate' ? data.transformMode : 'none'
    }
    select(data.selection ?? [])
    send({type:'ready',camera:cameraState(),selection})
  }
  if (data.type === 'select') select(data.selection)
  if (data.type === 'transformMode') {
    transformMode = data.mode === 'translate' || data.mode === 'rotate' ? data.mode : 'none'
    syncGizmo()
    render()
    positionMarkers()
  }
  if (data.type === 'view') {
    const next = views.find(v=>v.id === data.id)
    if (next) {
      view = next
      window.studio.view(view.id)
      positionMarkers()
      send({type:'camera',camera:cameraState()})
    }
  }
})
send({type:'loaded'})
