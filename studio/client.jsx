import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react'
import {createViewport, endpoint} from './viewport.js'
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
function Preview({sessionId, session, running, project, zh}) {
  const t = (cn,en)=>zh ? cn : en
  const canvas = useRef(null)
  const viewport = useRef(null)
  const [versions,setVersions] = useState([])
  const [connection,setConnection] = useState('connecting')
  const [status,setStatus] = useState({})
  const [{meta,selection=[]},setScene] = useState({})
  const [note,setNote] = useState('')
  const [reference,setReference] = useState(null)
  const [receipt,setReceipt] = useState('')
  const [sending,setSending] = useState(false)
  const [expanded,setExpanded] = useState(false)
  const [retry,setRetry] = useState(0)
  const latest = versions.at(-1)
  const messages = {
    connecting:t('连接中','Connecting…'), reconnecting:t('正在重连','Reconnecting…'),
    restoring:t('正在打开项目','Opening project…'),restore:t('无法打开上次的场景，请检查工程文件或让 AI 重新发布。','Could not open the last scene. Check the project files or ask the agent to publish again.'),
    unavailable:t('无法读取此版本','This version is unavailable.'),timeout:t('加载超时','Loading timed out.'),
    sent:t('已发送','Sent'),failed:t('发送失败，请重试','Could not send. Try again.'),
    expired:t('画面已过期，请切换到当前画面','This preview expired. Switch to the current view.')
  }

  useEffect(()=>{
    const viewer = createViewport(canvas.current,setScene,setStatus)
    viewport.current = viewer
    const events = new EventSource(endpoint(sessionId,'events'))
    let seen,closed = false
    events.onmessage = event=>{
      const rows = JSON.parse(event.data)
      setConnection('')
      setVersions(rows)
      const target = rows.at(-1)
      if (target && target.id!==seen) viewer.show(sessionId,target)
      if (!target && !seen && !project) viewer.show(sessionId)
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
      seen = target?.id ?? (project?'restoring':'example')
    }
    events.onerror = ()=>setConnection('reconnecting')
    return ()=>{
      closed = true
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
      if (target.directory) {
        const response = await fetch(endpoint(sessionId,'reference',target.id),{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({selection:selected,camera:stale?reference.camera:viewport.current.camera()})
        })
        if (!response.ok) throw Error(response.status===404?'expired':'failed')
      }
      const context = target.directory ? t('场景 V','Scene V')+target.number : t('基于窗边工作台示例新建场景','Create a scene from the window desk example')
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
  const send = sending?t('发送中','Sending…'):running?t('插话','Steer'):t('发送','Send')
  const version = v=>v.directory?'V'+v.number:t('示例','Example')
  return <section className={'studio-preview'+(expanded?' is-expanded':'')}>
    <div className="studio-tools">
      <strong>{t('场景','Scene')}</strong>
      {versions.length>0 && <select aria-label={t('预览版本','Version')} title={meta?.directory?meta.label:undefined} value={meta?.id ?? ''} onChange={e=>{
        viewport.current.show(sessionId,versions.find(v=>v.id===e.target.value))
      }}>
        {!versions.some(v=>v.id===meta?.id) && <option value="" disabled>{t('当前画面','Current view')}</option>}
        {versions.map(v=><option key={v.id} title={v.label} value={v.id}>{version(v)}{v===latest?t(' · 最新',' · Latest'):''}</option>)}
      </select>}
      {meta?.directory && languageMatches(meta.label,zh) && <span className="studio-change" title={meta.label}>{meta.label}</span>}
      {meta?.directory===null && <span>{t('窗边工作台 · 示例','Window desk · Example')}</span>}
      <span className="studio-status" role="status">{messages[connection] || (status.loading?t('加载中…','Loading…'):running?t('生成中…','Generating…'):'')}</span>
      <button onClick={()=>setExpanded(!expanded)}>{expanded?t('返回分屏','Split view'):t('放大','Expand')}</button>
    </div>
    <div className="studio-canvas" ref={canvas}/>
    {status.error && <div className="studio-error" role="alert">{messages[status.error] || t('无法渲染场景','Could not render scene')}
      <button onClick={()=>status.error==='restore'?setRetry(n=>n+1):viewport.current.show(sessionId,latest)}>{t('重试','Retry')}</button>
    </div>}
    {meta && <>
      <div className="studio-tools">
        {meta.views.map((v,i)=><button key={v.id} onClick={()=>viewport.current.view(v.id)}>
          {viewName(v,i,zh)}
        </button>)}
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
          placeholder={meta.directory?t('告诉 AI 如何修改…','Describe your changes…'):t('基于示例创建场景…','Build from this example…')}/>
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
  const [width,setWidth] = useState(30)
  const root = useRef(null)
  const resize = value=>setWidth(Math.max(20,Math.min(65,value)))
  return <div className="three-studio" lang={zh?"zh-CN":"en"}>
    <div className="studio-title">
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
      <Preview key={sessionId} sessionId={sessionId} session={ctx.sessions.binding(sessionId).session} running={running} project={project} zh={zh}/>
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
