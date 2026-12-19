import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createKit } from './kit.js'
import { createMounting } from './mounts.js'

export function defaultFovForView(plan, view) {
  if (Number.isFinite(view?.fov)) return view.fov
  const cutaway = plan?.cutaway === true || (!!plan?.cutaway && typeof plan.cutaway === 'object' && plan.cutaway.enabled !== false)
  const hasDist = Array.isArray(view?.eye) && Array.isArray(view?.target)
  const dist = hasDist
    ? Math.hypot(view.eye[0] - view.target[0], view.eye[1] - view.target[1], view.eye[2] - view.target[2])
    : null
  const sceneType = plan?.sceneType
  const isNamedDetail = view?.shot === 'detail' || /detail|desk|bedside|close/i.test((view?.id ?? '') + ' ' + (view?.label ?? ''))
  const isDetail = isNamedDetail || ((sceneType === 'interior' || sceneType === 'bedroom') && dist !== null && dist < 2.2)
  if (cutaway) return isDetail ? 38 : 40
  if (sceneType === 'interior' || sceneType === 'bedroom') {
    if (isDetail) return 40
    if (view?.shot === 'wide') return 48
    return 45
  }
  if (sceneType === 'landscape') return isNamedDetail && (dist === null || dist < 3.5) ? 42 : 50
  return isDetail ? 40 : 45
}

function applyNeutralEnvironment(scene, renderer, intensity = 0.35) {
  if (scene.environment) return
  const pmrem = new T.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader?.()
  const envScene = new T.Scene()
  const roomGeo = new T.BoxGeometry(10, 6, 10)
  const roomMat = new T.MeshBasicMaterial({ color: '#d6d2c9', side: T.BackSide })
  const ceilingGeo = new T.PlaneGeometry(8, 8)
  const ceilingMat = new T.MeshBasicMaterial({ color: '#ffffff', side: T.DoubleSide })
  const ceiling = new T.Mesh(ceilingGeo, ceilingMat)
  ceiling.position.y = 2.95
  ceiling.rotation.x = Math.PI / 2
  const windowGeo = new T.PlaneGeometry(4.5, 2.8)
  const windowMat = new T.MeshBasicMaterial({ color: '#edf4ff', side: T.DoubleSide })
  const windowPanel = new T.Mesh(windowGeo, windowMat)
  windowPanel.position.set(0, 1.0, -4.9)
  const floorGeo = new T.PlaneGeometry(9.5, 9.5)
  const floorMat = new T.MeshBasicMaterial({ color: '#b7a690', side: T.DoubleSide })
  const floorPanel = new T.Mesh(floorGeo, floorMat)
  floorPanel.position.y = -2.95
  floorPanel.rotation.x = Math.PI / 2
  envScene.add(new T.Mesh(roomGeo, roomMat), ceiling, windowPanel, floorPanel)
  const target = pmrem.fromScene(envScene, 0.04)
  scene.environment = target.texture
  if (scene.environmentIntensity === undefined || scene.environmentIntensity === 1) {
    scene.environmentIntensity = intensity
  }
  for (const g of [roomGeo, ceilingGeo, windowGeo, floorGeo]) g.dispose()
  for (const m of [roomMat, ceilingMat, windowMat, floorMat]) m.dispose()
  pmrem.dispose()
}

export async function startViewer({ buildScene, plan, cup }) {
  const canvas = document.querySelector('canvas')
  const renderer = new T.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  const scene = new T.Scene()
  const far = Math.max(100, Math.hypot(...plan.room)*3, ...plan.views.map(v=>Math.hypot(...v.eye)+Math.hypot(...v.target)))
  const camera = new T.PerspectiveCamera(defaultFovForView(plan, plan.views?.[0]), 1, 0.025, far)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minDistance = 0.18
  controls.maxDistance = Math.max(...plan.room) * 1.5
  controls.maxPolarAngle = Math.PI * 0.94
  const kit = createKit(cup)
  const context = { THREE: T, scene, kit, plan }
  // Pre-0.3 plans supplied this callback during construction, even for a still preview.
  if (Array.isArray(plan.interactions)) context.interact = () => {}
  const world = await buildScene(context)
  if (!scene.environment) applyNeutralEnvironment(scene, renderer, 0.35)
  const groundHeight = world?.groundHeight ?? (() => 0)
  const named = new Map()
  scene.traverse(o => {
    if (o.name) {
      if (named.has(o.name)) throw new Error('Duplicate scene object: ' + o.name)
      named.set(o.name, o)
    }
    if (o.isMesh) {
      if (typeof o.userData.castShadow==='boolean') o.castShadow=o.userData.castShadow
      if (typeof o.userData.receiveShadow==='boolean') o.receiveShadow=o.userData.receiveShadow
    }
  })
  const mounting = createMounting(T)
  const independent = mounting.independentObjects(scene,plan)
  const updateMounts = mounting.bind(scene,plan,named)
  updateMounts()
  scene.updateMatrixWorld(true)
  const bounds = obj => new T.Box3().setFromObject(obj, true)
  const point = new T.Vector3()
  const composer = world?.createComposer?.(renderer,scene,camera)
  if (composer) renderer.info.autoReset = false
  function render() {
    updateMounts()
    if (composer) {
      renderer.info.reset()
      composer.render()
    }
    else renderer.render(scene, camera)
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false)
    composer?.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    render()
  }
  let selectingView = false
  function view(id) {
    const v = plan.views.find(v => v.id === id)
    camera.fov = defaultFovForView(plan, v)
    camera.updateProjectionMatrix()
    camera.position.fromArray(v.eye)
    controls.target.fromArray(v.target)
    selectingView = true
    try { controls.update() } finally { selectingView = false }
    render()
    for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === id))
  }
  const radius = 0.2
  function solidBounds() {
    return plan.objects.filter(o => o.solid && named.has(o.id))
      .map(o => ({ id: o.id, box: bounds(named.get(o.id)) }))
  }
  function obstruction(x, z, solids) {
    if (Math.abs(x) + radius > plan.room[0]/2 || Math.abs(z) + radius > plan.room[2]/2) {
      const entry = plan.bedroom?.entrance
      if (!entry) return 'room'
      const alongX = entry.wall.endsWith('x')
      const tangent = alongX ? z : x
      const outward = (entry.wall.startsWith('-') ? -1 : 1) * (alongX ? x : z)
      const edge = plan.room[alongX ? 0 : 2]/2
      if (Math.abs(tangent-entry.center)+radius > entry.width/2 ||
          outward < edge-radius || outward+radius > edge+entry.outsideDepth) return 'room'
    }
    const y = groundHeight(x,z)
    if (!Number.isFinite(y)) return 'ground'
    for (const {id, box: {min, max}} of solids) {
      if (min.y < y+1.8 && max.y > y+.05 && x + radius > min.x && x - radius < max.x && z + radius > min.z && z - radius < max.z) return id
    }
  }
  function move(dx, dz) {
    if (obstruction(camera.position.x + dx, camera.position.z + dz, solidBounds())) return
    const oldY = groundHeight(camera.position.x,camera.position.z)
    const dy = Number.isFinite(oldY) ? groundHeight(camera.position.x+dx,camera.position.z+dz)-oldY : 0
    camera.position.y += dy
    controls.target.y += dy
    camera.position.x += dx
    camera.position.z += dz
    controls.target.x += dx
    controls.target.z += dz
    controls.update()
  }
  function walkRoute() {
    if (!plan.route.length) return []
    const solids = solidBounds()
    let [fromX, fromZ] = plan.route[0]
    for (const [x, z] of plan.route) {
      const dx = x - fromX, dz = z - fromZ
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .08))
      for (let step = 1; step <= steps; step++) {
        const px = fromX + dx * step / steps, pz = fromZ + dz * step / steps
        const blocked = obstruction(px, pz, solids)
        if (blocked) return [{kind:'route', object:blocked, at:[px,pz], toward:[x,z]}]
      }
      fromX = x
      fromZ = z
    }
    return []
  }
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
      // Vines and table aprons can extend below a declared contact. Use that contact when available.
      const surface = named.get(supportedBy), parts = mounting.contacts(named.get(id),independent)
      if (surface.isMesh && parts.some(p => p.mesh.userData.mountContact || p.vertex !== undefined)) {
        const up = new T.Vector3(0,1,0), top = bounds(surface).max.y+1, ray = new T.Raycaster()
        const readings = mounting.measure(parts,id,supportedBy,up,at=>{
          ray.set(new T.Vector3(at.x,top,at.z),up.clone().negate())
          return ray.intersectObject(surface,false)[0]?.point
        })
        for (const r of readings) if (r.gapMeters===null || Math.abs(r.gapMeters)>.015)
          issues.push({kind:'support',object:id,supportedBy,gapMeters:r.gapMeters,contact:r.contact})
        continue
      }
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
  document.title = plan.title || 'Three.js Scene'
  document.querySelector('h1').textContent = document.title
  for (const v of plan.views) {
    const button = document.createElement('button')
    button.textContent = v.label || v.id
    button.dataset.view = v.id
    button.onclick = () => view(v.id)
    document.querySelector('nav').append(button)
  }
  controls.addEventListener('change', () => { if (!selectingView) render() })
  window.addEventListener('resize', resize)
  resize()
  view(plan.views[0].id)
  window.studio = { view, walkRoute, geometryIssues, updateMounts, getRenderState:() => ({THREE:T, scene, camera, controls, renderer, render}) }
}
