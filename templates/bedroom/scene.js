import { oakFinish, plaster, wovenFabric } from './materials.js'
import { windowLight, contactShadows } from './window-light.js'

export function buildScene({THREE:T,scene,kit,plan}) {
  const [w,h,d]=plan.room, e=plan.bedroom.entrance
  const wall=plaster({color:'#e9e2d3'}), oak=oakFinish(w,d)
  const porcelain=new T.MeshStandardMaterial({color:'#f8f1df',roughness:.5})
  const linen=wovenFabric({color:'#ede6d6'}), moss=wovenFabric({color:'#607769',repeat:[12,9]})
  const shell=new T.Group()
  shell.name='shell'
  scene.add(shell)
  // Warp both faces of a closed cloth volume. The supported underside
  // stays flat through the centre while the outer edges and top can relax.
  function shapeCloth(part,width,height,depth,pillow) {
    part.geometry.dispose()
    const geometry=new T.BoxGeometry(width,height,depth,64,6,32)
    const pos=geometry.attributes.position
    for (let i=0;i<pos.count;i++) {
      const u=pos.getX(i)*2/width, v=pos.getZ(i)*2/depth, t=pos.getY(i)/height+.5
      let x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
      if (pillow) {
        const edge=Math.max(Math.abs(u),Math.abs(v))
        const loft=Math.sqrt(Math.max(0,(1-u**4)*(1-v**4)))
        const crease=Math.sin(22*u+3*v)*Math.sin(17*v-4*u)
        const seam=.012*Math.cos(5*u+v)*edge**4+.003*crease*edge**2
        x*=1-.06*v**4
        z*=1-.075*u**4
        const underside=-.08+.074*(1-loft)
        const crown=.006+.091*loft+.008*crease*edge**2
        y=underside*(1-t)+crown*t+seam
      } else {
        const ripple=Math.sin(19*u+1.6*Math.sin(3*v))+.55*Math.sin(37*u-2*v)
        const fold=Math.exp(-((v+.73)**2)/.016)
        z+=.009*Math.sin(6*u)+.003*Math.sin(22*u)
        y+=.001+.0006*ripple+t*(.012+.006*ripple+.024*fold)
      }
      pos.setXYZ(i,x,y,z)
    }
    geometry.computeVertexNormals()
    part.geometry=geometry
  }
  function box(parent,name,x,y,z,width,height,depth,mat,radius=0) {
    const part=radius ? kit.panel(width,height,depth,mat,radius) : new T.Mesh(new T.BoxGeometry(width,height,depth),mat)
    if (name==='sleep_pillow' || name==='throw_top')
      shapeCloth(part,width,height,depth,name==='sleep_pillow')
    part.name=name
    part.position.set(x,y,z)
    part.castShadow=part.receiveShadow=true
    parent.add(part)
    return part
  }
  box(shell,'floor',0,-.06,0,w,.12,d,oak)
  box(shell,'ceiling',0,h+.06,0,w,.12,d,wall)
  for(const side of [-1,1]) box(shell,'',side*(w+.12)/2,h/2,0,.12,h,d,wall)
  const z=-(d+.12)/2
  box(shell,'',0,.46,z,w,.92,.12,wall)
  box(shell,'',0,(2.22+h)/2,z,w,h-2.22,.12,wall)
  for(const side of [-1,1]) box(shell,'',side*(w+1.6)/4,1.57,z,(w-1.6)/2,1.3,.12,wall)
  const frameGroup=new T.Group()
  frameGroup.name='window'
  shell.add(frameGroup)
  // Window reveals sit within the cutout. Split the rails at each stile.
  for (const x of [-.77,0,.77]) box(frameGroup,'',x,1.57,z,.06,1.3,.095,porcelain)
  for (const y of [.95,1.88,2.19]) for (const x of [-.385,.385])
    box(frameGroup,'',x,y,z,.71,.06,.08,porcelain)
  box(frameGroup,'',0,.895,z+.165,1.78,.05,.21,oak)
  for (const side of [-1,1]) {
    box(shell,'',side*(w/2-.012),.052,0,.024,.104,d,porcelain)
  }
  box(shell,'',0,.052,z+.072,w-.048,.104,.024,porcelain)
  const left=e.center-e.width/2,right=e.center+e.width/2,doorHeight=2.1
  box(shell,'',(-w/2+left)/2,h/2,-z,w/2+left,h,.12,wall)
  box(shell,'',(w/2+right)/2,h/2,-z,w/2-right,h,.12,wall)
  box(shell,'',e.center,(doorHeight+h)/2,-z,e.width,h-doorHeight,.12,wall)
  box(shell,'hall_floor',e.center,-.06,(d+e.outsideDepth)/2,2,.12,e.outsideDepth,oak)
  box(shell,'',e.center,h/2,d/2+e.outsideDepth+.06,2,h,.12,wall)
  const door=box(shell,'door',right,doorHeight/2,d/2+.12+e.width/2,e.width,doorHeight,.035,oak)
  door.rotation.y=-Math.PI/2
  box(door,'handle',.32,0,.035,.12,.024,.035,porcelain)
  const lamp=new T.Group()
  lamp.name='ceiling_light'
  lamp.position.set(0,h,0)
  shell.add(lamp)
  const shade=new T.Mesh(new T.CylinderGeometry(.22,.20,.09,40),porcelain)
  shade.position.y=-.045
  lamp.add(shade)
  const light=new T.PointLight('#ffdfaa',6,7)
  light.userData.lightRole='fixture'
  light.position.y=-.105
  lamp.add(light)
  const bed=new T.Group()
  bed.name='bed'
  bed.position.set(-.8,0,-.67)
  scene.add(bed)
  // Full-width backboard rests behind the bed, below the sill.
  box(bed,'headboard',0,.44,-1.034,1.62,.88,.068,oak)
  kit.contact(box(bed,'bed_base',0,.155,0,1.55,.31,2,oak,.02),'base')
  box(bed,'mattress',0,.425,0,1.55,.23,2,linen,.055)
  box(bed,'sleep_pillow',0,.6205,-.64,.72,.16,.44,linen,.06)
  box(bed,'throw_top',0,.5475,.39,1.44,.014,1.06,moss,.005)
  windowLight(scene,{center:new T.Vector3(0,1.57,z+.06),width:1.6,height:1.3})
  return {createComposer:contactShadows}
}
