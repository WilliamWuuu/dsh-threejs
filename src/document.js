import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { validatePlan } from './plan.js'

const read = url => readFile(url, 'utf8')
const local = path => read(new URL(path, import.meta.url))
const asModule = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
const three = import.meta.resolve('three')
let library
function loadLibrary() {
  return Promise.all([
    read(new URL(three)), read(new URL('three.core.js', three)),
    read(new URL(import.meta.resolve('three/addons/controls/OrbitControls.js'))),
    read(new URL(import.meta.resolve('three/addons/geometries/RoundedBoxGeometry.js'))),
    local('../examples/bedroom/viewer.js'), local('../examples/bedroom/kit.js'), local('../viewer/runtime.js'), local('../examples/bedroom/index.html'), read(new URL('../LICENSE',three)), local('../examples/bedroom/mounts.js'), local('../LICENSE')
  ])
}
export async function buildDocument(plan, source) {
  validatePlan(plan)
  if (!source.trim() || Buffer.byteLength(source) > 1024 * 1024) throw new Error('scene.js must contain 1 byte to 1 MiB of module code')
  const [module, core, orbit, rounded, viewer, kit, runtime, frame, threeLicense, mounts, pluginLicense] = await (library ??= loadLibrary())
  const cup = plan.mode === 'assets' ? await local('../examples/bedroom/public/models/cup.json') : 'null'
  const imports = {
    three: asModule(module.replaceAll("'./three.core.js'", "'three/core'")),
    'three/core': asModule(core), 'three/orbit': asModule(orbit), 'three/rounded': asModule(rounded),
    'three/addons/controls/OrbitControls.js': asModule(orbit),
    'three/addons/geometries/RoundedBoxGeometry.js': asModule(rounded),
    viewer: asModule(viewer.replace("'./kit.js'", "'kit'").replace("'./mounts.js'", "'mounts'")),
    mounts: asModule(mounts),
    kit: asModule(kit), world: asModule(source + '\n//# sourceURL=scene.js'),
    inputs: asModule('export const plan=' + JSON.stringify(plan) + ';export const cup=' + cup),
    runtime: asModule(runtime)
  }
  const scripts = '<!-- dsh-threejs runtime\n' + pluginLicense + '\n-->\n' + '<!-- Three.js and addons\n' + threeLicense + '\n-->\n' + '<script type="importmap">' + JSON.stringify({imports}) + '</script>\n' +
    '<script type="module">import("runtime").catch(error => fail(error.message))</script>'
  const html = frame.replace('<title>', `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'">\n<title>`)
    .replace('<script type="module" src="./main.js"></script>', () => scripts)
  const revision = createHash('sha256').update(html).digest('hex')
  return { html, revision }
}
