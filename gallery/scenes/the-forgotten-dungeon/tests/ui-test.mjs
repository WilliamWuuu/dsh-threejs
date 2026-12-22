import { chromium } from 'playwright-core'
import fs from 'node:fs'
fs.mkdirSync('test-artifacts', { recursive: true })
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal','--enable-webgl','--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const logs = []
page.on('console', m => { if (m.type()==='error' || m.type()==='warning') logs.push(m.type()+': '+m.text().slice(0,300)) })
page.on('pageerror', e => logs.push('PAGEERROR: '+e.message))
await page.goto(BASE + '/?hud=1', { waitUntil:'load' })
await page.waitForFunction(()=>window.studio && document.body.classList.contains('ready'), null, { timeout: 30000 })
await page.waitForTimeout(700)
const out = {}
const info = () => page.evaluate(() => ({ view: window.studio.getView(), cam: window.studio.getCamera(), snap: window.studio.getSnapshot(), orbit: window.studio.getRenderState().controls.autoRotate }))
// preset click
await page.locator('[data-view="library"]').click(); await page.waitForTimeout(1500); out.libraryClick = await info()
// rotate 90 button
const before = await page.evaluate(() => window.studio.getRenderState().camera.position.toArray())
await page.locator('#rotateRight').click(); await page.waitForTimeout(900)
out.rotate90 = { before, after: await page.evaluate(() => window.studio.getRenderState().camera.position.toArray()), view: await page.evaluate(()=>window.studio.getView()) }
// reset camera
await page.locator('#resetCamera').click(); await page.waitForTimeout(1600); out.resetCamera = await info()
// keyboard preset + rotate
await page.keyboard.press('2'); await page.waitForTimeout(1400); out.key2 = await info()
await page.keyboard.press('q'); await page.waitForTimeout(800); out.keyQ = { view: await page.evaluate(()=>window.studio.getView()) }
await page.keyboard.press('r'); await page.waitForTimeout(1500); out.keyR = await info()
// walls toggle
await page.locator('#toggleWalls').click(); await page.waitForTimeout(1000)
out.wallsLow = await page.evaluate(() => ({ pressed: document.querySelector('#toggleWalls').getAttribute('aria-pressed'), scales: window.studio.getWorld().getWallRoots().filter(w=>w.userData.tallWall).map(w=>+w.scale.y.toFixed(2)) }))
await page.screenshot({ path: 'test-artifacts/ui_walls_low.png' })
await page.locator('#toggleWalls').click(); await page.waitForTimeout(900)
out.wallsHigh = await page.evaluate(() => ({ pressed: document.querySelector('#toggleWalls').getAttribute('aria-pressed'), scales: window.studio.getWorld().getWallRoots().filter(w=>w.userData.tallWall).map(w=>+w.scale.y.toFixed(2)) }))
// orbit
await page.locator('#toggleOrbit').click(); await page.waitForTimeout(700); const p1 = await page.evaluate(()=>window.studio.getRenderState().camera.position.toArray()); await page.waitForTimeout(800); const p2 = await page.evaluate(()=>window.studio.getRenderState().camera.position.toArray()); out.orbit = { p1, p2, on: await page.evaluate(()=>window.studio.getRenderState().controls.autoRotate) }
await page.locator('#toggleOrbit').click(); await page.waitForTimeout(300); out.orbitOff = await page.evaluate(()=>window.studio.getRenderState().controls.autoRotate)
// help dialog
await page.locator('#helpOpen').click(); await page.waitForTimeout(300); out.helpOpen = await page.evaluate(()=>document.querySelector('#helpDialog').open); await page.screenshot({ path: 'test-artifacts/ui_help.png' }); await page.locator('#helpClose').click(); await page.waitForTimeout(200); out.helpClosed = await page.evaluate(()=>document.querySelector('#helpDialog').open)
// journal fold
await page.locator('#journalHead').click(); await page.waitForTimeout(150); out.journalCollapsed = await page.evaluate(()=>document.querySelector('#journal').classList.contains('collapsed')); await page.locator('#journalHead').click()
// double click a room floor: library floor center
await page.evaluate(()=>window.studio.view('overview')); await page.waitForTimeout(300)
const pt = await page.evaluate(() => window.studio.project([-0.2, 0.42, 5.3]))
await page.mouse.dblclick(pt.x, pt.y); await page.waitForTimeout(1500); out.dblLibrary = { pt, ...(await info()) }
// wheel zoom and right-drag pan
await page.evaluate(()=>window.studio.view('overview')); await page.waitForTimeout(250)
const z0 = await page.evaluate(()=>studio.getCamera().zoom)
await page.mouse.move(700, 450); await page.mouse.wheel(0, -400); await page.waitForTimeout(600); const z1 = await page.evaluate(()=>studio.getCamera().zoom)
out.wheel = { z0, z1 }
await page.evaluate(()=>window.studio.view('overview')); await page.waitForTimeout(250)
const t0 = await page.evaluate(()=>studio.getCamera().target)
await page.mouse.move(700, 450); await page.mouse.down({button:'right'}); await page.mouse.move(820, 500, {steps:8}); await page.mouse.up({button:'right'}); await page.waitForTimeout(400)
out.pan = { t0, t1: await page.evaluate(()=>studio.getCamera().target) }
// reset button
await page.locator('#resetRun').click(); await page.waitForTimeout(400); out.reset = { snap: await page.evaluate(()=>studio.getSnapshot()), toast: await page.locator('#toast').textContent() }
// hover tooltip check on campfire
await page.evaluate(()=>studio.view('camp')); await page.waitForTimeout(400)
const cp = await page.evaluate(()=>studio.pickPoint('campfire'))
await page.mouse.move(cp.x, cp.y); await page.waitForTimeout(400)
out.hover = await page.evaluate(()=>({ cursor: getComputedStyle(document.querySelector('#stage')).cursor, tip: document.querySelector('#hoverTipText').textContent, show: document.querySelector('#hoverTip').classList.contains('show'), hovering: document.body.classList.contains('hovering') }))
await page.screenshot({ path: 'test-artifacts/ui_hover.png' })
out.logs = logs
console.log(JSON.stringify(out, null, 2))
await browser.close()
