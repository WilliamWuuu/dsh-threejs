import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createKit } from './kit.js'
import { easeInOut, clamp, lerp } from './procedural.js'

export function defaultFovForView(plan, view) {
  if (Number.isFinite(view?.fov)) return view.fov
  const id = (view?.id || '') + ' ' + (view?.label || '')
  if (/close|crystal/i.test(id)) return 42
  if (/temple|entrance/i.test(id)) return 50
  return 46
}

const ORBIT_PERIOD = 33.0
const ORBIT_RADIUS = 61.0
const ORBIT_TARGET = [0, 6.8, 0]

export async function startViewer({ buildScene, plan, cup }) {
  let galleryEco = false
  const canvas = document.querySelector('canvas')
  const body = document.body
  const loading = document.querySelector('#loading')
  const automation = !!navigator.webdriver
  let pixelRatioCap = 1.5
  const pixelRatio = () => galleryEco ? 0.8 : Math.min(window.devicePixelRatio || 1, pixelRatioCap)
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false })
  renderer.setPixelRatio(pixelRatio())
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.info.autoReset = false

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.25, 1500)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.065
  controls.enablePan = true
  controls.screenSpacePanning = true
  controls.minDistance = 2.2
  controls.maxDistance = 175
  controls.minPolarAngle = 0.04
  controls.maxPolarAngle = Math.PI * 0.965
  controls.rotateSpeed = 0.55
  controls.zoomSpeed = 0.82
  controls.panSpeed = 0.85
  controls.target.set(0, 6.8, 0)

  const kit = createKit(cup)
  const world = await buildScene({ THREE: T, scene, kit, plan, renderer, camera })
  if (world.prepareRenderer) world.prepareRenderer(renderer, camera)
  const composer = world.createComposer ? world.createComposer(renderer, scene, camera) : null
  const named = new Map()
  scene.traverse(o => {
    if (o.name) {
      if (named.has(o.name)) throw new Error('Duplicate scene object: ' + o.name)
      named.set(o.name, o)
    }
    if (o.isMesh) {
      if (typeof o.userData.castShadow === 'boolean') o.castShadow = o.userData.castShadow
      if (typeof o.userData.receiveShadow === 'boolean') o.receiveShadow = o.userData.receiveShadow
    }
  })

  function render() {
    if (composer) {
      renderer.info.reset()
      composer.render()
    } else {
      renderer.render(scene, camera)
    }
  }

  let selectingView = false
  let activeView = null
  let activeLandmark = null
  let camTween = null

  function findView(id) { return plan.views.find(v => v.id === id) }
  function viewToCamera(v) {
    return {
      eye: v.eye.slice(),
      target: v.target.slice(),
      fov: v.fov ?? defaultFovForView(plan, v),
    }
  }

  function presentToast(message) {
    const toast = document.querySelector('#toast')
    if (!toast) return
    toast.textContent = message
    toast.classList.add('show')
    clearTimeout(presentToast.timer)
    presentToast.timer = setTimeout(() => toast.classList.remove('show'), 2200)
  }

  function syncViewButtons() {
    for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === activeView))
    for (const b of document.querySelectorAll('[data-landmark]')) b.setAttribute('aria-pressed', String(b.dataset.landmark === activeLandmark))
  }
  function syncTimeButtons() {
    const cur = world.getTime ? world.getTime() : 'afternoon'
    for (const b of document.querySelectorAll('button[data-time]')) b.setAttribute('aria-pressed', String(b.dataset.time === cur))
    body.dataset.time = cur
  }
  function syncCrystalUI() {
    const on = world.isActivated ? world.isActivated() : false
    body.classList.toggle('crystal-awake', on)
    const btn = document.querySelector('#crystalToggle')
    if (btn) {
      btn.setAttribute('aria-pressed', String(on))
      const state = btn.querySelector('[data-crystal-state]')
      if (state) state.textContent = on ? '核心已激活 · 点击静谧' : '激活核心晶体'
      const meter = document.querySelector('#crystalMeter')
      if (meter) meter.style.setProperty('--power', on ? '1' : '0.35')
    }
    const stateLabel = document.querySelector('#crystalStatus')
    if (stateLabel) stateLabel.textContent = on ? 'RESONANCE · ACTIVE' : 'RESONANCE · DORMANT'
  }

  function applyImmediate(v, id = null, lm = null) {
    cancelTween()
    stopAutoOrbit(false)
    if (v.time && world.setTime) world.setTime(v.time, true)
    const cam = viewToCamera(v)
    camera.fov = cam.fov
    camera.updateProjectionMatrix()
    camera.position.fromArray(cam.eye)
    controls.target.fromArray(cam.target)
    controls.enabled = true
    selectingView = true
    try { controls.update() } finally { selectingView = false }
    activeView = id
    activeLandmark = lm
    syncViewButtons(); syncTimeButtons(); syncCrystalUI()
    render()
  }

  function flyTo(v, { id = null, lm = null, duration = 1.65, time = undefined } = {}) {
    stopAutoOrbit(false)
    if (id !== null) {
      const tv = findView(id)
      if (tv?.time && world.setTime) world.setTime(tv.time, false)
    } else if (time && world.setTime) world.setTime(time, false)
    const cam = viewToCamera(v)
    camTween = {
      elapsed: 0, duration,
      fromPos: camera.position.clone(), toPos: new T.Vector3(...cam.eye),
      fromTarget: controls.target.clone(), toTarget: new T.Vector3(...cam.target),
      fromFov: camera.fov, toFov: cam.fov,
    }
    controls.enabled = false
    activeView = id
    activeLandmark = lm
    syncViewButtons(); syncTimeButtons()
  }

  function cancelTween() {
    if (camTween) {
      camTween = null
      controls.enabled = true
    }
  }
  function updateTween(dt) {
    if (!camTween) return
    camTween.elapsed += dt
    const t = clamp(camTween.elapsed / camTween.duration, 0, 1)
    const e = easeInOut(t)
    camera.position.lerpVectors(camTween.fromPos, camTween.toPos, e)
    controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, e)
    camera.fov = lerp(camTween.fromFov, camTween.toFov, e)
    camera.updateProjectionMatrix()
    camera.lookAt(controls.target)
    if (t >= 1) {
      camera.position.copy(camTween.toPos)
      controls.target.copy(camTween.toTarget)
      camera.fov = camTween.toFov; camera.updateProjectionMatrix()
      camTween = null
      controls.enabled = true
      controls.update()
    }
  }

  // A "studio" view lookup is intentionally instant so previews and automated checks are deterministic.
  function view(id) {
    const v = findView(id)
    if (!v) return false
    applyImmediate(v, id, null)
    return true
  }
  function viewSmooth(id) {
    const v = findView(id)
    if (!v) return
    const lm = v.time ? undefined : null
    flyTo(v, { id, lm, duration: 1.8, time: v.time || undefined })
    presentToast(v.label || id)
  }
  function focusLandmark(key, { instant = false } = {}) {
    const lm = world.landmarks?.[key]
    if (!lm) return false
    const v = { eye: lm.eye, target: lm.target, fov: lm.fov, time: undefined }
    if (instant) applyImmediate(v, null, key)
    else { flyTo(v, { id: null, lm: key, duration: 1.8 }); presentToast(lm.label + ' · ' + lm.sub) }
    return true
  }
  function resetView() {
    stopAutoOrbit(false)
    const id = plan.views[0].id
    flyTo(findView(id), { id, duration: 1.8, time: plan.defaultTime || 'afternoon' })
    presentToast('已恢复默认视角')
  }
  function setTime(id, { immediate = false, toast = true } = {}) {
    if (!world.setTime) return false
    const ok = world.setTime(id, immediate)
    if (!ok) return false
    syncTimeButtons()
    if (toast) presentToast({ afternoon: '晴朗午后', golden: '金色黄昏', night: '星空夜晚' }[id] || id)
    return true
  }
  function setTimeSmooth(id) { setTime(id, { immediate: false }) }
  function toggleCrystal(force) {
    if (!world.toggleCrystal) return false
    const on = world.toggleCrystal(force)
    syncCrystalUI()
    presentToast(on ? '星穹核心苏醒 · 符文正在回应' : '星穹核心归于静谧')
    return on
  }

  // Auto orbit smoothly returns to the main island's hero radius while sweeping one full turn in ~33 s.
  let autoOrbit = false
  let orbit = null
  function startAutoOrbit() {
    cancelTween()
    if (autoOrbit) return
    autoOrbit = true
    controls.enabled = false
    const off = camera.position.clone().sub(controls.target)
    const radius = Math.max(6, Math.hypot(off.x, off.z))
    orbit = {
      angle: Math.atan2(off.x, off.z),
      startRadius: radius, radius,
      startY: camera.position.y, y: camera.position.y,
      startTarget: controls.target.clone(),
      target: new T.Vector3(ORBIT_TARGET[0], ORBIT_TARGET[1], ORBIT_TARGET[2]),
      startFov: camera.fov, fov: camera.fov,
      blend: 0, time: 0,
    }
    body.classList.add('auto-orbit')
    const btn = document.querySelector('#autoOrbit')
    if (btn) btn.setAttribute('aria-pressed', 'true')
    presentToast('自动环绕 · 约 33 秒一周')
  }
  function stopAutoOrbit(enableControls = true) {
    if (!autoOrbit) return
    autoOrbit = false
    orbit = null
    if (enableControls) {
      controls.enabled = true
      controls.update()
    }
    body.classList.remove('auto-orbit')
    const btn = document.querySelector('#autoOrbit')
    if (btn) btn.setAttribute('aria-pressed', 'false')
  }
  function toggleAutoOrbit() {
    if (autoOrbit) { stopAutoOrbit(true); presentToast('自动环绕已停止') } else startAutoOrbit()
  }
  function updateOrbit(dt) {
    if (!autoOrbit || !orbit) return
    orbit.time += dt
    orbit.blend = Math.min(1, orbit.blend + dt / 1.7)
    const e = easeInOut(orbit.blend)
    orbit.angle += dt * Math.PI * 2 / ORBIT_PERIOD
    orbit.radius = lerp(orbit.startRadius, ORBIT_RADIUS, e)
    orbit.y = lerp(orbit.startY, 24.5, e)
    orbit.fov = lerp(orbit.startFov, 43, e)
    controls.target.lerpVectors(orbit.startTarget, orbit.target, e)
    camera.position.set(
      controls.target.x + Math.sin(orbit.angle) * orbit.radius,
      orbit.y,
      controls.target.z + Math.cos(orbit.angle) * orbit.radius
    )
    camera.fov = orbit.fov
    camera.updateProjectionMatrix()
    camera.lookAt(controls.target)
  }

  // ------------------------------------------------------------------ INPUT
  const keys = new Set()
  let shiftHeld = false
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const tag = (e.target?.tagName || '').toLowerCase()
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return
    if ((tag === 'button' || tag === 'a') && (e.code === 'Space' || e.code === 'Enter')) return
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') shiftHeld = true
    const k = e.code
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(k)) {
      keys.add(k); cancelTween(); stopAutoOrbit(true); e.preventDefault(); return
    }
    if (k === 'KeyH') { body.classList.toggle('hud-hidden'); return }
    if (k === 'KeyR') { resetView(); return }
    if (k === 'KeyT') { const order = ['afternoon', 'golden', 'night']; const cur = world.getTime(); setTimeSmooth(order[(order.indexOf(cur) + 1) % 3]); return }
    if (k === 'Space') { e.preventDefault(); toggleAutoOrbit(); return }
    if (k === 'KeyC') { toggleCrystal(); return }
    if (/^Digit[1-6]$/.test(k)) { const idx = Number(k.slice(-1)) - 1; if (plan.views[idx]) viewSmooth(plan.views[idx].id); return }
    if (k === 'Escape') { closeHelp(); return }
  })
  window.addEventListener('keyup', e => {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') shiftHeld = false
    keys.delete(e.code)
  })
  window.addEventListener('blur', () => keys.clear())
  function updateKeyboardPan(dt) {
    if (!keys.size || camTween || autoOrbit) return
    const f = new T.Vector3(); camera.getWorldDirection(f)
    const flat = new T.Vector3(f.x, 0, f.z)
    if (flat.lengthSq() < 1e-5) flat.set(0, 0, -1); flat.normalize()
    const right = new T.Vector3().crossVectors(flat, new T.Vector3(0, 1, 0)).normalize()
    const move = new T.Vector3()
    if (keys.has('KeyW')) move.add(flat)
    if (keys.has('KeyS')) move.sub(flat)
    if (keys.has('KeyD')) move.add(right)
    if (keys.has('KeyA')) move.sub(right)
    if (keys.has('KeyE')) move.y += 1
    if (keys.has('KeyQ')) move.y -= 1
    if (move.lengthSq() < 1e-6) return
    move.normalize().multiplyScalar((shiftHeld ? 18 : 9) * dt)
    camera.position.add(move); controls.target.add(move)
  }

  // pointer helpers
  function setNdcFromEvent(e) {
    const rect = canvas.getBoundingClientRect()
    return [((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1]
  }
  let downInfo = null
  canvas.addEventListener('pointerdown', e => {
    if (e.isPrimary === false) return
    cancelTween()
    if (autoOrbit) stopAutoOrbit(true)
    downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), button: e.button, moved: false }
    canvas.style.cursor = 'grabbing'
  }, { capture: true })
  canvas.addEventListener('pointermove', e => {
    if (downInfo) {
      if (Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y) > 5) downInfo.moved = true
      return
    }
    // hover cursor check is throttled
    const now = performance.now()
    if (now - pointermove.lastAt > 85) {
      pointermove.lastAt = now
      const [nx, ny] = setNdcFromEvent(e)
      const hit = world.pick ? world.pick(nx, ny, camera) : null
      canvas.style.cursor = hit ? 'pointer' : 'grab'
    }
  })
  canvas.addEventListener('pointerleave', () => { if (!downInfo) canvas.style.cursor = 'grab' })
  canvas.addEventListener('pointerup', e => {
    canvas.style.cursor = 'grab'
    if (!downInfo) return
    const info = downInfo; downInfo = null
    if (info.button !== 0 || info.moved || e.isPrimary === false) return
    if (performance.now() - info.t > 650) return
    if (autoOrbit) return
    const [nx, ny] = setNdcFromEvent(e)
    const hit = world.pick ? world.pick(nx, ny, camera) : null
    if (!hit) return
    if (hit === 'crystal') toggleCrystal()
    else if (world.landmarks?.[hit]) focusLandmark(hit)
  })
  canvas.addEventListener('pointercancel', () => { downInfo = null; canvas.style.cursor = 'grab' })
  canvas.addEventListener('wheel', () => { cancelTween(); if (autoOrbit) stopAutoOrbit(true) }, { capture: true, passive: true })
  let pointermove = { lastAt: 0 }
  canvas.style.cursor = 'grab'
  controls.addEventListener('start', () => { cancelTween(); if (autoOrbit) stopAutoOrbit(true) })

  // ------------------------------------------------------------------- UI
  function closeHelp() {
    const dlg = document.querySelector('#helpDialog')
    if (dlg?.open) dlg.close()
  }
  for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => viewSmooth(b.dataset.view))
  for (const b of document.querySelectorAll('[data-landmark]')) b.addEventListener('click', () => focusLandmark(b.dataset.landmark))
  for (const b of document.querySelectorAll('button[data-time]')) b.addEventListener('click', () => setTimeSmooth(b.dataset.time))
  document.querySelector('#crystalToggle')?.addEventListener('click', () => toggleCrystal())
  document.querySelector('#autoOrbit')?.addEventListener('click', () => toggleAutoOrbit())
  document.querySelector('#resetView')?.addEventListener('click', () => resetView())
  document.querySelector('#helpOpen')?.addEventListener('click', () => {
    const dlg = document.querySelector('#helpDialog')
    if (!dlg) return
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '')
  })
  document.querySelector('#helpClose')?.addEventListener('click', closeHelp)
  document.querySelector('#helpDialog')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) closeHelp()
  })

  // URL params: useful for clean captures and direct deep links
  const params = new URLSearchParams(location.search)
  if (params.get('hud') === '0') body.classList.add('hud-hidden')
  // Headless preview/check harnesses get a clean canvas; add ?hud=1 to force the interface back on.
  if (navigator.webdriver && params.get('hud') !== '1') body.classList.add('hud-hidden')
  if (params.get('crystal') === '1' && world.toggleCrystal) world.toggleCrystal(true)
  if (params.get('time') && world.setTime) world.setTime(params.get('time'), true)
  if (params.get('view') && findView(params.get('view'))) activeView = params.get('view')

  // ------------------------------------------------------------------ FRAME
  let last = performance.now()
  let elapsed = 0
  let started = false
  let frameCounter = 0
  let perfSamples = []
  let qualityCheckAt = 0
  function adaptQuality(rawDt) {
    if (automation) return
    perfSamples.push(rawDt)
    if (perfSamples.length < 100) return
    const avg = perfSamples.reduce((a, b) => a + b, 0) / perfSamples.length
    perfSamples = []
    if (performance.now() - qualityCheckAt < 1200) return
    if (avg > 1 / 42 && pixelRatioCap > 1) {
      pixelRatioCap = Math.max(1, pixelRatioCap - .15)
      qualityCheckAt = performance.now()
      resize()
    } else if (avg < 1 / 58 && pixelRatioCap < Math.min(window.devicePixelRatio || 1, 1.5)) {
      pixelRatioCap = Math.min(1.5, pixelRatioCap + .1)
      qualityCheckAt = performance.now()
      resize()
    }
  }
  function resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight)
    renderer.setPixelRatio(pixelRatio())
    renderer.setSize(w, h, false)
    composer?.setPixelRatio?.(pixelRatio())
    composer?.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    render()
  }
  window.addEventListener('resize', resize)

  function frame(now) {
    const rawDt = Math.max(0, (now - last) / 1000)
    const dt = Math.min(.05, rawDt)
    last = now
    elapsed += dt
    updateTween(dt)
    if (!camTween) {
      if (autoOrbit) updateOrbit(dt)
      else updateKeyboardPan(dt)
      if (controls.enabled) controls.update()
    }
    world.update?.(dt, elapsed, camera)
    render()
    adaptQuality(rawDt)
    frameCounter++
    if (!started) {
      started = true
      body.classList.remove('loading')
      body.classList.add('ready')
      if (loading) loading.style.display = 'none'
      syncCrystalUI()
    }
    requestAnimationFrame(frame)
  }

  // start at the first planned view (Hero View)
  const initialId = params.get('view') && findView(params.get('view')) ? params.get('view') : plan.views[0].id
  if (params.get('time') && world.setTime) world.setTime(params.get('time'), true)
  applyImmediate(findView(initialId), initialId, null)
  if (params.get('auto') === '1') startAutoOrbit()
  resize()
  requestAnimationFrame(frame)

  // Compatibility with the DSH Three.js Studio inspection/capture contract.
  function walkRoute() { return [] }
  function geometryIssues() {
    const issues = []
    for (const { id, supportedBy } of plan.objects) {
      if (!named.has(id)) issues.push({ kind: 'missing_object', object: id })
      void supportedBy
    }
    return issues
  }
  window.studio = {
    setGalleryEco(enabled) { galleryEco = enabled; resize() },
    view,
    viewSmooth,
    setTime: (id, immediate = true) => setTime(id, { immediate, toast: false }),
    toggleCrystal,
    focusLandmark: (key) => focusLandmark(key, { instant: true }),
    focusLandmarkSmooth: (key) => focusLandmark(key, { instant: false }),
    setAutoOrbit(on) { if (on && !autoOrbit) startAutoOrbit(); else if (!on) stopAutoOrbit(true) },
    resetView: () => resetView(),
    hideHud(value = true) { body.classList.toggle('hud-hidden', !!value) },
    aimCamera(eye, target, fov) {
      cancelTween(); stopAutoOrbit(false)
      camera.position.fromArray(eye); controls.target.fromArray(target)
      if (Number.isFinite(fov)) { camera.fov = fov; camera.updateProjectionMatrix() }
      controls.enabled = true; controls.update(); render()
    },
    pickAt(clientX, clientY) {
      const rect = canvas.getBoundingClientRect()
      return world.pick?.(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1, camera)
    },
    walkRoute, geometryIssues, updateMounts() {},
    getRenderState: () => ({ THREE: T, scene, camera, controls, renderer, composer, world, render }),
    getWorld: () => world,
    getCamera: () => ({ position: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov }),
    get stats() { return world.debug?.stats?.() },
  }

  // Wait until the first rendered frame has settled before resolving.
  await new Promise(resolve => {
    const check = () => (frameCounter > 1 ? resolve() : requestAnimationFrame(check))
    check()
  })
}
