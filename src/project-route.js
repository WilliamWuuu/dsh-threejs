import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const threeBuild = path.dirname(fileURLToPath(import.meta.resolve('three')))
const addons = path.resolve(threeBuild,'../examples/jsm')
const types = {
  '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.json':'application/json',
  '.css':'text/css', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.webp':'image/webp', '.svg':'image/svg+xml', '.gltf':'model/gltf+json', '.glb':'model/gltf-binary'
}
const importMap = '<script type="importmap">'+JSON.stringify({imports:{
  three:'/__three/build/three.module.js', 'three/addons/':'/__three/addons/'
}})+'</script>'

// Load the saved HTML/JS directly in Chrome. An import map supplies the same
// pinned browser modules as Vite, without executing project npm scripts on DSH.
export function projectRoute(files,origin) {
  return async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin || route.request().method() !== 'GET') return route.abort()
    let name
    try { name = decodeURIComponent(url.pathname.slice(1)) || 'index.html' }
    catch { return route.abort() }
    if (name.split('/').some(part=>!part || part.startsWith('.')) || name.includes('\\') || name.includes('\0')) return route.abort()
    const contentType = types[path.extname(name)] || 'application/octet-stream'
    let body
    if (name.startsWith('__three/')) {
      const [,location,...parts] = name.split('/')
      const base = {build:threeBuild,addons}[location]
      if (typeof base !== 'string' || !name.endsWith('.js')) return route.abort()
      try { body = await readFile(path.join(base,...parts)) }
      catch { return route.fulfill({status:404,body:'Module not found'}) }
    } else {
      body = files.get('public/'+name) ?? files.get(name)
      if (body === undefined) return route.fulfill({status:404,body:'File not found: '+name})
      if (name === 'index.html') {
        const html = body.toString('utf8')
        // Import maps must precede the first module script.
        const firstScript = html.search(/<script[\s>]/i)
        body = firstScript < 0 ? html+importMap : html.slice(0,firstScript)+importMap+html.slice(firstScript)
      }
    }
    const headers = name === 'index.html' ? {
      'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'"
    } : {}
    return route.fulfill({contentType,headers,body})
  }
}
