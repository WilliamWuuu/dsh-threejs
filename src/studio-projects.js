import {z} from 'zod'

// Rebuild the index from the DSH log, including sessions created before Studio
// was installed. Only completed scene operations can supply a directory.
const tools = new Set(['scene_init','scene_publish','scene_check','scene_preview'])
const directory = z.string().min(1).max(1024)
const schema = z.object({
  current:directory.nullable(),
  pending:z.array(z.object({call:z.string(),directory}))
})

export const studioProjects = {
  key:'threejsProject',
  stateSchema:schema,
  stateVersion:1,
  init:()=>({current:null,pending:[]}),
  apply(state,{type,data}) {
    if (type==='working-directory/change') return {current:null,pending:[]}
    if (type==='turn/start' && state.pending.length) return {...state,pending:[]}
    if (type==='tool/call' && tools.has(data.name)) {
      let args
      try { args = JSON.parse(data.arguments) } catch { return state }
      if (!directory.safeParse(args?.directory).success) return state
      return {...state,pending:[...state.pending,{call:data.callId,directory:args.directory}]}
    }
    if (type!=='tool/result' || !state.pending.length) return state
    const message = data.message
    const match = state.pending.find(p=>p.call===message.toolCallId)
    if (!match) return state
    return {current:message.isError ? state.current : match.directory,pending:state.pending.filter(p=>p!==match)}
  },
  wire:{viewSchema:directory.nullable(),view:state=>state.current}
}
