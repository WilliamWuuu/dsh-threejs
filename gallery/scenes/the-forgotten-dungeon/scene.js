// The Forgotten Dungeon — scene assembly, lighting, animation loop and mechanism state machine.
import * as THREE from 'three'
import { createCore, batchStatic, clamp, lerp, smooth, easeOutBack, makeCanvasTexture } from './dungeon-core.js'
import { buildArchitecture } from './dungeon-architecture.js'
import { ZONES, RIVER, TREASURE, BRIDGE, SECRET, CIRCULATION } from './dungeon-layout.js'
import { buildCamp, buildArmory, buildCorridor } from './dungeon-camp-armory.js'
import { buildPrison, buildLibrary } from './dungeon-prison-library.js'
import { buildRiver } from './dungeon-river.js'
import { buildTreasure } from './dungeon-treasure.js'
import { createDustField, makeGlowSprite } from './dungeon-fx.js'
import { buildGrotto } from './dungeon-grotto.js'

function createSky(scene) {
  const geo = new THREE.SphereGeometry(95, 32, 18)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      cTop: { value: new THREE.Color('#0b1525') }, cMid: { value: new THREE.Color('#18263b') },
      cBottom: { value: new THREE.Color('#04070d') }, cGlow: { value: new THREE.Color('#304568') },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cBottom; uniform vec3 cGlow; varying vec3 vDir;
      float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){
        vec3 d=normalize(vDir);
        float h=clamp(d.y*.5+.5,0.,1.);
        vec3 col=mix(cBottom,cMid,smoothstep(.08,.52,h));
        col=mix(col,cTop,smoothstep(.5,.95,h));
        float halo=pow(clamp(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(.56,0.,.83))),0.,1.), 3.2)*(1.-smoothstep(.15,.68,abs(d.y-.08)));
        col += cGlow * halo * .52;
        // faint cool mist band behind the diorama
        float mist = smoothstep(.0,.45,h)*(1.-smoothstep(.36,.64,h)) * (.05+.05*sin(atan(d.z,d.x)*7.+d.y*30.));
        col += vec3(.11,.16,.24)*mist;
        vec3 cell=floor(d*170.);
        float st=hash(cell);
        float spark=smoothstep(.9945,1.,st)*smoothstep(.67,.9,h)*(1.-smoothstep(.9,1.,h));
        col += vec3(.5,.66,.9)*spark*.26;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const sky = new THREE.Mesh(geo, mat); sky.name = 'sky_dome'; sky.userData.sky = true; sky.frustumCulled = false
  scene.add(sky)
  return sky
}

function makeFlickerValue(t, phase) {
  return .5 + .22 * Math.sin(t * 6.7 + phase) + .15 * Math.sin(t * 13.1 + phase * 1.7) + .08 * Math.sin(t * 22.3 + phase * .5)
}

export async function buildScene({ THREE: T, scene, plan, kit, renderer, camera }) {
  const core = createCore(T)
  const { M } = core
  scene.fog = new T.FogExp2('#070c16', 0.0065)
  scene.background = new T.Color('#070b14')
  createSky(scene)

  const arch = buildArchitecture(scene, M)

  // Named scene roots — the plan object IDs map one-to-one to these groups.
  const groups = {}
  for (const id of ['camp', 'armory', 'prison', 'library', 'river', 'river_water', 'treasure_hall', 'portal', 'drawbridge', 'treasure_gate', 'secret_book', 'arcane_tome', 'golden_key', 'hero_chest', 'camp_chest', 'armory_chest', 'library_chest', 'guardian_statues']) {
    const g = new T.Group(); g.name = id; groups[id] = g; scene.add(g)
  }
  scene.getObjectByName('foundation').userData.sceneRole = 'rock'
  groups.river.userData.sceneRole = 'river'; groups.river_water.userData.sceneRole = 'water'; groups.drawbridge.userData.sceneRole = 'bridge'
  groups.secret_book.userData.sceneRole = 'book'; groups.arcane_tome.userData.sceneRole = 'book'
  groups.camp.userData.zoneId = 'camp'; groups.armory.userData.zoneId = 'armory'; groups.prison.userData.zoneId = 'prison'
  groups.library.userData.zoneId = 'library'; groups.river.userData.zoneId = 'river'; groups.treasure_hall.userData.zoneId = 'treasure'

  const ctx = { T, M, scene, groups, plan, arch, core }
  const campRig = buildCamp(ctx)
  const armoryRig = buildArmory(ctx)
  const prisonRig = buildPrison(ctx)
  const libraryRig = buildLibrary(ctx)
  const riverRig = buildRiver(ctx)
  const treasureRig = buildTreasure(ctx)
  const roomRigs = [campRig, armoryRig, prisonRig, libraryRig, riverRig, treasureRig]
  const corridorRig = buildCorridor(ctx); roomRigs.push(corridorRig)
  const grottoRig = buildGrotto(ctx); roomRigs.push(grottoRig)
  const fires = roomRigs.flatMap(r => r.fires || [])
  const wallRoots = [...arch.wallRoots, ...(treasureRig.walls || [])]

  // Soft atmospheric motes — cool dust through the whole diorama and violet motes clustered in the library.
  const dust = createDustField(scene, { count: 190, seed: 4, bounds: [-13.2, 5.5, -10.2, 13.8, 10.4], color: '#9cbbe0', size: .032, opacity: .28 })
  const arcaneMotes = createDustField(scene, { count: 90, seed: 9, bounds: [-3.0, 3.3, 2.0, 2.6, 9.0], color: '#c2a1ff', size: .05, opacity: .52, magic: true })
  const vaultMotes = createDustField(scene, { count: 70, seed: 15, bounds: [6.8, 4.4, 0.8, 13.0, 7.6], color: '#ffdd9e', size: .044, opacity: .42 })

  // Lighting rig: one shadow-casting cool key, cool camera-side rim, very gentle warm bounce and zone practicals.
  const hemi = new T.HemisphereLight('#a7bfe4', '#1b1628', 0.46)
  scene.add(hemi)
  const key = new T.DirectionalLight('#e6edff', 1.65)
  key.position.set(13, 26, 16); key.target.position.set(0, 0.1, 0.2)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = -22.5; key.shadow.camera.right = 22.5; key.shadow.camera.top = 20.5; key.shadow.camera.bottom = -20.5
  key.shadow.camera.near = 1; key.shadow.camera.far = 72
  key.shadow.bias = -0.0005; key.shadow.normalBias = 0.032; key.shadow.radius = 3.0
  scene.add(key, key.target)
    const rim = new T.DirectionalLight('#7b9fd1', 0.46); rim.position.set(14, 7, 17); rim.target.position.set(0, -0.5, 0); scene.add(rim, rim.target)

  // ---------------------------------------------------------------------------------- interactions / state
  // Imported lazily from the mechanism module (keeps the V1–V4 visual layers readable).
  let mechanisms = null

  const debug = { dust, arcaneMotes, vaultMotes, wallRoots, fires }

  // Prepare batched static geometry after all rooms exist. Interactive/dynamic branches are preserved
  // and batched separately inside their own rigid moving groups (door leaves, portal stones, chest lids, gears…).
  const batchResults = []
  for (const r of roomRigs) {
    try { batchResults.push({ zone: r.zone, ...batchStatic(r.group) }) } catch (err) { console.warn('Static batching failed for ' + r.zone, err) }
  }
  batchResults.push({ zone: 'foundation', ...batchStatic(scene.getObjectByName('foundation')) })
  function batchAllDynamic(root, label = 'dynamic') {
    const nodes = []
    const depth = (o) => { let d = 0; for (let n = o; n; n = n.parent) d++; return d }
    root.traverse(o => { if (o !== root && o.isGroup && o.userData.dynamic && !o.userData.noBatch) nodes.push(o) })
    nodes.sort((a, b) => depth(b) - depth(a))
    for (const n of nodes) {
      try { const res = batchStatic(n); if (res.removed) batchResults.push({ zone: label + ':' + (n.name || 'rig'), ...res }) } catch (err) { console.warn('Dynamic batch failed', n.name, err) }
    }
  }


  // Trim shadow-map draw calls: tiny decorative meshes stop casting once everything is merged.
  const _sbox = new T.Box3(), _ssize = new T.Vector3()
  let trimmedShadowCasters = 0
  scene.traverse(o => {
    if (!o.isMesh || !o.castShadow || o.isInstancedMesh || o.userData.pick) return
    _sbox.setFromObject(o); _sbox.getSize(_ssize)
    if (Math.max(_ssize.x, _ssize.y, _ssize.z) < 0.62) { o.castShadow = false; trimmedShadowCasters++ }
  })

  let elapsed = 0
  let raf = 0
  const state = {
    campfire: true, torches: { torchCamp: true, torchArmoryA: true, torchLibrary: true, torchCorridor: true },
    bridge: { progress: 0, target: 0, status: 'up', speed: 0.26 },
    secret: { status: 'idle', time: 0, slab: 0, book: 0 },
    key: { status: 'hidden', time: 0 },
    gate: { status: 'locked', time: 0, open: 0, runesLit: 0, flash: 0, flashTime: 0, flashColor: '#ff4938' },
    portal: { power: 0, status: 'dormant', runesLit: 0, time: 0 },
    gem: { status: 'hidden', time: 0, pos: new T.Vector3(), from: new T.Vector3(), to: new T.Vector3() },
    chests: { camp: 0, armory: 0, library: 0, treasureA: 0, treasureB: 0, hero: 0 },
    doors: { cellA: 0, cellB: 0, cellC: 0 },
    hover: null,
    hintsSeen: new Set(),
  }
  const chestRigs = [
    campRig.chests.camp, armoryRig.chests.armory, libraryRig.chests.library,
    treasureRig.chests.treasureA, treasureRig.chests.treasureB, treasureRig.heroChest,
  ]
  const chestKeys = ['camp', 'armory', 'library', 'treasureA', 'treasureB', 'hero']
  const chestTarget = { camp: 0, armory: 0, library: 0, treasureA: 0, treasureB: 0, hero: 0 }
  for (const c of chestRigs) c.setOpen(0)

  // Second batching pass: merge parts inside each rigid moving subgroup.
  for (const r of [...roomRigs.map(r => r.group), groups.portal, groups.drawbridge, groups.treasure_gate, groups.secret_book, groups.arcane_tome, groups.golden_key, groups.guardian_statues, groups.hero_chest, groups.river_water]) {
    try { batchAllDynamic(r, r.name); } catch (err) { console.warn('Dynamic pass failed for ' + r.name, err) }
  }
  for (const c of chestRigs) { batchAllDynamic(c.group, 'chest'); batchStatic(c.group) }
  for (const tr of roomRigs.flatMap(r => r.torches || [])) batchStatic(tr.root)
  for (const w of wallRoots) batchStatic(w)
  for (const gr of treasureRig.guardians) batchStatic(gr.group)
  for (const r of [groups.portal, groups.drawbridge, groups.treasure_gate, groups.secret_book, groups.arcane_tome, groups.golden_key, groups.hero_chest, groups.river_water, arch.walls, arch.arches, arch.floors]) {
    if (r) { try { batchStatic(r) } catch (err) { console.warn('Root batch failed', r.name, err) } }
  }

  // Fire, glow and hidden object initial state.
  for (const f of fires) { f.target = 1; f.snap(1) }
  campRig.chests.camp.setOpen(0); groups.arcane_tome.userData.dynamic = true
  prisonRig.key.group.visible = true; prisonRig.key.group.scale.setScalar(.0005)
  prisonRig.key.hit.userData.enabled = false
  treasureRig.gem.group.visible = false
  treasureRig.gate.setOpen(0)
  treasureRig.gate.setRunes(0)
  treasureRig.portal.setRunes(0); treasureRig.portal.setPower(0, 0)
  riverRig.applyBridge(0, 0)
  riverRig.bridge.deckHit.userData.enabled = false

  // Hover ring and soft halo for interactable objects.
  const hoverRing = new T.Mesh(new T.TorusGeometry(.5, .022, 6, 40), new T.MeshBasicMaterial({ color: new T.Color('#ffd98f').multiplyScalar(2.0), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }))
  hoverRing.rotation.x = Math.PI / 2; hoverRing.visible = false; hoverRing.renderOrder = 8; scene.add(hoverRing)
  const hoverHalo = makeGlowSprite('#ffd88f', 1.5, 0); hoverHalo.visible = false; scene.add(hoverHalo)

  const labelMap = {
    campfire: '篝火 · 点燃 / 熄灭', torchCamp: '营地火把 · 点燃 / 熄灭', torchArmoryA: '武器库火把 · 点燃 / 熄灭', torchLibrary: '图书馆火把 · 点燃 / 熄灭', torchCorridor: '走廊火把 · 点燃 / 熄灭',
    campChest: '营地补给箱 · 打开 / 合上', armoryChest: '军需箱 · 打开 / 合上', libraryChest: '藏书箱 · 打开 / 合上',
    treasureChestA: '珍宝箱 · 打开 / 合上', treasureChestB: '遗物箱 · 打开 / 合上', heroChest: '主宝箱 · 打开', secretBook: '红色机关书 · 抽出机关', goldenKey: '金色钥匙 · 拾取', secretWall: '石墙 · 仔细查看',
    bridgeLever: '吊桥拉杆 · 放下 / 收起吊桥', drawbridge: '吊桥 · 查看机关', treasureGate: '封印石门 · 开启', cellA: '牢门 I · 推开 / 关上', cellB: '牢门 II · 推开 / 关上', cellC: '牢门 III · 推开 / 关上',
  }
  const actionPickables = []
  scene.traverse(o => { if (o.userData.pick && o.userData.interact) { actionPickables.push(o) } })
  function pickPointFor(action) {
    let best = null
    for (const o of actionPickables) {
      if (o.userData.interact !== action) continue
      // If several proxies exist for the same action (gate leaves + lock), average their world bounds centre.
      const b = new T.Box3().setFromObject(o); if (b.isEmpty()) continue
      const c = b.getCenter(new T.Vector3())
      if (!best) best = { sum: c.clone(), n: 1 }
      else { best.sum.add(c); best.n++ }
    }
    return best ? best.sum.divideScalar(best.n).toArray() : null
  }
  // Hover presentation helper (the viewer calls this on pointer move).
  function setHover(action) {
    state.hover = action || null
    if (!action) { hoverRing.visible = false; hoverHalo.visible = false; return }
    const anchor = anchorForAction(action)
    if (!anchor) return
    hoverRing.position.copy(anchor); hoverRing.position.y = anchor.y - .05
    hoverHalo.position.copy(anchor); hoverHalo.position.z += .12
    hoverRing.visible = true; hoverHalo.visible = true
  }
  function anchorForAction(action) {
    const pp = pickPointFor(action)
    if (pp) return new T.Vector3(pp[0], pp[1], pp[2])
    if (action === 'campfire') return new T.Vector3(-8.35, ZONES.camp.y + .55, 7.02)
    if (action === 'torchCamp') return new T.Vector3(-12.42, 1.98, 4.55)
    if (action === 'torchArmoryA') return new T.Vector3(-12.36, 2.24, -6.4)
    if (action === 'torchLibrary') return new T.Vector3(-1.28, 2.3, 1.57)
    if (action === 'torchCorridor') return new T.Vector3(-5.42, 2.07, .5)
    if (action === 'secretBook') return new T.Vector3(prisonRig.key ? -2.84 : -2.8, 1.78, 2.42)
    if (action === 'goldenKey') return new T.Vector3(SECRET.pedestal[0], ZONES.prison.y + 1.34, SECRET.pedestal[2])
    if (action === 'bridgeLever') return new T.Vector3(BRIDGE.lever.x, BRIDGE.lever.y + .72, BRIDGE.lever.z)
    if (action === 'drawbridge') return new T.Vector3(BRIDGE.hingeX + 1.85, BRIDGE.y + .3, BRIDGE.z)
    if (action === 'treasureGate') return new T.Vector3(TREASURE.gate.x, TREASURE.y + 1.35, TREASURE.gate.z + .4)
    if (action === 'heroChest') return new T.Vector3(TREASURE.heroChest.x, TREASURE.y + .9, TREASURE.heroChest.z)
    const c = chestRigs.find(r => r.action === action)
    if (c) return c.group.getWorldPosition(new T.Vector3()).add(new T.Vector3(0, .55, 0))
    if (action.startsWith('cell')) { const d = prisonRig.doors.find(dd => dd.action === action); if (d) return d.pivot.localToWorld(new T.Vector3(.35, .8, 0)) }
    if (action === 'secretWall') return new T.Vector3(SECRET.slabCenterX, ZONES.prison.y + 1.1, SECRET.slabFrontZ || SECRET.slabZ + .1)
    return pickPointFor(action) ? new T.Vector3(...pickPointFor(action)) : null
  }
  const chestActionMap = { campChest: 'camp', armoryChest: 'armory', libraryChest: 'library', treasureChestA: 'treasureA', treasureChestB: 'treasureB', heroChest: 'hero' }

  function toastMsg(text, tone = 'info') { return { message: text, tone } }

  function getHint() {
    if (state.portal.status === 'active') return '传送门已经苏醒。按 M 可重置全部机关，再体验一遍。'
    if (state.portal.status === 'activating') return '符文逐一亮起，能量漩涡正在传送门环中成形……'
    if (state.gem.status === 'rising') return '能量宝石正从主宝箱中缓缓升起……'
    if (state.gem.status === 'flying') return '能量宝石正沿着弧线飞向传送门中心……'
    if (state.gate.status === 'unlocking') return '符文逐一亮起，厚重的石门正在缓缓打开……'
    if (state.gate.status === 'open') return '打开主宝箱，让能量宝石回到传送门中心。'
    if (state.secret.status !== 'revealed' && state.key.status === 'hidden') return '图书馆西侧书架上，有一本带金色符记的红色书。'
    if (state.key.status === 'available') return '暗门已经打开，点击壁龛里发光的金色钥匙。'
    if (state.key.status === 'collecting') return '金钥已收入行囊。接着去河边找机械拉杆。'
    if (state.key.status === 'collected' && state.bridge.status === 'up') return '去河岸扳动机械拉杆，把吊桥放到宝藏室门前。'
    if (state.key.status === 'collected' && state.bridge.status !== 'down' && state.bridge.status !== 'up') return '齿轮与绞盘正在转动，吊桥缓缓移动……'
    if (state.key.status === 'collected' && state.bridge.status === 'down') return '金钥与吊桥都已就绪——去开启宝藏室的封印石门。'
    if (state.key.status === 'hidden' && state.bridge.status === 'down') return '吊桥已放下，但石门还需要一把金色钥匙。'
    return '点击场景里的篝火、红书与拉杆，看看这座地牢藏着什么。'
  }
  function getSnapshot() {
    const s = state
    const steps = {
      key: s.key.status === 'collected' ? 'done' : (s.key.status === 'available' || s.key.status === 'collecting') ? 'active' : 'locked',
      bridge: s.bridge.status === 'down' ? 'done' : (s.bridge.status === 'lowering' || s.bridge.status === 'raising') ? 'active' : 'locked',
      gate: s.gate.status === 'open' ? 'done' : s.gate.status === 'unlocking' ? 'active' : 'locked',
      portal: s.portal.status === 'active' ? 'done' : (s.portal.status === 'activating' || s.gem.status === 'rising' || s.gem.status === 'flying') ? 'active' : 'locked',
    }
    return { key: s.key.status, bridge: s.bridge.status, gate: s.gate.status, portal: s.portal.status, steps, hint: getHint() }
  }

  // Wire the mechanism state machine (V5) from a separate module to keep scene assembly legible.
  // It owns the click actions, timers/tweens, reset, and per-frame state transitions.
  let interact = () => toastMsg('机关尚未就绪')
  let resetRun = () => toastMsg('全部机关已重置')
  let updateMechanisms = () => {}
  let noticeSink = null

  // helper map for mechanisms
  const mechanismCtx = {
    T, scene, state, campRig, armoryRig, prisonRig, libraryRig, riverRig, treasureRig, roomRigs,
    chestRigs, chestKeys, chestTarget, chestActionMap, fires, toastMsg, anchorForAction,
    fireByAction: {
      campfire: campRig.campFire, torchCamp: campRig.torches[0].fire, torchArmoryA: armoryRig.torches[0].fire,
      torchLibrary: libraryRig.torches[0].fire, torchCorridor: corridorRig.torches[0].fire,
    },
    gate: treasureRig.gate, portal: treasureRig.portal, gem: treasureRig.gem, guardians: treasureRig.guardians,
    keys: { secret: SECRET, bridge: BRIDGE, treasure: TREASURE },
    notify: (message, tone = 'info', duration = 3600) => { if (noticeSink) noticeSink(message, tone, duration) },
  }
  try {
    const mod = await import('./dungeon-mechanisms.js')
    mechanisms = mod.createMechanisms(mechanismCtx)
    interact = mechanisms.interact; resetRun = mechanisms.resetRun; updateMechanisms = mechanisms.update
  } catch (err) {
    if (!String(err?.message || '').includes('dungeon-mechanisms')) console.error('Mechanism module failed', err)
  }

  // Tone map the dynamic world.
  function update(dt, time) {
    elapsed += dt
    const t = elapsed
    if (mechanisms) updateMechanisms(dt, t)
    for (const f of fires) f.update(dt, t)
    libraryRig.update?.(dt, t)
    treasureRig.update?.(dt, t)
    riverRig.update(dt, t, state.bridge.progress)
    grottoRig.update(dt, t)
    dust.update(t); arcaneMotes.update(t); vaultMotes.update(t)
    // hovering pulse ring
    if (hoverRing.visible) {
      const k = .85 + .15 * Math.sin(t * 5.2)
      hoverRing.scale.setScalar(k); hoverRing.material.opacity = .42 + .16 * Math.sin(t * 4.3)
      hoverHalo.scale.setScalar(1.45 * k); hoverHalo.material.opacity = .12 + .05 * Math.sin(t * 3.3)
      hoverRing.rotation.z = t * .35
    }
  }

  // Correct depths after batched merges & static flags.
  scene.updateMatrixWorld(true)
  function stats() {
    const out = { meshes: 0, instanced: 0, tris: 0, lights: 0 }
    scene.traverse(o => {
      if (o.isLight) out.lights++
      if (!o.isMesh) return
      out.meshes++; if (o.isInstancedMesh) out.instanced++
      const g = o.geometry, count = g?.index ? g.index.count : (g?.attributes?.position?.count || 0)
      out.tris += count / 3 * (o.isInstancedMesh ? o.count : 1)
    })
    return { ...out, triangles: Math.round(out.tris), staticBatch: batchResults }
  }

  return {
    update, scene, state, debug, mechanisms, groups: roomRigs,
    interact: (action) => interact(action),
    resetRun: () => resetRun(),
    getSnapshot, getHint, setHover, getInteractLabel: (a) => labelMap[a] || '点击互动',
    getPickPoint: pickPointFor,
    getWallRoots: () => wallRoots,
    setNoticeSink(fn) { noticeSink = fn },
    stats, core, arch,
  }
}
