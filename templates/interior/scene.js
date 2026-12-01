import { plaster } from './materials.js'

// Furniture mounting locations are editable in the plan, independently of the shell.
export function buildScene({ THREE: T, scene, plan, kit }) {
  const [width, height, depth] = plan.room
  const wall = plaster({color:'#e5dfd3'})
  const floorFinish = plaster({color:'#ada395', relief:0.002})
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
  slab(width, height, thickness, 0, height/2, -back, wall)
  const sill = height*0.27, lintel = height*0.82, opening = width*0.52
  slab(width, sill, thickness, 0, sill/2, back, wall)
  slab(width, height-lintel, thickness, 0, (height+lintel)/2, back, wall)
  for (const side of [-1, 1]) {
    slab((width-opening)/2, lintel-sill, thickness, side*(width+opening)/4, (lintel+sill)/2, back, wall)
  }
  slab(opening+0.08, 0.05, 0.32, 0, sill, back, trim)
  const table = kit.table()
  table.body.name = 'table'
  table.top.name = 'table_top'
  const lamp = kit.tableLamp()
  lamp.name = 'lamp'
  scene.add(table.body,lamp)
  scene.add(new T.HemisphereLight('#edf4ff', '#bcaba0', 1.25))
  const sun = new T.DirectionalLight('#ffdfad', 3.4)
  sun.userData.lightRole = 'daylight'
  sun.position.set(-1, height+1.5, back-5)
  sun.target.position.set(0, 0, 1)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const reach = Math.max(width, depth)
  Object.assign(sun.shadow.camera, {left:-reach, right:reach, top:reach, bottom:-reach, far:reach*4})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.015
  scene.add(sun, sun.target)
}
