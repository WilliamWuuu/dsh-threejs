import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export function createKit(cup) {
  function contact(mesh,label) {
    if (!mesh.isMesh || typeof label !== 'string' || !label.trim()) throw new Error('A contact needs a mesh and local label')
    mesh.userData.mountContact = label
    return mesh
  }
  function panel(w, h, d, material, radius = 0.025) {
    const mesh = new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
  function wood(color, options = {}) {
    const {
      roughness = 0.64,
      bumpScale = 0.0018,
      grainScale = 1,
      knotDensity = 0.35,
      poreStrength = 0.25,
      repeat = [1, 1],
      seed = 1
    } = options
    const width = 512, height = 256
    const albedo = new Uint8Array(width * height * 4)
    const roughData = new Uint8Array(width * height * 4)
    const bumpData = new Uint8Array(width * height * 4)
    const srgb = new T.Color(color).convertLinearToSRGB()
    const baseR = srgb.r * 255, baseG = srgb.g * 255, baseB = srgb.b * 255

    const hash2 = (ix, iy) => {
      const h = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123
      return h - Math.floor(h)
    }
    const smoothNoise = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y)
      const fx = x - ix, fy = y - iy
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
      const a = hash2(ix, iy), b = hash2(ix + 1, iy)
      const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1)
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
    }
    const fbm = (x, y) => (
      0.55 * smoothNoise(x, y) +
      0.30 * smoothNoise(x * 2.03 + 11.3, y * 2.07 + 7.1) +
      0.15 * smoothNoise(x * 4.11 + 23.7, y * 4.17 + 19.3)
    )

    const kx = 0.32 + (hash2(seed, 3) - 0.5) * 0.28
    const ky = 0.52 + (hash2(seed, 9) - 0.5) * 0.30

    for (let y = 0; y < height; y++) {
      const v = y / height
      for (let x = 0; x < width; x++) {
        const u = x / width
        // Periodic horizontal wave + multi-octave fBm for cathedral wood grain.
        const angle = u * Math.PI * 2
        const wave = 0.24 * Math.sin(angle + seed) + 0.11 * Math.sin(2 * angle - seed * 0.7)
        const n = fbm(u * 4 * grainScale + Math.cos(angle) * 0.25, v * 12 * grainScale)
        let knot = 0
        if (knotDensity > 0) {
          const dx = Math.min(Math.abs(u - kx), 1 - Math.abs(u - kx)) * 1.4
          const dy = (v - ky) * 3.8
          const dist = Math.hypot(dx, dy)
          knot = knotDensity * Math.exp(-dist * dist * 16) * 2.2
        }
        const ringPhase = (v * 11 * grainScale + wave + (n - 0.5) * 1.8 + knot) * Math.PI * 2
        const ring = 0.5 + 0.34 * Math.sin(ringPhase) + 0.12 * Math.sin(ringPhase * 2.0 + 0.6) + 0.04 * Math.sin(ringPhase * 4.0)
        const finePore = smoothNoise(u * 24 * grainScale, v * 190 * grainScale)
        const streak = smoothNoise(u * 8 * grainScale, v * 64 * grainScale)
        const poreDip = finePore < 0.22 ? (0.22 - finePore) * 3.2 * poreStrength : 0

        const tone = 0.84 + ring * 0.26 + (streak - 0.5) * 0.08 - poreDip * 0.22
        const warmShift = (ring - 0.5) * 14
        const i = (y * width + x) * 4
        albedo[i] = Math.max(0, Math.min(255, Math.round(baseR * tone + warmShift)))
        albedo[i + 1] = Math.max(0, Math.min(255, Math.round(baseG * tone + warmShift * 0.45)))
        albedo[i + 2] = Math.max(0, Math.min(255, Math.round(baseB * tone - warmShift * 0.2)))
        albedo[i + 3] = 255

        const relief = Math.max(0, Math.min(1, 0.35 + ring * 0.45 + (streak - 0.5) * 0.12 - poreDip * 0.55))
        const bumpByte = Math.round(relief * 255)
        bumpData[i] = bumpByte
        bumpData[i + 1] = bumpByte
        bumpData[i + 2] = bumpByte
        bumpData[i + 3] = 255

        const roughFactor = Math.max(0.68, Math.min(1.0, 0.94 - ring * 0.16 + poreDip * 0.24))
        const roughByte = Math.round(roughFactor * 255)
        roughData[i] = roughByte
        roughData[i + 1] = roughByte
        roughData[i + 2] = roughByte
        roughData[i + 3] = 255
      }
    }

    const makeTex = (bytes, colorSpace) => {
      const tex = new T.DataTexture(bytes, width, height, T.RGBAFormat)
      tex.colorSpace = colorSpace
      tex.wrapS = tex.wrapT = T.RepeatWrapping
      tex.repeat.set(...repeat)
      tex.magFilter = T.LinearFilter
      tex.minFilter = T.LinearMipmapLinearFilter
      tex.generateMipmaps = true
      tex.needsUpdate = true
      return tex
    }

    const map = makeTex(albedo, T.SRGBColorSpace)
    const roughnessMap = makeTex(roughData, T.NoColorSpace)
    const bumpMap = makeTex(bumpData, T.NoColorSpace)
    return new T.MeshStandardMaterial({ map, roughnessMap, roughness, bumpMap, bumpScale })
  }
  function asset(id) {
    if (id !== 'cup' || !cup) throw new Error('Asset unavailable in this mode: ' + id)
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(cup.position, 3))
    geometry.setAttribute('normal', new T.Float32BufferAttribute(cup.normal, 3))
    geometry.setIndex(cup.index)
    return new T.Mesh(geometry, new T.MeshStandardMaterial({ color: '#6caaa4', roughness: 0.24 }))
  }
  function nightstand() {
    const body = new T.Group()
    const oak = wood('#a47753'), walnut = wood('#704b35')
    const brass = new T.MeshStandardMaterial({color:'#ba9254',roughness:.35})
    function part(parent, mesh, x,y,z) {
      mesh.position.set(x,y,z)
      parent.add(mesh)
      return mesh
    }
    function board(parent,x,y,z,w,h,d,mat) {
      return part(parent,new T.Mesh(new T.BoxGeometry(w,h,d),mat),x,y,z)
    }
    for(const x of [-.255,.255]) for(const z of [-.20,.20])
      contact(part(body,new T.Mesh(new T.CylinderGeometry(.026,.033,.18,32),walnut),x,.09,z),
        (z>0 ? 'front_' : 'back_') + (x>0 ? 'right' : 'left'))
    for(const x of [-.285,.285]) board(body,x,.36,0,.05,.45,.50,oak)
    board(body,0,.16,0,.56,.06,.50,oak)
    board(body,0,.36,-.225,.55,.40,.045,oak)
    const top = part(body,panel(.65,.065,.56,wood('#bb966e'),.024),0,.61,0)
    const drawer = board(body,0,.41,0,.53,.18,.44,walnut)
    const front = part(drawer,panel(.55,.229,.032,oak,.012),0,0,.244)
    const pull = board(drawer,0,0,.276,.15,.022,.036,brass)
    return {body,top,drawer,front,pull}
  }
  function table({width=1.35, depth=0.68, height=0.78} = {}) {
    if (![width,depth,height].every(Number.isFinite) || width<=0.16 || depth<=0.16 || height<=0.05) {
      throw new Error('Table width and depth must exceed 0.16 m, and height must exceed 0.05 m')
    }
    const body = new T.Group()
    const oak = wood('#a37a58')
    const top = panel(width,0.05,depth,oak,0.016)
    top.position.y = height-0.025
    body.add(top)
    const legHeight = height-0.05
    for (const x of [-1,1]) for (const z of [-1,1]) {
      const leg = panel(0.055,legHeight,0.055,oak,0.004)
      leg.position.set(x*(width/2-0.08),legHeight/2,z*(depth/2-0.08))
      body.add(contact(leg,(z>0 ? 'front_' : 'back_') + (x>0 ? 'right' : 'left')))
    }
    return {body,top}
  }
  function tableLamp() {
    const body = new T.Group()
    const brass = new T.MeshStandardMaterial({color:'#9e7e54',metalness:0.48,roughness:0.38})
    const base = new T.Mesh(new T.CylinderGeometry(0.105,0.12,0.036,36),brass)
    base.position.y = 0.018
    const stem = new T.Mesh(new T.CylinderGeometry(0.012,0.016,0.26,24),brass)
    stem.position.y = 0.157
    const segments=120
    const shade = new T.Mesh(new T.CylinderGeometry(0.10,0.18,0.19,segments,1,true),
      new T.MeshStandardMaterial({color:'#f2dfba',side:T.DoubleSide,roughness:0.9}))
    shade.userData.lampShade = true
    shade.userData.fixtureGlow = true
    const rim=shade.geometry.attributes.position
    for (let i=0;i<rim.count;i++) {
      const r=(i%(segments+1))%2 ? .994 : 1.006
      rim.setXYZ(i,rim.getX(i)*r,rim.getY(i),rim.getZ(i)*r)
    }
    shade.geometry.computeVertexNormals()
    shade.position.y = 0.35
    const housing = new T.Group()
    housing.userData.rigidPart = true
    body.add(housing)
    for (const mesh of [base,stem,shade]) mesh.castShadow = mesh.receiveShadow = true
    for (const [radius,y] of [[.10,.443],[.18,.257],[.115,.012]]) {
      const lip=new T.Mesh(new T.TorusGeometry(radius,.0023,8,72),brass)
      lip.rotation.x=Math.PI/2
      lip.position.y=y
      housing.add(lip)
    }
    const socket=new T.Mesh(new T.CylinderGeometry(.026,.021,.045,32),brass)
    socket.position.y=.295
    const bulb=new T.Mesh(new T.SphereGeometry(.032,24,16),new T.MeshStandardMaterial({
      color:'#fff4dc',emissive:'#ffca80',emissiveIntensity:2
    }))
    bulb.position.y=.344
    bulb.userData.fixtureGlow=true
    for (let i=0;i<3;i++) {
      const a=i*Math.PI*2/3
      const wire=new T.Mesh(new T.CylinderGeometry(.0018,.0018,.16,8),brass)
      wire.position.set(.102*Math.cos(a),.277,.102*Math.sin(a))
      wire.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(Math.cos(a),-.26,Math.sin(a)).normalize())
      housing.add(wire)
    }
    housing.add(socket,bulb)
    const light = new T.PointLight('#ffdfaa',0.95,2)
    light.userData.lightRole = 'fixture'
    light.position.set(0,0.326,0)
    housing.add(contact(base,'base'),stem,shade,light)
    return body
  }
  function writtenNote(lines,{width=0.15,height=0.10,paper='#eee2bd',ink='#343026'}={}) {
    if (!Array.isArray(lines) || !lines.length || lines.length>8 ||
        !lines.every(line=>typeof line==='string' && line.trim())) throw new Error('Supply 1 to 8 nonempty lines for a written note')
    if (![width,height].every(n=>Number.isFinite(n) && n>0)) throw new Error('Note dimensions must be positive meters')
    const canvas=document.createElement('canvas')
    canvas.width=512
    canvas.height=Math.max(32,Math.min(2048,Math.round(canvas.width*height/width)))
    const g=canvas.getContext('2d')
    g.fillStyle=paper
    g.fillRect(0,0,canvas.width,canvas.height)
    g.fillStyle=ink
    const leading=canvas.height*0.8/lines.length
    g.font=Math.min(60,leading*0.8)+'px sans-serif'
    g.textBaseline='middle'
    lines.forEach((line,i)=>g.fillText(line,28,canvas.height*0.1+(i+0.5)*leading,456))
    const map=new T.CanvasTexture(canvas)
    map.colorSpace=T.SRGBColorSpace
    return new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshStandardMaterial({map,roughness:0.95}))
  }
  return { writtenNote, panel, wood, asset, nightstand, table, tableLamp, contact }
}
