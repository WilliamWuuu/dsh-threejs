// Coordinates in meters. Positive Z faces the door, Y is up.
export function buildScene({ THREE: T, scene, kit, plan, interact }) {
  scene.background = new T.Color('#c9c2ae')
  const material = (color, roughness = .78) => new T.MeshStandardMaterial({color, roughness})
  const oak = kit.wood('#a47753'), walnut = kit.wood('#704b35'), lightOak = kit.wood('#bb966e')
  const plaster = material('#e1cdb7'), cream = material('#e6d9bd'), linen = material('#e8dfc9')
  const teal = material('#476963'), brass = material('#ba9254', .35)
  function put(object, parent, x,y,z, name) {
    object.position.set(x,y,z)
    if (name) object.name = name
    parent.add(object)
    return object
  }
  const group = (name,x,y,z,parent=scene) => put(new T.Group(),parent,x,y,z,name)
  function box(parent,x,y,z,w,h,d,mat,name) {
    return put(new T.Mesh(new T.BoxGeometry(w,h,d),mat),parent,x,y,z,name)
  }
  function soft(parent,x,y,z,w,h,d,r,mat,name) {
    return put(kit.panel(w,h,d,mat,r),parent,x,y,z,name)
  }
  function cone(parent,x,y,z,top,bottom,h,mat,name) {
    return put(new T.Mesh(new T.CylinderGeometry(top,bottom,h,36),mat),parent,x,y,z,name)
  }
  // Plank joints and alternating grain give the floor a scale even at grazing angles.
  const boards = ['#a38465','#ac8a66','#987959','#b49674'].map(kit.wood)
  for(let i=0;i<27;i++) {
    let z=-3.2
    for(let j=0;z<3.195;j++) {
      const d=Math.min(j===0 ? .6+(i%4)*.39 : 1.95,3.2-z)
      box(scene,-2.6+i*.2,-.035,z+d/2,.199,.068,d-.004,boards[(i+j)%4])
      z+=d
    }
  }
  box(scene,-2.74,1.53,0,.08,3.06,6.45,plaster)
  box(scene,2.74,1.53,0,.08,3.06,6.45,plaster)
  box(scene,0,3.09,0,5.48,.08,6.48,cream)
  box(scene,0,1.53,3.24,5.48,3.06,.08,plaster)
  box(scene,1.65,1.05,3.17,1.0,2.1,.09,oak)
  cone(scene,1.28,1.0,3.09,.035,.035,.06,brass).rotation.x=Math.PI/2
  // A real opening between four wall pieces, plus recessed window and divided lights.
  box(scene,-1.08,1.53,-3.24,3.24,3.06,.08,plaster)
  box(scene,2.55,1.53,-3.24,.30,3.06,.08,plaster)
  box(scene,1.47,.475,-3.24,1.86,.95,.08,plaster)
  box(scene,1.47,2.875,-3.24,1.86,.35,.08,plaster)
  const sky = new T.MeshBasicMaterial({color:'#ffe7af'})
  box(scene,1.47,1.825,-3.4,1.96,1.85,.04,sky)
  for(const x of [.55,1.48,2.39]) box(scene,x,1.825,-3.17,.052,1.80,.10,cream)
  for(const y of [.95,1.73,2.70]) box(scene,1.47,y,-3.17,1.89,.05,.10,cream)
  box(scene,1.47,.92,-3.10,2.03,.07,.30,lightOak)
  for(const x of [.46,2.48]) for(let i=0;i<7;i++)
    cone(scene,x+i*.034-.10,1.75,-3.01+Math.cos(i)*.025,.038,.049,2.12,linen)
  for(const x of [-2.67,2.67]) box(scene,x,.065,0,.05,.13,6.4,cream)
  const rug = material('#b99973')
  soft(scene,-.78,.014,-.12,2.65,.025,3.75,.01,rug)
  for(let i=0;i<18;i++) box(scene,-.78,.028,1.68-i*.205,2.60,.003,.009,cream)

  const bed=group('bed',-1.22,0,-1.03)
  for(const x of [-.78,.78]) for(const z of [-.93,.93]) cone(bed,x,.14,z,.055,.07,.28,walnut)
  soft(bed,0,.31,0,1.89,.24,2.23,.055,oak)
  soft(bed,0,.55,0,1.84,.30,2.18,.12,linen)
  soft(bed,0,.66,-1.12,1.99,1.22,.11,.05,walnut)
  for(let i=0;i<15;i++) soft(bed,-.89+i*.127,.78,-1.049,.083,.9,.028,.013,oak)
  for(const x of [-.445,.445]) {
    const pillow=soft(bed,x,.78,-.71,.77,.19,.47,.092,cream)
    pillow.rotation.x=.13
    pillow.rotation.y=x*.13
  }
  // Continuous cloth surface drapes down the mattress edges. Narrow, irregular
  // folds break the highlight differently from the underlying mattress.
  const cloth = new T.PlaneGeometry(2.10,1.49,70,50)
  cloth.rotateX(-Math.PI/2)
  const pos=cloth.attributes.position
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), z=pos.getZ(i), edge=Math.max(0,(Math.abs(x)-.86)/.19)
    const fall=Math.max(0,(z-.58)/.165)
    pos.setXYZ(i,Math.sign(x)*(Math.min(Math.abs(x),.86)+.085*Math.sin(edge*1.55)),
      .729-.30*edge*edge-.20*fall*fall+.017*Math.sin(14*x+2*Math.sin(z*4))+.011*Math.cos(z*16+x*5),z+.33)
  }
  cloth.computeVertexNormals()
  teal.side=T.DoubleSide
  bed.add(new T.Mesh(cloth,teal))
  soft(bed,0,.751,.69,1.87,.055,.24,.026,material('#bca480'))

  const cabinet=group('nightstand',.12,0,-2.0)
  for(const x of [-.255,.255]) for(const z of [-.20,.20]) cone(cabinet,x,.09,z,.026,.033,.18,walnut)
  for(const x of [-.285,.285]) box(cabinet,x,.36,0,.05,.45,.50,oak)
  box(cabinet,0,.16,0,.56,.06,.5,oak)
  box(cabinet,0,.36,-.225,.55,.40,.045,oak)
  soft(cabinet,0,.61,0,.65,.065,.56,.024,lightOak,'cabinet_top')
  const drawer=group('drawer',0,.41,0,cabinet)
  box(drawer,0,-.086,0,.52,.025,.42,walnut)
  for(const x of [-.255,.255]) box(drawer,x,0,0,.025,.17,.42,walnut)
  box(drawer,0,0,-.2,.51,.17,.025,walnut)
  soft(drawer,0,0,.244,.55,.229,.032,.012,oak,'drawer_front')
  box(drawer,0,0,.276,.15,.022,.036,brass,'drawer_pull')
  const toggleDrawer=()=>{drawer.position.z=drawer.position.z ? 0 : .27}
  interact('drawer_front',toggleDrawer)
  interact('drawer_pull',toggleDrawer)
  const lamp=group('lamp',0,.6425,0,cabinet)
  cone(lamp,0,.023,0,.11,.12,.046,brass)
  cone(lamp,0,.16,0,.018,.022,.25,brass)
  const shade=material('#e3b987')
  cone(lamp,0,.34,0,.105,.18,.21,shade)
  const bulb=put(new T.PointLight('#ffbd79',2,3.3),lamp,0,.28,.085,'bulb')
  const glow=()=>{ shade.emissive.setHex(bulb.intensity ? 0xefad60 : 0);shade.emissiveIntensity=.48 }
  glow()
  interact('lamp',()=>{bulb.intensity=bulb.intensity ? 0 : 2;glow()})

  const desk=group('desk',1.52,0,-2.77)
  soft(desk,0,.775,0,1.60,.07,.67,.025,lightOak,'desk_top')
  for(const x of [-.70,.70]) for(const z of [-.24,.24]) box(desk,x,.37,z,.06,.74,.06,oak)
  const stool=group('stool',1.81,0,-2.10)
  cone(stool,0,.44,0,.255,.25,.083,oak)
  for(const x of [-.15,.15]) for(const z of [-.14,.14]) cone(stool,x,.20,z,.028,.038,.40,walnut)
  if(plan.mode==='assets') put(kit.asset('cup'),desk,.39,.81,.12,'cup')
  else cone(desk,.39,.858,.12,.045,.035,.096,material('#63958c'),'cup')
  for(let i=0;i<3;i++) {
    const book=box(desk,-.47,.831+i*.045,-.07,.26,.04,.32,[teal,cream,walnut][i])
    book.rotation.y=i*.07
  }
  // Small print series anchors the headboard and makes the reverse view legible.
  for(const [x,z,flip] of [[-1.65,-3.12,1],[-.84,-3.12,1],[-.63,3.13,-1]]) {
    box(scene,x,1.87,z,.60,.81,.055,walnut)
    box(scene,x,1.87,z+.033*flip,.54,.75,.022,linen)
    const disc=cone(scene,x,1.94,z+.048*flip,.173,.173,.012,material('#ae6144'))
    disc.rotation.x=Math.PI/2
    box(scene,x,1.72,z+.061*flip,.39,.105,.014,teal)
  }
  scene.add(new T.HemisphereLight('#ffedce','#c2a786',1.55))
  const sun=put(new T.DirectionalLight('#ffd2a2',3.3),scene,2.1,2.55,-3.1)
  sun.target.position.set(-1.35,.15,.88)
  scene.add(sun.target)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-4,right:4,top:4,bottom:-4,near:.05,far:15})
  sun.shadow.bias=-.00025
  sun.shadow.normalBias=.012
}
