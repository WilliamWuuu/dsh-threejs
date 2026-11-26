import { projectRoute } from './project-route.js'
import { chromium } from 'playwright-core'

const distance = (a,b) => Math.hypot(...a.map((n,i)=>n-b[i]))
async function check(page, plan) {
  const issues = await page.evaluate(() => [...studio.geometryIssues(), ...studio.walkRoute()])
  const interactions = []
  for (const action of plan.interactions) {
    await page.evaluate(id=>studio.view(id), action.view)
    const read = () => page.evaluate(a=>studio.measure(a), action)
    const baseline = await read()
    const samples = [baseline]
    const initialFrame = await page.evaluate(()=>studio.frameSample())
    const changedPixels = []
    let reason
    for (let i=0; i<2; i++) {
      const at = await page.evaluate(id=>studio.aim(id), action.object)
      if (!at || !baseline) { reason = 'target_hidden_or_probe_missing'; break }
      await page.mouse.click(...at)
      // Allow animated mechanisms a short settling interval; immediate toggles also work.
      try {
        await page.waitForFunction(({action, baseline, undo}) => {
          const v = studio.measure(action)
          if (!v) return false
          const delta = Math.hypot(...v.map((n,j)=>n-baseline[j]))
          return undo ? delta < .005 : delta >= (action.kind === 'slide' ? .02 : .01)
        }, {action, baseline, undo:i === 1}, {timeout:1200})
      } catch (e) { if (e.name !== 'TimeoutError') throw e }
      samples.push(await read())
      const frame = await page.evaluate(()=>studio.frameSample())
      let changed = 0
      for (let p=0; p<frame.length; p+=4) {
        if (Math.max(...[0,1,2].map(c=>Math.abs(frame[p+c]-initialFrame[p+c]))) >= 5) changed++
      }
      changedPixels.push(changed)
    }
    if (!reason && (distance(samples[0],samples[1]) < (action.kind === 'slide' ? .02 : .01) ||
        distance(samples[0],samples[2]) > .005)) reason = 'no_reversible_effect'
    if (!reason && changedPixels[0] < 3) reason = 'no_visible_effect'
    if (reason) issues.push({kind:'interaction', id:action.id, object:action.object, view:action.view, reason})
    interactions.push({id:action.id, passed:!reason, samples, changedPixels})
  }
  return {issues, interactions, checked:{
    objects:plan.objects.length, supports:plan.objects.filter(o=>o.supportedBy).length,
    route:plan.route, interactions:plan.interactions.length
  }}
}
// Serve a bounded project snapshot or a legacy standalone document to a fresh browser.
export async function inspect({html, files, plan, preview, config = {}, signal}) {
  signal?.throwIfAborted()
  const timeout = config.timeoutMs ?? 45000
  const deadline = AbortSignal.timeout(timeout)
  const stop = signal ? AbortSignal.any([signal, deadline]) : deadline
  const browser = await chromium.launch({
    channel: config.channel || 'chrome', executablePath: config.executablePath || undefined,
    chromiumSandbox:true, headless:true, timeout,
    args:['--enable-unsafe-swiftshader', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']
  })
  const close = () => { void browser.close().catch(()=>{}) }
  stop.addEventListener('abort',close,{once:true})
  const errors = []
  const record = message => {
    const line = message.replace(/data:[^\s)]+/g, '[embedded module]').slice(0,1200)
    if (errors.length < 12 && !errors.includes(line)) errors.push(line)
  }
  try {
    stop.throwIfAborted()
    const context = await browser.newContext({viewport:{width:960,height:640},acceptDownloads:false,serviceWorkers:'block'})
    const url = 'https://scene.invalid/'
    let served = false
    await context.route('**/*', files ? projectRoute(files,new URL(url).origin) : route => {
      if (!served && route.request().isNavigationRequest() && route.request().url() === url) {
        served = true
        return route.fulfill({contentType:'text/html; charset=utf-8', body:html})
      }
      return route.abort()
    })
    await context.routeWebSocket('**/*', socket => socket.close())
    const page = await context.newPage()
    page.on('pageerror', e=>record(e.message))
    page.on('console', m=>{ if (m.type() === 'error') record(m.text()) })
    await page.goto(url, {waitUntil:'domcontentloaded'})
    await page.waitForFunction(() => window.studio || document.querySelector('#err')?.textContent, null, {timeout})
    const error = await page.locator('#err').textContent()
    if (error) record(error)
    const shots = []
    let checks = {}
    if (!errors.length) {
      if (preview) {
        await page.locator('header,footer').evaluateAll(nodes=>nodes.forEach(node=>node.hidden=true))
        await page.addStyleTag({content:'header, footer {display:none!important}'})
        for (const {id,eye,target} of plan.views) {
          await page.evaluate(id=>studio.view(id),id)
          shots.push({id,eye,target,data:await page.screenshot({type:'png', timeout})})
        }
      } else checks = await check(page,plan)
    }
    return {ok:!errors.length && !checks.issues?.length, errors, ...checks, shots}
  } finally {
    stop.removeEventListener('abort',close)
    await browser.close()
    stop.throwIfAborted()
  }
}
