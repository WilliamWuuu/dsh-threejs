import { createHash, randomUUID } from 'node:crypto'
import { bundleScene } from './studio-bundle.js'
import { studioPath, validCamera, versionLimit } from '../shared/studio.js'

function describe(scene, directory, label, previous) {
  const title = label?.trim() || scene.plan.title || '场景预览'
  const change = String(title).replace(/\b[0-9a-f]{7,64}\b/gi,'').replace(/\s*[·#-]\s*$/,'').trim()
  const count = scene.plan.objects.length
  const delta = previous?.directory===directory ? count-previous.objects.length : 0
  const fallback = delta>0 ? '添加了 '+delta+' 个物体' : delta<0 ? '移除了 '+(-delta)+' 个物体' : '调整场景'
  return {
    id:randomUUID(), directory, revision:scene.revision, number:(previous?.number ?? 0)+1,
    label:(!label?.trim() && previous?.directory===directory ? fallback : change || fallback).slice(0,120),
    objects:scene.plan.objects.map(o=>o.id),
    mounts:Object.fromEntries(scene.plan.objects.filter(o=>o.mount).map(o=>[o.id,o.mount])),
    names:Object.fromEntries(scene.plan.objects.filter(o=>o.labelEn || o.labelZh || o.label)
      .map(o=>[o.id,{en:o.labelEn,zh:o.labelZh,label:o.label}])),
    views:scene.plan.views.map(({id,label,labelZh,labelEn,eye,target,fov})=>({
      id,label:String(label || '').slice(0,80),labelZh,labelEn,eye,target,fov
    }))
  }
}

export function createStudio(maxBytes = 256*1024*1024) {
  const entries = []
  let bytes = 0
  // Intern the encoded public assets across revisions, preserving the original
  // JSON wire format and the admission checks on each individual snapshot.
  const resources = new Map()
  function retain(bundle) {
    const source=Buffer.from('{"source":'+JSON.stringify(bundle.source)+',"assets":{')
    const parts=[source], refs=[]
    let own=source.length
    for (const [name,url] of Object.entries(bundle.assets)) {
      const key=createHash('sha256').update(url).digest('hex')
      const label=Buffer.from((refs.length?',':'')+JSON.stringify(name)+':')
      const resource=resources.get(key) ?? {key,bytes:Buffer.from(JSON.stringify(url)),refs:0}
      resource.refs++
      if (resource.refs===1) {
        resources.set(key,resource)
        bytes+=resource.bytes.length
      }
      refs.push(resource)
      parts.push(label,resource.bytes)
      own+=label.length
    }
    parts.push(Buffer.from('}}'))
    own+=2
    function release() {
      for (const resource of refs) {
        resource.refs--
        if (resource.refs) continue
        resources.delete(resource.key)
        bytes-=resource.bytes.length
      }
      bytes-=own
    }
    bytes+=own
    const size=parts.reduce((n,part)=>n+part.length,0)
    if (size>maxBytes) {
      release()
      throw Error('Scene exceeds the Studio preview budget')
    }
    return {parts,size,release}
  }
  const clients = new Map()
  const publishing = new Map()
  const initialCameras = new Map()
  const history = session => entries.filter(item=>item.session === session).map(item=>item.meta)
  const reference = session => entries.find(item=>item.session===session && item.reference)?.reference
  const notify = session => {
    const message = 'data: '+JSON.stringify(history(session))+'\n\n'
    for (const [response,id] of clients) if (session === id) response.write(message)
  }

  async function commit(session, scene, directory, label, signal) {
    signal.throwIfAborted()
    const previous = history(session).at(-1)
    if (previous?.revision === scene.revision && previous.directory === directory) return previous
    const bundle = await bundleScene(scene)
    signal.throwIfAborted()
    const meta = describe(scene,directory,label,previous)
    entries.push({session,meta,payload:retain(bundle)})
    initialCameras.delete(session)
    const changed = new Set([session])
    function remove(index) {
      const [old] = entries.splice(index,1)
      old.payload.release()
      changed.add(old.session)
    }
    if (history(session).length > versionLimit) remove(entries.findIndex(item=>item.session === session))
    while (bytes > maxBytes) remove(0)
    for (const id of changed) notify(id)
    return meta
  }

  // Serialize reads as well as builds so a slow publication can't replace a newer one.
  async function publish(session, read, directory, label, signal) {
    if (!session) throw Error('Studio requires an active DSH session')
    const previous = publishing.get(session)
    const task = (async()=>{
      await previous?.catch(()=>{})
      signal.throwIfAborted()
      return commit(session,await read(),directory,label,signal)
    })()
    publishing.set(session,task)
    try { return await task }
    finally { if (publishing.get(session) === task) publishing.delete(session) }
  }

  function mount(ctx,projectFor) {
    const handler = async (req,res,peer) => {
      if (peer === undefined) {
        // DSH 0.2 dispatches the request without an admitted Peer.
        const admission = ctx.connection.admit(req)
        if ('rejection' in admission || admission.peer !== ctx.connection.browserPeer)
          return res.writeHead(admission.rejection ?? 403).end()
      } else if (peer.principal.kind !== 'owner') {
        // DSH 0.3 authenticates the route before dispatch. Desktop has its own owner Peer.
        return res.writeHead(403).end()
      }
      const url = new URL(req.url,'http://localhost')
      const session = url.searchParams.get('session')
      if (!session) return res.writeHead(400).end()
      res.setHeader('Cache-Control','private, no-store')
      res.setHeader('X-Content-Type-Options','nosniff')
      if (req.method==='POST' && url.pathname===studioPath+'/restore') {
        if (req.headers['content-type']!=='application/json') return res.writeHead(415).end()
        try {
          if (!history(session).length && !publishing.has(session)) {
            // Never take a path from the browser. Reopen only the attached
            // session's last scene through the original workspace checks.
            const project = projectFor?.(session)
            if (!project) return res.writeHead(404).end()
            await publish(session,project.read,project.directory,undefined,project.signal)
          } else await publishing.get(session)
          return res.writeHead(204).end()
        } catch {
          return res.writeHead(422).end()
        }
      }
      if (req.method==='POST' && url.pathname===studioPath+'/mount') {
        if (req.headers['content-type']!=='application/json') return res.writeHead(415).end()
        let data = ''
        try {
          for await (const chunk of req) {
            data += chunk
            if (data.length>4096) return res.writeHead(413).end()
          }
          const {id,at,turn} = JSON.parse(data)
          if (typeof id!=='string' || !id || !Array.isArray(at) || at.length!==2 || !at.every(Number.isFinite) ||
              (turn!==undefined && !Number.isFinite(turn))) {
            return res.writeHead(400).end()
          }
          const project = projectFor?.(session)
          if (!project?.writeMount) return res.writeHead(404).end()
          const snapshotId = url.searchParams.get('id')
          const item = snapshotId
            ? entries.find(entry=>entry.session===session && entry.meta.id===snapshotId)
            : entries.findLast(entry=>entry.session===session)
          if (snapshotId && !item) return res.writeHead(404).end()
          const {scene:updatedScene,mount:updatedMount} = await project.writeMount(id,{at,turn})
          if (item) {
            const nextPayload = retain(await bundleScene(updatedScene))
            item.payload.release()
            item.payload = nextPayload
            item.meta.mounts = {...(item.meta.mounts ?? {}), [id]:updatedMount}
            item.meta.revision = updatedScene.revision
            if (item.reference) item.reference.revision = updatedScene.revision
          }
          res.setHeader('Content-Type','application/json')
          return res.writeHead(200).end(JSON.stringify({ok:true,id,mount:updatedMount,revision:updatedScene.revision}))
        } catch (error) {
          if (error instanceof SyntaxError) return res.writeHead(400).end()
          const status = /not mounted|Invalid mount|scene-plan\.json/i.test(error?.message) ? 400 : 422
          res.setHeader('Content-Type','application/json')
          return res.writeHead(status).end(JSON.stringify({error:String(error?.message ?? 'mount failed')}))
        }
      }
      const initialView = url.pathname===studioPath+'/camera'
      if (req.method==='POST' && (initialView || url.pathname===studioPath+'/reference')) {
        if (req.headers['content-type']!=='application/json') return res.writeHead(415).end()
        let data = ''
        try {
          for await (const chunk of req) {
            data += chunk
            if (data.length>4096) return res.writeHead(413).end()
          }
          const {selected,camera,selection=selected==null ? [] : [selected]} = JSON.parse(data)
          if (camera!=null && !validCamera(camera)) return res.writeHead(400).end()
          const pose = camera && {eye:camera.eye,target:camera.target,fov:camera.fov}
          if (initialView) {
            if (!pose) return res.writeHead(400).end()
            if (!history(session).length && [...clients.values()].includes(session)) initialCameras.set(session,pose)
            return res.writeHead(204).end()
          }
          const item = entries.find(entry=>entry.session===session && entry.meta.id===url.searchParams.get('id'))
          if (!item) return res.writeHead(404).end()
          const {directory,revision,label,objects} = item.meta
          if (!Array.isArray(selection) || selection.length>objects.length || selection.some(id=>!objects.includes(id)) ||
              new Set(selection).size!==selection.length) return res.writeHead(400).end()
          for (const entry of entries) if (entry.session===session) delete entry.reference
          item.reference = {directory,revision,label,selected:selection[0] ?? null,selection,camera:pose}
          return res.writeHead(204).end()
        } catch {
          return res.writeHead(400).end()
        }
      }
      if (req.method!=='GET') return res.writeHead(400).end()
      if (url.pathname === studioPath+'/events') {
        res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
        clients.set(res,session)
        res.once('close',()=>{
          clients.delete(res)
          if (![...clients.values()].includes(session)) initialCameras.delete(session)
        })
        res.write('data: '+JSON.stringify(history(session))+'\n\n')
        return
      }
      res.setHeader('Content-Type','application/json')
      if (url.pathname === studioPath+'/snapshot') {
        const id = url.searchParams.get('id')
        const item = entries.find(entry=>entry.session === session && entry.meta.id === id)
        if (item) return res.end(Buffer.concat(item.payload.parts,item.payload.size))
      }
      res.writeHead(404).end()
    }
    ctx.effect(()=>{
      const unregister = ctx.webServer.register({kind:'prefix',path:studioPath,auth:'required',handler})
      const timer = setInterval(()=>{ for (const client of clients.keys()) client.write(': ping\n\n') },20000)
      return ()=>{
        clearInterval(timer)
        unregister()
        for (const client of clients.keys()) client.end()
        clients.clear()
        initialCameras.clear()
      }
    })
  }
  return {mount,publish,history,reference,initialCamera:session=>initialCameras.get(session)}
}
