import {randomUUID} from 'node:crypto'
import {lstat,mkdir,readFile,readdir,rename,unlink,writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {isAbsolute,join} from 'node:path'

const MiB=1024*1024
const entry=/^[a-zA-Z0-9_-]{1,100}\.[12]k\.json$/

export function assetCacheDirectory() {
  const home=homedir()
  const base=process.platform==='darwin' ? join(home,'Library','Caches')
    : process.platform==='win32' ? process.env.LOCALAPPDATA : process.env.XDG_CACHE_HOME
  return join(base && isAbsolute(base) ? base : join(home,'.cache'),'dsh-threejs','polyhaven','v1')
}

// Only verified provider downloads enter this directory. Never cache project
// files, user edits, search terms, or session metadata. Paths are host-owned.
export function assetCache(directory,limit=256*MiB) {
  async function trim() {
    const items=[]
    let total=0
    for (const file of await readdir(directory)) {
      if (!entry.test(file)) continue
      const path=join(directory,file)
      const stat=await lstat(path)
      if (!stat.isFile()) continue
      total+=stat.size
      items.push({path,size:stat.size,time:stat.mtimeMs})
    }
    for (const item of items.sort((a,b)=>a.time-b.time)) {
      if (total<=limit) break
      await unlink(item.path)
      total-=item.size
    }
  }
  return {
    async read(key,signal) {
      if (!directory || !entry.test(key)) return
      const path=join(directory,key)
      const stat=await lstat(path)
      if (stat.isFile() && stat.size<=32*MiB) return readFile(path,{encoding:'utf8',signal})
    },
    async save(key,body) {
      if (!directory || !entry.test(key) || Buffer.byteLength(body)>limit) return
      await mkdir(directory,{recursive:true,mode:0o700})
      const temp=join(directory,randomUUID()+'.tmp')
      try {
        await writeFile(temp,body,{flag:'wx',mode:0o600})
        await rename(temp,join(directory,key))
      } catch (error) {
        if (error.code!=='EEXIST') await unlink(temp).catch(()=>{})
        throw error
      }
      await trim()
    }
  }
}
