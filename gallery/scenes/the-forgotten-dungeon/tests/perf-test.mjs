import { chromium } from 'playwright-core'
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal','--enable-webgl','--ignore-gpu-blocklist','--disable-frame-rate-limit'] })
const page = await browser.newPage({ viewport: { width: 1920, height: 1280 }, deviceScaleFactor: 1 })
const logs=[]; page.on('console',m=>{if(m.type()==='error') logs.push(m.text().slice(0,300))}); page.on('pageerror',e=>logs.push(e.message))
await page.goto(BASE + '/?hud=0&view=overview', { waitUntil: 'load' }); await page.waitForFunction(()=>window.studio && document.body.classList.contains('ready'))
await page.waitForTimeout(1000)
const perf = await page.evaluate(async () => {
  const times=[]; let last=performance.now();
  await new Promise(res=>{ let n=0; function f(now){ times.push(now-last); last=now; n++; if(n<150) requestAnimationFrame(f); else res() } requestAnimationFrame(f) })
  const sorted=times.slice(20).sort((a,b)=>a-b); const avg=sorted.reduce((a,b)=>a+b,0)/sorted.length
  const info=window.studio.getRenderState().renderer.info
  return { stats: window.studio.stats, avgMs:+avg.toFixed(2), fps:+(1000/avg).toFixed(1), p50:+sorted[Math.floor(sorted.length*.5)].toFixed(2), p95:+sorted[Math.floor(sorted.length*.95)].toFixed(2), renderInfo: { calls: info.render.calls, triangles: info.render.triangles, points: info.render.points, lines: info.render.lines }, memory: info.memory }
})
console.log(JSON.stringify(perf, null, 2)); console.log('LOGS', logs)
await browser.close()
