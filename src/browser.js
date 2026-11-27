import { projectRoute } from './project-route.js'
import { chromium } from 'playwright-core'
import { captureRenderer, inspectGround, inspectSky } from './spatial.js'
import { captureViews } from './preview.js'

async function check(page, plan) {
  const issues = await page.evaluate(hasRoute => [...studio.geometryIssues(), ...(hasRoute ? studio.walkRoute() : [])],plan.route.length > 0)
  const spatial = await page.evaluate(inspectGround,plan)
  issues.push(...spatial.issues)
  for (const {id} of plan.views) {
    const clipping = await page.evaluate(inspectSky,id)
    if (clipping) issues.push(clipping)
  }
  return {issues, checked:{
    objects:plan.objects.length, supports:plan.objects.filter(o=>o.supportedBy).length,
    route:plan.route, ground:spatial.ground
  }}
}
// Serve a bounded project snapshot or a legacy standalone document to a fresh browser.
export async function inspect({html, files, plan, preview, previewPass='beauty', config = {}, signal}) {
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
    let shots = []
    let checks = {}
    if (!errors.length) {
      await page.evaluate(captureRenderer,plan.views[0].id)
      if (preview) shots = await captureViews(page,plan,previewPass,timeout)
      else if (await page.evaluate(()=>!!window.__dshRenderState)) checks = await check(page,plan)
      else record('Cannot inspect geometry: the viewer did not expose a rendered Three.js scene.')
    }
    return {ok:!errors.length && !checks.issues?.length, errors, ...checks, shots}
  } finally {
    stop.removeEventListener('abort',close)
    await browser.close()
    stop.throwIfAborted()
  }
}
