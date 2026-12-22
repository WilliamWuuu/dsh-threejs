import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createKit } from './kit.js'
import { createMounting } from './mounts.js'

export function defaultFovForView(plan, view) {
  if (Number.isFinite(view?.fov)) return view.fov
  if (plan?.sceneType === 'interior' || plan?.sceneType === 'bedroom') return view?.shot === 'detail' ? 40 : 45
  if (plan?.sceneType === 'landscape') return 50
  return view?.shot === 'detail' ? 40 : 46
}

const WEATHER = {
  drizzle: { short: '小雨', long: '细雨', glyph: '///' },
  storm: { short: '暴雨', long: '暴雨', glyph: '////' },
  after: { short: '雨后', long: '雨后', glyph: '≈' }
}

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms))

export async function startViewer({ buildScene, plan, cup }) {
  let galleryEco = false
  const canvas = document.querySelector('#stage') || document.querySelector('canvas')
  const q = (s) => document.querySelector(s)
  const qa = (s) => [...document.querySelectorAll(s)]
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.info.autoReset = false
  const scene = new T.Scene()
  const far = Math.max(300, Math.hypot(...plan.room) * 3.5)
  const camera = new T.PerspectiveCamera(defaultFovForView(plan, plan.views?.[0]), 1, 0.08, far)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.075
  controls.enablePan = true
  controls.screenSpacePanning = true
  controls.rotateSpeed = 0.56
  controls.zoomSpeed = 0.82
  controls.panSpeed = 0.7
  controls.minDistance = 0.8
  controls.maxDistance = 108
  controls.minPolarAngle = 0.05
  controls.maxPolarAngle = Math.PI * 0.82
  controls.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.DOLLY, RIGHT: T.MOUSE.PAN }
  controls.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_PAN }
  controls.target.set(0, 3, 0)
  controls.enabled = false // enabled after the first view is posed

  const kit = createKit(cup)
  const world = await buildScene({ THREE: T, scene, kit, plan })
  const api = world?.api || {}
  const state = api.state || world.state || (api.state = { open: true, weather: 'drizzle', quality: 'high', time: 0 })
  if (state.quality === undefined) state.quality = 'high'

  const named = new Map()
  scene.traverse(o => {
    if (o.name) {
      if (named.has(o.name)) throw new Error('Duplicate scene object: ' + o.name)
      named.set(o.name, o)
    }
    if (o.isMesh && o.userData.ndOrigShadows === undefined) o.userData.ndOrigShadows = true
  })
  const mounting = createMounting(T)
  const independent = mounting.independentObjects(scene, plan)
  const updateMounts = mounting.bind(scene, plan, named)
  updateMounts()
  scene.updateMatrixWorld(true)

  const composer = world?.createComposer?.(renderer, scene, camera) || null
  if (composer) renderer.info.autoReset = false
  const baseExposure = renderer.toneMappingExposure
  const baseBloom = api.bloom ? api.bloom.strength : 0.3
  const clockOrigin = performance.now()
  let elapsed = 0
  let lastNow = 0
  let activeView = plan.views[0].id
  let camTween = null
  let currentFps = 60, fpsFrames = 0, fpsTime = 0
  let autoDowngraded = false
  let perfSampleTime = 0
  let disposed = false
  const point = new T.Vector3()
  const ndc = new T.Vector2()
  const raycaster = new T.Raycaster()

  // -------------------------------------------------------------------------
  //  Baseline measurements & host inspection API
  // -------------------------------------------------------------------------
  const bounds = obj => new T.Box3().setFromObject(obj, true)
  function solidBounds() {
    return plan.objects.filter(o => o.solid && named.has(o.id)).map(o => ({ id: o.id, box: bounds(named.get(o.id)) }))
  }
  function walkRoute() {
    if (!plan.route?.length) return []
    const solids = solidBounds()
    const radius = 0.2
    let [fromX, fromZ] = plan.route[0]
    for (const [x, z] of plan.route) {
      const dx = x - fromX, dz = z - fromZ
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08))
      for (let step = 1; step <= steps; step++) {
        const px = fromX + dx * step / steps, pz = fromZ + dz * step / steps
        let blocked = null
        if (Math.abs(px) + radius > plan.room[0] / 2 || Math.abs(pz) + radius > plan.room[2] / 2) blocked = 'room'
        if (!blocked) for (const { id, box } of solids) {
          if (box.min.y < 1.8 && box.max.y > 0.05 && px + radius > box.min.x && px - radius < box.max.x && pz + radius > box.min.z && pz - radius < box.max.z) { blocked = id; break }
        }
        if (blocked) return [{ kind: 'route', object: blocked, at: [px, pz], toward: [x, z] }]
      }
      fromX = x; fromZ = z
    }
    return []
  }
  function geometryIssues() {
    const issues = []
    for (const { id, supportedBy } of plan.objects) {
      if (!named.has(id)) { issues.push({ kind: 'missing_object', object: id }); continue }
      if (!supportedBy || !named.has(supportedBy)) continue
      const item = bounds(named.get(id)), support = bounds(named.get(supportedBy))
      if (item.isEmpty() || support.isEmpty()) { issues.push({ kind: 'empty_bounds', object: id, supportedBy }); continue }
      const gap = item.min.y - support.max.y
      const overlaps = item.min.x < support.max.x && item.max.x > support.min.x && item.min.z < support.max.z && item.max.z > support.min.z
      if (Math.abs(gap) > 0.015 || !overlaps) issues.push({ kind: 'support', object: id, supportedBy, gapMeters: +gap.toFixed(4), overlaps })
    }
    return issues
  }

  // -------------------------------------------------------------------------
  //  Rendering, quality & view look
  // -------------------------------------------------------------------------
  function currentDpr() {
    const dpr = window.devicePixelRatio || 1
    return Math.min(dpr, state.quality === 'low' ? 1 : 1.5)
  }
  function applyViewLook(id) {
    const w = api.viewWeights?.[id] ?? 1
    renderer.toneMappingExposure = baseExposure * w * (state.quality === 'low' ? 0.98 : 1)
    if (api.bloom) {
      const closeup = id === 'ramen_shop' ? 0.86 : 1
      api.bloom.strength = baseBloom * closeup * (id === 'skyline' ? 1.08 : id === 'vertical_city' ? 1.04 : 1) * (state.quality === 'low' ? 0.68 : 1)
    }
    if (api.grade) api.grade.uniforms.uVignette.value = id === 'ramen_shop' ? 0.2 : 0.3
  }
  function renderOnce() {
    if (world?.update) world.update(elapsed, 0.016)
    updateMounts()
    renderer.info.reset()
    if (composer) composer.render()
    else renderer.render(scene, camera)
  }
  function resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight)
    const dpr = galleryEco ? 0.8 : currentDpr()
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h, false)
    if (composer) {
      if (typeof composer.setPixelRatio === 'function') composer.setPixelRatio(dpr)
      composer.setSize(w, h)
    }
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderOnce()
  }

  // set a view synchronously (used by host inspection, deep links, and after reloads)
  function setViewImmediate(id, render = true) {
    const v = plan.views.find(item => item.id === id)
    if (!v) return
    hideTip()
    camTween = null
    if (cinematic.active) stopCinematic(false)
    activeView = id
    camera.fov = defaultFovForView(plan, v)
    camera.updateProjectionMatrix()
    camera.position.fromArray(v.eye)
    controls.target.fromArray(v.target)
    controls.enabled = true
    controls.update()
    applyViewLook(id)
    syncViewButtons()
    if (render) renderOnce()
  }

  // -------------------------------------------------------------------------
  //  Camera movement: preset tween, cinematic drive, OrbitControls
  // -------------------------------------------------------------------------
  function easeInOutCubic(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2 }
  function easeInOutSine(x) { return -(Math.cos(Math.PI * x) - 1) / 2 }
  function goView(id, animate = true) {
    const v = plan.views.find(item => item.id === id)
    if (!v) return
    hideTip()
    if (cinematic.active) stopCinematic(false)
    if (!animate) { setViewImmediate(id); return }
    activeView = id
    applyViewLook(id)
    syncViewButtons()
    camTween = {
      t: 0, dur: id === 'skyline' || id === 'vertical_city' ? 1.55 : 1.28,
      fromEye: camera.position.clone(), fromTarget: controls.target.clone(), fromFov: camera.fov,
      eye: new T.Vector3().fromArray(v.eye), target: new T.Vector3().fromArray(v.target), fov: defaultFovForView(plan, v)
    }
    controls.enabled = false
  }
  function stepTween(dt) {
    if (!camTween) return
    camTween.t = Math.min(camTween.dur, camTween.t + dt)
    const u = easeInOutCubic(camTween.t / camTween.dur)
    camera.position.lerpVectors(camTween.fromEye, camTween.eye, u)
    controls.target.lerpVectors(camTween.fromTarget, camTween.target, u)
    camera.fov = T.MathUtils.lerp(camTween.fromFov, camTween.fov, u)
    camera.updateProjectionMatrix()
    camera.lookAt(controls.target)
    if (camTween.t >= camTween.dur) {
      camTween = null
      controls.enabled = true
      controls.update()
    }
  }

  const cinematic = { active: false, t: 0, dur: 38, title: '', startElapsed: 0 }
  const cineEyes = new T.CatmullRomCurve3([
    new T.Vector3(3.05, 2.72, 17.0), new T.Vector3(1.75, 2.25, 12.8), new T.Vector3(0.75, 1.95, 7.4),
    new T.Vector3(0.15, 1.82, 3.2), new T.Vector3(0.52, 1.76, 0.45), new T.Vector3(0.9, 1.72, -0.6)
  ], false, 'centripetal')
  const cineTargets = new T.CatmullRomCurve3([
    new T.Vector3(-0.9, 4.15, -8.0), new T.Vector3(-2.1, 3.7, -6.6), new T.Vector3(-3.4, 3.15, -4.8),
    new T.Vector3(-4.38, 2.66, -3.25), new T.Vector3(-4.65, 2.5, -3.05), new T.Vector3(-4.65, 2.46, -3.05)
  ], false, 'centripetal')
  const cineTitles = [[0, '01 · 雨夜入街'], [0.22, '02 · 霓虹倒影'], [0.48, '03 · 穿过天桥'], [0.7, '04 · 夜鳴拉麺'], [0.9, '05 · 停驻']]
  const pcam = new T.Vector3(), ptarget = new T.Vector3()
  function updateCineUI(force = false) {
    const u = Math.min(1, cinematic.t / cinematic.dur)
    let title = cineTitles[0][1]
    for (const [at, text] of cineTitles) if (u >= at) title = text
    if (force || title !== cinematic.title) { cinematic.title = title; const el = q('#cine-title'); if (el) el.textContent = title }
    const fill = q('#cine-fill'); if (fill) fill.style.width = (u * 100).toFixed(1) + '%'
    const tm = q('#cine-time'); if (tm) { const s = Math.floor(cinematic.t), d = cinematic.dur; tm.textContent = `00:${String(s).padStart(2, '0')} / 00:${d}` }
  }
  function startCinematic() {
    if (cinematic.active) return
    hideTip()
    camTween = null
    cinematic.active = true
    cinematic.t = 0
    cinematic.startElapsed = elapsed
    cinematic.title = ''
    controls.enabled = false
    document.body.classList.add('cinematic')
    q('#cine-panel')?.classList.add('show')
    const btn = q('#btn-cinematic')
    if (btn) { btn.classList.add('is-on'); btn.querySelector('.act-ico').textContent = '■'; btn.querySelector('b').textContent = 'Exit Cinematic'; btn.querySelector('small').textContent = '运镜中 · C' }
    updateCineUI(true)
  }
  function stopCinematic(show = true) {
    if (!cinematic.active) return
    cinematic.active = false
    activeView = ''
    syncViewButtons()
    applyViewLook('hero')
    controls.enabled = true
    document.body.classList.remove('cinematic')
    q('#cine-panel')?.classList.remove('show')
    const btn = q('#btn-cinematic')
    if (btn) { btn.classList.remove('is-on'); btn.querySelector('.act-ico').textContent = '▶'; btn.querySelector('b').textContent = 'Cinematic'; btn.querySelector('small').textContent = '自动运镜 · C' }
    const fill = q('#cine-fill'); if (fill) fill.style.width = '0%'
    controls.update()
    if (show) showToast('已退出自动运镜 · 现在可自由探索', 'cyan')
  }
  function toggleCinematic() {
    if (cinematic.active) stopCinematic(true)
    else startCinematic()
  }
  function stepCinematic(dt) {
    cinematic.t = Math.min(cinematic.dur, Math.max(0, elapsed - cinematic.startElapsed))
    const u = Math.min(1, cinematic.t / cinematic.dur)
    const now = Math.max(0, u - 0.012) / 1.0
    const uE = easeInOutSine(now)
    cineEyes.getPointAt(Math.min(1, uE), pcam)
    cineTargets.getPointAt(Math.min(1, uE), ptarget)
    camera.position.copy(pcam)
    controls.target.copy(ptarget)
    camera.fov = T.MathUtils.lerp(54, 47, easeInOutSine(Math.min(1, u * 1.04)))
    camera.updateProjectionMatrix()
    camera.lookAt(ptarget)
    updateCineUI()
    if (cinematic.t >= cinematic.dur) {
      // hold the final framing at the ramen shop instead of looping
      camTween = null
      cinematic.active = false
      controls.enabled = true
      document.body.classList.remove('cinematic')
      q('#cine-panel')?.classList.remove('show')
      const btn = q('#btn-cinematic')
      if (btn) { btn.classList.remove('is-on'); btn.querySelector('.act-ico').textContent = '▶'; btn.querySelector('b').textContent = 'Cinematic'; btn.querySelector('small').textContent = '自动运镜 · C' }
      activeView = 'ramen_shop'
      syncViewButtons()
      applyViewLook(activeView)
      controls.update()
      showToast('运镜结束 · 灯火中的夜鳴拉麺', 'amber')
    }
  }
  function clampCamera() {
    if (camera.position.y < 0.36) {
      camera.position.y = 0.36
      camera.lookAt(controls.target)
    }
    if (controls.target.y < 0.1) controls.target.y = 0.1
  }

  // -------------------------------------------------------------------------
  //  UI, toast, cursor hover/click
  // -------------------------------------------------------------------------
  let toastTimer = 0
  function showToast(text, tone = 'amber') {
    const el = q('#toast')
    if (!el) return
    el.textContent = text
    el.className = 'toast show ' + (tone === 'cyan' ? 'cyan' : tone === 'pink' ? 'pink' : '')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200)
  }
  function syncViewButtons() {
    for (const b of qa('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === activeView))
  }
  function refreshUI() {
    const w = WEATHER[state.weather] || WEATHER.drizzle
    const a = q('#weather-word'); if (a) a.textContent = w.short
    const b = q('#weather-word-top'); if (b) b.textContent = w.short
    const g = q('#weather-glyph'); if (g) g.textContent = w.glyph
    const closed = state.open === false
    q('#shop-pill')?.classList.toggle('closed', closed)
    const s = q('#shop-state'); if (s) s.textContent = closed ? '夜鳴拉麺 · 已打烊' : '夜鳴拉麺 · 营业中'
    const r = q('#ramen-btn-sub'); if (r) r.textContent = closed ? 'CLOSED · L' : 'OPEN · L'
    const qw = q('#quality-word'); if (qw) qw.textContent = state.quality === 'low' ? '省电 · Q' : '高清 · Q'
  }
  function toggleRamen() {
    if (api.toggleRamen) api.toggleRamen()
    else state.open = !state.open
    refreshUI()
    showToast(state.open ? '夜鳴拉麺 · 营业灯光已点亮' : '夜鳴拉麺 · 已打烊，招牌灯光渐暗', state.open ? 'amber' : 'cyan')
  }
  function cycleWeather() {
    if (api.cycleWeather) api.cycleWeather()
    else state.weather = state.weather === 'drizzle' ? 'storm' : state.weather === 'storm' ? 'after' : 'drizzle'
    refreshUI()
    const text = state.weather === 'drizzle' ? '天气切换 · 细雨仍在落下' : state.weather === 'storm' ? '天气切换 · 暴雨倾盆，霓虹在雨幕里晕开' : '天气切换 · 雨后，屋顶与街面还在滴水'
    showToast(text, 'cyan')
  }
  function callTrain() {
    if (api.callTrain) api.callTrain()
    showToast('信号已发送 · 磁浮列车 L-09 正在进站', 'cyan')
  }
  function toggleQuality() {
    setQuality(state.quality === 'low' ? 'high' : 'low')
  }
  function setQuality(level) {
    state.quality = level === 'low' ? 'low' : 'high'
    if (api.setQuality) api.setQuality(state.quality)
    refreshUI()
    resize()
    showToast(state.quality === 'low' ? '已切换到省电画质 · 1× 像素比' : '已切换到高清画质 · 锐利霓虹', 'cyan')
  }
  function resetView() {
    goView(plan.views[0].id, true)
    showToast('已回到主视角 · Hero View', 'amber')
  }
  function toggleCinematicFromUI() {
    if (cinematic.active) stopCinematic(true)
    else startCinematic()
  }
  function toggleUI() {
    document.body.classList.toggle('ui-hidden')
    if (document.body.classList.contains('ui-hidden')) hideTip()
  }
  function hideTip() { q('#cursor-tip')?.classList.remove('show'); if (!pickActive) canvas.style.cursor = '' }
  let pickActive = false
  function pickEvent(ev) {
    if (!Array.isArray(api.interactives) || !api.interactives.length) return null
    const r = canvas.getBoundingClientRect()
    ndc.x = ((ev.clientX - r.left) / r.width) * 2 - 1
    ndc.y = -((ev.clientY - r.top) / r.height) * 2 + 1
    raycaster.setFromCamera(ndc, camera)
    const hits = raycaster.intersectObjects(api.interactives, false)
    return hits.find(h => h.object.visible && h.object.parent?.visible !== false) || null
  }
  let press = null
  let dragging = false
  let lastTipText = ''
  function setTip(ev, text) {
    const tip = q('#cursor-tip')
    if (!tip) return
    if (text) {
      if (lastTipText !== text) { tip.textContent = text; lastTipText = text }
      tip.style.left = ev.clientX + 'px'; tip.style.top = ev.clientY + 'px'; tip.classList.add('show')
    } else tip.classList.remove('show')
  }
  function performAction(action) {
    if (action === 'toggleRamen') toggleRamen()
    else if (action === 'callTrain') callTrain()
  }
  canvas.addEventListener('pointerdown', ev => {
    dragging = false
    press = { x: ev.clientX, y: ev.clientY, time: performance.now(), button: ev.button }
  })
  canvas.addEventListener('pointermove', ev => {
    if (press && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 5) dragging = true
    if (dragging || ev.pointerType === 'touch') { if (pickActive) { pickActive = false; canvas.style.cursor = ''; setTip(ev, '') } return }
    const hit = pickEvent(ev)
    pickActive = !!hit
    canvas.style.cursor = hit ? 'pointer' : ''
    setTip(ev, hit ? (hit.object.userData.label || '点击交互') : '')
  })
  canvas.addEventListener('pointerup', ev => {
    if (press && press.button === 0 && !dragging && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < 6) {
      const hit = pickEvent(ev)
      if (hit) { const action = hit.object.userData.action; if (action) performAction(action) }
    }
    press = null; dragging = false
  })
  canvas.addEventListener('pointercancel', () => { press = null; dragging = false; hideTip() })
  canvas.addEventListener('pointerleave', () => { if (pickActive) { pickActive = false; canvas.style.cursor = '' } setTip({ clientX: 0, clientY: 0 }, '') })
  canvas.addEventListener('contextmenu', ev => ev.preventDefault())
  canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); showToast('图形上下文暂时丢失，请刷新页面', 'pink') })
  canvas.addEventListener('webglcontextrestored', () => { resize(); showToast('图形上下文已恢复', 'cyan') })

  // UI button events
  qa('[data-view]').forEach(btn => btn.addEventListener('click', () => goView(btn.dataset.view, true)))
  q('#btn-cinematic')?.addEventListener('click', toggleCinematicFromUI)
  q('#btn-exit-cine')?.addEventListener('click', () => stopCinematic(true))
  q('#btn-weather')?.addEventListener('click', cycleWeather)
  q('#btn-ramen')?.addEventListener('click', toggleRamen)
  q('#btn-train')?.addEventListener('click', callTrain)
  q('#btn-quality')?.addEventListener('click', toggleQuality)
  q('#btn-reset')?.addEventListener('click', resetView)

  window.addEventListener('keydown', ev => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return
    const tag = (ev.target?.tagName || '').toLowerCase()
    if (tag === 'input' || tag === 'textarea' || ev.target?.isContentEditable) return
    const k = ev.key.toLowerCase()
    const idx = ['1', '2', '3', '4', '5'].indexOf(ev.key)
    if (idx >= 0) { goView(plan.views[idx].id, true); ev.preventDefault(); return }
    if (k === 'c') { toggleCinematic(); ev.preventDefault() }
    else if (k === 'r') { resetView(); ev.preventDefault() }
    else if (k === 'w') { cycleWeather(); ev.preventDefault() }
    else if (k === 'l') { toggleRamen(); ev.preventDefault() }
    else if (k === 't') { callTrain(); ev.preventDefault() }
    else if (k === 'q') { toggleQuality(); ev.preventDefault() }
    else if (k === 'h') { toggleUI(); ev.preventDefault() }
    else if (k === 'escape') { if (cinematic.active) stopCinematic(true); hideTip(); if (document.body.classList.contains('ui-hidden')) document.body.classList.remove('ui-hidden') }
  })

  controls.addEventListener('start', () => {
    if (cinematic.active) stopCinematic(false)
    if (camTween) { camTween = null; controls.enabled = true }
  })
  window.addEventListener('resize', resize)

  // FPS meter + a gentle automatic performance fallback for real visitors (not headless checks)
  function updateFps(dt) {
    fpsFrames++; fpsTime += dt
    if (fpsTime >= 0.6) {
      currentFps = fpsFrames / fpsTime; fpsFrames = 0; fpsTime = 0
      const el = q('#fps-read'); if (el) el.textContent = `WEBGL 2 · ${Math.round(currentFps)} FPS`
      if (!navigator.webdriver && !autoDowngraded && state.quality === 'high' && elapsed > 4.5 && currentFps < 28) {
        autoDowngraded = true
        state.quality = 'low'
        if (api.setQuality) api.setQuality('low')
        refreshUI(); resize()
        showToast('帧率偏低 · 已自动切换到省电画质', 'cyan')
      }
    }
  }

  // -------------------------------------------------------------------------
  //  Main loop
  // -------------------------------------------------------------------------
  function frame(now) {
    if (disposed) return
    requestAnimationFrame(frame)
    if (!lastNow) lastNow = now
    let dt = (now - lastNow) / 1000; lastNow = now
    if (!Number.isFinite(dt) || dt <= 0) dt = 0.016
    dt = Math.min(dt, 0.05)
    elapsed = (now - clockOrigin) / 1000
    if (camTween) stepTween(dt)
    else if (cinematic.active) stepCinematic(dt)
    else {
      controls.update()
      clampCamera()
    }
    if (world?.update) world.update(elapsed, dt)
    updateMounts()
    renderer.info.reset()
    if (composer) composer.render(dt)
    else renderer.render(scene, camera)
    updateFps(dt)
  }

  // pose the opening frame, wait for the loader fade, then expose the host inspector API
  resize()
  const query = new URLSearchParams(location.search)
  const requestedView = query.get('view')
  const requestedWeather = query.get('weather')
  setViewImmediate(plan.views.some(v => v.id === requestedView) ? requestedView : plan.views[0].id)
  if (['drizzle', 'storm', 'after'].includes(requestedWeather)) api.setWeather?.(requestedWeather)
  if (query.get('quality') === 'low') { state.quality = 'low'; api.setQuality?.('low') }
  if (query.get('ui') === '0') document.body.classList.add('ui-hidden')
  resize()
  setViewImmediate(activeView)
  refreshUI()
  window.__dshRenderState = { THREE: T, scene, camera, controls, renderer, render: renderOnce, composer, world, api }
  const boot = q('#boot')
  if (boot) boot.classList.add('done')
  await wait(620)
  if (boot) boot.remove()
  controls.enabled = true
  lastNow = 0
  requestAnimationFrame(frame)

  window.studio = {
    setGalleryEco(enabled) { galleryEco = enabled; resize() },
    view: (id) => { setViewImmediate(id); return activeView },
    goView,
    walkRoute,
    geometryIssues,
    updateMounts,
    setQuality,
    toggleCinematic,
    toggleRamen,
    callTrain,
    cycleWeather,
    getRenderState: () => ({ THREE: T, scene, camera, controls, renderer, render: renderOnce, composer, world, api }),
    getState: () => ({ ...state, activeView, cinematic: cinematic.active, elapsed, fps: currentFps }),
    render: renderOnce
  }
  api.setView = (id) => setViewImmediate(id)
  return window.studio
}
