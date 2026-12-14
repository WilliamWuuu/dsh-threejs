import React, {useEffect, useState} from 'react'
import {createPortal} from 'react-dom'

export const panel = 'threejs-studio'
export const projectOf = row=>row?.projectionValues?.threejsProject

function recentProjects(list,sessionId) {
  const key = row=>JSON.stringify([row?.cwd,projectOf(row)])
  const seen = new Set([key(list.byId[sessionId])])
  const rows = list.ids.map(id=>list.byId[id]).filter(row=>projectOf(row) && !row.origin)
    .sort((a,b)=>b.updatedAt-a.updatedAt)
  return rows.filter(row=>{
    const project = key(row)
    if (seen.has(project)) return false
    seen.add(project)
    return true
  }).slice(0,5)
}

// Wait until DSH has both retained the new session and revealed its default
// conversation. Don't undo an explicit Back to chat on subsequent updates.
export function watchProjects(ctx) {
  let previous, opened = false, disposed = false, holds = 0
  const update = ()=>{
    const row = Object.values(ctx.sessions.list.getSnapshot().byId).find(s=>s.retainedBy.mainView)
    if (!row) return
    if (row.id!==previous || row.retainedBy.mainView>holds) {
      previous = row.id
      opened = false
    }
    holds = row.retainedBy.mainView
    if (opened || !projectOf(row)) return
    queueMicrotask(()=>{
      if (disposed || opened || previous!==row.id) return
      const active = ctx.layout.panelInfo.getSnapshot().activePanelId
      if (active && active!==panel) return
      opened = true
      if (!active) ctx.layout.selectPanel(panel)
    })
  }
  const stop = ctx.sessions.list.subscribe(update)
  update()
  return ()=>{disposed=true;stop()}
}

export function Projects({ctx,chat,blank,sessionId,useSessions,zh}) {
  const list = useSessions(s=>s)
  const [slots,setSlots] = useState({})
  // The native composer owns the workspace picker and input. Its hero has no
  // public title slot, so target only this embedded composer, never the main UI.
  useEffect(()=>{
    if (!blank) return
    const root = chat.current
    if (!root) return
    const sync = ()=>{
      const seat = root.querySelector('[data-composer-seat]')
      const title = seat?.querySelector('[class*="_titleGroup"]')
      setSlots(old=>old.seat===seat && old.title===title ? old : {seat,title})
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root,{childList:true,subtree:true})
    return ()=>observer.disconnect()
  },[blank,chat,sessionId])
  const projects = recentProjects(list,sessionId)
  const heading = zh?'最近项目':'Recent projects'
  const links = projects.map(row=><button key={row.id} title={projectOf(row)} onClick={()=>{
    ctx.uiWorkspace.openSession(row.id)
    ctx.layout.selectPanel(panel)
  }}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 6h7l2 2h9v12H3z"/></svg>
    <span>{row.title || projectOf(row)}</span><span aria-hidden="true">↗</span>
  </button>)
  if (!blank) return links.length ? <details className="studio-projects"><summary>{heading}</summary>{links}</details> : null
  return <>
    {!zh && slots.title && createPortal(<span className="studio-headline">All you touch and all you see.</span>,slots.title)}
    {slots.seat && links.length>0 && createPortal(<nav className="studio-projects" aria-label={heading}>
      <strong>{heading}</strong>{links}
    </nav>,slots.seat)}
  </>
}
