import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react'
import {createViewport, endpoint} from './viewport.js'
import {createGrid} from './grid.js'
import {createBear} from './bear.js'
import {Projects, panel, projectOf, watchProjects} from './projects.jsx'
import styles from './studio.css'

export const inject = ['slots','sessions','layout','uiConversation','uiWorkspace','locale']
const views = {'室内全景':'Room','工作台主视角':'Desk view','桌边':'Close-up','全景':'Overview','从门口看床':'Doorway','从床边看入口':'Entrance','谷口远望':'Valley','谷底步道':'Trail','近看岩层':'Rock detail'}
const items = {shell:['房间','Room'],floor:['地板','Floor'],table:['工作台','Desk'],table_top:['桌面','Desktop'],lamp:['台灯','Lamp'],journal:['笔记本','Notebook']}
const languageMatches = (text,zh)=>typeof text==='string' && !!text && /[\u3400-\u9fff]/.test(text)===zh
function viewName(view,index,zh) {
  const localized = zh ? view.labelZh : view.labelEn
  if (typeof localized==='string' && localized) return localized
  if (languageMatches(view.label,zh)) return view.label
  const known = zh ? Object.keys(views).find(key=>views[key]===view.label) : Object.hasOwn(views,view.label) && views[view.label]
  return known || (zh?'视角 ':'View ')+(index+1)
}
function itemName(meta,id,zh) {
  const names = meta.names?.[id]
  const name = names?.[zh?'zh':'en'] || names?.label
  if (typeof name==='string' && (languageMatches(name,zh) || names?.[zh?'zh':'en'])) return name
  return Object.hasOwn(items,id) ? items[id][zh?0:1] : (zh?'物体':'Object')
}
function Grid({sessionId,zh,hidden=false}) {
  const grid = useRef(null)
  useEffect(()=>{
    let timer,request
    const dispose = createGrid(grid.current,camera=>{
      clearTimeout(timer)
      timer = setTimeout(()=>{
        request?.abort()
        request = new AbortController()
        fetch(endpoint(sessionId,'camera'),{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({camera}),signal:request.signal
        }).catch(()=>{}) // The grid remains interactive during reconnects.
      },80)
    })
    return ()=>{
      clearTimeout(timer)
      request?.abort()
      dispose()
    }
  },[sessionId])
  const help = zh?'拖动旋转，滚轮缩放，右键拖动平移':'Drag to orbit, scroll to zoom, right-drag to pan'
  return <canvas ref={grid} hidden={hidden} className="studio-grid" aria-label={help}/>
}

function Welcome({sessionId,zh}) {
  const host = useRef(null)
  const bear = useRef(null)
  const [moving,setMoving] = useState(false)
  // Mount the grid on first use, then preserve its framing across toggles.
  const [grid,setGrid] = useState(null)
  const [fallback,setFallback] = useState(false)
  const t = (cn,en)=>zh ? cn : en
  useEffect(()=>{
    if (grid || fallback) return
    const canvas = document.createElement('canvas')
    canvas.className = 'studio-bear'
    host.current.append(canvas)
    try {
      bear.current = createBear(canvas,()=>setFallback(true))
    } catch {
      setFallback(true)
    }
    return ()=>{
      bear.current?.dispose()
      bear.current = null
      canvas.remove()
    }
  },[grid,fallback])
  const play = moving ? t('暂停漂浮','Pause floating') : t('开始漂浮','Start floating')
  const reset = t('恢复封面视角','Reset cover view')
  const toggle = grid ? t('显示小熊','Show bear') : t('打开构图网格','Show framing grid')
  if (fallback) return <Grid sessionId={sessionId} zh={zh}/>
  return <>
    {grid!==null && <Grid sessionId={sessionId} zh={zh} hidden={!grid}/>}
    {!grid && <div className="studio-welcome" ref={host} role="img"
        aria-label={t('立体小熊，拖动旋转，滚轮缩放','3D bear. Drag to orbit, scroll to zoom')}/>}
    <div className="studio-welcome-tools">
      {!grid && <>
        <button title={play} aria-label={play} onClick={()=>{
          bear.current?.motion(!moving)
          setMoving(!moving)
        }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={moving?'M8 5v14M16 5v14':'M6 4l13 8-13 8Z'}/></svg>
        </button>
        <button title={reset} aria-label={reset} onClick={()=>{bear.current?.reset(); setMoving(false)}}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/></svg>
        </button>
      </>}
      <button title={toggle} aria-label={toggle} onClick={()=>{setGrid(!grid); setMoving(false)}}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={grid?'M5 9a3 3 0 1 1 4-4a10 10 0 0 1 6 0a3 3 0 1 1 4 4c5 9-1 12-7 12S0 18 5 9Z M8 12h.1M16 12h.1M11 15h2l-1 1Z':'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18'}/>
        </svg>
      </button>
    </div>
  </>
}

function Preview({sessionId, session, running, project, zh}) {
  const t = (cn,en)=>zh ? cn : en
  const canvas = useRef(null)
  const viewport = useRef(null)
  const [versions,setVersions] = useState([])
  const [welcome] = useState(()=>!project)
  const [connection,setConnection] = useState('connecting')
  const [status,setStatus] = useState({})
  const [{meta,selection=[]},setScene] = useState({})
  const [note,setNote] = useState('')
  const [reference,setReference] = useState(null)
  const [receipt,setReceipt] = useState('')
  const [sending,setSending] = useState(false)
  const [expanded,setExpanded] = useState(false)
  const [retry,setRetry] = useState(0)
  const [transformMode,setTransformMode] = useState('none')
  const [mountStatus,setMountStatus] = useState('')
  const mountTimer = useRef(null)
  const latest = versions.at(-1)
  const messages = {
    connecting:t('连接中','Connecting…'), reconnecting:t('正在重连','Reconnecting…'),
    restoring:t('正在打开项目','Opening project…'),restore:t('无法打开上次的场景，请检查工程文件或让 AI 重新发布。','Could not open the last scene. Check the project files or ask the agent to publish again.'),
    unavailable:t('无法读取此版本','This version is unavailable.'),timeout:t('加载超时','Loading timed out.'),
    sent:t('已发送','Sent'),failed:t('发送失败，请重试','Could not send. Try again.'),
    expired:t('画面已过期，请切换到当前画面','This preview expired. Switch to the current view.'),
    saving:t('保存中…','Saving…'),saved:t('已保存','Saved'),saveFailed:t('保存失败','Save failed')
  }

  useEffect(()=>{
    const viewer = createViewport(canvas.current,setScene,setStatus,async ({meta:activeMeta,id,mount})=>{
      clearTimeout(mountTimer.current)
      setMountStatus('saving')
      try {
        const response = await fetch(endpoint(sessionId,'mount',activeMeta?.id),{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({id,at:mount.at,turn:mount.turn})
        })
        if (!response.ok) throw Error('mount')
        const payload = await response.json().catch(()=>null)
        setVersions(prev=>prev.map(v=>v.id===activeMeta?.id
          ? {...v,revision:payload?.revision ?? v.revision,mounts:{...(v.mounts ?? {}),[id]:payload?.mount ?? mount}}
          : v))
        setMountStatus('saved')
        mountTimer.current = setTimeout(()=>setMountStatus(''),2500)
      } catch {
        setMountStatus('saveFailed')
      }
    })
    viewport.current = viewer
    const events = new EventSource(endpoint(sessionId,'events'))
    let seen,closed = false
    events.onmessage = event=>{
      const rows = JSON.parse(event.data)
      setConnection('')
      setVersions(rows)
      const target = rows.at(-1)
      if (target && target.id!==seen) viewer.show(sessionId,target)
      if (!target && !seen && project) {
        setConnection('restoring')
        fetch(endpoint(sessionId,'restore'),{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
          .then(response=>{if (!response.ok) throw Error('restore')})
          .catch(()=>{
            if (closed || seen!=='restoring') return
            setConnection('')
            setStatus({error:'restore'})
          })
      }
      seen = target?.id ?? (project?'restoring':'empty')
    }
    events.onerror = ()=>setConnection('reconnecting')
    return ()=>{
      closed = true
      clearTimeout(mountTimer.current)
      events.close()
      viewer.destroy()
    }
  },[sessionId,retry])

  function editNote(value) {
    if (!value.trim()) setReference(null)
    else if (!reference) setReference({meta,selection,camera:viewport.current.camera()})
    setNote(value)
    setReceipt('')
  }

  const stale = reference && reference.meta.id!==meta?.id
  const selected = stale ? reference.selection : selection
  const target = stale ? reference.meta : meta
  async function submit(event) {
    event.preventDefault()
    if (!reference || !note.trim() || sending) return
    setSending(true)
    setReceipt('')
    try {
      const numbers = selected.map((id,i)=>'#'+(i+1)+' '+itemName(target,id,zh)).join(t('、',', '))
      const response = await fetch(endpoint(sessionId,'reference',target.id),{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({selection:selected,camera:stale?reference.camera:viewport.current.camera()})
      })
      if (!response.ok) throw Error(response.status===404?'expired':'failed')
      const context = t('场景 V','Scene V')+target.number
      const text = note.trim()+'\n'+[context,numbers].filter(Boolean).join(' · ')
      const result = await session.prompt([{type:'text',text}],running ? 'steer' : 'queue')
      if (!result.ok) throw Error('failed')
      editNote('')
      setReceipt('sent')
    } catch (error) {
      setReceipt(error.message==='expired'?'expired':'failed')
    } finally {
      setSending(false)
    }
  }
  const changeTransformMode = mode=>{
    const next = mode==='translate' || mode==='rotate' ? mode : 'none'
    setTransformMode(next)
    viewport.current?.setTransformMode(next)
  }
  const singleSelected = selection.length===1 ? selection[0] : null
  const canTransform = !!(singleSelected && meta?.mounts?.[singleSelected])
  const send = sending?t('发送中','Sending…'):running?t('插话','Steer'):t('发送','Send')
  const version = v=>'V'+v.number
  const progress = messages[connection] || (status.loading?t('加载中…','Loading…'):running?t('生成中…','Generating…'):messages[mountStatus] || '')
  return <section className={'studio-preview'+(expanded?' is-expanded':'')}>
    {meta && <div className="studio-tools">
      <strong>{t('场景','Scene')}</strong>
      {versions.length>0 && <select aria-label={t('预览版本','Version')} title={meta.label} value={meta.id} onChange={e=>{
        viewport.current.show(sessionId,versions.find(v=>v.id===e.target.value))
      }}>
        {!versions.some(v=>v.id===meta.id) && <option value={meta.id} disabled>{t('当前画面','Current view')}</option>}
        {versions.map(v=><option key={v.id} title={v.label} value={v.id}>{version(v)}{v===latest?t(' · 最新',' · Latest'):''}</option>)}
      </select>}
      {languageMatches(meta.label,zh) && <span className="studio-change" title={meta.label}>{meta.label}</span>}
      <span className="studio-status" role="status">{progress}</span>
      <button onClick={()=>setExpanded(!expanded)}>{expanded?t('返回分屏','Split view'):t('放大','Expand')}</button>
    </div>}
    <div className="studio-canvas" ref={canvas}/>
    {!meta && welcome && <Welcome sessionId={sessionId} zh={zh}/>}
    {!meta && !status.error && progress && connection!=='connecting' &&
      <div className="studio-progress" role="status">{progress}</div>}
    {status.error && <div className="studio-error" role="alert">{messages[status.error] || t('无法渲染场景','Could not render scene')}
      <button onClick={()=>!latest?setRetry(n=>n+1):viewport.current.show(sessionId,latest)}>{t('重试','Retry')}</button>
    </div>}
    {meta && <>
      <div className="studio-tools">
        {meta.views.map((v,i)=><button key={v.id} onClick={()=>viewport.current.view(v.id)}>
          {viewName(v,i,zh)}
        </button>)}
        {canTransform && <span className="studio-gizmo" role="group" aria-label={t('调整位置','Transform')}>
          <button type="button" className={transformMode==='translate'?'is-active':''} aria-pressed={transformMode==='translate'}
            onClick={()=>changeTransformMode('translate')}>{t('移动','Move')}</button>
          <button type="button" className={transformMode==='rotate'?'is-active':''} aria-pressed={transformMode==='rotate'}
            onClick={()=>changeTransformMode('rotate')}>{t('旋转','Rotate')}</button>
          <button type="button" className={transformMode==='none'?'is-active':''} aria-pressed={transformMode==='none'}
            onClick={()=>changeTransformMode('none')}>{t('关闭','Off')}</button>
        </span>}
        <span className="studio-hint">{t('拖动环视 · 滚轮缩放 · 点击多选','Drag to orbit · Scroll to zoom · Click to select')}</span>
      </div>
      <form onSubmit={submit} className="studio-feedback">
        {stale && <button type="button" className="studio-reference" disabled={sending}
          onClick={()=>setReference({meta,selection,camera:viewport.current.camera()})}>
          {version(target)} · {t('切换到当前画面','Use current view')}
        </button>}
        {selected.map((id,i)=>{
          const label = itemName(target,id,zh)
          return <button key={id} type="button" className="studio-chip" disabled={sending}
            aria-label={t('取消选中 ','Remove ')+(i+1)+' '+label}
            onClick={()=>{
              const next = selected.filter(item=>item!==id)
              if (stale) setReference({...reference,selection:next})
              else viewport.current.select(next)
            }}>
            <b>{i+1}</b><span>{label}</span>×
          </button>
        })}
        <input aria-label={t('场景反馈','Scene feedback')} value={note} disabled={sending} onChange={e=>editNote(e.target.value)}
          placeholder={t('告诉 AI 如何修改…','Describe your changes…')}/>
        {receipt && <span role="status">{messages[receipt]}</span>}
        <button type="submit" aria-label={send} title={send} disabled={sending || !note.trim()}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20V4M5 11l7-7 7 7"/></svg>
        </button>
      </form>
    </>}
  </section>
}

function Studio({sessionId,useSession,useSessions,renderFactorySlot,ctx}) {
  const chat = useRef(null)
  const zh = useSyncExternalStore(fn=>ctx.locale.subscribe(fn),()=>ctx.locale.getSnapshot().active).startsWith('zh')
  const project = useSessions(s=>projectOf(s.byId[sessionId]))
  const running = useSession(s=>s.running)
  const blank = useSession(s=>s.blank)
  const openState = useSession(s=>s.openState)
  const [width,setWidth] = useState(30)
  const root = useRef(null)
  const resize = value=>setWidth(Math.max(20,Math.min(65,value)))
  return <div className="three-studio" lang={zh?"zh-CN":"en"}>
    <div className="studio-title" data-window-drag="">
      <strong>Three.js Studio</strong>
      <button onClick={()=>ctx.layout.selectPanel(null)}>{zh?'返回对话':'Back to chat'}</button>
    </div>
    {sessionId ? <div className="studio-split" ref={root} style={{'--chat-width':width+'%'}}>
      <div className="studio-chat" ref={chat}>
        {renderFactorySlot('conversation.content',{variant:'embedded',phase:blank?'hero':'active',hero:!!blank})}
        <Projects {...{ctx,chat,blank,sessionId,useSessions,zh}}/>
      </div>
      <div className="studio-divider" role="separator" aria-label={zh?'调整对话宽度':'Resize chat'} aria-orientation="vertical" tabIndex={0}
        aria-valuenow={width} aria-valuemin={20} aria-valuemax={65}
        onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e=>{
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const rect = root.current.getBoundingClientRect()
          resize(Math.round((e.clientX-rect.left)/rect.width*100))
        }}
        onKeyDown={e=>{
          if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
            e.preventDefault()
            resize(width+(e.key==='ArrowLeft'?-4:4))
          }
        }}/>
      {openState==='open' ?
        <Preview key={sessionId} sessionId={sessionId} session={ctx.sessions.binding(sessionId).session} running={running} project={project} zh={zh}/> :
        <div className="studio-preview" role="status">
          {openState==='error' && (zh?'无法打开会话':'Unable to open session')}
        </div>}
    </div> : <p>{zh?'请先在左侧新建或选择一个会话。':'Start or open a session in the sidebar.'}</p>}
  </div>
}

function StudioIcon({size}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
    <path d="M12 2 22 7.5V17L12 22 2 17V7.5L12 2ZM2 7.5 12 13 22 7.5M12 13V22"/>
  </svg>
}

export function apply(ctx) {
  ctx.effect(()=>{
    const style = document.createElement('style')
    style.textContent = styles
    document.head.append(style)
    return ()=>style.remove()
  })
  ctx.slots.inject('main',function* () {
    yield ctx.slots.register({
      name:'main',key:panel,children:{'threejs.workspace':{kind:'single',scope:'session-maybe'}}
    },({renderSlot})=>renderSlot('threejs.workspace',{}))
    yield ctx.slots.register({name:'threejs.workspace'},props=><Studio {...props} ctx={ctx}/>)
  })
  ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({
    name:'sidebar.panellist',id:panel,order:20,label:()=>'Three.js Studio'
  },StudioIcon))
  ctx.effect(()=>watchProjects(ctx))
}
