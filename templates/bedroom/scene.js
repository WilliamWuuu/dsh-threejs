import { oakFinish, plaster, wovenFabric } from './materials.js'
import { windowLight, contactShadows } from './window-light.js'

export function buildScene({THREE:T,scene,kit,plan}) {
  const [w,h,d]=plan.room, e=plan.bedroom.entrance
  const wall=plaster({color:'#e9e2d3'}), oak=oakFinish(w,d)
  const porcelain=new T.MeshStandardMaterial({color:'#f8f1df',roughness:.5})
  const linen=wovenFabric({color:'#ede6d6'}), moss=wovenFabric({color:'#76866c'})
  const shell=new T.Group()
  shell.name='shell'
  scene.add(shell)
  function box(parent,name,x,y,z,width,height,depth,mat,radius=0) {
    const part=radius ? kit.panel(width,height,depth,mat,radius) : new T.Mesh(new T.BoxGeometry(width,height,depth),mat)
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
  kit.contact(box(bed,'bed_base',0,.155,0,1.55,.31,2,oak,.02),'base')
  box(bed,'mattress',0,.425,0,1.55,.23,2,linen,.055)
  box(bed,'sleep_pillow',0,.6205,-.64,.72,.16,.44,linen,.06)
  box(bed,'throw_top',0,.5475,.45,1.50,.014,.64,moss,.005)
  windowLight(scene,{center:new T.Vector3(0,1.57,z+.06),width:1.6,height:1.3})
  return {createComposer:contactShadows}
}
