// Orthographic diorama viewer, cinematic presets, interaction routing and lightweight HUD.
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createKit } from './kit.js'
import { ZONES, VIEW_HINTS, zoneAt } from './dungeon-layout.js'

const BASE_HEIGHT = 36
const DEG = Math.PI / 180
const IDLE_HINT = '点击场景里的篝火、红书与拉杆，看看这座地牢藏着什么。'
const STEP_NOTES = {
  key: {
    locked: '图书馆里有些书不太一样',
    active: '密室里闪着金光 —— 点击金色钥匙',
    done: '金钥已收入行囊',
  },
  bridge: {
    locked: '去河边找一找机械拉杆',
    active: '齿轮咬合，吊桥正在缓缓移动…',
    done: '吊桥已放下，可以通行',
  },
  gate: {
    locked: '金钥与吊桥，缺一不可',
    active: '符文亮起，石门正缓缓开启…',
    done: '封印石门已敞开',
  },
  portal: {
    locked: '打开主宝箱，让宝石归位',
    active: '能量宝石正向法阵飞去…',
    done: '传送门已苏醒 · 地下城重获魔力',
  },
}

// Extra focus camera for the cells (not one of the seven primary presets in the plan).
const EXTRA_VIEWS = {
  cells: {
    id: 'cells', label: '废弃监牢', eye: [4.4, 6.9, 3.4], target: [-0.25, 1.05, -6.15],
    viewSize: 10.3, description: '三间铁栏牢房、骷髅、锁链与秘密壁龛。',
  },
}

function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 }

export async function startViewer({ buildScene, plan, cup }) {
  let galleryEco = false
  const canvas = document.querySelector('#stage')
  const body = document.body
  const params = new URLSearchParams(location.search)
  const automation = !!navigator.webdriver
  const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  if (params.get('hud') === '0' || (automation && params.get('hud') !== '1')) body.classList.add('hud-hidden')

  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.info.autoReset = false

  let dprCap = params.get('dpr') ? Number(params.get('dpr')) : Math.min(window.devicePixelRatio || 1, automation ? 1.25 : 1.75)
  dprCap = Math.max(0.75, Math.min(2, dprCap))
  let currentDpr = dprCap
  renderer.setPixelRatio(galleryEco ? 0.8 : currentDpr)

  const scene = new T.Scene()
  const aspect = () => Math.max(0.2, window.innerWidth / Math.max(1, window.innerHeight))
  const camera = new T.OrthographicCamera(-BASE_HEIGHT * aspect() / 2, BASE_HEIGHT * aspect() / 2, BASE_HEIGHT / 2, -BASE_HEIGHT / 2, 0.1, 190)
  camera.position.set(...(plan.views[0].eye || [20, 25, 31]))
  camera.zoom = 1.2
  // The host preview contract reads camera.fov even when the camera is orthographic; keep a compatible numeric hint.
  camera.fov = 30

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.07
  controls.enablePan = true
  controls.screenSpacePanning = true
  controls.zoomToCursor = true
  controls.minZoom = 0.45
  controls.maxZoom = 12
  controls.minPolarAngle = 0.12
  controls.maxPolarAngle = Math.PI * 0.492
  controls.rotateSpeed = 0.55
  controls.zoomSpeed = 0.85
  controls.panSpeed = 0.82
  controls.autoRotateSpeed = 0.68
  controls.target.set(...(plan.views[0].target || [0, 0.8, 0]))

  // Soft studio reflections: enough to let steel, brass and gold catch light without flattening the gloom.
  const pmrem = new T.PMREMGenerator(renderer)
  const envScene = new RoomEnvironment()
  const envRT = pmrem.fromScene(envScene, 0.04)
  scene.environment = envRT.texture
  scene.environmentIntensity = 0.32
  envScene.dispose?.()
  pmrem.dispose()

  const kit = createKit(cup)
  const world = await buildScene({ THREE: T, scene, kit, plan, renderer, camera })
  world.prepareRenderer?.({ renderer, camera })
  world.setNoticeSink?.((message, tone, duration) => showToast(message, tone || 'info', duration || 3400))

  // Respect explicit shadow flags placed on userData by the scene builder.
  scene.traverse(o => {
    if (o.isMesh) {
      if (typeof o.userData.castShadow === 'boolean') o.castShadow = o.userData.castShadow
      if (typeof o.userData.receiveShadow === 'boolean') o.receiveShadow = o.userData.receiveShadow
    }
  })

  // Post processing: 4x MSAA float target -> bloom -> ACES/sRGB output.
  const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4, depthBuffer: true })
  const composer = new EffectComposer(renderer, target)
  composer.setPixelRatio(galleryEco ? 0.8 : currentDpr)
  const renderPass = new RenderPass(scene, camera)
  composer.addPass(renderPass)
  const bloomPass = new UnrealBloomPass(new T.Vector2(window.innerWidth, window.innerHeight), 0.36, 0.56, 1.12)
  composer.addPass(bloomPass)
  composer.addPass(new OutputPass())
  world.attachPost?.({ renderer, scene, camera, composer, bloomPass, renderPass })

  const raycaster = new T.Raycaster()
  const ndc = new T.Vector2()
  const pickables = []
  scene.traverse(o => { if (o.userData && o.userData.interact && o.userData.pick) pickables.push(o) })
  function visibleChain(o) {
    for (let n = o; n; n = n.parent) if (!n.visible) return false
    return true
  }
  function ndcFromEvent(e) {
    const r = canvas.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    return ndc
  }
  function pickActionFromNdc(n) {
    raycaster.setFromCamera(n, camera)
    const hits = raycaster.intersectObjects(pickables, false)
    for (const h of hits) {
      const o = h.object
      if (o.userData.enabled === false || !visibleChain(o)) continue
      return o.userData.interact
    }
    return null
  }
  let lastPickNdc = new T.Vector2()

  // ------------------------------------------------------------------ camera presets
  function resolveView(id) { return plan.views.find(v => v.id === id) || EXTRA_VIEWS[id] || null }
  function effectiveViewSize(v) {
    const s = Number.isFinite(v.viewSize) ? v.viewSize : 14
    if (v.id === 'overview') return Math.max(s, 38.6 / aspect())
    return s
  }
  function updateCameraFrustum() {
    const a = aspect()
    camera.left = -BASE_HEIGHT * a / 2; camera.right = BASE_HEIGHT * a / 2
    camera.top = BASE_HEIGHT / 2; camera.bottom = -BASE_HEIGHT / 2
    camera.updateProjectionMatrix()
  }
  let activeView = plan.views[0].id
  let camTween = null

  function cancelTween() {
    if (!camTween) return
    camTween = null
    controls.enabled = true
  }
  function syncViewUI() {
    for (const b of document.querySelectorAll('[data-view]')) {
      const on = b.dataset.view === activeView
      b.setAttribute('aria-pressed', String(on))
      b.tabIndex = 0
    }
  }
  function setImmediate(v, id = null) {
    cancelTween()
    if (autoOrbit) setAutoOrbit(false)
    camera.position.fromArray(v.eye)
    controls.target.fromArray(v.target)
    camera.zoom = BASE_HEIGHT / effectiveViewSize(v)
    camera.up.set(0, 1, 0)
    updateCameraFrustum()
    controls.enabled = true
    controls.update()
    camera.updateMatrixWorld(true)
    activeView = id
    syncViewUI()
  }
  function setTween(to, { id = null, duration = 1.15 } = {}) {
    cancelTween()
    if (autoOrbit) setAutoOrbit(false)
    if (prefersReducedMotion || duration <= 0.01) { setImmediate(to.camera, id); return }
    camTween = {
      t: 0, duration,
      fromEye: camera.position.clone(), toEye: new T.Vector3().fromArray(to.camera.eye),
      fromTarget: controls.target.clone(), toTarget: new T.Vector3().fromArray(to.camera.target),
      fromZoom: camera.zoom, toZoom: BASE_HEIGHT / effectiveViewSize(to.camera),
      id,
    }
    activeView = id
    syncViewUI()
    controls.enabled = false
  }
  function view(id, { immediate = true, duration = 1.15 } = {}) {
    const v = resolveView(id)
    if (!v) return false
    if (immediate) setImmediate(v, id)
    else setTween({ camera: v }, { id, duration })
    render()
    return true
  }
  function viewSmooth(id) { return view(id, { immediate: false, duration: id === 'overview' ? 1.25 : 1.05 }) }
  function rotate90(dir) {
    cancelTween()
    if (autoOrbit) setAutoOrbit(false)
    const offset = camera.position.clone().sub(controls.target)
    const a = dir * Math.PI / 2
    const nx = offset.x * Math.cos(a) + offset.z * Math.sin(a)
    const nz = -offset.x * Math.sin(a) + offset.z * Math.cos(a)
    const cam = { eye: [controls.target.x + nx, camera.position.y, controls.target.z + nz], target: controls.target.toArray(), viewSize: BASE_HEIGHT / camera.zoom }
    // Keep the current vertical framing exactly.
    setTween({ camera: cam }, { id: null, duration: 0.55 })
  }
  function updateTween(dt) {
    if (!camTween) return
    camTween.t += dt / camTween.duration
    const k = easeInOutCubic(Math.min(1, camTween.t))
    camera.position.lerpVectors(camTween.fromEye, camTween.toEye, k)
    controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, k)
    camera.zoom = camTween.fromZoom + (camTween.toZoom - camTween.fromZoom) * k
    camera.lookAt(controls.target)
    camera.updateProjectionMatrix()
    if (camTween.t >= 1) {
      const id = camTween.id
      camTween = null
      controls.enabled = true
      controls.update()
      activeView = id
      syncViewUI()
    }
  }

  // ------------------------------------------------------------------ auto orbit & walls
  let autoOrbit = false
  function setAutoOrbit(on) {
    autoOrbit = !!on
    if (autoOrbit) { cancelTween(); controls.enabled = true }
    controls.autoRotate = autoOrbit
    const btn = document.querySelector('#toggleOrbit')
    btn?.setAttribute('aria-pressed', String(autoOrbit))
    if (btn) btn.dataset.tip = autoOrbit ? '停止自动环绕 · O' : '自动环绕 · O'
    if (autoOrbit) showToast('自动环绕已开启 · 拖动画面可随时接管', 'info', 2400)
  }
  controls.addEventListener('start', () => {
    if (autoOrbit) setAutoOrbit(false)
    canvas.focus({ preventScroll: true })
  })

  let wallsLow = false
  let wallRoots = world.getWallRoots?.() || []
  function setWallsLow(on) {
    wallsLow = !!on
    const btn = document.querySelector('#toggleWalls')
    btn?.setAttribute('aria-pressed', String(wallsLow))
    if (btn) btn.dataset.tip = wallsLow ? '恢复完整墙体 · W' : '降低墙体高度 · W'
    showToast(wallsLow ? '墙体已降为剖面模式' : '墙体已恢复完整高度', 'info', 1800)
  }

  // ------------------------------------------------------------------ HUD helpers
  let toastTimer = 0
  function showToast(text, tone = 'info', duration = 3200) {
    const el = document.querySelector('#toast')
    if (!el || !text) return
    el.textContent = text
    el.dataset.tone = tone
    el.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => el.classList.remove('show'), duration)
  }
  const hoverTip = document.querySelector('#hoverTip')
  const hoverText = document.querySelector('#hoverTipText')
  let hoveredAction = null
  function setHover(action, clientX = 0, clientY = 0) {
    if (action !== hoveredAction) {
      hoveredAction = action
      world.setHover?.(action)
      body.classList.toggle('hovering', !!action)
      canvas.style.cursor = action ? 'pointer' : ''
    }
    if (!hoverTip) return
    if (action) {
      hoverText.textContent = world.getInteractLabel?.(action) || '点击互动'
      const tx = Math.min(window.innerWidth - hoverTip.offsetWidth - 14, clientX + 14)
      const ty = Math.min(window.innerHeight - hoverTip.offsetHeight - 14, clientY + 16)
      hoverTip.style.left = Math.max(8, tx) + 'px'; hoverTip.style.top = Math.max(8, ty) + 'px'
      hoverTip.classList.add('show')
    } else hoverTip.classList.remove('show')
  }

  function applySnapshot(snap) {
    if (!snap) return
    body.classList.toggle('has-key', snap.key === 'collected' || snap.hasKey === true)
    body.classList.toggle('portal-awake', snap.portal === 'active')
    let done = 0
    document.querySelectorAll('.step').forEach(el => {
      const id = el.dataset.step
      const state = snap.steps?.[id] || 'locked'
      el.dataset.state = state
      if (state === 'done') done++
      const note = el.querySelector('[data-step-note]')
      if (note && STEP_NOTES[id]?.[state]) note.textContent = STEP_NOTES[id][state]
    })
    const bar = document.querySelector('#journalProgress')
    if (bar) bar.style.width = (done / 4 * 100) + '%'
    const hint = world.getHint?.() || snap.hint || IDLE_HINT
    const hintEl = document.querySelector('#hintText')
    if (hintEl && hintEl.textContent !== hint) hintEl.textContent = hint
  }
  function syncUI() {
    try { applySnapshot(world.getSnapshot?.()) } catch (err) { console.warn('HUD sync failed', err) }
  }

  function performInteraction(action) {
    if (!action) return null
    let res
    try { res = world.interact?.(action) } catch (err) { console.error(err); showToast('机关似乎卡住了，请重置后再试。', 'warn'); return null }
    if (typeof res === 'string') showToast(res)
    else if (res && res.message) showToast(res.message, res.tone || 'info', res.duration || 3200)
    syncUI()
    if (hoveredAction === action) {
      hoverText.textContent = world.getInteractLabel?.(action) || '点击互动'
    }
    return res
  }
  function handleResetRun() {
    let res
    try { res = world.resetRun?.() } catch (err) { console.error(err); res = null }
    if (typeof res === 'string') showToast(res, 'gold', 3000)
    else if (res && res.message) showToast(res.message, res.tone || 'gold', 3000)
    else showToast('全部机关已重置 · 冒险可以重新开始', 'gold', 3000)
    syncUI()
    return res
  }

  // ------------------------------------------------------------------ pointer interactions
  let downX = 0, downY = 0, downPointer = false, hoverRaf = 0, lastPointer = { x: 0, y: 0 }
  canvas.addEventListener('pointerdown', (e) => {
    downPointer = true; downX = e.clientX; downY = e.clientY
    setHover(null)
  })
  canvas.addEventListener('pointermove', (e) => {
    lastPointer.x = e.clientX; lastPointer.y = e.clientY
    if (e.pointerType === 'touch' || downPointer) return
    if (hoverRaf) return
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0
      ndcFromEvent({ clientX: lastPointer.x, clientY: lastPointer.y })
      const a = pickActionFromNdc(ndc)
      setHover(a, lastPointer.x, lastPointer.y)
    })
  })
  canvas.addEventListener('pointerleave', () => { if (!downPointer) setHover(null) })
  window.addEventListener('pointerup', (e) => {
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY)
    downPointer = false
    if (e.pointerType === 'touch') {
      lastPointer.x = e.clientX; lastPointer.y = e.clientY
      ndcFromEvent(e); const a = pickActionFromNdc(ndc); setHover(a, e.clientX, e.clientY)
      setTimeout(() => setHover(null), 1800)
    }
    if (moved > 7) setHover(null)
  })
  canvas.addEventListener('click', (e) => {
    if (e.button !== 0) return
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return
    if (e.detail > 1) return
    ndcFromEvent(e)
    const a = pickActionFromNdc(ndc)
    if (a) {
      e.preventDefault()
      performInteraction(a)
      if (e.pointerType !== 'touch') {
        ndcFromEvent(e); setHover(pickActionFromNdc(ndc), e.clientX, e.clientY)
      }
    }
  })
  canvas.addEventListener('dblclick', (e) => {
    ndcFromEvent(e)
    if (pickActionFromNdc(ndc)) return
    // Raycast the actual diorama to find which terrace the double-click landed on.
    raycaster.setFromCamera(ndc, camera)
    let pt = null
    const hits = raycaster.intersectObjects(scene.children, true)
    for (const h of hits) {
      if (!h.object.isMesh || h.object.userData.sky || h.object.userData.pick) continue
      pt = h.point; break
    }
    if (!pt) {
      const p = new T.Plane(new T.Vector3(0, 1, 0), -0.2)
      pt = raycaster.ray.intersectPlane(p, new T.Vector3())
    }
    if (!pt) return
    let zid = zoneAt(pt.x, pt.z)
    if (!zid) {
      let best = 32
      for (const z of Object.values(ZONES)) {
        const d = Math.hypot(pt.x - z.center[0], pt.z - z.center[1])
        if (d < best && d < 6) { best = d; zid = z.id }
      }
    }
    if (!zid) return
    const targetView = ZONES[zid]?.view
    if (targetView && resolveView(targetView)) {
      viewSmooth(targetView)
      showToast('镜头聚焦 · ' + (resolveView(targetView).label || zid), 'info', 1700)
    }
  })
  canvas.addEventListener('contextmenu', e => e.preventDefault())

  window.addEventListener('dungeon-toast', (e) => {
    const d = e.detail || {}
    if (d.message) showToast(d.message, d.tone || 'info', d.duration || 3200)
  })
  window.addEventListener('dungeon-reset', () => syncUI())
  window.addEventListener('dungeon-focus', (e) => { const id = e.detail?.view; if (id && resolveView(id)) viewSmooth(id) })
  window.addEventListener('dungeon-complete', () => { syncUI() })

  // ------------------------------------------------------------------ UI bindings
  for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => viewSmooth(b.dataset.view))
  document.querySelector('#rotateLeft')?.addEventListener('click', () => rotate90(-1))
  document.querySelector('#rotateRight')?.addEventListener('click', () => rotate90(1))
  document.querySelector('#resetCamera')?.addEventListener('click', () => viewSmooth('overview'))
  document.querySelector('#toggleWalls')?.addEventListener('click', () => setWallsLow(!wallsLow))
  document.querySelector('#toggleOrbit')?.addEventListener('click', () => setAutoOrbit(!autoOrbit))
  document.querySelector('#resetRun')?.addEventListener('click', () => handleResetRun())

  const helpDialog = document.querySelector('#helpDialog')
  function openHelp() {
    if (!helpDialog) return
    if (typeof helpDialog.showModal === 'function') helpDialog.showModal()
    else helpDialog.setAttribute('open', '')
  }
  function closeHelp() {
    if (!helpDialog) return
    if (typeof helpDialog.close === 'function') helpDialog.close()
    else helpDialog.removeAttribute('open')
  }
  document.querySelector('#helpOpen')?.addEventListener('click', openHelp)
  document.querySelector('#helpClose')?.addEventListener('click', closeHelp)
  document.querySelector('#helpExplore')?.addEventListener('click', closeHelp)
  helpDialog?.addEventListener('click', e => { if (e.target === helpDialog) closeHelp() })

  const journal = document.querySelector('#journal')
  const journalHead = document.querySelector('#journalHead')
  const journalFold = document.querySelector('#journalFold')
  function toggleJournal() {
    if (!journal) return
    const collapsed = journal.classList.toggle('collapsed')
    journalHead?.setAttribute('aria-expanded', String(!collapsed))
    if (journalFold) {
      journalFold.textContent = collapsed ? '+' : '–'
      journalFold.setAttribute('aria-label', collapsed ? '展开探索手记' : '收起探索手记')
    }
  }
  const compact = window.matchMedia('(max-width: 760px), (max-height: 540px)')
  function fitJournal() {
    if (compact.matches && !journal?.classList.contains('collapsed')) toggleJournal()
  }
  fitJournal()
  compact.addEventListener('change', fitJournal)
  journalHead?.addEventListener('click', toggleJournal)
  journalHead?.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleJournal() }
  })

  window.addEventListener('keydown', e => {
    if (helpDialog?.open) { if (e.key === 'Escape') closeHelp(); return }
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const tag = (e.target?.tagName || '').toLowerCase()
    if (tag === 'input' || tag === 'textarea') return
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    const hint = VIEW_HINTS.find(v => v.keys === key)
    if (hint) { e.preventDefault(); viewSmooth(hint.id); return }
    if (key === 'q') { e.preventDefault(); rotate90(-1) }
    else if (key === 'e') { e.preventDefault(); rotate90(1) }
    else if (key === 'r') { e.preventDefault(); viewSmooth('overview') }
    else if (key === 'm') { e.preventDefault(); handleResetRun() }
    else if (key === 'w') { e.preventDefault(); setWallsLow(!wallsLow) }
    else if (key === 'o') { e.preventDefault(); setAutoOrbit(!autoOrbit) }
    else if (key === 'h' || key === '?') { e.preventDefault(); openHelp() }
  })

  // ------------------------------------------------------------------ rendering & resize
  function resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight)
    renderer.setPixelRatio(galleryEco ? 0.8 : currentDpr)
    renderer.setSize(w, h, false)
    composer.setPixelRatio(galleryEco ? 0.8 : currentDpr)
    composer.setSize(w, h)
    bloomPass.resolution.set(w, h)
    updateCameraFrustum()
    // Keep the overview fully inside the frame on narrow/portrait displays.
    if (activeView === 'overview') {
      const v = resolveView('overview')
      camera.zoom = BASE_HEIGHT / effectiveViewSize(v)
      camera.updateProjectionMatrix()
    }
    render()
  }
  window.addEventListener('resize', resize)

  let simTime = 0, last = performance.now(), fpsAvg = 16.7, frameCounter = 0, adaptAccum = 0, adaptFrames = 0
  // Crisp direct rendering is the default (tone-mapped in-material, 60 fps at 1920×1280 on Apple silicon).
  // Add ?post=1 for the optional half-cost-lighting-and-bloom filmic pipeline on high-end GPUs.
  let postEnabled = params.get('post') === '1'
  function render() {
    renderer.info.reset()
    if (postEnabled) { renderer.toneMappingExposure = 1.0; composer.render() }
    else { renderer.toneMappingExposure = 1.08; renderer.render(scene, camera) }
  }
  function frame(now) {
    const rawDt = Math.max(0, (now - last) / 1000)
    const dt = Math.min(0.05, rawDt || 1 / 60)
    last = now
    simTime += dt
    updateTween(dt)
    if (!camTween) {
      controls.update(dt)
    }
    // Smooth wall height helper: only tall walls respond; door arches and gates stay put.
    if (world.getWallRoots) {
      const targetScale = wallsLow ? 0.60 : 1
      for (const r of wallRoots) {
        if (!r.userData.tallWall) continue
        r.scale.y += (targetScale - r.scale.y) * (1 - Math.exp(-8 * dt))
      }
    }
    world.update?.(dt, camera)
    render()
    if (hoveredAction && world.getHoverAnchor) {
      // Hover ring is managed in the world; no extra DOM work.
    }
    frameCounter++
    // Adaptive internal resolution for real interactive displays (never for automated captures).
    if (!automation && !params.get('dpr') && frameCounter > 45) {
      fpsAvg = fpsAvg * 0.94 + rawDt * 1000 * 0.06
      adaptAccum += rawDt; adaptFrames++
      if (adaptAccum > 2.5) {
        const avg = adaptAccum / adaptFrames * 1000
        adaptAccum = 0; adaptFrames = 0
        if (avg > 27 && currentDpr > 0.9) { currentDpr = Math.max(0.9, currentDpr - 0.15); resize() }
        else if (avg < 17.5 && currentDpr < dprCap) { currentDpr = Math.min(dprCap, currentDpr + 0.1); resize() }
      }
    }
    if (frameCounter % 12 === 0) syncUI()
    if (frameCounter === 3) {
      body.classList.add('ready')
      const loading = document.querySelector('#loading'); if (loading) loading.style.display = 'none'
    }
    requestAnimationFrame(frame)
  }

  // Initial camera.
  const initialId = params.get('view') && resolveView(params.get('view')) ? params.get('view') : plan.views[0].id
  const initialView = resolveView(initialId)
  camera.position.fromArray(initialView.eye); controls.target.fromArray(initialView.target)
  camera.zoom = BASE_HEIGHT / effectiveViewSize(initialView)
  camera.up.set(0, 1, 0)
  updateCameraFrustum(); controls.update(); activeView = initialId; syncViewUI()
  resize()
  syncUI()
  if (params.get('walls') === 'low') setWallsLow(true)
  if (params.get('auto') === '1') setAutoOrbit(true)
  requestAnimationFrame(frame)

  // ------------------------------------------------------------------ Studio contract
  function stats() {
    let meshes = 0, instanced = 0, tris = 0, lights = 0, geometries = 0, materials = 0
    const mats = new Set(), geos = new Set()
    scene.traverse(o => {
      if (o.isLight) lights++
      if (!o.isMesh) return
      meshes++; if (o.isInstancedMesh) instanced++
      const g = o.geometry
      if (g) {
        geos.add(g.uuid)
        const count = g.index ? g.index.count : (g.attributes.position?.count || 0)
        tris += (count / 3) * (o.isInstancedMesh ? o.count : 1)
      }
      const m = Array.isArray(o.material) ? o.material : [o.material]
      m.forEach(x => x && mats.add(x.uuid))
    })
    geometries = geos.size; materials = mats.size
    return {
      meshes, instancedMeshes: instanced, triangles: Math.round(tris), drawCalls: renderer.info.render.calls,
      lights, geometries, materials, textures: renderer.info.memory.textures,
      pickables: pickables.length, fpsAverageMs: +fpsAvg.toFixed(2), pixelRatio: currentDpr, frame: frameCounter,
      viewport: [window.innerWidth, window.innerHeight],
    }
  }
  function projectPoint(p) {
    const v = new T.Vector3(p[0], p[1], p[2]).project(camera)
    const r = canvas.getBoundingClientRect()
    return { x: r.left + (v.x * .5 + .5) * r.width, y: r.top + (-v.y * .5 + .5) * r.height, xNorm: v.x * .5 + .5, yNorm: -v.y * .5 + .5 }
  }
  function pickAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect()
    const n = new T.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    return pickActionFromNdc(n)
  }
  function advance(seconds, step = 1 / 30) {
    const n = Math.max(1, Math.ceil(seconds / step))
    for (let i = 0; i < n; i++) { simTime += step; world.update?.(step, camera) }
    for (const r of wallRoots) if (r.userData.tallWall) r.scale.y = wallsLow ? 0.60 : 1
    world.update?.(0, camera)
    render(); syncUI()
  }
  function resetView() { setImmediate(resolveView('overview'), 'overview'); render() }
  window.studio = {
    setGalleryEco(enabled) { galleryEco = enabled; resize() },
    view: (id) => view(id, { immediate: true }),
    viewSmooth,
    rotate90, resetView,
    resetCamera: resetView,
    focusZone: (id) => { const v = ZONES[id]?.view; return v ? view(v, { immediate: false }) : false },
    aimCamera(eye, target, viewSize = null) {
      cancelTween(); if (autoOrbit) setAutoOrbit(false)
      camera.position.fromArray(eye); controls.target.fromArray(target)
      if (Number.isFinite(viewSize)) camera.zoom = BASE_HEIGHT / viewSize
      updateCameraFrustum(); controls.enabled = true; controls.update(); camera.updateMatrixWorld(true)
      activeView = null; syncViewUI(); render()
    },
    setAutoOrbit, setWallsLow, resize,
    setPostEnabled: (on) => { postEnabled = !!on; render() },
    get postEnabled() { return postEnabled },
    interact: performInteraction, resetRun: handleResetRun, resetWorld: handleResetRun,
    getSnapshot: () => world.getSnapshot?.(),
    getHint: () => world.getHint?.(),
    getWorld: () => world,
    getRenderState: () => ({ THREE: T, scene, camera, controls, renderer, composer, world, render, bloomPass }),
    getCamera: () => ({ position: camera.position.toArray(), target: controls.target.toArray(), zoom: camera.zoom, viewSize: BASE_HEIGHT / camera.zoom, activeView }),
    getView: () => activeView,
    project: projectPoint,
    pickAt,
    pickPoint: (action) => { const p = world.getPickPoint?.(action); return p ? projectPoint(p) : null },
    advance,
    get stats() { return stats() },
    showToast, openHelp, closeHelp,
    walkRoute: () => [],
    geometryIssues: () => world.geometryIssues?.() || [],
    updateMounts: () => {},
  }
  await new Promise(resolve => { const check = () => frameCounter > 2 ? resolve() : requestAnimationFrame(check); check() })
}
