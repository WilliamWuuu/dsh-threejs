import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createKit } from './kit.js'

export async function startViewer({ buildScene, plan, cup }) {
  const canvas = document.querySelector('canvas')
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(63, 1, 0.025, 100)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minDistance = 0.18
  controls.maxDistance = Math.max(...plan.room) * 1.5
  controls.maxPolarAngle = Math.PI * 0.94
  const actions = new Map()
  const kit = createKit(cup)
  await buildScene({ THREE: T, scene, kit, plan, interact(id, action) {
    if (actions.has(id) || typeof action !== 'function') throw new Error('Invalid interaction: ' + id)
    actions.set(id, action)
  } })
  const named = new Map()
  scene.traverse(o => {
    if (o.name) {
      if (named.has(o.name)) throw new Error('Duplicate scene object: ' + o.name)
      named.set(o.name, o)
    }
    if (o.isMesh) {
      o.castShadow = o.userData.castShadow !== false
      o.receiveShadow = true
    }
  })
  scene.updateMatrixWorld(true)
  const bounds = obj => new T.Box3().setFromObject(obj, true)
  const point = new T.Vector3()
  function render() {
    renderer.render(scene, camera)
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    render()
  }
  function view(id) {
    const v = plan.views.find(v => v.id === id)
    camera.position.fromArray(v.eye)
    controls.target.fromArray(v.target)
    controls.update()
    render()
    for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === id))
  }
  const radius = 0.2
  function obstruction(x, z) {
    if (Math.abs(x) + radius > plan.room[0] / 2 || Math.abs(z) + radius > plan.room[2] / 2) return 'room'
    for (const {id, solid} of plan.objects) {
      if (!solid || !named.has(id)) continue
      const {min, max} = bounds(named.get(id))
      if (min.y < 1.8 && max.y > .05 && x + radius > min.x && x - radius < max.x && z + radius > min.z && z - radius < max.z) return id
    }
  }
  function move(dx, dz) {
    const blocked = obstruction(camera.position.x + dx, camera.position.z + dz)
    if (blocked) return blocked
    camera.position.x += dx
    camera.position.z += dz
    controls.target.x += dx
    controls.target.z += dz
    controls.update()
  }
  function walkRoute() {
    const issues = []
    const [startX, startZ] = plan.route[0]
    const delta = new T.Vector3(startX - camera.position.x, 1.55 - camera.position.y, startZ - camera.position.z)
    camera.position.add(delta)
    controls.target.add(delta)
    const startBlock = obstruction(startX, startZ)
    if (startBlock) return [{kind:'route', object:startBlock, at:[startX,startZ]}]
    for (const [x,z] of plan.route.slice(1)) {
      const dx = x - camera.position.x, dz = z - camera.position.z
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .08))
      for (let i = 0; i < steps; i++) {
        const blocked = move(dx / steps, dz / steps)
        if (blocked) return [{kind:'route', object:blocked, at:[camera.position.x, camera.position.z], toward:[x,z]}]
      }
    }
    return issues
  }
  const ray = new T.Raycaster()
  function targetAt(x, y) {
    ray.setFromCamera({x, y}, camera)
    const hit = ray.intersectObjects(scene.children, true).find(hit => hit.object.isMesh && hit.object.visible)
    for (let o = hit?.object; o; o = o.parent) {
      if (actions.has(o.name)) return o.name
    }
  }
  let down
  canvas.addEventListener('pointerdown', e => { down = [e.clientX,e.clientY] })
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return
    const id = targetAt(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2)
    if (id) { actions.get(id)(); render() }
  })
  window.addEventListener('keydown', e => {
    const keys = { w:[1,0], s:[-1,0], a:[0,-1], d:[0,1], ArrowUp:[1,0], ArrowDown:[-1,0], ArrowLeft:[0,-1], ArrowRight:[0,1] }
    const k = keys[e.key] ?? keys[e.key.toLowerCase()]
    if (!k || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    camera.getWorldDirection(point)
    point.y = 0
    point.normalize()
    move((point.x*k[0] - point.z*k[1]) * .12, (point.z*k[0] + point.x*k[1]) * .12)
  })
  function geometryIssues() {
    const issues = []
    for (const {id, supportedBy} of plan.objects) {
      if (!named.has(id)) { issues.push({kind:'missing_object', object:id}); continue }
      if (!supportedBy || !named.has(supportedBy)) continue
      const item = bounds(named.get(id)), support = bounds(named.get(supportedBy))
      if (item.isEmpty() || support.isEmpty()) {
        issues.push({kind:'empty_bounds',object:id,supportedBy})
        continue
      }
      const gap = item.min.y - support.max.y
      const overlaps = item.min.x < support.max.x && item.max.x > support.min.x && item.min.z < support.max.z && item.max.z > support.min.z
      if (Math.abs(gap) > .015 || !overlaps) issues.push({kind:'support',object:id,supportedBy,gapMeters:+gap.toFixed(4),overlaps})
    }
    return issues
  }
  // The inspector drives actual pointer input at this projection. A foreground
  // occluder therefore prevents the interaction just as it would for a visitor.
  function aim(id) {
    const object = named.get(id)
    if (!object || !actions.has(id)) return null
    const box = bounds(object)
    if (box.isEmpty()) return null
    box.getCenter(point).project(camera)
    if (Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z)) > 1 || targetAt(point.x, point.y) !== id) return null
    return [(point.x + 1) * innerWidth / 2, (1 - point.y) * innerHeight / 2]
  }
  // Downsample the rendered canvas at a fixed view. The probe distinguishes a
  // real change on screen from an event handler that only updates hidden state.
  const sample = document.createElement('canvas')
  sample.width = 96
  sample.height = 64
  const pixels = sample.getContext('2d', {willReadFrequently:true})
  function frameSample() {
    render()
    pixels.drawImage(canvas,0,0,sample.width,sample.height)
    return Array.from(pixels.getImageData(0,0,sample.width,sample.height).data)
  }
  function measure({kind,probe}) {
    const obj = named.get(probe)
    if (!obj) return null
    if (kind === 'light') return obj.isLight ? [obj.visible ? obj.intensity : 0] : null
    return obj.getWorldPosition(new T.Vector3()).toArray()
  }
  document.title = plan.title || 'Three.js Scene'
  document.querySelector('h1').textContent = document.title
  for (const v of plan.views) {
    const button = document.createElement('button')
    button.textContent = v.label || v.id
    button.dataset.view = v.id
    button.onclick = () => view(v.id)
    document.querySelector('nav').append(button)
  }
  controls.addEventListener('change', render)
  window.addEventListener('resize', resize)
  resize()
  view(plan.views[0].id)
  window.studio = { view, walkRoute, geometryIssues, aim, measure, frameSample }
}
