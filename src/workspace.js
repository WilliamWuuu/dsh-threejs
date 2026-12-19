import { validateDirection } from './art-direction.js'
import { validateBrief } from './brief.js'
import path from 'node:path'
import { ToolArgsError } from '@deepseek-ai/dsh-tools'
import { buildDocument } from './document.js'
import { loadProject, starterFiles, starterPlan } from './project.js'

export async function sceneDirectory(ctx, exec, directory) {
  if (!directory?.trim() || path.isAbsolute(directory) || directory.split(/[\\/]/).includes('..'))
    throw new ToolArgsError(['directory must be relative to the current session directory'])
  const signal = exec.signal
  const cwd = exec.agent ? await ctx.workingDirectory.ensure(exec.agent,signal) :
    exec.session ? ctx.workingDirectory.get(exec.session) : undefined
  const resolve = file => ctx.fs.resolve(file,{cwd,signal})
  const base = await resolve('.')
  const root = await resolve(directory)
  const confined = target => {
    if (!ctx.fs.contains(base,root) || !ctx.fs.contains(root,target)) throw new ToolArgsError(['Scene path leaves the workspace'])
    return target
  }
  confined(root)
  const target = async file => confined(await resolve(path.join(directory,file)))
  return {
    path:ctx.fs.processPath(root),
    async exists(file) { return !!await ctx.fs.stat(await target(file),signal) },
    async list(folder) {
      const entries = await ctx.fs.listDir(await target(folder),signal)
      // The DSH directory provider may resolve links. Keep traversal inside
      // the scene and skip directory symlinks rather than following cycles.
      const result = []
      for (const {name,type,size} of entries) {
        if (name.startsWith('.') || ['node_modules','dist'].includes(name)) continue
        if (type === 'directory' && (await ctx.fs.lstat(path.join(directory,folder,name),{cwd},signal))?.type === 'symlink') continue
        result.push({name,type,size})
      }
      return result
    },
    async read(file,limit=32*1024*1024) {
      return Buffer.from(await ctx.fs.readBytes(await target(file),signal,limit))
    },
    async create(file,content) {
      const dest = await target(file)
      if (await ctx.fs.stat(dest,signal)) return false
      const policy = ctx.get('sandboxPolicy')?.resolve(exec.agent ? {session:exec.agent.session} : {})
      if (ctx.fs.sandboxMode !== undefined && !policy) throw new ToolArgsError(['Scene creation requires the session filesystem policy'])
      try {
        const outcome = await ctx.fs.writeText(dest,content,{kind:'createIfAbsent'},signal,policy)
        ctx.emit('fs/observed',dest,{kind:'present',version:outcome.version},exec)
        return true
      } catch (e) {
        if (e.code === 'FS_NOT_OBSERVED' && await ctx.fs.stat(dest,signal)) return false
        throw e
      }
    },
    async write(file,content) {
      const dest = await target(file)
      const policy = ctx.get('sandboxPolicy')?.resolve(exec.agent ? {session:exec.agent.session} : {})
      if (ctx.fs.sandboxMode !== undefined && !policy) throw new ToolArgsError(['Scene write requires the session filesystem policy'])
      const existing = await ctx.fs.stat(dest,signal)
      const precondition = existing?.version !== undefined ? {kind:'ifVersion', version:existing.version} :
        existing ? undefined : {kind:'createIfAbsent'}
      const outcome = await ctx.fs.writeText(dest,content,precondition,signal,policy)
      ctx.emit('fs/observed',dest,{kind:'present',version:outcome.version},exec)
      return outcome
    }
  }
}

export async function initScene(io,mode,sceneType,brief,artDirection) {
  if (artDirection!==undefined) artDirection=validateDirection(artDirection)
  if (brief!==undefined) brief=validateBrief(brief)
  const created = [], kept = []
  const requested = await starterPlan(mode,sceneType ?? 'general')
  const planFile = 'scene-plan.json'
  const isNew = await io.create(planFile,JSON.stringify(requested,null,2)+'\n')
  const plan = isNew ? requested : JSON.parse((await io.read(planFile,65536)).toString('utf8'))
  if (plan.mode !== mode) throw new ToolArgsError(['Existing scene mode is '+plan.mode+'. Use the same mode or a new directory.'])
  if (sceneType && plan.sceneType && sceneType !== plan.sceneType) throw new ToolArgsError(['Existing scene type is '+plan.sceneType+'. Use the same type or a new directory.'])
  if (isNew) created.push(planFile)
  else kept.push(planFile)
  const type = plan.sceneType ?? sceneType ?? null
  const files=await starterFiles(mode,type)
  // Don't impose sample furniture or views on an existing custom project.
  if (!isNew) files.delete('scene-brief.json')
  if (artDirection) files.set('art-direction.json',JSON.stringify(artDirection,null,2)+'\n')
  if (brief) files.set('scene-brief.json',JSON.stringify(brief,null,2)+'\n')
  for (const [file,content] of files) {
    if (file === planFile) continue
    const added = await io.create(file,content)
    if (added) created.push(file)
    else kept.push(file)
  }
  return {directory:io.path,created,kept}
}

export async function readScene(io,mode) {
  if (await io.exists('index.html')) return loadProject(io,mode)
  const plan = JSON.parse((await io.read('scene-plan.json',65536)).toString('utf8'))
  if (mode !== undefined) plan.mode = mode
  const source = (await io.read('scene.js',1024*1024)).toString('utf8')
  return {plan,...await buildDocument(plan,source)}
}
