// A tubular trefoil with a moving frame along its centerline. Render the
// front-facing quads in depth order so the home page needs no WebGL context.
const { sin, cos, PI, hypot } = Math
const center = t => [sin(t)+2*sin(2*t), cos(t)-2*cos(2*t), -1.14*sin(3*t)]
const unit = a => {
  const length = hypot(...a)
  return a.map(v => v/length)
}
const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a]

function mesh(rings, sides) {
  const points = [], faces = []
  for (let i=0; i<rings; i++) {
    const t = i*2*PI/rings
    const p = center(t)
    const tangent = unit(center(t+.001).map((v,k) => v-p[k]))
    const axis = unit(cross(tangent,[0,0,1]))
    const other = cross(tangent,axis)
    for (let j=0; j<sides; j++) {
      const angle = j*2*PI/sides
      const normal = axis.map((v,k) => v*cos(angle)+other[k]*sin(angle))
      const pos = p.map((v,k) => v+.745*normal[k])
      points.push({pos,normal})
    }
  }
  const at = (i,j) => points[(i%rings)*sides+j%sides]
  for (let i=0; i<rings; i++) {
    for (let j=0; j<sides; j++) {
      faces.push([at(i,j), at(i+1,j), at(i+1,j+1), at(i,j+1)])
    }
  }
  return {points,faces}
}

export function makeKnot(canvas) {
  const ctx = canvas.getContext('2d')
  const {points,faces} = mesh(114,24)
  let turn = 0, pitch = 0, scroll = 0
  function draw() {
    const a = turn+.06+scroll*2.5, b = pitch-.10+scroll*1.3, c = .33+scroll*.85
    const ca=cos(a), sa=sin(a), cb=cos(b), sb=sin(b), cc=cos(c), sc=sin(c)
    function project([x,y,z]) {
      const u=ca*x+sa*z, v=ca*z-sa*x, w=cb*y-sb*v
      return [cc*u-sc*w, sc*u+cc*w, cb*v+sb*y]
    }
    let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity
    for(const p of points) {
      const [x,y,z] = project(p.pos)
      const [nx,ny,nz] = project(p.normal)
      p.x=x; p.y=y; p.z=z
      p.light=-.45*nx-.73*ny+.51*nz
      p.nz=nz
      left=Math.min(left,x); right=Math.max(right,x)
      top=Math.min(top,y); bottom=Math.max(bottom,y)
    }
    const visible=[]
    for(const face of faces) {
      const [p,q,r,s] = face
      if(p.nz+q.nz+r.nz+s.nz < -.15) continue
      face.depth=p.z+q.z+r.z+s.z
      visible.push(face)
    }
    visible.sort((p,q) => p.depth-q.depth)
    const scale = Math.min(canvas.width*.86/(right-left),canvas.height*.90/(bottom-top))
    ctx.resetTransform()
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.translate(canvas.width/2,canvas.height*.495)
    ctx.scale(scale,scale)
    ctx.translate(-(left+right)/2,-(top+bottom)/2)
    ctx.lineJoin='round'
    ctx.strokeStyle='#1a130e'
    ctx.lineWidth=.017
    for(const [p,q,r,s] of visible) {
      const light=(p.light+q.light+r.light+s.light)/4
      const lit=Math.max(0,light)
      const gleam=lit**9
      const shade=Math.max(0,.24-light)
      ctx.fillStyle='rgb('+(255-144*shade**2)+','+(73+41*lit+65*gleam-56*shade)+','+(16+19*lit+76*gleam-22*shade)+')'
      ctx.beginPath()
      ctx.moveTo(p.x,p.y)
      ctx.lineTo(q.x,q.y)
      ctx.lineTo(r.x,r.y)
      ctx.lineTo(s.x,s.y)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
  }
  let frame
  function requestDraw(){
    if(!frame) frame=requestAnimationFrame(()=>{frame=0;draw()})
  }
  new ResizeObserver(()=>{
    const dpr=Math.min(2,devicePixelRatio)
    canvas.width=Math.round(canvas.clientWidth*dpr)
    canvas.height=Math.round(canvas.clientHeight*dpr)
    requestDraw()
  }).observe(canvas)
  let drag
  canvas.addEventListener('pointerdown', e=>{
    if(!e.isPrimary || e.button!==0) return
    canvas.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,turn,pitch}
  })
  canvas.addEventListener('lostpointercapture', ()=>{drag=null})
  canvas.addEventListener('pointermove', e=>{
    if(!drag || !e.isPrimary) return
    turn=drag.turn+(e.clientX-drag.x)*5/canvas.clientWidth
    pitch=drag.pitch-(e.clientY-drag.y)*5/canvas.clientWidth
    requestDraw()
  })
  canvas.addEventListener('keydown', e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return
    e.preventDefault()
    turn+=(e.key==='ArrowRight')*.2-(e.key==='ArrowLeft')*.2
    pitch+=(e.key==='ArrowUp')*.2-(e.key==='ArrowDown')*.2
    requestDraw()
  })
  return progress=>{
    if(scroll===progress) return
    scroll=progress
    requestDraw()
  }
}
