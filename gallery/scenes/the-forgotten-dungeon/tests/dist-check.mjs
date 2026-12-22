import { chromium } from 'playwright-core'
const BASE = process.env.DIST_URL || 'http://127.0.0.1:4181/games/forgotten-dungeon/'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal','--enable-webgl','--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const logs = [], failed = []
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.text().slice(0,300)) })
page.on('pageerror', e => logs.push(e.message))
page.on('requestfailed', r => failed.push(r.url()))
await page.goto(BASE, { waitUntil: 'load' })
await page.waitForFunction(() => window.studio && document.body.classList.contains('ready'), null, { timeout: 45000 })
await page.waitForTimeout(500)
const result = await page.evaluate(() => ({ ready: document.body.classList.contains('ready'), view: window.studio.getView(), title: document.title, snap: window.studio.getSnapshot(), post: window.studio.postEnabled, stats: window.studio.stats }))
console.log(JSON.stringify({ result, logs, failed }, null, 2))
await browser.close()
