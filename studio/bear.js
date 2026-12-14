import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import drawing from './bear.svg'

// This renderer is local to the welcome screen. Only the grid can set a project camera.
export function createBear(canvas,onFailure) {
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-200,200,200,-200,1,2200)
  camera.position.set(0,0,950)
  const renderer = new T.WebGLRenderer({canvas,alpha:true,premultipliedAlpha:false})
  const root = new T.Group()
  scene.add(root)
  const controls = new OrbitControls(camera,renderer.domElement)
  controls.enablePan = false
  controls.minZoom = .6
  controls.maxZoom = 2.4
  controls.rotateSpeed = .47
  controls.minPolarAngle = .36
  controls.maxPolarAngle = Math.PI-.36
  controls.update()
  controls.saveState()
  const darkMode = matchMedia('(prefers-color-scheme: dark)')
  const ink = new T.Color()
  // The offscreen pass records both the surface artwork and the part ID.
  // Outline a visible boundary once, including where two pieces overlap.
  const target = new T.WebGLRenderTarget(1,1,{
    minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false
  })
  const composite = new T.Scene()
  const flat = new T.OrthographicCamera(-1,1,1,-1,0,2)
  const outline = new T.ShaderMaterial({
    uniforms:{frame:{value:target.texture},ink:{value:ink},radius:{value:new T.Vector2()}},
    depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 screen;
      void main(){ screen=uv; gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader:`
      uniform sampler2D frame;
      uniform vec2 radius;
      uniform vec3 ink;
      varying vec2 screen;
      void main(){
        vec4 center=texture2D(frame,screen);
        float line=0.;
        for(int i=0;i<8;i++){
          float a=float(i)*.78539816;
          vec4 adjacent=texture2D(frame,screen+radius*vec2(cos(a),sin(a)));
          line=max(line,step(.002,abs(center.g-adjacent.g))*(1.-max(center.b,adjacent.b)));
        }
        float mask=max(line,center.r);
        gl_FragColor=vec4(ink,mask);
        #include <colorspace_fragment>
      }
    `
  })
  composite.add(new T.Mesh(new T.PlaneGeometry(2,2),outline))
  let nextId=1
  function encoded(tone){
    return new T.MeshBasicMaterial({color:new T.Color(tone,nextId++/255,0)})
  }
  // Each part has its own surface and line details. Local marks are projected
  // in the reference camera, so the lettering follows the rounded jacket.
  const source = new DOMParser().parseFromString(drawing,'image/svg+xml').documentElement
  const parts = ['jacket','pendant'].map(id=>source.querySelector('#'+id))
  const masks = new T.TextureLoader()
  async function surface(group,bounds){
    const copy = group.cloneNode(true)
    copy.firstElementChild.remove()
    if(group.id==='pendant')copy.querySelectorAll('.shine').forEach(s=>s.remove())
    const style = source.querySelector('style').textContent
    const mask = '<svg xmlns="http://www.w3.org/2000/svg" width="'+bounds.w*8+'" height="'+bounds.h*8+'" viewBox="'+[bounds.x,bounds.y,bounds.w,bounds.h].join(' ')+'"><style>'+style+'</style><rect x="'+bounds.x+'" y="'+bounds.y+'" width="'+bounds.w+'" height="'+bounds.h+'" fill="white"/>'+new XMLSerializer().serializeToString(copy)+'</svg>'
    const url=URL.createObjectURL(new Blob([mask],{type:'image/svg+xml'}))
    let map
    try { map=await masks.loadAsync(url) } finally { URL.revokeObjectURL(url) }
    map.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(),8)
    return new T.ShaderMaterial({
      uniforms:{map:{value:map},id:{value:nextId++/255}},
      vertexShader:`
        varying vec2 projected;
        attribute float side;
        varying float front;
        void main(){
          front=side;
          projected=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader:`
        uniform sampler2D map;
        uniform float id;
        varying float front;
        varying vec2 projected;
        void main(){
          float k=texture2D(map,projected).r;
          gl_FragColor=vec4((1.-smoothstep(.06,.98,k))*smoothstep(-.014,.012,front),id,0.,1.);
        }
      `
    })
  }
  const v = (x,y,z)=>new T.Vector3(x-150,242-y,z)
  // Close each section around its individual axis with elliptical cross sections.
  // The original outline is exactly the widest section at the neutral angle.
  async function buildPart(group) {
    const [cx,cy,z,depth,tiltX=0,tiltY=0] = group.dataset.form.split(' ').map(Number)
    const edge = group.querySelector('.form')
    const length = edge.getTotalLength()
    const n = Math.max(56,Math.ceil(length/.99))
    const levels = 48
    const boundary = Array.from({length:n},(_,i)=>{
      const point=edge.getPointAtLength(length*i/n)
      return new T.Vector2(point.x,point.y)
    })
    if(T.ShapeUtils.area(boundary)>0)boundary.reverse()
    const box=new T.Box2().setFromPoints(boundary)
    const bounds = {x:box.min.x-1,y:box.min.y-1,w:Math.ceil(box.max.x-box.min.x)+2,h:Math.ceil(box.max.y-box.min.y)+2}
    const positions=[],uv=[],indices=[],sides=[]
    for(let j=0;j<=levels;j++) {
      const a=Math.PI*(j/levels-.5)
      const scale=Math.cos(a)
      // Give the jacket's edge a finite UV slope as it wraps around the side.
      const inset=group.id==='jacket' ? .28*Math.abs(a)*Math.exp(-6*Math.abs(a)):0
      for(let i=0;i<n;i++) {
        const p=boundary[i]
        const x=cx+(p.x-cx)*scale, y=cy+(p.y-cy)*scale
        const dz=depth*Math.sin(a)
        const loc=v(x,y,z+dz+tiltX*(x-cx)+tiltY*(y-cy))
        positions.push(loc.x,loc.y,loc.z)
        sides.push(Math.sin(a))
        uv.push((x-(p.x-cx)*inset-bounds.x)/bounds.w,1-(y-(p.y-cy)*inset-bounds.y)/bounds.h)
        if(j===levels)continue
        const k=j*n+i, next=j*n+(i+1)%n
        indices.push(k,next,k+n,k+n,next,next+n)
      }
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geo.setAttribute('side',new T.Float32BufferAttribute(sides,1))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const material=await surface(group,bounds)
    if(disposed) {
      geo.dispose()
      material.uniforms.map.value.dispose()
      material.dispose()
      return
    }
    const part=new T.Mesh(geo,material)
    part.name=group.id

    root.add(part)
    return part
  }
  const solid=encoded(0)
  const axisY = new T.Vector3(0,1,0)
  const axisZ = new T.Vector3(0,0,1)
  const tau = 2*Math.PI
  // Blue flags fine geometry that already has its own stroke width.
  const stroke = encoded(1)
  stroke.color.b=1
  function mesh(parent,geometry,material=encoded(0)){
    const object=new T.Mesh(geometry,material)
    parent.add(object)
    return object
  }
  function partFrame(parent,name,origin){
    const group=new T.Group()
    group.name=name
    group.position.copy(origin)
    parent.add(group)
    return group
  }
  function round(parent,p,rx,ry,rz,material){
    const object=mesh(parent,new T.SphereGeometry(1,48,32),material)
    object.scale.set(rx,ry,rz)
    object.position.copy(p)
    return object
  }
  function seam(parent,points,radius=.48,closed=false,material=stroke){
    const path=new T.CatmullRomCurve3(points,closed)
    return mesh(parent,new T.TubeGeometry(path,Math.max(24,points.length*3),radius,7,closed),material)
  }

  // Each row is a ring. Duplicate its endpoint to allow a UV seam.
  // All surfaces are evaluated in the part's local frame, independent of the camera.
  function rings(parent,material,rows,sample,segments=80){
    const vertices=[],uv=[],indices=[]
    for(let j=0;j<=rows;j++){
      for(let i=0;i<=segments;i++){
        const s=i/segments, t=j/rows
        const p=sample(tau*s,t,j)
        vertices.push(p.x,p.y,p.z)
        uv.push(s,t)
        if(i===segments || j===rows)continue
        const a=j*(segments+1)+i,b=a+segments+1
        indices.push(a,a+1,b,b,a+1,b+1)
      }
    }
    const geo=new T.BufferGeometry()
    geo.setIndex(indices)
    geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    material.side=T.DoubleSide
    return mesh(parent,geo,material)
  }

  // Map a unit direction to the slightly pear-shaped skull. Its inverse lets us
  // register the muzzle from the artwork and keep every edge seated on the cheek.
  const widthAt=y=>73.2+20*T.MathUtils.smoothstep(-y,-.2,.82)
  function skull(n,offset=0){
    return v(109+widthAt(n.y)*n.x,143-80*n.y,25+(74+.66*(widthAt(n.y)-74))*n.z).addScaledVector(n,offset)
  }
  function direction(x,y){
    const b=(143-y)/80,a=(x-109)/widthAt(b)
    return new T.Vector3(a,b,Math.sqrt(Math.max(0,1-a*a-b*b))).normalize()
  }
  function disc(parent,mat,point,rows=16){
    return rings(parent,mat,rows,(a,r)=>point(r*Math.cos(a),r*Math.sin(a)))
  }
  function eye(name,normal,up){
    const eye=partFrame(root,name,new T.Vector3())
    // Both eyes have the same angular span. Their visible widths are determined
    // by the angle between the camera and the local tangent plane.
    const across=up.clone().cross(normal).normalize()
    function lid(u,w,lift=0){
      const h=.346*u,k=.423*w
      const n=normal.clone().multiplyScalar(Math.sqrt(1-h*h-k*k))
        .addScaledVector(across,h).addScaledVector(up,k)
      return skull(n,.16+3.2*(1-u*u-w*w)+lift)
    }
    disc(eye,encoded(0),(u,w)=>lid(u,w),32)
    const shift=name==='near-eye'?-.215:.215
    function patch(mat,cx,cy,rx,ry,lift){
      disc(eye,mat,(u,w)=>lid(cx+rx*u,cy+ry*w,lift))
    }
    patch(encoded(0),shift,.075,.525,.784,.28)
    const pupil=encoded(1)
    const shine=pupil.clone()
    shine.color.r=0
    patch(pupil,shift,.075,.438,.68,.56)
    patch(shine,shift-.037,.412,.13,.201,.84)
    patch(shine,shift+.036,-.27,.094,.137,.84)
    patch(shine,shift,.075,.113,.097,.84)
    patch(pupil,shift,.075,.052,.048,1.1)
  }
  function ear(name,center,normal){
    const ear=partFrame(root,name,center)
    ear.quaternion.setFromUnitVectors(axisZ,normal.normalize())
    // Sweep one continuous profile from the back around a soft rim into the cup.
    const profile=[[0,-10],[.4,-9.5],[.78,-7],[.96,-3],[1,1],[.97,4],[.87,6.9],
      [.76,8],[.68,7.4],[.63,6],[.56,4.7],[.38,3.5],[0,3]]
    const surfaceAt=(a,r,z)=>new T.Vector3(16*r*Math.cos(a),18*r*Math.sin(a),z)
    rings(ear,encoded(0),profile.length-1,(a,t,j)=>surfaceAt(a,...profile[j]))
    seam(ear,Array.from({length:40},(_,i)=>surfaceAt(tau*i/40,.704,7.78)),.43,true)
  }
  function face(){
    const head=rings(root,encoded(0),104,(a,t)=>{
      const lat=(t-.5)*Math.PI
      return skull(new T.Vector3(Math.cos(lat)*Math.sin(a),Math.sin(lat),Math.cos(lat)*Math.cos(a)))
    },176)
    head.name='head'
    // The line between the two eye anchors defines the symmetry plane.
    // Mirror the eye axes and ear cups in head space, before camera rotation.
    const near=direction(133,100),far=direction(43.7,119)
    const right=near.clone().sub(far).normalize()
    const up=new T.Vector3(-.49,.84,0)
    up.z=-near.dot(up)/near.z
    up.normalize()
    eye('near-eye',near,up)
    eye('far-eye',far,up.clone().reflect(right))
    const origin=skull(new T.Vector3(0,0,0))
    const earOffset=new T.Vector3(49,66,1)
    const facing=new T.Vector3(-.21,.29,.94)
    ear('near-ear',origin.clone().add(earOffset),facing)
    ear('far-ear',origin.clone().add(earOffset.reflect(right)),facing.clone().reflect(right))

    function relief(path,cx,cy,mat,height){
      const len=path.getTotalLength()
      const edge=Array.from({length:129},(_,i)=>path.getPointAtLength(len*i/128))
      rings(root,mat,33,(a,t,j)=>{
        const r=Math.min(1,j/32)
        const p=edge[Math.round(a/tau*128)]
        const x=cx+r*(p.x-cx),y=cy+r*(p.y-cy)
        return skull(direction(x,y)).addScaledVector(axisZ,j===33?-.45:height(x,y,r))
      },128)
    }
    const snout=(x,y)=>1+15*Math.exp(-(((x-81)/40)**2+((y-146)/40)**2))
    relief(source.querySelector('#snout'),84,154,encoded(0),(x,y,r)=>snout(x,y)*Math.sqrt(1-r*r)+.2)
    relief(source.querySelector('#nose'),72,119,encoded(1),(x,y,r)=>snout(x,y)*.65+1+6*(1-r*r))
    return head
  }
  // Axial rows are [distance from joint, radius, optional lateral offset].
  // Adjacent pieces overlap at the joints so even the underside stays closed.
  function bone(name,origin,end){
    const joint=partFrame(root,name,origin)
    const y=end.clone().sub(origin).normalize()
    const x=y.clone().cross(axisZ).normalize()
    joint.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,x.clone().cross(y)))
    return joint
  }
  function polar(a,y,r,dx=0){
    return new T.Vector3(dx+r*Math.cos(a),y,r*Math.sin(a))
  }
  function lathe(parent,profile,mat=encoded(0)){
    return rings(parent,mat,profile.length-1,(a,t,j)=>polar(a,...profile[j]))
  }
  function arm(name,start,hand,side){
    const joint=bone(name,start,hand)
    const d=start.distanceTo(hand)
    lathe(joint,[
      [-16,0],[-14,9],[-9,15],[-3,18],[4,20],[17,22],[29,23],
      [d-34,22.4],[d-28,21.4],[d-23,19],[d-21,16],[d-21,0]
    ])
    // Ribbed cuff and wristband wrap completely around the forearm.
    lathe(joint,[[d-24,0],[d-24,17],[d-21,18.9],[d-17,17.8],[d-16,16],[d-16,0]])
    lathe(joint,[[d-17,0],[d-17,16],[d-16,16.4],[d-8,16.4],[d-6,14],[d-6,0]])
    for(let i=0;i<24;i++){
      const a=i*tau/24
      seam(joint,[polar(a,d-21,18.93),polar(a,d-19,18.45),polar(a,d-17,17.83)],.26)
      if(i%3===0){
        const corners=[[0,-14.6],[.48,-14.6],[.48,-8.4],[0,-8.4]]
        const edge=[]
        for(let k=0;k<4;k++){
          for(let j=0;j<6;j++){
            const [u,h]=corners[k], [u2,h2]=corners[(k+1)%4]
            edge.push(polar(a+u+(u2-u)*j/6,d+h+(h2-h)*j/6,16.52))
          }
        }
        seam(joint,edge,.54,true)
      }
    }
    const paw=encoded(0)
    round(joint,new T.Vector3(0,-1+d,0),14.2,13.7,14.2,paw)
    round(joint,new T.Vector3(11*side,d-1,4),5.2,7.4,5.5,paw)
    for(let i=0;i<5;i++){
      const a=(i-2)*.61
      const n=new T.Vector3(Math.sin(a),Math.cos(a),0)
      const claw=mesh(joint,new T.ConeGeometry(2.8,7.3,24))
      claw.quaternion.setFromUnitVectors(axisY,n)
      claw.position.copy(n).multiplyScalar(15.25).y+=d-1
    }
    // Embroidered sleeve emblem on the side of each upper arm.
    const badge=(x,y)=>polar(Math.PI/2+x/22,d-35+y,22.79-y*.12)
    for(let i=0;i<4;i++){
      const a=i*tau/4
      const points=Array.from({length:20},(_,j)=>{
        const r=3+2.8*Math.cos(tau*j/20),s=1.9*Math.sin(tau*j/20)
        return badge(Math.cos(a)*r-Math.sin(a)*s,Math.sin(a)*r+Math.cos(a)*s)
      })
      seam(joint,points,.42,true)
    }
  }
  function leg(name,hip,ankle){
    const joint=bone(name,hip,ankle)
    const d=hip.distanceTo(ankle)
    lathe(joint,[[-15,0],[-13,13],[-6,20],[4,23],[d*.4,22.6],[d*.68,20.7],
      [d-10,18],[d-7,17],[d-2,14],[d,0]])
    lathe(joint,[[d-9,0],[d-9,17.7],[d-6,18.2],[d-3,16],[d-3,0]])
    // Stitched side seams end in a double fold above the rolled hem.
    for(const a of [0,Math.PI]){
      seam(joint,[polar(a,3,23.12),polar(a+.04,d*.4,22.77),polar(a+.07,d*.68,20.88),
        polar(a+.08,d-10,18.08)],.39)
    }
    seam(joint,[polar(.75,d*.67,20.9),polar(1,d*.7,20.42),polar(1.18,d*.75,19.4)],.4)
    seam(joint,[polar(1.35,d-10,18.35),polar(1.59,d-11,18.8),polar(2.3,d-14,20.1)],.45)
    round(joint,new T.Vector3(0,d,0),13.4,14,13.4)
  }

  // High tops share a last. Sections give height, half-width, heel and toe
  // extents. The tongue, laces and side panels follow this curved surface.
  function shoe(name,ankle,pitch,yaw,roll){
    const joint=partFrame(root,name,ankle)
    joint.rotation.set(pitch,yaw,roll,'ZXY')
    const rows=[
      [8,0,0,0],[8,14,-13,14],[6,16,-15,16],[1,16.8,-16,17],
      [-5,16.5,-16.5,18],[-11,16,-17,20],[-14.5,16.6,-17.3,24],
      [-17,17.2,-17.7,28],[-19,18.2,-18,35],[-21,18.8,-18.5,40],
      [-24,19.3,-19,43],[-28,19.5,-19,45],[-34,19.7,-19,45.5],
      [-35,19.7,-19,45.5],[-37,19.9,-19.3,45.5],[-40,19.4,-19,44.5],
      [-41.5,18,-18,43],[-42,15,-16,41],[-42,0,12,12]
    ]
    function at(a,row,offset=0){
      const i=Math.min(rows.length-2,Math.floor(row))
      const [y,w,heel,toe]=rows[i].map((val,j)=>T.MathUtils.lerp(val,rows[i+1][j],row-i))
      const curve=x=>Math.sign(x)*Math.pow(Math.abs(x),.82)
      return new T.Vector3((w+offset)*curve(Math.sin(a)),y,
        (toe+heel)*.5+(.5*(toe-heel)+offset)*curve(Math.cos(a)))
    }
    function section(first,last){
      rings(joint,encoded(0),last-first,(a,t,j)=>at(a,first+j))
    }
    section(0,13)
    section(13,18)
    const loop=(row,thickness)=>seam(joint,Array.from({length:64},(_,i)=>at(i*tau/64,row,.08)),thickness,true)
    loop(3,.4)
    loop(15,.37)
    seam(joint,Array.from({length:64},(_,i)=>at(i*tau/64,17,.1)),.51,true)
    for(const z of [-8,-2,4,16,22,28,34]){
      const width=z>28?9:z<0?11:12
      const tread=[[-width,z],[-6,z-.8],[0,z+1.8],[6,z-.8],[width,z]]
      seam(joint,tread.map(([x,depth])=>new T.Vector3(x,-42.08,depth)),.45)
    }
    for(const side of [-1,1]){
      const line=(coords,r=.42)=>seam(joint,coords.map(([a,j])=>at(a*side,j,.12)),r)
      line([[.48,2],[.53,4],[.56,6],[.6,7],[.62,8],[.8,9],[1.17,10],[1.43,11],[1.52,13]])
      line([[.54,5],[.88,5],[1.28,5.5],[1.8,6.5],[2.25,7],[2.6,6],[Math.PI,5]])
      line([[2.3,7],[2.13,9],[2.05,11],[2.02,13]])
      line([[.52,4],[.83,3.7],[1.12,3.3],[1.48,2]])
    }
    for(const j of [4.3,5.7,6.94]){
      const lace=Array.from({length:18},(_,i)=>at((i/17-.5)*1.18,j+.13*Math.sin(Math.PI*i/17),.48))
      seam(joint,lace,1.08,false,encoded(0))
    }
    seam(joint,Array.from({length:24},(_,i)=>at((i/23-.5)*1.56,8.48-.85*Math.cos(Math.PI*(i/23-.5)),.12)),.45)
  }
  function body(){
    round(root,v(121,216,11),24,22,22)
    arm('near-arm',v(174,228,16),v(251,275,-9),1)
    arm('far-arm',v(108,236,-18),v(91,303,-66),-1)
    const left=v(149,365,2),right=v(222,351,-37)
    leg('left-leg',v(135,315,-6),left)
    leg('right-leg',v(184,300,-16),right)
    shoe('left-shoe',left,.64,-.285,-.16)
    shoe('right-shoe',right,.61,-.21,.21)
  }
  function jewelry(head){
    const ray=new T.Raycaster()
    for(const id of ['chain','chain-back']){
      const beads=source.querySelectorAll('#'+id+' circle')
      const chain=[]
      for(const bead of beads){
        const x=+bead.getAttribute('cx'),y=+bead.getAttribute('cy')
        const radius=+bead.getAttribute('r')-.33
        ray.set(v(x,y,400),new T.Vector3(0,0,-1))
        const hit=ray.intersectObject(head,false)[0]
        const front = hit ? hit.point.z+radius+3 : (x<110?34:51)
        const z=id==='chain-back' ? 7+(x-160)*.65 : Math.max(front,x<110?34:52)
        const p=v(x,y,z)
        round(root,p,radius,radius,radius)
        chain.push(p)
      }
      chain.push(v(216,195,46))
      seam(root,chain,.34)
    }
    for(const p of source.querySelectorAll('#pendant .shine')){
      const [x,y,w,h]=p.getAttribute('transform').match(/[\d.]+/g).map(Number)
      // A four-point glint with a tapered cross section instead of a flat card.
      const center=v(x,y,53)
      rings(root,solid,16,(a,t)=>{
        const f=Math.sign(Math.cos(a))*Math.abs(Math.cos(a))**3.6
        const g=Math.sign(Math.sin(a))*Math.abs(Math.sin(a))**3.6
        return center.clone().add(new T.Vector3(w*f*Math.sin(t*Math.PI),h*g*Math.sin(t*Math.PI),
          3.1*Math.cos(t*Math.PI)))
      },48)
    }
  }

  let moving = false
  let previous=0, time=0, frame=0
  function draw(now){
    frame=0
    if(moving)time+=Math.min(50,now-previous)*.001
    previous=now
    root.position.y=Math.sin(time*.94)*3.4
    root.rotation.y=Math.sin(time*.7)*.028
    root.rotation.z=Math.sin(time*.56)*.012
    const halfLine=Math.max(.36,.585*camera.zoom)
    outline.uniforms.radius.value.set(halfLine/(camera.right-camera.left),halfLine/(camera.top-camera.bottom))
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    renderer.render(composite,flat)
    if(moving) requestDraw()
  }
  function requestDraw(){
    if(ready && !disposed && !frame)frame=requestAnimationFrame(draw)
  }
  function resize(){
    const width=canvas.clientWidth,height=canvas.clientHeight
    if(!width || !height) return
    const ratio=Math.min(2.45,3050/Math.max(width,height))
    renderer.setDrawingBufferSize(width,height,ratio)
    target.setSize(canvas.width,canvas.height)
    const scale=Math.min(width/350,height/510)
    camera.left=-(camera.right=width/(2*scale))
    camera.bottom=-(camera.top=height/(2*scale))
    camera.updateProjectionMatrix()
    requestDraw()
  }
  function theme(){
    ink.setStyle(getComputedStyle(canvas).color)
    requestDraw()
  }
  const sizeObserver=new ResizeObserver(resize)
  const themeObserver=new MutationObserver(theme)
  function fail(){
    if(!disposed) onFailure()
  }
  async function init(){
    await Promise.all(parts.map(buildPart))
    if(disposed) return
    body()
    jewelry(face())
    ready=true
    controls.addEventListener('change',requestDraw)
    sizeObserver.observe(canvas)
    for(const el of [document.documentElement,document.body]){
      themeObserver.observe(el,{attributes:true,attributeFilter:['style','class','data-dark','data-theme']})
    }
    darkMode.addEventListener('change',theme)
    resize()
    theme()
  }
  let disposed=false,ready=false
  canvas.addEventListener('webglcontextlost',fail)
  init().catch(fail)
  return {
    motion(value){
      moving=value
      requestDraw()
    },
    reset(){
      moving=false
      time=0
      controls.reset()
      requestDraw()
    },
    dispose(){
      disposed=true
      cancelAnimationFrame(frame)
      sizeObserver.disconnect()
      themeObserver.disconnect()
      darkMode.removeEventListener('change',theme)
      canvas.removeEventListener('webglcontextlost',fail)
      controls.dispose()
      const materials=new Set()
      for(const layer of [scene,composite]){
        layer.traverse(obj=>{
          if(!obj.isMesh) return
          obj.geometry.dispose()
          materials.add(obj.material)
        })
      }
      for(const mat of materials){
        mat.uniforms?.map?.value.dispose()
        mat.dispose()
      }
      target.dispose()
      renderer.dispose()
      if(!renderer.getContext().isContextLost()) renderer.forceContextLoss()
    }
  }
}
