import { contactShadows, windowLight } from './window-light.js'
import { oakFinish, wovenFabric, plaster } from './materials.js'

// Furniture mounting locations are editable in the plan, independently of the shell.
export function buildScene({ THREE: T, scene, plan, kit }) {
  const [width, height, depth] = plan.room
  const wall = plaster({color:'#e5dfd3'})
  const floorFinish = oakFinish(width,depth)
  const trim = new T.MeshStandardMaterial({color:'#ad8b69', roughness:0.56})
  const thickness = 0.15
  const shell = new T.Group()
  shell.name = 'shell'
  const structure = new T.Group()
  structure.userData.rigidPart = true
  shell.add(structure)
  scene.add(shell)
  function slab(w, h, d, x, y, z, material) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.position.set(x, y, z)
    structure.add(mesh)
    return mesh
  }
  scene.background = new T.Color('#c5d9e1')
  const floor = slab(width, thickness, depth, 0, -thickness/2, 0, floorFinish)
  floor.name = 'floor'
  floor.userData.ground = true
  slab(width, thickness, depth, 0, height + thickness/2, 0, wall)
  for (const side of [-1, 1]) {
    slab(thickness, height, depth, side*(width+thickness)/2, height/2, 0, wall)
  }
  const back = -(depth+thickness)/2
  // The route begins just inside this open doorway, facing the window.
  const jambX = -0.6, doorWidth = 1, doorHeight = 2.18
  for (const side of [-1,1]) {
    const span = (width-doorWidth)/2-side*jambX
    slab(span,height,thickness,side*(width-span)/2,height/2,-back,wall)
    slab(.065,doorHeight,.20,jambX+side*(doorWidth/2+.0325),doorHeight/2,-back,trim)
  }
  slab(doorWidth,height-doorHeight,thickness,jambX,(height+doorHeight)/2,-back,wall)
  slab(doorWidth+.13,.065,.2,jambX,doorHeight+.0325,-back,trim)
  const sill = height*0.27, lintel = height*0.82, opening = width*0.79
  slab(width, sill, thickness, 0, sill/2, back, wall)
  slab(width, height-lintel, thickness, 0, (height+lintel)/2, back, wall)
  for (const side of [-1, 1]) {
    slab((width-opening)/2, lintel-sill, thickness, side*(width+opening)/4, (lintel+sill)/2, back, wall)
  }
  const frameGroup = new T.Group()
  frameGroup.name = 'window'
  structure.add(frameGroup)
  frameGroup.add(slab(opening+0.08, 0.05, 0.32, 0, sill, back, trim))
  const frame = new T.MeshStandardMaterial({color:'#e4ded0',roughness:0.64})
  for (const x of [-opening/2+0.0325,-opening/6,opening/6,opening/2-0.0325]) {
    frameGroup.add(slab(0.065,lintel-sill,0.09,x,(sill+lintel)/2,back,frame))
  }
  for (const y of [sill+0.0275,lintel-0.0275,sill+(lintel-sill)*0.72]) {
    frameGroup.add(slab(opening,0.055,0.09,0,y,back,frame))
  }
  slab(width,0.085,0.02,0,0.0425,back+thickness/2+0.01,trim)
  for (const side of [-1,1]) slab(0.02,0.085,depth,side*(width/2-0.01),0.0425,0,trim)
  // Recessed reveals catch highlights along the opening.
  for (const side of [-1,1]) {
    slab(.09,lintel-sill+.08,.055,side*(opening/2+.03),(lintel+sill)/2,back+.1,frame)
  }
  slab(opening+.15,.09,.055,0,lintel+.035,back+.1,frame)
  const table = kit.table()
  table.top.material = oakFinish(1.35,0.68,{planks:false})
  table.body.name = 'table'
  table.top.name = 'table_top'
  const lamp = kit.tableLamp()
  lamp.name = 'lamp'
  // Folded linen over a pair of rolled brass hems, with a real socket and bulb.
  lamp.traverse(shade=>{
    if (!shade.userData.lampShade) return
    shade.material.dispose()
    shade.material=wovenFabric({color:'#f4e2be',repeat:[12,3],relief:.0003})
    shade.material.side=T.DoubleSide
    shade.material.emissive.set('#503211')
  })
  scene.add(table.body,lamp)
  const journal = new T.Group()
  journal.name = 'journal'
  journal.userData.rigidPart = true
  const linen = wovenFabric({color:'#405e59',repeat:[7,10],relief:0.00035})
  const cover = kit.panel(0.215,0.004,0.29,linen,0.0015)
  cover.position.y = 0.002
  journal.add(kit.contact(cover,'cover'))
  const paper = kit.panel(0.207,0.019,0.28,new T.MeshStandardMaterial({color:'#eadfc4',roughness:0.91}),0.002)
  paper.position.y = 0.0135
  const lid = cover.clone()
  delete lid.userData.mountContact
  lid.position.y = 0.025
  const label = kit.writtenNote(['FIELD NOTES','Botanical survey   /   01'],{width:0.128,height:0.061,paper:'#dfd7ba',ink:'#34463b'})
  label.rotation.x = -Math.PI/2
  label.position.set(0,0.0271,-0.049)
  const elastic = kit.panel(0.008,0.002,0.287,new T.MeshStandardMaterial({color:'#354841',roughness:0.91}),0.0007)
  elastic.position.set(0.083,0.027,0)
  const binding = kit.panel(.009,.026,.29,linen,.003)
  binding.position.set(-.104,.013,0)
  journal.add(paper,lid,label,elastic,binding)
  scene.add(journal)
  windowLight(scene,{center:new T.Vector3(0,(sill+lintel)/2,back+thickness/2),width:opening,height:lintel-sill})
  return {createComposer:contactShadows}
}
