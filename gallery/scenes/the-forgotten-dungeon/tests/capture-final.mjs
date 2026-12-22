// Final beauty capture: 7 presets + extras at 1920×1280 using the crisp default renderer (no HUD).
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173'
const OUT = 'screenshots'
fs.mkdirSync(OUT + '/extras', { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
})
const logs = []
const page = await browser.newPage({ viewport: { width: 1920, height: 1280 }, deviceScaleFactor: 1 })
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text().slice(0, 300)) })
page.on('pageerror', e => logs.push('PAGEERROR: ' + e.message))
await page.goto(BASE + '/?hud=0&view=overview', { waitUntil: 'load' })
await page.waitForFunction(() => window.studio && document.body.classList.contains('ready'), null, { timeout: 45000 })
await page.waitForTimeout(900)
const view = async (id, wait = 450) => { await page.evaluate(id => window.studio.view(id), id); await page.waitForTimeout(wait) }
const adv = async (s, wait = 110) => { await page.evaluate(s => window.studio.advance(s), s); await page.waitForTimeout(wait) }
const act = async (a) => page.evaluate(a => { const r = window.studio.interact(a); return r && r.message || r }, a)
const shot = async (rel, wait = 350) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${OUT}/${rel}`, type: 'png', timeout: 60000 }); console.log('captured', rel) }

// --- dormant preset views
await view('overview', 600); await shot('01-overview.png')
await view('camp'); await shot('02-camp.png')
await view('armory'); await shot('03-armory.png')
await view('library'); await shot('04-library.png')
await view('treasure'); await shot('extras/06-treasure-dormant.png')
await view('corridor'); await shot('07-corridor.png')

// --- bridge mechanics: lowering mid-state and fully lowered
await view('bridge')
await act('bridgeLever'); await adv(1.32); await shot('extras/05-bridge-lowering.png')
await adv(2.05); await view('bridge'); await shot('05-bridge.png')

// --- secret book, sliding wall, auto-focused cells, golden key
await view('library')
await act('secretBook'); await adv(3.45); await page.waitForTimeout(1600)
await view('cells'); await shot('extras/cells-golden-key.png')
await act('goldenKey'); await adv(1.25)

// --- gate unlocking, opened, hero chest, gem flight, portal ignition
await view('treasure')
await act('treasureGate'); await adv(1.75); await shot('extras/gate-unlocking.png')
await adv(3.35); await view('treasure'); await shot('extras/gate-open.png')
await act('heroChest'); await adv(1.72); await page.waitForTimeout(350); await shot('extras/gem-flight.png')
await adv(2.8); await page.waitForTimeout(250); await shot('extras/portal-igniting.png')
await adv(2.7); await page.waitForTimeout(600)

// --- awakened final views
await view('treasure', 700); await shot('06-treasure.png')
await page.evaluate(() => window.studio.aimCamera([13.6, 8.4, 15.8], [9.4, 1.55, 4.25], 10.8)); await shot('extras/portal-awakened-hero.png', 700)
await page.evaluate(() => window.studio.view('overview')); await shot('extras/overview-awakened.png', 600)
await page.evaluate(() => window.studio.view('bridge')); await shot('extras/bridge-after-ritual.png', 500)

// --- UI / journal / help at 1440×900
const ui = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
await ui.goto(BASE + '/?hud=1&view=overview', { waitUntil: 'load' })
await ui.waitForFunction(() => window.studio && document.body.classList.contains('ready'), null, { timeout: 45000 })
await ui.waitForTimeout(1000)
await ui.screenshot({ path: OUT + '/extras/interface-overview.png' })
await ui.locator('#helpOpen').click(); await ui.waitForTimeout(300)
await ui.screenshot({ path: OUT + '/extras/interface-guide.png' })
await ui.locator('#helpClose').click()
await ui.evaluate(() => window.studio.view('camp')); await ui.waitForTimeout(600)
const cp = await ui.evaluate(() => window.studio.pickPoint('campfire'))
await ui.mouse.move(cp.x, cp.y); await ui.waitForTimeout(350)
await ui.screenshot({ path: OUT + '/extras/interface-hover.png' })

const files = fs.readdirSync(OUT).filter(f => f.endsWith('.png')).concat(fs.readdirSync(OUT + '/extras').map(f => 'extras/' + f))
console.log(JSON.stringify({ captured: files, console: logs, stats: await page.evaluate(() => window.studio.stats) }, null, 2))
await browser.close()
