import { build } from 'esbuild-wasm'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const threeBuild = path.dirname(fileURLToPath(import.meta.resolve('three')))
const addons = path.resolve(threeBuild, '../examples/jsm')
const mime = {png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', json:'application/json', glb:'model/gltf-binary', gltf:'model/gltf+json', js:'text/javascript'}

function usesModelAssets(files) {
  for (const [name, bytes] of files) {
    const lower = name.toLowerCase()
    if (lower.endsWith('.glb') || lower.endsWith('.gltf')) return true
    if (lower.startsWith('public/') && lower.endsWith('.json')) {
      try {
        const parsed = JSON.parse(Buffer.from(bytes).toString('utf8'))
        if (parsed?.asset?.kind === 'model') return true
      } catch {}
    }
  }
  return false
}

// Every scene import is resolved against the published snapshot. Only the
// plugin's own entry and the pinned Three.js modules may read from disk.
function snapshotModules(files) {
  return {
    name:'scene-snapshot',
    setup(builder) {
      builder.onResolve({filter:/.*/}, ({path:specifier, importer, namespace, kind}) => {
        if (kind === 'entry-point') return {namespace:'studio', path:'frame.js'}
        if (specifier === 'three') return {namespace:'three', path:'build/three.module.js'}
        if (specifier === 'three/addons' || specifier.startsWith('three/addons/')) {
          const name = specifier === 'three/addons' ? 'Addons.js' : specifier.slice('three/addons/'.length)
          return {namespace:'three', path:'addons/'+name}
        }
        if (namespace === 'studio') {
          if (specifier === './main.js') return {namespace:'project', path:'main.js'}
          if (specifier === '../shared/studio.js') return {namespace:'studio', path:'studio.js'}
        }
        if (!specifier.startsWith('.') && !specifier.startsWith('/')) throw Error('Unsupported import: '+specifier)
        const name = specifier.startsWith('/') ? specifier.slice(1) : path.posix.join(path.posix.dirname(importer),specifier)
        return {namespace, path:name}
      })
      builder.onLoad({filter:/.*/,namespace:'studio'}, async ({path:name}) => {
        const url = name === 'frame.js' ? './studio-frame.js' : '../shared/studio.js'
        return {contents:await readFile(new URL(url,import.meta.url))}
      })
      builder.onLoad({filter:/.*/,namespace:'three'}, async ({path:name}) => {
        const [folder,...parts] = name.split('/')
        if (!['build','addons'].includes(folder) || !name.endsWith('.js') ||
          parts.some(part=>!part || part.startsWith('.') || part.includes('\\'))) throw Error('Invalid Three.js module: '+name)
        return {contents:await readFile(path.join(folder === 'build' ? threeBuild : addons,...parts))}
      })
      builder.onLoad({filter:/.*/,namespace:'project'}, ({path:name}) => {
        if (!files.has(name)) throw Error('Missing scene import: '+name)
        return {contents:files.get(name), loader:name.endsWith('.json') ? 'json' : 'js'}
      })
    }
  }
}

export async function bundleScene({files}) {
  if (!files) throw Error('Studio requires a full scene project. Run scene_init in the existing directory to add the viewer.')
  const result = await build({
    entryPoints:['frame.js'], write:false, bundle:true, format:'esm', target:'es2022',
    logLevel:'silent', minify:true, plugins:[snapshotModules(files)]
  })
  const assets = {}
  for (const [name,bytes] of files) {
    if (!name.startsWith('public/')) continue
    const type = mime[path.extname(name).slice(1).toLowerCase()] ?? 'application/octet-stream'
    assets[name.slice(6)] = 'data:'+type+';base64,'+Buffer.from(bytes).toString('base64')
  }
  if (files.has('external-assets.js') && usesModelAssets(files)) {
    const dracoJs = await readFile(path.join(addons, 'libs/draco/gltf/draco_decoder.js'))
    assets['/__draco/draco_decoder.js'] = 'data:text/javascript;base64,' + dracoJs.toString('base64')
  }
  return {source:result.outputFiles[0].text, assets}
}
