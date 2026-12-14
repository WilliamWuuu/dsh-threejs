// Bundled with a project and executed only inside the opaque preview frame.
import { DefaultLoadingManager, BoxHelper, Raycaster, Vector2, Vector3 } from 'three'
import { channel, validCamera } from '../shared/studio.js'

const {assets, objects, views} = window.sceneInput
const send = data => parent.postMessage({channel,...data}, '*')
const resolve = url => {
  const path = new URL(url,'https://scene.invalid/')
  return path.origin === 'https://scene.invalid' ? assets[decodeURIComponent(path.pathname)] ?? url : url
}
const fetchData = window.fetch.bind(window)
window.fetch = (url, options) => fetchData(resolve(url instanceof Request ? url.url : url),options)
DefaultLoadingManager.setURLModifier(resolve)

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
  render()
  positionMarkers()
  send({type:'selection', selection, camera:cameraState()})
}

let start
canvas.addEventListener('pointerdown', e => { start = [e.clientX, e.clientY] })
canvas.addEventListener('pointerup', e => {
  if (!start || e.button !== 0 || Math.hypot(e.clientX-start[0], e.clientY-start[1]) > 5) return
  const ray = new Raycaster()
  ray.setFromCamera(new Vector2(e.clientX/innerWidth*2-1, 1-e.clientY/innerHeight*2), camera)
  let object = ray.intersectObjects(scene.children,true).find(hit=>hit.object.isMesh)?.object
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
    select(data.selection ?? [])
    send({type:'ready',camera:cameraState(),selection})
  }
  if (data.type === 'select') select(data.selection)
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
