import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const threeBuild = path.dirname(fileURLToPath(import.meta.resolve('three')))
const addons = path.resolve(threeBuild,'../examples/jsm')
const types = {
  '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.wasm':'application/wasm', '.json':'application/json',
  '.css':'text/css', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.webp':'image/webp', '.svg':'image/svg+xml', '.gltf':'model/gltf+json', '.glb':'model/gltf-binary'
}
const importMap = '<script type="importmap">'+JSON.stringify({imports:{
  three:'/__three/build/three.module.js', 'three/addons/':'/__three/addons/'
}})+'</script>'

// Load the saved HTML/JS directly in Chrome. An import map supplies the same
// pinned browser modules as Vite, without executing project npm scripts on DSH.
export function projectRoute(files,origin,traceParts=false) {
  return async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin || route.request().method() !== 'GET') return route.abort()
    let name
    try { name = decodeURIComponent(url.pathname.slice(1)) || 'index.html' }
    catch { return route.abort() }
    if (name.split('/').some(part=>!part || part.startsWith('.')) || name.includes('\\') || name.includes('\0')) return route.abort()
    const contentType = types[path.extname(name)] || 'application/octet-stream'
    let body
    if (traceParts && name==='__three/trace-parts.js') {
      body = 'import {Object3D} from "three";('+tracePlacements.toString()+')(Object3D)'
    } else if (name.startsWith('__three/')) {
      const [,location,...parts] = name.split('/')
      const base = {build:threeBuild,addons}[location]
      if (typeof base !== 'string' || (!name.endsWith('.js') && !name.endsWith('.wasm'))) return route.abort()
      try { body = await readFile(path.join(base,...parts)) }
      catch { return route.fulfill({status:404,body:'Module not found'}) }
    } else {
      body = files.get('public/'+name) ?? files.get(name)
      if (body === undefined) return route.fulfill({status:404,body:'File not found: '+name})
      if (traceParts && name==='scene.js') body=body.toString('utf8')+'\nimport "/__three/trace-parts.js"\n'
      if (name === 'index.html') {
        const html = body.toString('utf8')
        // Import maps must precede the first module script.
        const firstScript = html.search(/<script[\s>]/i)
        body = firstScript < 0 ? html+importMap : html.slice(0,firstScript)+importMap+html.slice(firstScript)
      }
    }
    const headers = name === 'index.html' ? {
      'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'"
    } : {}
    return route.fulfill({contentType,headers,body})
  }
}

// The check browser is disposable. Record add sites without modifying scene files,
// object metadata, or the line numbers in scene.js.
function tracePlacements(Object3D) {
  const sites=new WeakMap()
  globalThis.__dshPartSites=sites
  const add=Object3D.prototype.add
  Object3D.prototype.add=function(...children) {
    const result=add.apply(this,children)
    const frames=(new Error().stack ?? '').split('\n').filter(line=>line.includes('/scene.js:'))
    const site=frames.find(line=>line.includes('buildScene')) ?? frames[0]
    const match=site?.match(/\/scene\.js:(\d+):/)
    if (match) for (const child of children) if (child?.isObject3D) sites.set(child,'scene.js:'+match[1])
    return result
  }
}
