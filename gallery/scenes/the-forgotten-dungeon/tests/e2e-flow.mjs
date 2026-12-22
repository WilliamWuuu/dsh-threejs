import { chromium } from 'playwright-core'
import fs from 'node:fs'
fs.mkdirSync('test-artifacts', { recursive: true })
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal','--enable-webgl','--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const logs = []
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type().toUpperCase() + ': ' + m.text().slice(0, 400)) })
page.on('pageerror', e => logs.push('PAGEERROR: ' + e.message))
await page.goto(BASE + '/?hud=1', { waitUntil: 'load' })
await page.waitForFunction(() => window.studio && document.body.classList.contains('ready'), null, { timeout: 30000 })
await page.waitForTimeout(800)
const results = []
const log = (label, v) => { results.push({ label, v }); console.log(label + ' ' + JSON.stringify(v)) }
const snap = () => page.evaluate(() => window.studio.getSnapshot())
const worldState = () => page.evaluate(() => { const s = window.studio.getWorld().state; return { secret: s.secret.status, key: s.key.status, bridge: s.bridge.status, progress: +s.bridge.progress.toFixed(3), gate: s.gate.status, open: +s.gate.open.toFixed(2), portal: s.portal.status, power: +s.portal.power.toFixed(2), gem: s.gem.status, chests: s.chests, campfire: s.campfire, torches: s.torches, doors: s.doors } })
const adv = async (sec) => { await page.evaluate(s => window.studio.advance(s), sec); await page.waitForTimeout(120) }
const toastText = () => page.locator('#toast').textContent()
async function clickAtPoint(p, opts = {}) { await page.mouse.click(p.x, p.y, opts); await page.waitForTimeout(opts.wait || 180) }
async function pickAndClick(action, opts = {}) {
  const p = await page.evaluate(a => window.studio.pickPoint(a), action)
  if (!p) throw new Error('pickPoint null for ' + action)
  const picked = await page.evaluate(({ a, p }) => ({ pick: window.studio.pickAt(p.x, p.y), action: a }), { a: action, p })
  if (picked.pick !== action) console.log('WARN pick mismatch', picked)
  await clickAtPoint(p, opts); return { p, picked }
}
const dock = async (view) => { await page.locator(`[data-view="${view}"]`).click(); await page.waitForTimeout(1400) }
const check = (name, cond, extra) => { if (!cond) { log('FAIL_' + name, extra || {}); throw new Error('assert failed: ' + name) } else log('PASS_' + name, extra || true) }

// 0. initial
check('initial_dormant', (await snap()).portal === 'dormant' && (await snap()).key === 'hidden')

// 1. early gate failure + error feedback
await dock('treasure')
let before = await worldState()
let r = await pickAndClick('treasureGate')
check('early_gate_clicked', (await page.locator('#toast').textContent()).includes('还缺少'), { toast: await toastText() })
check('early_gate_locked', (await worldState()).gate === 'locked')
await page.waitForTimeout(180); await page.screenshot({ path: 'test-artifacts/e2e_gate_locked_feedback.png' })
await adv(1.2)
check('gate_flash_clears', await page.evaluate(() => window.studio.getWorld().state.gate.flash === 0))
check('vault_chest_blocked', (await page.evaluate(() => window.studio.interact('treasureChestA'))).message.includes('石门还关着'))

// 2. red book -> sliding wall -> auto focus cells -> key pickup
await dock('library')
await pickAndClick('secretBook', { wait: 250 })
check('book_starts_mechanism', (await worldState()).secret === 'pushing')
await adv(1.15); check('wall_is_sliding', ['sliding', 'revealed'].includes((await worldState()).secret), await worldState())
await adv(2.2); check('secret_revealed', (await worldState()).secret === 'revealed' && (await worldState()).key === 'available', await worldState())
await page.waitForTimeout(1600) // camera auto-focus tween to the cells
check('auto_focus_cells', await page.evaluate(() => window.studio.getView()) === 'cells', await page.evaluate(() => window.studio.getView()))
check('key_pick_resolves', await page.evaluate(() => { const p = window.studio.pickPoint('goldenKey'); return p && window.studio.pickAt(p.x, p.y) }), { pick: await page.evaluate(() => { const p = window.studio.pickPoint('goldenKey'); return p && window.studio.pickAt(p.x, p.y) }) })
await page.screenshot({ path: 'test-artifacts/e2e_key_available.png' })
await pickAndClick('goldenKey', { wait: 220 })
check('key_collecting', (await worldState()).key === 'collecting')
await adv(1.2); check('key_collected', (await worldState()).key === 'collected' && (await page.evaluate(() => document.body.classList.contains('has-key'))), await snap())

// 3. bridge lever down / up / down (and blocked mid transition)
await dock('bridge')
let lp = await page.evaluate(() => { const p = window.studio.pickPoint('bridgeLever'); return p && { ...p, pick: window.studio.pickAt(p.x, p.y) } })
check('lever_pickable', lp && lp.pick === 'bridgeLever', lp)
await clickAtPoint(lp, { wait: 220 }); check('lever_starts_lowering', (await worldState()).bridge === 'lowering')
await adv(0.8); check('bridge_mid_lowering', (await worldState()).bridge === 'lowering' && (await worldState()).progress > 0.15 && (await worldState()).progress < 0.85, await worldState())
let midToast = await page.evaluate(() => window.studio.interact('bridgeLever'))
check('repeat_blocked_while_moving', midToast.message.includes('停稳') && (await worldState()).bridge === 'lowering', midToast)
await page.waitForTimeout(400); await page.screenshot({ path: 'test-artifacts/e2e_bridge_moving.png' })
await adv(2.5); check('bridge_down', (await worldState()).bridge === 'down' && (await worldState()).progress === 1, await snap())
await page.waitForTimeout(250); await page.screenshot({ path: 'test-artifacts/e2e_bridge_down.png' })
await pickAndClick('bridgeLever', { wait: 200 }); check('lever_reverses_up', (await worldState()).bridge === 'raising')
await adv(3.0); check('bridge_back_up', (await worldState()).bridge === 'up', await snap())
await pickAndClick('bridgeLever', { wait: 200 }); await adv(3.3); check('bridge_down_again', (await worldState()).bridge === 'down')

// 4. gate opens (real click)
await dock('treasure')
await pickAndClick('treasureGate', { wait: 220 }); check('gate_unlocking', (await worldState()).gate === 'unlocking', await toastText())
await adv(1.5); check('gate_runes_lighting', (await worldState()).gate === 'unlocking' && (await page.evaluate(() => window.studio.getWorld().state.gate.runesLit)) > 3 && (await worldState()).open < 0.2, await worldState())
await page.waitForTimeout(250); await page.screenshot({ path: 'test-artifacts/e2e_gate_unlocking.png' })
await adv(3.7); check('gate_open', (await worldState()).gate === 'open' && (await worldState()).open === 1, await snap())
check('gate_step_done', (await snap()).steps.gate === 'done')
// blocked hero chest while gate was closed already verified via direct early? do not repeat; proceed
await page.waitForTimeout(200); await page.screenshot({ path: 'test-artifacts/e2e_gate_open.png' })

// 5. hero chest -> gem flight -> portal activation
await pickAndClick('heroChest', { wait: 220 }); check('gem_rising', (await worldState()).gem === 'rising', await toastText())
await adv(1.75); check('gem_flying', (await worldState()).gem === 'flying', await worldState())
await page.waitForTimeout(350); await page.screenshot({ path: 'test-artifacts/e2e_gem_flying.png' })
await adv(2.7); check('portal_activating', (await worldState()).portal === 'activating' && (await worldState()).gem === 'arrived', await worldState())
await adv(1.8); await page.waitForTimeout(250); await page.screenshot({ path: 'test-artifacts/e2e_portal_igniting.png' })
await adv(2.4); check('portal_active', (await worldState()).portal === 'active' && (await worldState()).power > 0.98, await snap())
check('all_steps_done', Object.values((await snap()).steps).every(v => v === 'done'), (await snap()).steps)
check('journal_complete_ui', await page.evaluate(() => document.body.classList.contains('portal-awake') && document.querySelectorAll('.step[data-state="done"]').length === 4 && document.querySelector('#journalProgress').style.width === '100%'))
await page.waitForTimeout(500); await page.screenshot({ path: 'test-artifacts/e2e_portal_active_hud.png' })
log('final_flow', await snap())

// 6. reset through real UI button and verify dormant
await page.locator('#resetRun').click(); await page.waitForTimeout(450)
check('reset_snapshot', JSON.stringify(await snap()) === JSON.stringify({ key:'hidden', bridge:'up', gate:'locked', portal:'dormant', steps:{key:'locked',bridge:'locked',gate:'locked',portal:'locked'}, hint:'图书馆西侧书架上，有一本带金色符记的红色书。' }), await snap())
let ws = await worldState(); check('reset_world', ws.secret === 'idle' && ws.key === 'hidden' && ws.bridge === 'up' && ws.gate === 'locked' && ws.portal === 'dormant' && ws.gem === 'hidden', ws)
check('reset_journal_ui', await page.evaluate(() => !document.body.classList.contains('portal-awake') && !document.body.classList.contains('has-key') && document.querySelectorAll('.step[data-state="done"]').length === 0))
check('reset_fires_restored', await page.evaluate(() => { const w = window.studio.getWorld(); return w.state.campfire === true && w.state.torches.torchCamp === true && w.groups[0].campFire.target === 1 && w.groups[3].torches[0].fire.target === 1 }))

// 7. second complete run after reset using studio API + advance
const direct = async (action) => page.evaluate(a => { const r = window.studio.interact(a); return r && r.message || r }, action)
await direct('secretBook'); await adv(3.4); await direct('goldenKey'); await adv(1.1); await direct('bridgeLever'); await adv(3.2); await direct('treasureGate'); await adv(5.2); await direct('heroChest'); await adv(8.2)
check('second_run_completes', (await worldState()).portal === 'active' && Object.values((await snap()).steps).every(v => v === 'done'), await snap())
await page.locator('#resetRun').click(); await page.waitForTimeout(350)

// 8. periphery interactions (real clicks): campfire, torch, camp chest, cell door, bookshelf chest, key hidden wall
await dock('camp')
await pickAndClick('campfire', { wait: 220 }); check('campfire_off', (await worldState()).campfire === false)
await adv(0.7); check('campfire_light_dims', await page.evaluate(() => window.studio.getWorld().groups[0].campFire.power < 0.2))
await pickAndClick('campfire', { wait: 200 }); check('campfire_on', (await worldState()).campfire === true)
await pickAndClick('torchCamp', { wait: 220 }); check('torch_off', (await worldState()).torches.torchCamp === false)
await adv(0.7); check('torch_light_dims', await page.evaluate(() => window.studio.getWorld().groups[0].torches[0].fire.power < 0.2))
await pickAndClick('torchCamp', { wait: 200 }); check('torch_on', (await worldState()).torches.torchCamp === true)
await pickAndClick('campChest', { wait: 150 }); await adv(0.7); check('camp_chest_open', (await worldState()).chests.camp === 1 && await page.evaluate(() => window.studio.getWorld().groups[0].chests.camp.open > 0.9))
await page.waitForTimeout(200); await page.screenshot({ path: 'test-artifacts/e2e_camp_chest_open.png' })
await pickAndClick('campChest', { wait: 150 }); await adv(0.7); check('camp_chest_closed', (await worldState()).chests.camp === 0)
await dock('armory'); await pickAndClick('armoryChest', { wait: 150 }); await adv(0.7); check('armory_chest_open', (await worldState()).chests.armory === 1)
await dock('library'); await pickAndClick('libraryChest', { wait: 150 }); await adv(0.7); check('library_chest_open', (await worldState()).chests.library === 1)
await page.evaluate(() => window.studio.view('cells')); await page.waitForTimeout(250)
const wallMsg = await page.evaluate(() => window.studio.interact('secretWall')); check('secret_wall_hint', wallMsg.message.includes('风声') || wallMsg.message.includes('密道'), wallMsg)
await pickAndClick('cellC', { wait: 200 }); await adv(0.8); check('cellC_open', (await worldState()).doors.cellC === 1 && await page.evaluate(() => Math.abs(window.studio.getWorld().groups[2].doors[2].pivot.rotation.y - (window.studio.getWorld().groups[2].doors[2].closedY + (window.studio.getWorld().groups[2].doors[2].openY - window.studio.getWorld().groups[2].doors[2].closedY))) < 0.02), await worldState())
await page.waitForTimeout(150); await page.screenshot({ path: 'test-artifacts/e2e_cell_open.png' })
await pickAndClick('cellC', { wait: 200 }); await adv(0.8); check('cellC_closed', (await worldState()).doors.cellC === 0)
// preset + wall + orbit buttons already tested in check-ui
log('LOGS', logs)
console.log('E2E OK — results:', results.filter(r => r.label.startsWith('FAIL')).length, 'failures, logs:', logs.length)
await browser.close()
