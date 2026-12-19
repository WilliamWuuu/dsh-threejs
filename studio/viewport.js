import {channel, studioPath, validCamera} from '../shared/studio.js'

export function endpoint(session, resource, id) {
  const url = new URL('.'+studioPath+'/'+resource,document.baseURI)
  url.searchParams.set('session', session)
  if (id) url.searchParams.set('id', id)
  return url
}

// The parent only accepts camera and selection data. Scene code runs in a
// separate opaque origin without cookies, storage or access to the DSH DOM.
function documentFor({assets,source}, {objects,views,mounts}) {
  const input = JSON.stringify({assets,objects,views,mounts:mounts ?? {},source}).replaceAll('<','\\u003c')
  return `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; connect-src data: blob:; img-src data: blob:; worker-src blob:; base-uri 'none'; form-action 'none'">
<style>body{margin:0}canvas{width:100vw;height:100dvh;display:block;touch-action:none}header,footer,#err{display:none}
.studio-marker{position:fixed;transform:translate(-50%,-50%);pointer-events:none;text-align:center;min-width:22px;border:2px solid #fff;border-radius:20px;background:#086459;color:#fff;font:600 13px/22px system-ui;box-shadow:0 1px 6px #0004}</style>
<canvas></canvas><header><h1></h1></header><footer><nav></nav></footer><pre id="err"></pre>
<script>
function fail(message){parent.postMessage({channel:'${channel}',type:'error',message:String(message).slice(0,400)},'*')}
window.onerror=fail
window.onunhandledrejection=e=>fail(e.reason)
window.sceneInput=${input}
const url=URL.createObjectURL(new Blob([sceneInput.source],{type:'text/javascript'}))
delete sceneInput.source
import(url).catch(fail)
</script>`
}

export function createViewport(container, onChange, onStatus, onTransform) {
  let active, pending, camera, selection=[], transformMode='none', controller, timeout
  const send = (frame, data) => frame?.element.contentWindow?.postMessage({channel,...data},'*')
  function cancel() {
    controller?.abort()
    clearTimeout(timeout)
    pending?.element.remove()
    pending = undefined
  }
  function fail(message) {
    cancel()
    onStatus({error:message})
  }
  function receive({data, source}) {
    if (!source || data?.channel !== channel) return
    if (source === pending?.element.contentWindow) {
      if (data.type === 'error') return fail(String(data.message))
      if (data.type === 'loaded') {
        const same = active && active.meta.directory === pending.meta.directory
        send(pending,{type:'restore',camera:same ? camera : null,selection:same ? selection : [],transformMode})
      }
      if (data.type !== 'ready') return
      clearTimeout(timeout)
      active?.element.remove()
      active = pending
      pending = undefined
      active.element.style.visibility = 'visible'
      active.element.removeAttribute('aria-hidden')
      onStatus({})
    }
    if (source !== active?.element.contentWindow) return
    if (validCamera(data.camera)) camera = data.camera
    if (data.type === 'ready' || data.type === 'selection') {
      if (!Array.isArray(data.selection) || data.selection.length>active.meta.objects.length) return
      selection = [...new Set(data.selection.filter(id=>active.meta.objects.includes(id)))]
      onChange({meta:active.meta,selection,selected:selection[0] ?? null})
    }
    if (data.type === 'transform' && typeof data.id === 'string' && data.mount) {
      active.meta.mounts ??= {}
      active.meta.mounts[data.id] = data.mount
      onTransform?.({meta:active.meta,id:data.id,mount:data.mount})
    }
  }
  window.addEventListener('message',receive)

  async function show(session, snapshot) {
    if (!snapshot) return
    cancel()
    if (active?.meta.id === snapshot.id) return onStatus({})
    controller = new AbortController()
    const {signal} = controller
    onStatus({loading:true})
    timeout = setTimeout(()=>fail('timeout'),45000)
    try {
      const url = endpoint(session,'snapshot',snapshot.id)
      const response = await fetch(url,{signal})
      if (!response.ok) throw Error('unavailable')
      const bundle = await response.json()
      if (signal.aborted) return
      const element = document.createElement('iframe')
      const meta = snapshot
      pending = {element,meta}
      element.title = '交互式 3D 场景'
      element.sandbox = 'allow-scripts'
      element.referrerPolicy = 'no-referrer'
      element.style.visibility = 'hidden'
      element.setAttribute('aria-hidden','true')
      element.srcdoc = documentFor(bundle,meta)
      container.append(element)
    } catch (error) {
      if (!signal.aborted) fail(error.message)
    }
  }

  return {
    show,
    select:ids=>send(active,{type:'select',selection:Array.isArray(ids)?ids:ids?[ids]:[]}),
    setTransformMode:mode=>{
      transformMode = mode === 'translate' || mode === 'rotate' ? mode : 'none'
      send(active,{type:'transformMode',mode:transformMode})
    },
    view:id=>send(active,{type:'view',id}),
    camera:()=>camera,
    destroy(){
      cancel()
      active?.element.remove()
      window.removeEventListener('message',receive)
    }
  }
}
