// A bounded horizontal approximation for one continuous indoor floor. It does
// not replace the viewer's walkRoute test of the user's exact supplied path.
export function approachMap(floor,obstacles,route) {
  const radius=.2, step=.1
  if (!floor || !route?.length) return
  const x0=floor.min[0]+radius, z0=floor.min[2]+radius
  const cols=Math.floor((floor.max[0]-radius-x0)/step+1e-6)+1
  const rows=Math.floor((floor.max[2]-radius-z0)/step+1e-6)+1
  if (cols<1 || rows<1 || cols*rows>25000) return
  const cell=([x,z])=>{
    const col=Math.round((x-x0)/step), row=Math.round((z-z0)/step)
    return col>=0 && col<cols && row>=0 && row<rows ? row*cols+col : -1
  }
  // For an exterior threshold, start at the first point of the first
  // segment inside the usable floor. Never skip a blocker to a later waypoint.
  let first=cell(route[0])
  if (first<0 && route[1]) {
    const [x,z]=route[0], dx=route[1][0]-x, dz=route[1][1]-z
    const n=Math.ceil(Math.hypot(dx,dz)/step)
    if (n>1000) return
    for (let i=1;i<=n && first<0;i++) first=cell([x+dx*i/n,z+dz*i/n])
  }
  if (first<0) return
  const state=new Uint8Array(rows*cols)
  for (const {min,max} of obstacles) {
    if (max[1]<=floor.max[1]+.05 || min[1]>=floor.max[1]+1.8) continue
    const left=Math.max(0,Math.ceil((min[0]-radius-x0)/step))
    const end=Math.min(cols,Math.floor((max[0]+radius-x0)/step)+1)
    if (left>=end) continue
    const top=Math.max(0,Math.ceil((min[2]-radius-z0)/step))
    const bottom=Math.min(rows-1,Math.floor((max[2]+radius-z0)/step))
    for (let i=top;i<=bottom;i++) state.fill(1,i*cols+left,i*cols+end)
  }
  const queue=[]
  function visit(index) {
    if (state[index]===0) { state[index]=2; queue.push(index) }
  }
  visit(first)
  for (let i=0;i<queue.length;i++) {
    const index=queue[i]
    if (index%cols) visit(index-1)
    if (index%cols<cols-1) visit(index+1)
    visit(index-cols)
    visit(index+cols)
  }
  return {step,radius,start:[+(x0+first%cols*step).toFixed(3),+(z0+Math.floor(first/cols)*step).toFixed(3)],
    reachable:point=>state[cell(point)]===2}
}
