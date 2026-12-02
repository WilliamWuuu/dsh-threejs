// Coordinates in meters. Positive Z faces the door, Y is up.
export function buildScene({ THREE: T, scene, kit, plan }) {
  scene.background = new T.Color('#c9c2ae')
  const material = (color, roughness = .78) => new T.MeshStandardMaterial({color, roughness})
  const oak = kit.wood('#a47753'), walnut = kit.wood('#704b35'), lightOak = kit.wood('#bb966e')
  const plaster = material('#e1cdb7'), cream = material('#e6d9bd'), linen = material('#e8dfc9')
  const teal = material('#476963'), brass = material('#ba9254', .35)
  function put(object, parent, x,y,z, name) {
    if (object.isMesh) object.castShadow = object.receiveShadow = true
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
  const floor=group('floor',0,0,0)
  box(floor,0,-.073,0,5.4,.008,6.4,oak)
  for(let i=0;i<27;i++) {
    let z=-3.2
    for(let j=0;z<3.195;j++) {
      const d=Math.min(j===0 ? .6+(i%4)*.39 : 1.95,3.2-z)
      box(floor,-2.6+i*.2,-.035,z+d/2,.199,.068,d-.004,boards[(i+j)%4])
      z+=d
    }
  }
  box(scene,-2.74,1.53,0,.08,3.06,6.45,plaster)
  box(scene,2.74,1.53,0,.08,3.06,6.45,plaster)
  box(scene,0,3.09,0,5.48,.08,6.48,cream,'ceiling')
  box(scene,-.774,1.53,3.24,3.932,3.06,.08,plaster)
  box(scene,2.426,1.53,3.24,.628,3.06,.08,plaster)
  box(scene,1.652,2.58,3.24,.92,.96,.08,plaster)
  box(scene,1.65,-.035,3.90,1.90,.068,1.40,oak,'hall_floor')
  box(scene,1.65,1.53,4.64,1.90,3.06,.08,plaster)
  const door=box(scene,2.112,1.05,3.74,.92,2.1,.04,oak,'door_leaf')
  door.rotation.y=-Math.PI/2
  box(door,.33,-.03,.035,.13,.025,.03,brass,'door_handle')
  const fixture=group('ceiling_light',0,3.05,0)
  cone(fixture,0,-.042,0,.22,.20,.084,cream)
  const main=put(new T.SpotLight('#ffe3b4',4,7,1.3,.7),fixture,0,-.10,0)
  main.target.position.y=-1
  main.userData.lightRole='fixture'
  fixture.add(main.target)
  // A real opening between four wall pieces, plus recessed window and divided lights.
  box(scene,-1.08,1.53,-3.24,3.24,3.06,.08,plaster)
  box(scene,2.55,1.53,-3.24,.30,3.06,.08,plaster)
  box(scene,1.47,.475,-3.24,1.86,.95,.08,plaster)
  box(scene,1.47,2.875,-3.24,1.86,.35,.08,plaster)
  const skyline = document.createElement('canvas')
  skyline.width = 512
  skyline.height = 384
  const g = skyline.getContext('2d')
  const dusk = g.createLinearGradient(0,0,0,384)
  dusk.addColorStop(0,'#93b4c0')
  dusk.addColorStop(.62,'#f0c698')
  dusk.addColorStop(1,'#df9f79')
  g.fillStyle = dusk
  g.fillRect(0,0,512,384)
  for (let band=0;band<3;band++) {
    g.fillStyle = ['#beaaa2','#9c9e94','#788d84'][band]
    g.beginPath()
    g.moveTo(0,384)
    for(let px=0;px<=512;px+=4) g.lineTo(px,249+35*band+28*Math.sin(px*.012+band)+8*Math.cos(px*.029-band))
    g.lineTo(512,384)
    g.fill()
  }
  const backdrop = new T.CanvasTexture(skyline)
  backdrop.colorSpace = T.SRGBColorSpace
  const outside = box(scene,1.47,1.825,-3.4,2.1,2,.04,new T.MeshBasicMaterial({map:backdrop,toneMapped:false}))
  outside.userData.castShadow = false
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
  soft(bed,0,.55,0,1.84,.30,2.18,.12,linen,'mattress')
  soft(bed,0,.66,-1.12,1.99,1.22,.11,.05,walnut)
  for(let i=0;i<15;i++) soft(bed,-.89+i*.127,.78,-1.049,.083,.9,.028,.013,oak)
  for(const x of [-.445,.445]) {
    const pillow=soft(bed,x,.796,-.71,.77,.19,.47,.092,cream,x<0 ? 'sleep_left' : 'sleep_right')
    pillow.rotation.y=x*.13
  }
  // The cover reaches the start of the rounded mattress edge.
  const cloth = new T.PlaneGeometry(2.10,1.49,70,50)
  cloth.rotateX(-Math.PI/2)
  const pos=cloth.attributes.position
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i)*.76, z=pos.getZ(i)*.92+.29
    pos.setXYZ(i,x,.705+.0015*Math.sin(14*x+2*Math.sin(z*4))+.001*Math.cos(z*16+x*5),z)
  }
  cloth.computeVertexNormals()
  const weave=document.createElement('canvas')
  weave.width=weave.height=64
  const wg=weave.getContext('2d')
  wg.fillStyle='#eceae3'
  wg.fillRect(0,0,64,64)
  for(let i=0;i<64;i+=4) {
    wg.fillStyle='#cecdc6'
    wg.fillRect(i,0,1,64)
    wg.fillStyle='#fffdf1'
    wg.fillRect(0,i,64,1)
  }
  const thread=new T.CanvasTexture(weave)
  thread.wrapS=thread.wrapT=T.RepeatWrapping
  thread.repeat.set(7,5)
  thread.colorSpace=T.SRGBColorSpace
  teal.map=thread
  teal.side=T.DoubleSide
  put(new T.Mesh(cloth,teal),bed,0,0,0,'bed_cover')
  soft(bed,0,.723,.69,1.54,.034,.24,.013,material('#bca480'))

  const furniture = kit.nightstand()
  const cabinet = put(furniture.body,scene,.12,0,-2.0,'nightstand')
  furniture.top.name='cabinet_top'
  const lamp=group('lamp',0,.6425,0,cabinet)
  cone(lamp,0,.023,0,.11,.12,.046,brass)
  cone(lamp,0,.16,0,.018,.022,.25,brass)
  const shade=material('#e3b987')
  cone(lamp,0,.34,0,.105,.18,.21,shade)
  put(new T.PointLight('#ffbd79',2,3.3),lamp,0,.28,.085)
  shade.emissive.setHex(0xefad60)
  shade.emissiveIntensity=.48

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
  // A dresser, mirror and reading shelf give the view back toward the door
  // its own focal point and leave the walking lane clear.
  const dresser=group('dresser',-1.12,0,2.78)
  for(const x of [-.72,.72]) for(const z of [-.16,.16]) cone(dresser,x,.10,z,.033,.045,.2,walnut)
  soft(dresser,0,.56,0,1.68,.78,.47,.035,oak)
  soft(dresser,0,.97,0,1.73,.06,.51,.024,lightOak)
  for(let row=0;row<3;row++) {
    box(dresser,0,.31+row*.25,-.243,1.61,.225,.035,lightOak)
    for(const x of [-.47,.47]) box(dresser,x,.34+row*.25,-.272,.12,.015,.024,brass)
  }
  const mirror=cone(scene,-1.17,1.80,3.17,.47,.47,.055,brass)
  mirror.rotation.x=Math.PI/2
  const glass=cone(scene,-1.17,1.80,3.13,.44,.44,.026,material('#9eb4af',.18))
  glass.rotation.x=Math.PI/2
  const plant=(parent,x,y,z,scale)=>{
    const p=group('',x,y,z,parent)
    p.scale.setScalar(scale)
    cone(p,0,.12,0,.15,.112,.24,material('#b77459'))
    cone(p,0,.247,0,.155,.15,.036,material('#c78563'))
    cone(p,0,.268,0,.139,.139,.009,material('#594637'))
    const colors=['#577956','#496849','#829358'].map(c=>material(c))
    for(let i=0;i<13;i++) {
      const a=i*2.39996, spread=.07+(i%4)*.035, height=.25+(i%5)*.085
      const tip=new T.Vector3(Math.cos(a)*spread,height,Math.sin(a)*spread)
      const stem=cone(p,tip.x/2,.27+tip.y/2,tip.z/2,.005,.008,tip.length(),colors[1])
      stem.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),tip.clone().normalize())
      const leaf=put(new T.Mesh(new T.SphereGeometry(1,12,8),colors[i%3]),p,tip.x,.27+tip.y,tip.z)
      leaf.scale.set(.057,.128,.018)
      leaf.rotation.order='YXZ'
      leaf.rotation.set(.59,a,.2*Math.sin(i))
    }
  }
  plant(dresser,-.46,1,0,.93)
  plant(desk,.51,.81,-.14,.59)
  for(let shelf=0;shelf<2;shelf++) {
    const y=1.12+shelf*.51
    box(scene,-2.52,y,.60,.34,.044,1.3,lightOak)
    for(const z of [.14,1.06]) box(scene,-2.58,y-.1,z,.18,.18,.024,brass)
    for(let i=0;i<6;i++) {
      const h=.19+.08*(1+Math.sin(i*4))
      box(scene,-2.54,y+.023+h/2,.1+i*.09,.20,h,.075,[teal,cream,walnut][(i+shelf)%3])
    }
  }
  // Small print series anchors the headboard and makes the reverse view legible.
  for(const [x,z,flip] of [[-1.65,-3.12,1],[-.84,-3.12,1]]) {
    box(scene,x,1.87,z,.60,.81,.055,walnut)
    box(scene,x,1.87,z+.033*flip,.54,.75,.022,linen)
    const disc=cone(scene,x,1.94,z+.048*flip,.173,.173,.012,material('#ae6144'))
    disc.rotation.x=Math.PI/2
    box(scene,x,1.72,z+.061*flip,.39,.105,.014,teal)
  }
  scene.add(new T.HemisphereLight('#ffedce','#c2a786',1.55))
  const sun=put(new T.DirectionalLight('#ffe0b7',3.0),scene,2.36,2.90,-3.50)
  sun.target.position.set(-1.35,.15,.88)
  scene.add(sun.target)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-4,right:4,top:4,bottom:-4,near:.05,far:15})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.00025
  sun.shadow.normalBias=.012
}
