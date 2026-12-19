import { aliases } from './knowledge.js'
import { inspectSemantics } from './semantics.js'
import { inspectBrief, validateBrief } from './brief.js'
import { reviewDirection } from './art-direction.js'
import { measureView } from './visual.js'
import manifest from '../package.json' with { type: 'json' }
import { summarizeCheck } from './report.js'
import { inspectBedroom } from './bedroom.js'
import { inspectPhysical } from './physical.js'
import { projectRoute } from './project-route.js'
import { chromium } from 'playwright-core'
import { captureRenderer, inspectGround, inspectSky, inspectDaylight } from './spatial.js'
import { captureViews } from './preview.js'
import { createMounting } from '../examples/bedroom/mounts.js'

const aestheticPenalties = { warning: 10, suggestion: 5, info: 2 }
function normalizeStagingNote(item, defaults = {}) {
  const severity = ['info', 'suggestion', 'warning'].includes(item?.severity) ? item.severity : (defaults.severity ?? 'suggestion')
  const category = ['staging', 'composition', 'lighting', 'framing', 'palette'].includes(item?.category) ? item.category : (defaults.category ?? 'staging')
  return {
    kind: item?.kind ?? defaults.kind ?? 'staging_note',
    severity,
    category,
    ...(item?.view ? { view: item.view } : defaults.view ? { view: defaults.view } : {}),
    ...(item?.object ? { object: item.object } : {}),
    message: item?.message ?? String(item?.kind ?? 'Staging review note'),
    ...(item?.metric !== undefined ? { metric: item.metric } : {})
  }
}

function scoreStagingReview(stagingReview) {
  let deduction = 0
  const categories = {}
  for (const item of stagingReview) {
    deduction += aestheticPenalties[item.severity] ?? 5
    const cat = item.category || 'staging'
    categories[cat] = (categories[cat] ?? 0) + 1
  }
  const score = Math.max(0, Math.min(100, Math.round((100 - deduction) * 10) / 10))
  return { score, stagingReviewCount: stagingReview.length, categories }
}

// Rounding near-zero coordinates or contact gaps can produce -0. DSH refuses
// the entire tool response if a number changes during a JSON round trip.
// Canonicalize only signed zero in the completed report, never the render buffers.
function normalizeZeros(report) {
  for (const [key,value] of Object.entries(report)) {
    if (Object.is(value,-0)) report[key]=0
    else if (value && typeof value==='object') normalizeZeros(value)
  }
}

async function check(page, plan, brief, views, files) {
  const issues = await page.evaluate(hasRoute => [...studio.geometryIssues(), ...(hasRoute ? studio.walkRoute() : [])],plan.route.length > 0)
  const three = await page.evaluateHandle(()=>window.__dshRenderState.THREE)
  const inspector = await page.evaluateHandle(createMounting,three)
  const spatial = await page.evaluate(inspectGround,{plan,engine:inspector})
  issues.push(...spatial.issues)
  const {issues:mountIssues,...placements} = await inspector.evaluate((engine,{plan,readings})=>
    engine.inspect(window.__dshRenderState.scene,plan,readings),{plan,readings:spatial.readings})
  issues.push(...mountIssues)
  if (plan.objects.some(o=>o.mount) && !await page.evaluate(()=>typeof studio.updateMounts==='function')) {
    issues.push({kind:'mount_runtime_missing',message:'This saved viewer predates mounts. Update viewer.js, kit.js and mounts.js from the current starter.'})
  }
  for (const {id} of plan.views) {
    const clipping = await page.evaluate(inspectSky,id)
    if (clipping) issues.push(clipping)
  }
  const {issues:physicalIssues,...physical} = await page.evaluate(inspectPhysical,{plan})
  issues.push(...physicalIssues)
  const isBedroom = plan.sceneType === 'bedroom' || plan.bedroom ||
    (plan.sceneType === 'interior' && (plan.objects.some(o=>o.id==='bed') || /bedroom|卧室/i.test(plan.title ?? '')))
  const bedroom = isBedroom ? await page.evaluate(inspectBedroom,plan) : null
  if (bedroom) issues.push(...bedroom.issues)
  const stagingReview = []
  const briefViewIds = new Set((brief?.views ?? []).map(r=>r.id))
  const quality=brief ? await page.evaluate(inspectBrief,{brief,plan,aliases,measurements:placements.measurements}) : null
  if (quality) {
    issues.push(...quality.issues)
    delete quality.issues
    quality.semantic=inspectSemantics(brief,plan,quality.inventory,quality.review)
    delete quality.inventory
    for (const note of quality.semantic?.staging?.notes ?? []) stagingReview.push(normalizeStagingNote(note,{category:'staging'}))
    const briefViews=views.filter(v=>briefViewIds.has(v.view))
    quality.views=briefViews
    for (const view of briefViews) {
      issues.push(...view.issues)
      quality.review.push(...view.review)
      delete view.issues
      delete view.review
    }
  }
  for (const view of views) {
    if (Array.isArray(view.stagingReview)) {
      for (const note of view.stagingReview) stagingReview.push(normalizeStagingNote(note,{category:'framing',view:view.view}))
    }
    if (!briefViewIds.has(view.view)) {
      delete view.issues
      delete view.review
    }
  }
  const daylight=await page.evaluate(inspectDaylight,plan)
  if (daylight) {
    for (const note of daylight.stagingReview ?? daylight.notes ?? []) stagingReview.push(normalizeStagingNote(note,{category:'lighting'}))
    if ((plan.sceneType==='interior' || plan.sceneType==='bedroom') && !physical.lighting.lights.some(l=>l.role==='fill')) {
      stagingReview.push(normalizeStagingNote({
        kind:'missing_bounce_fill',
        severity:'suggestion',
        category:'lighting',
        message:'Interior daylight scene has no fill/bounce light (userData.lightRole = "fill").'
      }))
    }
  }
  const dirReview = files ? reviewDirection(files,plan.sceneType) : undefined
  if (dirReview?.warning) {
    stagingReview.push(normalizeStagingNote({
      kind:'art_direction_invalid',
      severity:'info',
      category:'palette',
      message:dirReview.warning
    }))
  }
  for (const note of dirReview?.stagingReview ?? dirReview?.notes ?? []) stagingReview.push(normalizeStagingNote(note,{category:'palette'}))
  const aesthetic = scoreStagingReview(stagingReview)
  const pending = daylight?.review.length || quality?.review.length || bedroom?.review.length || placements.unverified.length || placements.anonymous || physical.counts.review ||
    physical.coverage.unresolvedPairs || physical.coverage.incomplete
  const physicalStatus = issues.length ? 'failed' : pending ? 'unverified' : 'passed'
  const status = physicalStatus
  return {status, physicalStatus, aestheticScore:aesthetic.score, stagingReview, issues,
    checked:{placements,physical,aesthetic,...(daylight && {daylight}),...(quality && {quality}),
      ...(!quality && views.length ? {views} : {}),...(bedroom ? {bedroom} : {}),
      objects:plan.objects.length, supports:plan.objects.filter(o=>o.supportedBy).length,
      route:plan.route, ground:spatial.ground
    }}
}
// Diagnostics only. Fetching a bundle is weaker evidence than finding its
// geometry or texture in the scene. Neither proves visibility from a camera.
async function assetUsage(page,paths,requested) {
  const attached=await page.evaluate(paths=>{
    const found=new Set(), known=new Set(paths)
    function record(resource) {
      const path=resource?.userData?.polyHavenPath
      if (known.has(path)) found.add(path)
    }
    const {scene}=window.__dshRenderState
    record(scene.background)
    record(scene.environment)
    scene.traverseVisible(node=>{
      if (!node.isMesh) return
      const materials=Array.isArray(node.material) ? node.material : [node.material]
      for (const material of materials) {
        if (!material?.visible) continue
        record(node.geometry)
        for (const value of Object.values(material)) if (value?.isTexture) record(value)
      }
    })
    return [...found].sort()
  },paths)
  return {
    attached,
    fetchedOnly:paths.filter(path=>requested.has(path) && !attached.includes(path)),
    notRequested:paths.filter(path=>!requested.has(path) && !attached.includes(path)),
    scope:'Attached means tagged geometry, maps on visible scene nodes or a scene panorama, not camera coverage. Legacy or custom loaders can leave use unverified. Unused files do not fail checks.'
  }
}

// Serve a bounded project snapshot or a legacy standalone document to a fresh browser.
export async function inspect({html, files, plan, preview, previewPass='beauty', quality='standard', config = {}, signal}) {
  signal?.throwIfAborted()
  const checking=!preview || previewPass==='review'
  const body=checking && files?.get('scene-brief.json')
  const brief=body ? validateBrief(JSON.parse(body.toString())) : undefined
  let artDirection
  if (checking && files?.get('art-direction.json')) {
    try { artDirection=JSON.parse(files.get('art-direction.json').toString('utf8')) } catch {}
  }
  const audit={rules:brief?.views ?? [],views:[],artDirection}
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
    const context = await browser.newContext({viewport:{width:960,height:640},deviceScaleFactor:quality==='final'?2:1,acceptDownloads:false,serviceWorkers:'block'})
    const url = 'https://scene.invalid/'
    let served = false
    await context.route('**/*', files ? projectRoute(files,new URL(url).origin,checking) : route => {
      if (!served && route.request().isNavigationRequest() && route.request().url() === url) {
        served = true
        return route.fulfill({contentType:'text/html; charset=utf-8', body:html})
      }
      return route.abort()
    })
    await context.routeWebSocket('**/*', socket => socket.close())
    const page = await context.newPage()
    const paths=checking && files ? [...files.keys()].filter(key=>
      /^public\/assets\/polyhaven\/[\w-]+\/[12]k\.json$/.test(key)).map(key=>key.slice(6)).sort() : []
    const requested=new Set()
    if (paths.length) page.on('response',response=>{
      if (response.ok() && response.url().startsWith(url)) requested.add(new URL(response.url()).pathname)
    })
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
      if (preview) shots = await captureViews(page,plan,previewPass,timeout,audit)
      if (checking) {
        if (await page.evaluate(()=>!!window.__dshRenderState)) {
          if (!preview) for (const {id} of plan.views) {
            const briefRule=audit.rules.find(r=>r.id===id)
            const measured=await page.evaluate(measureView,{id,rule:briefRule ?? {id,subjects:[]},artDirection:audit.artDirection})
            if (measured) audit.views.push(measured)
          }
          checks = await check(page,plan,brief,audit.views,files)
          if (paths.length) checks.checked.assets=await assetUsage(page,paths,requested)
        } else record('Cannot inspect geometry: the viewer did not expose a rendered Three.js scene.')
      }
    }
    if (checking && errors.length) {
      checks.status='failed'
      checks.physicalStatus='failed'
      checks.stagingReview ??= []
      checks.aestheticScore ??= 0
    }
    const environment = {pluginVersion:manifest.version, browserVersion:browser.version(),quality}
    normalizeZeros(checks)
    const summary = !checking ? {} : {summary:summarizeCheck(checks,errors)}
    return {ok:!errors.length && (!checking || checks.status==='passed'), ...summary, errors, ...checks, environment, shots}
  } finally {
    stop.removeEventListener('abort',close)
    await browser.close()
    stop.throwIfAborted()
  }
}
