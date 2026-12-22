import { chromium } from './scenes/the-forgotten-dungeon/node_modules/playwright-core/index.mjs'
import { worlds } from './public/worlds.mjs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const url = process.env.SITE || 'http://127.0.0.1:4197/'
const browser = await chromium.launch({
  executablePath:process.env.CHROME_PATH, channel:process.env.CHROME_PATH ? undefined : 'chrome',
  args:['--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist']
})
const page = await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:process.env.CI ? 0.5 : 1})
page.setDefaultTimeout(120000)
page.on('console', msg=>{if(msg.type()==='error') console.error(msg.text().slice(0,240))})
const errors = []
page.on('pageerror',e=>errors.push(e.message))
page.on('response',r=>{ if(!r.ok() && r.status()>=400) errors.push(r.url()) })
const snap = async name => {
  console.log('Capture',name)
  await page.waitForTimeout(750)
  await page.screenshot({path:fileURLToPath(new URL('./out/'+name+'.jpg',import.meta.url)),quality:86,timeout:120000,scale:'css'})
}
try {
  await page.goto(url)
  await page.evaluate(()=>document.fonts.ready)
  await snap('home')
  await page.click('#next')
  await snap('sky')
  await page.click('.brief')
  assert.ok((await page.inputValue('textarea')).includes('神殿'))
  await page.click('#close')
  await page.click('#lang')
  await page.click('#next')
  await snap('dungeon')
  await page.click('#lang')
  await page.setViewportSize({width:390,height:844})
  await page.click('#strip button:first-child')
  await snap('mobile')
  for (const [i,w] of worlds.entries()){
    if(process.env.WORLD && i!==Number(process.env.WORLD)) continue
    // GitHub-hosted Chrome uses a software GPU. Keep desktop CSS dimensions at a lower raster density.
    await page.setViewportSize({width:1060,height:710})
    await page.locator('#strip button').nth(i).click()
    await page.click('#enter')
    await page.waitForURL(url+w.id+'/')
    await page.waitForSelector('iframe')
    await page.waitForFunction(()=>document.querySelector('iframe').contentWindow.studio?.setGalleryEco!==undefined,null,{timeout:150000,polling:300})
    const frame=page.frames()[1]
    assert.equal(await frame.evaluate(()=>innerWidth),1060)
    await snap('view'+i)
    await page.locator('#savePower:enabled').dispatchEvent('click')
    assert.equal(await frame.evaluate(()=>window.studio.getRenderState().renderer.getPixelRatio()),.8)
    await page.locator('#savePower:enabled').dispatchEvent('click')
    const selector=['#btn-weather','#crystalToggle','#toggleWalls'][i]
    const state=()=>frame.evaluate(s=>s==='#btn-weather'?window.studio.getState().weather:document.querySelector(s).getAttribute('aria-pressed'),selector)
    const before=await state()
    await frame.locator(selector).dispatchEvent('click')
    await page.waitForTimeout(400)
    assert.notEqual(await state(),before)
    await page.setViewportSize({width:390,height:844})
    await snap('phone'+i)
    assert.equal(await frame.evaluate(()=>innerWidth),390)
    if(i===2) assert.equal(await frame.locator('#journalHead').getAttribute('aria-expanded'),'false')
    await page.locator('.return').dispatchEvent('click')
    await page.waitForURL(url+'#'+w.id)
    await page.waitForSelector('#enter')
    assert.ok((await page.locator('#enter').getAttribute('href')).includes(w.id))
    console.log(w.title+' OK')
  }
  assert.deepEqual(errors,[])
} catch(e){
  console.error(e,errors)
  await snap('failure').catch(()=>{})
  throw e
} finally {
  await browser.close()
}
