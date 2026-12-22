// Interactive state machine for the five-step dungeon ritual plus chests, doors, torches and reset.
import { clamp, lerp, smooth, easeInOutCubic, easeOutBack, damp } from './dungeon-core.js'

export function createMechanisms(ctx) {
  const {
    T, scene, state, campRig, armoryRig, prisonRig, libraryRig, riverRig, treasureRig,
    chestRigs, chestKeys, chestTarget, chestActionMap, toastMsg, fireByAction,
    gate, portal, gem, guardians, keys,
  } = ctx
  const notify = (message, tone = 'info', duration = 3600) => { window.dispatchEvent(new CustomEvent('dungeon-toast', { detail: { message, tone, duration } })) }
  const secretBook = libraryRig.bookRig || libraryRig.group?.userData?.secretBookRig
  const keyRig = prisonRig.key
  const keyBase = new T.Vector3(keys.secret.pedestal[0], 0.10 + 1.32, keys.secret.pedestal[2])
  const slabBaseX = keys.secret.slabCenterX
  const bookBaseX = secretBook ? secretBook.x : keys.secret.bookPos[0]
  const bridge = state.bridge
  const chestCurrent = { camp: 0, armory: 0, library: 0, treasureA: 0, treasureB: 0, hero: 0 }
  const doorCurrent = { cellA: 0, cellB: 0, cellC: 0 }
  const trailHistory = []
  let trailClock = 0
  let lastTrailPos = new T.Vector3(9999, 9999, 9999)
  const rising = new T.Vector3()
  const tmp = new T.Vector3()
  const tmp2 = new T.Vector3()

  // set all state values to the initial "sleeping dungeon" configuration
  function hardReset() {
    state.campfire = true
    state.torches = { torchCamp: true, torchArmoryA: true, torchLibrary: true, torchCorridor: true }
    for (const [a, f] of Object.entries(fireByAction)) { f.target = 1; f.snap(1) }
    for (const r of chestRigs) { r.setOpen(0); r.open = 0 }
    for (const k of chestKeys) { chestCurrent[k] = chestTarget[k] = 0 }
    state.chests = { camp: 0, armory: 0, library: 0, treasureA: 0, treasureB: 0, hero: 0 }
    for (const k of ['cellA', 'cellB', 'cellC']) { doorCurrent[k] = 0 }
    state.doors = { cellA: 0, cellB: 0, cellC: 0 }
    for (const d of prisonRig.doors) { d.open = 0; d.target = 0; d.pivot.rotation.y = d.closedY }
    state.secret = { status: 'idle', time: 0, slab: 0, book: 0 }
    if (secretBook) { secretBook.group.position.x = bookBaseX; secretBook.glow.material.opacity = .22 }
    prisonRig.slab.position.x = slabBaseX
    prisonRig.slabHit.userData.enabled = true
    state.key = { status: 'hidden', time: 0 }
    keyRig.group.visible = true; keyRig.group.scale.setScalar(.0005); keyRig.group.position.copy(keyBase)
    keyRig.hit.userData.enabled = false; keyRig.light.intensity = 0; keyRig.glow.material.opacity = 0
    bridge.progress = 0; bridge.target = 0; bridge.status = 'up'
    riverRig.applyBridge(0, 0)
    riverRig.bridge.deckHit.userData.enabled = false
    state.gate = { status: 'locked', time: 0, open: 0, runesLit: 0, flash: 0, flashTime: 0, flashColor: '#ff4938' }
    gate.root.position.x = gate.base[0]
    gate.root.position.z = gate.base[2]
    gate.resetFlash(); gate.setOpen(0); gate.setRunes(0)
    state.portal = { power: 0, status: 'dormant', runesLit: 0, time: 0 }
    portal.power = 0; portal.setPower(0, 0); portal.setRunes(0, 0)
    state.gem = { status: 'hidden', time: 0 }
    gem.group.visible = false; gem.group.scale.setScalar(1); gem.light.intensity = 0
    for (const tp of gem.trailPts) { tp.sprite.visible = false; tp.sprite.material.opacity = 0 }
    trailHistory.length = 0
    for (const g of guardians) g.snap(0)
    for (const pr of treasureRig.pillarRigs) for (const m of pr.runes) m.color.copy(pr.dim)
    // ensure the view-level DOM refresh gets a clean hint immediately after reset
    window.dispatchEvent(new CustomEvent('dungeon-reset'))
  }

  function handleCampfire() {
    state.campfire = !state.campfire
    const on = state.campfire
    fireByAction.campfire.target = on ? 1 : 0
    return on ? toastMsg('篝火重新燃起，火星升入地牢的暗处。', 'gold') : toastMsg('篝火熄灭了，只剩铁锅与温热的余烬。', 'info')
  }
  function handleTorch(action) {
    const on = !state.torches[action]
    state.torches[action] = on
    fireByAction[action].target = on ? 1 : 0
    return on ? toastMsg('火把点亮了。', 'gold') : toastMsg('火把熄灭了。', 'info')
  }
  function handleChest(action) {
    const key = chestActionMap[action]
    if (!key) return toastMsg('这不是一个可以打开的箱子。', 'info')
    if (key === 'hero') return handleHeroChest()
    // The three small vault chests are behind the sealed gate.
    if ((key === 'treasureA' || key === 'treasureB') && state.gate.status !== 'open') {
      return toastMsg('封印石门还关着，宝箱只能隔着门缝远远望一眼。', 'warn')
    }
    const willOpen = chestTarget[key] < .5
    chestTarget[key] = willOpen ? 1 : 0
    state.chests[key] = chestTarget[key]
    const labels = { camp: ['营地补给箱', '补给箱已经打开。'], armory: ['军需箱', '军需箱已经打开。'], library: ['藏书箱', '藏书箱已经打开。'], treasureA: ['珍宝箱', '珍宝箱已经打开。'], treasureB: ['遗物箱', '遗物箱已经打开。'] }
    const row = labels[key] || ['宝箱', '']
    return toastMsg(willOpen ? row[1] : row[0] + '重新合上了。', willOpen ? 'gold' : 'info', 2500)
  }
  function handleHeroChest() {
    if (state.gate.status !== 'open') return toastMsg('封印石门还没打开——主宝箱在门后静静地等着。', 'warn')
    if (state.gem.status !== 'hidden') return toastMsg(state.portal.status === 'active' ? '能量宝石已经回到传送门中。' : '能量宝石正在完成它的旅程……', 'violet', 2600)
    // begin finale
    state.gem.status = 'rising'; state.gem.time = 0
    chestTarget.hero = 1; state.chests.hero = 1
    gem.group.visible = true; gem.group.position.copy(gem.start); gem.group.scale.setScalar(.16)
    gem.light.intensity = 1.5
    for (const tp of gem.trailPts) { tp.sprite.visible = false; tp.sprite.material.opacity = 0 }
    trailHistory.length = 0; trailClock = 0
    return toastMsg('主宝箱缓缓开启——一颗能量宝石从箱中升起。', 'gold', 3600)
  }
  function handleSecretBook() {
    if (state.secret.status === 'idle') {
      state.secret.status = 'pushing'; state.secret.time = 0
      return toastMsg('书脊上的符记亮了起来——红色机关书正被缓缓推出……', 'violet', 3300)
    }
    if (state.secret.status === 'revealed') return toastMsg('墙后的密道已经打开了。', 'info', 2200)
    return toastMsg('书架后的机关正在运转，稍候。', 'info', 2200)
  }
  function handleKey() {
    if (state.key.status === 'available') {
      state.key.status = 'collecting'; state.key.time = 0
      keyRig.hit.userData.enabled = false
      return toastMsg('金色钥匙飞入行囊。接着去河岸找机械拉杆吧。', 'gold', 3400)
    }
    if (state.key.status === 'collected') return toastMsg('金色钥匙已经收入行囊。', 'info', 2000)
    return toastMsg('壁龛里空无一物。', 'info', 1800)
  }
  function handleLever() {
    if (bridge.status === 'lowering' || bridge.status === 'raising') {
      return toastMsg('齿轮还在转动，等吊桥停稳后再扳动拉杆。', 'info', 2600)
    }
    if (bridge.status === 'up') {
      bridge.status = 'lowering'; bridge.target = 1
      return toastMsg('拉杆扳下。齿轮咬合，绞盘收紧，吊桥开始缓缓放下……', 'gold', 3300)
    }
    // down -> up
    bridge.status = 'raising'; bridge.target = 0
    return toastMsg('拉杆反向扳动。绞盘收紧铁链，吊桥正在升起……', 'info', 3100)
  }
  function gateMissing() {
    const missing = []
    if (state.key.status !== 'collected') missing.push('金色钥匙')
    if (bridge.status !== 'down') missing.push('放下的吊桥')
    return missing
  }
  function handleGate() {
    const status = state.gate.status
    if (status === 'open') return toastMsg('封印石门已经完全打开，主宝箱就在里面。', 'info', 2600)
    if (status === 'unlocking') return toastMsg('符文正在依次亮起，石门马上就会打开。', 'info', 2400)
    if (state.gate.flash > .12) return toastMsg('门锁只是震了一下——开启的条件还没有齐备。', 'warn', 2400)
    const missing = gateMissing()
    if (missing.length) {
      state.gate.flash = 1; state.gate.flashTime = 0; state.gate.flashColor = '#ff5545'
      gate.resetFlash()
      if (!state.gate._flashNote) {
        state.gate._flashNote = true
        return toastMsg('石门纹丝不动。还缺少：' + missing.join('、') + '。', 'warn', 3600)
      }
      return toastMsg('还缺少：' + missing.join('、') + '。', 'warn', 3200)
    }
    state.gate.status = 'unlocking'; state.gate.time = 0; state.gate.runesLit = 0
    gate.root.position.x = gate.base[0]; gate.root.position.z = gate.base[2]
    gate.resetFlash()
    return toastMsg('条件齐备！门上的符文依次亮起，沉重的锁轮开始旋转……', 'violet', 3800)
  }
  function handleCell(action) {
    if (!(action in state.doors)) return
    const willOpen = state.doors[action] < .5
    state.doors[action] = willOpen ? 1 : 0
    const d = prisonRig.doors.find(x => x.action === action)
    if (d) d.target = state.doors[action]
    return toastMsg(willOpen ? '铁栏门被推开了，铰链发出低低的吱呀声。' : '铁栏门重新合上了。', willOpen ? 'cool' : 'info', 2300)
  }
  function handleSecretWall() {
    if (state.secret.status === 'revealed') return toastMsg('密道已经打开了，金色钥匙曾经就在里面。', 'info', 2400)
    if (state.secret.status !== 'idle') return toastMsg('墙后传来石块挪动的声音……', 'info', 2000)
    return toastMsg('这块石墙后似乎有微弱的风声……图书馆里也许有线索。', 'cool', 3400)
  }
  function interact(action) {
    if (!action) return null
    if (action === 'campfire') return handleCampfire()
    if (action.startsWith('torch')) return handleTorch(action)
    if (action in chestActionMap) return handleChest(action)
    if (action.startsWith('cell')) return handleCell(action)
    if (action === 'secretBook') return handleSecretBook()
    if (action === 'secretWall') return handleSecretWall()
    if (action === 'goldenKey') return handleKey()
    if (action === 'bridgeLever') return handleLever()
    if (action === 'drawbridge') {
      if (bridge.status === 'down') return toastMsg('吊桥已经平稳地架在河面上。', 'info', 2200)
      if (bridge.status === 'up') return toastMsg('桥面被铁链高高吊起——去扳动西岸的机械拉杆吧。', 'cool', 2800)
      return toastMsg('吊桥正在移动，铁链绷得紧紧的。', 'info', 2200)
    }
    if (action === 'treasureGate') return handleGate()
    if (action === 'heroChest') return handleHeroChest()
    return toastMsg('这里没有可以操作的机关。', 'info', 1800)
  }

  function startRevealKey() {
    state.secret.status = 'revealed'; state.secret.slab = 1; state.secret.time = 0
    prisonRig.slab.position.x = slabBaseX - keys.secret.slideBy
    prisonRig.slabHit.userData.enabled = false
    state.key.status = 'available'; state.key.time = 0
    keyRig.group.visible = true; keyRig.group.position.copy(keyBase); keyRig.group.scale.setScalar(.001)
    keyRig.hit.userData.enabled = true
    notify('石墙向侧面滑开，露出一条隐藏通道——里面有金色的光。', 'gold', 4200)
    window.dispatchEvent(new CustomEvent('dungeon-focus', { detail: { view: 'cells' } }))
  }

  function resetRun() {
    hardReset()
    return toastMsg('全部机关已重置。篝火重燃，冒险可以重新开始。', 'gold', 3200)
  }

  function update(dt, t) {
    // ---- secret book + sliding wall + key pickup
    const sec = state.secret
    if (sec.status === 'pushing') {
      sec.time += dt
      sec.book = easeInOutCubic(clamp(sec.time / 0.95))
      if (sec.book >= 1) { sec.book = 1; sec.status = 'sliding'; sec.time = 0; notify('书架深处传来齿轮轻响——监牢旁的石墙正在滑动……', 'violet', 3300) }
    } else if (sec.status === 'sliding') {
      sec.time += dt
      sec.slab = easeInOutCubic(clamp(sec.time / 1.9))
      if (sec.slab >= 1) startRevealKey()
    }
    if (secretBook) {
      const bx = bookBaseX + sec.book * secretBook.push
      secretBook.group.position.x = bx
      const p = sec.status === 'idle' ? 0 : sec.book
      secretBook.glow.material.opacity = sec.status === 'revealed' ? .34 : .2 + .16 * Math.sin(t * 1.8) * (sec.status === 'idle' ? 1 : p)
      secretBook.runeMat.color.set('#ffd27b').multiplyScalar(sec.status === 'idle' ? 1.45 + .22 * Math.sin(t * 2.1) : 2.0)
    }
    // slab is positioned relative to the secret facade, animated from x base to base - slideBy.
    prisonRig.slab.position.x = slabBaseX - keys.secret.slideBy * sec.slab
    if (sec.status === 'revealed') {
      // key bobbing and glow while it waits to be collected
      if (state.key.status === 'available') {
        state.key.time += dt
        const gt = state.key.time
        keyRig.group.visible = true
        keyRig.group.position.set(keyBase.x, keyBase.y + Math.sin(t * 2.25) * .055, keyBase.z)
        keyRig.group.scale.setScalar(Math.max(.001, easeOutBack(clamp(gt / .7))))
        keyRig.spin.rotation.y = t * 1.25
        keyRig.spin.rotation.z = Math.sin(t * .9) * .09
        keyRig.light.intensity = 2.0 + .45 * Math.sin(t * 2.4)
        keyRig.glow.material.opacity = .42 + .13 * Math.sin(t * 2.1)
      }
    }
    if (state.key.status === 'collecting') {
      state.key.time += dt
      const u = clamp(state.key.time / .95)
      keyRig.group.position.set(keyBase.x, keyBase.y + easeInOutCubic(u) * 1.2, keyBase.z)
      keyRig.spin.rotation.y = t * 9.5; keyRig.spin.rotation.z = u * 2.4
      keyRig.group.scale.setScalar(Math.max(.001, (1 - smooth(u)) * (1 + .18 * Math.sin(u * Math.PI))))
      keyRig.light.intensity = (1 - u) * 2.6; keyRig.glow.material.opacity = (1 - u) * .52
      if (u >= 1) {
        state.key.status = 'collected'; keyRig.group.visible = false; keyRig.group.scale.setScalar(.001)
        keyRig.light.intensity = 0; keyRig.hit.userData.enabled = false
        notify('金色钥匙已收入行囊。去河岸扳动拉杆，把吊桥放下吧。', 'gold', 3700)
      }
    }

    // ---- bridge mechanics
    if (bridge.status === 'lowering') {
      bridge.progress = Math.min(1, bridge.progress + dt / 2.9)
      if (bridge.progress >= 1) {
        bridge.progress = 1; bridge.status = 'down'
        notify('吊桥稳稳落在宝藏室门前。现在可以走向封印石门了。', 'gold', 3600)
      }
    } else if (bridge.status === 'raising') {
      bridge.progress = Math.max(0, bridge.progress - dt / 2.5)
      if (bridge.progress <= 0) { bridge.progress = 0; bridge.status = 'up'; notify('吊桥已重新升起，用铁链悬在西岸。', 'info', 2800) }
    }
    riverRig.applyBridge(bridge.progress, t)
    riverRig.bridge.deckHit.userData.enabled = bridge.status === 'down' && bridge.progress > .99

    // ---- ordinary chests (smoothed lid hinging)
    for (let i = 0; i < chestRigs.length; i++) {
      const k = chestKeys[i], rig = chestRigs[i]
      const target = chestTarget[k]
      const speed = k === 'hero' ? 2.8 : 6.5
      chestCurrent[k] = damp(chestCurrent[k], target, speed, dt)
      if (Math.abs(chestCurrent[k] - target) < .002) chestCurrent[k] = target
      rig.setOpen(chestCurrent[k])
    }
    // ---- cell doors (smoothed hinged swings)
    for (const d of prisonRig.doors) {
      const target = state.doors[d.action] || 0
      doorCurrent[d.action] = damp(doorCurrent[d.action], target, 5.0, dt)
      if (Math.abs(doorCurrent[d.action] - target) < .001) doorCurrent[d.action] = target
      d.open = doorCurrent[d.action]
      d.pivot.rotation.y = lerp(d.closedY, d.openY, smooth(d.open))
    }

    // ---- gate error feedback flash
    if (state.gate.flash > 0) {
      state.gate.flashTime += dt
      const left = Math.max(0, 1 - state.gate.flashTime / 1.0)
      state.gate.flash = left
      gate.flashLock(state.gate.flashColor, left, state.gate.flashTime)
      gate.root.position.x = gate.base[0] + Math.sin(state.gate.flashTime * 54) * .018 * left
      if (left <= 0) {
        state.gate.flash = 0
        gate.resetFlash(); gate.root.position.x = gate.base[0]; gate.root.position.z = gate.base[2]
      }
    }
    // ---- gate unlocking sequence
    if (state.gate.status === 'unlocking') {
      state.gate.time += dt
      const gt = state.gate.time
      const lit = clamp((gt - .18) / .21, 0, 12)
      state.gate.runesLit = lit
      gate.setRunes(lit, 1)
      gate.lockMat.emissive.set('#9078ff'); gate.lockMat.emissiveIntensity = .7 + .45 * Math.sin(gt * 8.5)
      gate.gateLight.color.set('#9b84ff')
      gate.lockWheel.rotation.z = easeInOutCubic(clamp(gt / 2.45)) * TAU_2 * 2.15
      gate.root.position.x = gate.base[0] + Math.sin(gt * 38) * .0045 * (1 - clamp(gt / 2.5))
      const op = easeInOutCubic(clamp((gt - 2.45) / 2.15))
      state.gate.open = op
      gate.setOpen(op)
      gate.setRunes(12, 1)
      if (op >= 1) {
        state.gate.status = 'open'; state.gate.open = 1; gate.setOpen(1)
        gate.setRunes(12, 1)
        gate.lockMat.emissiveIntensity = 0
        gate.lockMat.emissive.set('#000000')
        gate.root.position.x = gate.base[0]; gate.root.position.z = gate.base[2]
        notify('封印石门完全敞开了。宝藏与沉睡的传送门就在前方。', 'violet', 4200)
      }
    }

    // ---- finale: gem rises, flies an arc, wakes portal runes
    const gm = state.gem
    if (gm.status === 'rising') {
      gm.time += dt
      const k = clamp(gm.time / 1.55)
      const rise = easeInOutCubic(k) * 1.18
      gem.group.visible = true
      gem.group.position.set(gem.start.x, gem.start.y + rise, gem.start.z)
      gem.group.rotation.y = t * 2.6; gem.group.rotation.z = Math.sin(t * 1.8) * .12
      gem.group.scale.setScalar(lerp(.18, 1.0, smooth(k)))
      gem.light.intensity = 1.0 + 1.25 * Math.sin(Math.min(1, k * 1.1) * Math.PI * .5)
      gem.glow.material.opacity = .35 + .25 * Math.sin(k * Math.PI)
      if (k >= 1) {
        gm.status = 'flying'; gm.time = 0
        rising.set(gem.start.x, gem.start.y + 1.18, gem.start.z)
        trailHistory.length = 0
        notify('能量宝石沿着优美的弧线，飞向符文传送门的中心……', 'violet', 3600)
      }
    } else if (gm.status === 'flying') {
      gm.time += dt
      const k = easeInOutCubic(clamp(gm.time / 2.55))
      const v = 1 - k
      // quadratic Bézier from the point where rising ended to the portal's centre
      tmp.set(0, 0, 0).addScaledVector(rising, v * v).addScaledVector(gem.ctrl, 2 * v * k).addScaledVector(gem.end, k * k)
      gem.group.position.copy(tmp)
      gem.group.rotation.y = t * 5.0 + k * 2.2; gem.group.rotation.x = k * .85
      gem.group.scale.setScalar(1.0 - .18 * Math.sin(k * Math.PI))
      gem.light.intensity = 1.35 + .35 * Math.sin(t * 5.2)
      if (k >= 1) {
        gm.status = 'arrived'; gm.time = 0
        gem.group.visible = false; gem.light.intensity = 0
        state.portal.status = 'activating'; state.portal.time = 0; state.portal.runesLit = 0; state.portal.power = 0
        portal.setPower(0.05, t); portal.setRunes(0, 1)
        notify('宝石与传送门共鸣——符文石开始逐一亮起！', 'violet', 3600)
      }
    }
    // magic trail sprites follow recent gem positions
    if (gm.status === 'rising' || gm.status === 'flying') {
      trailClock += dt
      if (trailClock > .045) {
        trailClock = 0
        if (gem.group.position.distanceToSquared(lastTrailPos) > .003) {
          lastTrailPos.copy(gem.group.position)
          trailHistory.unshift(gem.group.position.clone())
          if (trailHistory.length > gem.trailPts.length) trailHistory.length = gem.trailPts.length
        }
      }
    } else {
      if (trailHistory.length) trailHistory.pop()
    }
    for (let i = 0; i < gem.trailPts.length; i++) {
      const tp = gem.trailPts[i]
      if (i < trailHistory.length && (gm.status === 'rising' || gm.status === 'flying')) {
        tp.pos.copy(trailHistory[i]); tp.sprite.visible = true
        tp.sprite.position.set(tp.pos.x + Math.sin(t * 2.7 + i) * .04, tp.pos.y + Math.cos(t * 2.2 + i * 1.3) * .05, tp.pos.z + .12)
        tp.sprite.material.opacity = .48 * (1 - i / gem.trailPts.length)
        tp.sprite.scale.setScalar(.46 - i * .023)
      } else {
        tp.sprite.visible = false; tp.sprite.material.opacity = 0
      }
    }

    // ---- portal activation
    if (state.portal.status === 'activating') {
      state.portal.time += dt
      const pt = state.portal.time
      const total = 3.9
      const lit = clamp(pt / .19, 0, 12)
      state.portal.runesLit = lit
      const power = easeInOutCubic(clamp((pt - .12) / 3.45))
      state.portal.power = power
      portal.power = power
      portal.setRunes(lit, .9 + .15 * Math.sin(t * 2.3))
      // pulse column & guardian energies as the portal comes alive
      if (pt >= total) {
        state.portal.status = 'active'; state.portal.power = 1; state.portal.runesLit = 12
        portal.power = 1; portal.setRunes(12, 1)
        notify('传送门苏醒了！整座地牢的符文重获魔力。按 M 可以重置全部机关。', 'violet', 5200)
        window.dispatchEvent(new CustomEvent('dungeon-complete'))
      }
    } else if (state.portal.status === 'active') {
      portal.power = 1
      portal.setRunes(12, .95 + .1 * Math.sin(t * 2.0))
    } else if (state.portal.status === 'dormant') {
      portal.power = 0
      portal.setRunes(0, 1)
    }
    // keep portal's rune activation power available before portal.update runs in the frame
    portal.setPower(portal.power, t)
  }

  const TAU_2 = Math.PI * 2
  hardReset()
  // attach the hook so the renderer can display update-driven toast messages
  ctx.notify = notify
  return { interact, resetRun, update, notify }
}
