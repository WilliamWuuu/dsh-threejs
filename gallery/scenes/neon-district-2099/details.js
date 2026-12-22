import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { oakFinish, plaster, transmissiveGlass, wovenFabric } from './materials.js'

// Keep the same microstructure when the camera, scene or order of calls changes.
// Red is relief, green is roughness. Both channels are linear.
function finishMap(kind,repeat) {
  const size=128, pixels=new Uint8Array(size*size*4)
  const noise=(x,y)=>{
    const hash=Math.sin(x*113+y*331)*43758.5453
    return hash-Math.floor(hash)
  }
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const grain=noise(x,y)
    let relief,roughness
    if (kind==='brass') {
      relief=.8*noise(0,y)+.2*grain
      roughness=.21+.23*relief
    } else if (kind==='leather') {
      // A periodic Voronoi pattern with shallow creases between grains.
      const u=x/8,v=y/8
      let first=Infinity,second=Infinity
      for (let j=Math.floor(v)-1;j<=Math.floor(v)+1;j++) {
        for (let i=Math.floor(u)-1;i<=Math.floor(u)+1;i++) {
          const a=(i+16)%16,b=(j+16)%16
          const distance=Math.hypot(u-i-noise(a,b),v-j-noise(b+21,a))
          if (distance<first) { second=first; first=distance }
          else second=Math.min(second,distance)
        }
      }
      relief=.8*Math.min(1,(second-first)*3)+.2*grain
      roughness=.66-.24*relief
    } else {
      relief=.4+.2*grain
      roughness=.23+.09*grain
    }
    pixels.set([255*relief,255*roughness,0,255],4*(x+y*size))
  }
  const texture=new T.DataTexture(pixels,size,size)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.repeat.set(...repeat)
  texture.magFilter=T.LinearFilter
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.generateMipmaps=texture.needsUpdate=true
  return texture
}

const finishes={
  ceramic:{color:'#eee2cd',clearcoat:.46,clearcoatRoughness:.17,bumpScale:.00018},
  brass:{color:'#d4a765',metalness:.92,bumpScale:.00028},
  leather:{color:'#86482f',clearcoat:.12,clearcoatRoughness:.42,bumpScale:.0012}
}
export function finishMaterial(kind,{color,repeat=[4,4]}={}) {
  if (kind==='linen') return wovenFabric({color,repeat,relief:.0014})
  if (!Object.hasOwn(finishes,kind)) throw new Error('Unknown finish: '+kind)
  const spec=finishes[kind], tile=finishMap(kind,repeat)
  return new T.MeshPhysicalMaterial({...spec,color:color??spec.color,bumpMap:tile,roughnessMap:tile})
}

function part(name,geometry,material) {
  if (!name?.trim()) throw new Error('Give the part a unique name')
  const mesh=new T.Mesh(geometry,material)
  mesh.name=name
  mesh.castShadow=mesh.receiveShadow=true
  return mesh
}
const turned=(profile,segments=72)=>new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments)
function dimensions(...values) {
  if (!values.every(n=>Number.isFinite(n) && n>0)) throw new Error('Use positive dimensions in metres')
}

// Bottom centre origins. Set contact:false when incorporated into an assembly
// with its own base, e.g. a seat on a chair or a cup fixed to a saucer.
export function stonewareCup(name,{material=finishMaterial('ceramic'),drink=null,contact=true}={}) {
  const g=new T.Group()
  g.name=name
  g.userData.rigidPart=true
  const profile=[[0,.003],[.023,.003],[.024,0],[.028,0],[.029,.004],[.034,.006],
    [.038,.011],[.04,.02],[.043,.082],[.0426,.084],[.0414,.085],[.0402,.0846],
    [.0395,.083],[.039,.072],[.036,.021],[.034,.016],[.028,.012],[0,.012]]
  const vessel=part(name+'/body',turned(profile),material)
  // The underside is recessed. Measure the foot ring, not the centre.
  if (contact) vessel.userData.mountVertices=[{label:'foot',vertex:2}]
  const arc=new T.CubicBezierCurve3(...[[.041,.069],[.080,.078],[.078,.026],[.039,.023]]
    .map(([x,y])=>new T.Vector3(x,y,0)))
  g.add(vessel,part(name+'/handle',new T.TubeGeometry(arc,32,.005,12,false),material))
  if (drink!==null) {
    const surface=turned([[.039,.072],[.038,.071],[.036,.0705],[0,.0705]])
    g.add(part(name+'/drink',surface,new T.MeshPhysicalMaterial({color:drink,roughness:.14,clearcoat:.5})))
  }
  return g
}

// Flat bottom, crowned top and a welt following the rounded side wall.
export function tailoredCushion(name,{width=.46,depth=.43,height=.085,material,contact=true}={}) {
  dimensions(width,depth,height)
  const g=new T.Group()
  g.name=name
  g.userData.rigidPart=true
  const a=width/2,b=depth/2,h=height*.4,r=Math.min(h*.67,a*.25,b*.25)
  const geo=new T.BoxGeometry(width,2*h,depth,40,12,40)
  const {position,normal}=geo.attributes
  const point=new T.Vector3(), core=new T.Vector3(), limit=new T.Vector3(a-r,h-r,b-r)
  const lower=limit.clone().negate()
  for (let i=0;i<position.count;i++) {
    point.fromBufferAttribute(position,i)
    core.copy(point).clamp(lower,limit)
    const n=point.sub(core).normalize()
    const x=core.x+n.x*r,y=core.y+n.y*r,z=core.z+n.z*r
    const u=x/(a-r),v=z/(b-r)
    const crown=y>0 && Math.abs(u)<1 && Math.abs(v)<1 ? height*.2 : 0
    const s=1-u*u,t=1-v*v
    position.setXYZ(i,x,y+h+crown*s*s*t*t,z)
    n.x+=4*crown*u*s*t*t/(a-r)
    n.z+=4*crown*v*t*s*s/(b-r)
    n.normalize()
    normal.setXYZ(i,n.x,n.y,n.z)
  }
  material??=finishMaterial('linen',{repeat:[width*16,depth*16]})
  const pad=part(name+'/cover',geo,material)
  if (contact) pad.userData.mountContact='seat'
  const outline=new T.Path()
  for (const [i,x,z] of [[0,a-r,b-r],[1,r-a,b-r],[2,r-a,r-b],[3,a-r,r-b]]) {
    outline.absarc(x,z,r,i*Math.PI/2,(i+1)*Math.PI/2)
  }
  const points=outline.getSpacedPoints(160).slice(0,-1).map(p=>new T.Vector3(p.x,2*h-r,p.y))
  const seam=new T.CatmullRomCurve3(points,true)
  const thread=material.clone()
  thread.color.multiplyScalar(.68)
  g.add(pad,part(name+'/welt',new T.TubeGeometry(seam,160,Math.min(.0027,r*.2),8,true),thread))
  return g
}

// One mesh, with planar metre UVs on the face and an unwrapped edge band.
export function roundTop(name,{radius=.5,thickness=.035,material}={}) {
  dimensions(radius,thickness)
  if (!material?.isMaterial) throw new Error('Supply a tabletop material with metre UVs')
  const r=radius,h=thickness,b=Math.min(.006,h/4,r/8)
  const profile=[[0,0],[r-b,0],[r-.3*b,.3*b],[r,b],[r,h-b],[r-.3*b,h-.3*b],[r-b,h],[0,h]]
  const geo=turned(profile,128)
  // Split the UV seam at both shoulders without breaking the bevel normals.
  const flat=geo.toNonIndexed()
  const {uv,position}=flat.attributes
  for (let i=0;i<uv.count;i+=3) {
    const side=[i,i+1,i+2].every(j=>position.getY(j)>0 && position.getY(j)<Math.fround(h))
    for (let j=i;j<i+3;j++) {
      if (side) uv.setXY(j,position.getY(j),uv.getX(j)*2*Math.PI*r)
      else uv.setXY(j,position.getZ(j),position.getX(j))
    }
  }
  return part(name,flat,material)
}

// Shear the shaft instead of tilting the end caps. Both ends stay horizontal
// and the bottom face has a real vertex at the contact point.
export function taperedLeg(name,{foot=[0,0],top,footRadius=.016,topRadius=.023,material}={}) {
  if (!Array.isArray(top) || top.length!==3 || !Array.isArray(foot) || foot.length!==2 ||
      ![...top,...foot].every(Number.isFinite) || !material?.isMaterial)
    throw new Error('Supply top [x,y,z], foot [x,z] and a leg material')
  const [x,h,z]=top,[u,v]=foot
  dimensions(h,footRadius,topRadius)
  const geo=new T.CylinderGeometry(topRadius,footRadius,h,24)
  geo.translate(0,Math.fround(h/2),0)
  geo.applyMatrix4(new T.Matrix4().makeShear(0,0,(x-u)/h,(z-v)/h,0,0))
  const mesh=part(name,geo,material)
  mesh.position.set(u,0,v)
  const p=geo.attributes.position
  for (let i=0;i<p.count;i++) {
    if (p.getX(i)===0 && p.getY(i)===0 && p.getZ(i)===0) {
      mesh.userData.mountVertices=[{label:name,vertex:i}]
      return mesh
    }
  }
  throw new Error('Missing bottom centre vertex on '+name)
}

function seededRandom(seed = 1) {
  let state = (seed >>> 0) || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function mergeGeometries(geos) {
  const normalized = []
  let totalVerts = 0
  for (const raw of geos) {
    if (!raw?.attributes?.position?.count) continue
    const g = raw.index ? raw.toNonIndexed() : raw.clone()
    if (!g.attributes.normal) g.computeVertexNormals()
    const count = g.attributes.position.count
    if (!g.attributes.uv) {
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array(count * 2), 2))
    }
    normalized.push(g)
    totalVerts += count
  }
  const merged = new T.BufferGeometry()
  if (!totalVerts) return merged
  const pos = new Float32Array(totalVerts * 3)
  const norm = new Float32Array(totalVerts * 3)
  const uv = new Float32Array(totalVerts * 2)
  let offset = 0
  for (const g of normalized) {
    const count = g.attributes.position.count
    pos.set(g.attributes.position.array, offset * 3)
    norm.set(g.attributes.normal.array, offset * 3)
    uv.set(g.attributes.uv.array, offset * 2)
    offset += count
    g.dispose()
  }
  merged.setAttribute('position', new T.BufferAttribute(pos, 3))
  merged.setAttribute('normal', new T.BufferAttribute(norm, 3))
  merged.setAttribute('uv', new T.BufferAttribute(uv, 2))
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}

function tagDecor(root, role = 'decor', softFurnishing = false) {
  if (role !== null && role !== undefined) root.userData.role = role
  if (softFurnishing) root.userData.softFurnishing = true
  root.traverse(node => {
    if (!node.isMesh) return
    node.castShadow = true
    node.receiveShadow = true
  })
  return root
}

function roundedBox(w, h, d, radius = 0.005, segments = 2) {
  const r = Math.min(radius, w * 0.45, h * 0.45, d * 0.45)
  if (r <= 1e-5) return new T.BoxGeometry(w, h, d)
  return new RoundedBoxGeometry(w, h, d, segments, r)
}

export function buildRoomShell(options = {}) {
  const {
    room,
    thickness = 0.15,
    wallMaterial: suppliedWall,
    floorMaterial: suppliedFloor,
    ceilingMaterial: suppliedCeiling,
    trimMaterial: suppliedTrim,
    accentMaterial: suppliedAccent,
    baseboard = true,
    crown = false,
    cutaway = false,
    openings = [],
    accentWalls = [],
    name = 'shell'
  } = options

  if (!Array.isArray(room) || room.length !== 3 || !room.every(n => Number.isFinite(n) && n > 0)) {
    throw new Error('buildRoomShell requires room: [width, height, depth] in positive meters')
  }
  dimensions(thickness)
  const [w, h, d] = room
  const wallMaterial = suppliedWall ?? plaster({ color: '#e5dfd3' })
  const floorMaterial = suppliedFloor ?? oakFinish(w, d)
  const ceilingMaterial = suppliedCeiling ?? wallMaterial
  const trimMaterial = suppliedTrim ?? new T.MeshStandardMaterial({ color: '#ede7dc', roughness: 0.52 })
  const accentMaterial = suppliedAccent ?? plaster({ color: '#6b7d73' })

  const isCutaway = cutaway === true || (!!cutaway && typeof cutaway === 'object' && cutaway.enabled !== false)
  const cutawayWalls = isCutaway ? (Array.isArray(cutaway?.walls) ? cutaway.walls : ['-x', '+z']) : []
  const curbHeight = isCutaway ? (Number.isFinite(cutaway?.curbHeight) ? Math.max(0, cutaway.curbHeight) : 0.12) : 0
  const includeCeiling = !isCutaway || cutaway?.ceiling === true

  const group = new T.Group()
  group.name = name
  const structure = new T.Group()
  structure.name = `${name}/structure`
  structure.userData.rigidPart = true
  group.add(structure)

  function makeSlab(sx, sy, sz, x, y, z, material, { radius = 0, partName = '', castShadow = true, receiveShadow = true } = {}) {
    if (sx <= 1e-4 || sy <= 1e-4 || sz <= 1e-4) return null
    const geo = radius > 0 ? roundedBox(sx, sy, sz, radius, 2) : new T.BoxGeometry(sx, sy, sz)
    const mesh = new T.Mesh(geo, material)
    if (partName) mesh.name = partName
    mesh.position.set(x, y, z)
    mesh.castShadow = castShadow
    mesh.receiveShadow = receiveShadow
    return mesh
  }

  const floor = makeSlab(w, thickness, d, 0, -thickness / 2, 0, floorMaterial, { partName: 'floor' })
  floor.userData.ground = true
  structure.add(floor)

  let ceiling = null
  if (includeCeiling) {
    ceiling = makeSlab(w, thickness, d, 0, h + thickness / 2, 0, ceilingMaterial, { partName: 'ceiling' })
    structure.add(ceiling)
  }

  const wallSpecs = {
    '-z': { alongX: true, span: w, fullSpan: w + thickness * 2, fixed: -(d + thickness) / 2, inner: -d / 2, inward: new T.Vector3(0, 0, 1) },
    '+z': { alongX: true, span: w, fullSpan: w + thickness * 2, fixed: (d + thickness) / 2, inner: d / 2, inward: new T.Vector3(0, 0, -1) },
    '-x': { alongX: false, span: d, fullSpan: d, fixed: -(w + thickness) / 2, inner: -w / 2, inward: new T.Vector3(1, 0, 0) },
    '+x': { alongX: false, span: d, fullSpan: d, fixed: (w + thickness) / 2, inner: w / 2, inward: new T.Vector3(-1, 0, 0) }
  }

  const walls = {}
  const resolvedOpenings = []

  const placeOnWall = (parent, spec, uCenter, yCenter, uSpan, ySpan, depth, mat, opts = {}) => {
    const inwardOffset = opts.inwardOffset ?? 0
    const sx = spec.alongX ? uSpan : depth
    const sz = spec.alongX ? depth : uSpan
    const px = spec.alongX ? uCenter : spec.fixed + spec.inward.x * inwardOffset
    const pz = spec.alongX ? spec.fixed + spec.inward.z * inwardOffset : uCenter
    const mesh = makeSlab(sx, ySpan, sz, px, yCenter, pz, mat, opts)
    if (mesh) parent.add(mesh)
    return mesh
  }

  const bbEnabled = baseboard !== false
  const bbHeight = typeof baseboard === 'object' ? (baseboard.height ?? 0.088) : 0.088
  const bbDepth = typeof baseboard === 'object' ? (baseboard.depth ?? 0.02) : 0.02
  const bbMat = (typeof baseboard === 'object' && baseboard.material) ? baseboard.material : trimMaterial

  const crownEnabled = Boolean(crown)
  const crownHeight = typeof crown === 'object' ? (crown.height ?? 0.07) : 0.07
  const crownDepth = typeof crown === 'object' ? (crown.depth ?? 0.03) : 0.03
  const crownMat = (typeof crown === 'object' && crown.material) ? crown.material : trimMaterial

  for (const wallSide of ['-z', '+z', '-x', '+x']) {
    const spec = wallSpecs[wallSide]
    const wallGroup = new T.Group()
    wallGroup.name = `${name}/wall_${wallSide}`
    structure.add(wallGroup)
    walls[wallSide] = wallGroup

    const wallMat = accentWalls.includes(wallSide) ? accentMaterial : wallMaterial
    const wallOpenings = openings
      .filter(o => o.wall === wallSide)
      .map((o, idx) => {
        const kind = o.kind ?? 'window'
        const width = o.width
        const height = o.height
        const sill = o.sill ?? 0
        const centerU = Array.isArray(o.center) ? o.center[0] : (o.center ?? 0)
        if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
          throw new Error(`Invalid opening dimensions on wall ${wallSide}`)
        }
        if (!Number.isFinite(sill) || sill < 0 || sill + height > h + 1e-4) {
          throw new Error(`Opening vertically exceeds room height on wall ${wallSide}`)
        }
        if (centerU - width / 2 < -spec.span / 2 - 1e-4 || centerU + width / 2 > spec.span / 2 + 1e-4) {
          throw new Error(`Opening horizontally exceeds wall ${wallSide} span`)
        }
        return { ...o, kind, width, height, sill, centerU, u0: centerU - width / 2, u1: centerU + width / 2, idx }
      })
      .sort((a, b) => a.u0 - b.u0)

    for (let i = 1; i < wallOpenings.length; i++) {
      if (wallOpenings[i].u0 < wallOpenings[i - 1].u1 - 1e-4) {
        throw new Error(`Overlapping openings on wall ${wallSide}`)
      }
    }

    if (cutawayWalls.includes(wallSide)) {
      if (curbHeight > 1e-3) {
        let cursor = -spec.fullSpan / 2
        for (const o of wallOpenings) {
          if (o.sill > curbHeight) continue
          if (o.u0 > cursor + 1e-4) {
            placeOnWall(wallGroup, spec, (cursor + o.u0) / 2, curbHeight / 2, o.u0 - cursor, curbHeight, thickness, wallMat)
          }
          if (o.sill > 1e-3) {
            placeOnWall(wallGroup, spec, o.centerU, o.sill / 2, o.width, o.sill, thickness, wallMat)
          }
          cursor = Math.max(cursor, o.u1)
        }
        if (spec.fullSpan / 2 > cursor + 1e-4) {
          placeOnWall(wallGroup, spec, (cursor + spec.fullSpan / 2) / 2, curbHeight / 2, spec.fullSpan / 2 - cursor, curbHeight, thickness, wallMat)
        }
      }
      continue
    }

    let cursor = -spec.fullSpan / 2
    for (const o of wallOpenings) {
      if (o.u0 > cursor + 1e-4) {
        placeOnWall(wallGroup, spec, (cursor + o.u0) / 2, h / 2, o.u0 - cursor, h, thickness, wallMat)
      }
      if (o.sill > 1e-3) {
        placeOnWall(wallGroup, spec, o.centerU, o.sill / 2, o.width, o.sill, thickness, wallMat)
      }
      const topGap = h - (o.sill + o.height)
      if (topGap > 1e-3) {
        placeOnWall(wallGroup, spec, o.centerU, o.sill + o.height + topGap / 2, o.width, topGap, thickness, wallMat)
      }

      const oGroup = new T.Group()
      oGroup.name = o.name ?? `${o.kind}_${wallSide}_${o.idx}`
      wallGroup.add(oGroup)

      const fMat = o.frameMaterial ?? trimMaterial
      const cMat = o.casingMaterial ?? trimMaterial
      const casingW = 0.065
      const casingD = 0.022
      const casingOffset = thickness / 2 + casingD / 2 - 0.002

      if (o.casing !== false) {
        for (const side of [-1, 1]) {
          placeOnWall(
            oGroup, spec,
            o.centerU + side * (o.width / 2 + casingW / 2 - 0.003),
            o.sill + o.height / 2,
            casingW, o.height + casingW, casingD, cMat,
            { inwardOffset: casingOffset, radius: 0.005 }
          )
        }
        placeOnWall(
          oGroup, spec,
          o.centerU,
          o.sill + o.height + casingW / 2 - 0.003,
          o.width + casingW * 2 - 0.006, casingW, casingD, cMat,
          { inwardOffset: casingOffset, radius: 0.005 }
        )
        if (o.kind === 'window' && o.sill > 0.02) {
          const sillD = o.sillDepth ?? 0.28
          const sillOverhang = Math.max(0.02, (sillD - thickness) * 0.5)
          placeOnWall(
            oGroup, spec,
            o.centerU, o.sill,
            o.width + casingW * 2 + 0.02, 0.044, sillD, fMat,
            { inwardOffset: sillOverhang * 0.5, radius: 0.006 }
          )
        }
      }

      if (o.frame !== false) {
        const frameD = Math.min(thickness * 0.65, 0.095)
        const frameT = 0.045
        for (const side of [-1, 1]) {
          placeOnWall(
            oGroup, spec,
            o.centerU + side * (o.width / 2 - frameT / 2),
            o.sill + o.height / 2,
            frameT, o.height, frameD, fMat,
            { radius: 0.003 }
          )
        }
        placeOnWall(
          oGroup, spec,
          o.centerU, o.sill + o.height - frameT / 2,
          o.width - frameT * 2, frameT, frameD, fMat,
          { radius: 0.003 }
        )
        if (o.kind === 'window') {
          placeOnWall(
            oGroup, spec,
            o.centerU, o.sill + frameT / 2,
            o.width - frameT * 2, frameT, frameD, fMat,
            { radius: 0.003 }
          )
          const mullionCount = o.mullions === false ? 0 : (Number.isInteger(o.mullions) ? o.mullions : (o.width >= 0.95 ? 1 : 0))
          for (let m = 1; m <= mullionCount; m++) {
            const mu = o.u0 + (o.width * m) / (mullionCount + 1)
            placeOnWall(
              oGroup, spec,
              mu, o.sill + o.height / 2,
              0.036, o.height - frameT * 2, frameD * 0.8, fMat,
              { radius: 0.002 }
            )
          }
          if (o.mullions !== false && o.height >= 1.1) {
            placeOnWall(
              oGroup, spec,
              o.centerU, o.sill + o.height * 0.68,
              o.width - frameT * 2, 0.034, frameD * 0.8, fMat,
              { radius: 0.002 }
            )
          }
        }
      }

      if (o.glass === true) {
        const gMat = o.glassMaterial ?? transmissiveGlass({ roughness: 0.06, transmission: 0.92, opacity: 0.95 })
        placeOnWall(
          oGroup, spec,
          o.centerU, o.sill + o.height / 2,
          Math.max(0.05, o.width - 0.04), Math.max(0.05, o.height - 0.04), 0.012, gMat,
          { castShadow: false, receiveShadow: true, partName: `${oGroup.name}/glass` }
        )
      }

      const worldCenter = spec.alongX
        ? new T.Vector3(o.centerU, o.sill + o.height / 2, spec.inner)
        : new T.Vector3(spec.inner, o.sill + o.height / 2, o.centerU)

      resolvedOpenings.push({
        kind: o.kind,
        wall: wallSide,
        center: worldCenter,
        width: o.width,
        height: o.height,
        sill: o.sill,
        inward: spec.inward.clone(),
        group: oGroup
      })
      cursor = Math.max(cursor, o.u1)
    }
    if (spec.fullSpan / 2 > cursor + 1e-4) {
      placeOnWall(wallGroup, spec, (cursor + spec.fullSpan / 2) / 2, h / 2, spec.fullSpan / 2 - cursor, h, thickness, wallMat)
    }

    if (bbEnabled) {
      let bbCursor = -spec.span / 2
      const bbOffset = thickness / 2 + bbDepth / 2
      for (const o of wallOpenings) {
        if (o.sill > bbHeight + 0.01) continue
        const gapStart = o.u0 - (o.casing !== false ? 0.055 : 0)
        const gapEnd = o.u1 + (o.casing !== false ? 0.055 : 0)
        if (gapStart > bbCursor + 1e-3) {
          placeOnWall(wallGroup, spec, (bbCursor + gapStart) / 2, bbHeight / 2, gapStart - bbCursor, bbHeight, bbDepth, bbMat, { inwardOffset: bbOffset })
        }
        bbCursor = Math.max(bbCursor, gapEnd)
      }
      if (spec.span / 2 > bbCursor + 1e-3) {
        placeOnWall(wallGroup, spec, (bbCursor + spec.span / 2) / 2, bbHeight / 2, spec.span / 2 - bbCursor, bbHeight, bbDepth, bbMat, { inwardOffset: bbOffset })
      }
    }

    if (crownEnabled) {
      const crownOffset = thickness / 2 + crownDepth / 2
      placeOnWall(wallGroup, spec, 0, h - crownHeight / 2, spec.span, crownHeight, crownDepth, crownMat, { inwardOffset: crownOffset })
    }
  }

  return { group, floor, ceiling, walls, openings: resolvedOpenings }
}

export function curtains(name, {
  width = 1.6,
  height = 2.2,
  fullness = 1.8,
  folds = 10,
  openSide = 'both',
  openRatio = 0.35,
  material,
  rodMaterial,
  role = 'decor'
} = {}) {
  if (!name?.trim()) throw new Error('Give the curtains a unique name')
  dimensions(width, height, fullness, folds)
  if (!['both', 'left', 'right'].includes(openSide)) throw new Error('openSide must be both, left, or right')
  const ratio = Math.max(0, Math.min(0.85, openRatio))
  const fabricMat = (material ?? wovenFabric({ color: '#ebe4d8', repeat: [6, 10], relief: 0.0006 })).clone()
  fabricMat.side = T.DoubleSide
  const metalMat = rodMaterial ?? finishMaterial('brass')

  const g = new T.Group()
  g.name = name

  const rodY = height - 0.025
  const rodLen = width + 0.24
  const rodGeo = new T.CylinderGeometry(0.011, 0.011, rodLen, 18)
  rodGeo.rotateZ(Math.PI / 2)
  const rod = new T.Mesh(rodGeo, metalMat)
  rod.name = `${name}/rod`
  rod.position.y = rodY
  g.add(rod)

  for (const side of [-1, 1]) {
    const finial = new T.Mesh(new T.SphereGeometry(0.021, 14, 12), metalMat)
    finial.name = `${name}/finial_${side < 0 ? 'left' : 'right'}`
    finial.position.set(side * (rodLen / 2 + 0.012), rodY, 0)
    const bracket = new T.Mesh(new T.BoxGeometry(0.022, 0.028, 0.075), metalMat)
    bracket.position.set(side * (width / 2 + 0.05), rodY, -0.035)
    g.add(finial, bracket)
  }

  function makePanel(panelName, xStart, xEnd, panelFolds) {
    const span = Math.max(0.12, xEnd - xStart)
    const cols = Math.max(24, Math.round(panelFolds * 8))
    const rows = 24
    const dropH = height - 0.04
    const pleatDepth = Math.min(0.048, 0.018 * fullness)
    const geo = new T.PlaneGeometry(span, dropH, cols, rows)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i)
      const py = pos.getY(i)
      const u = (px / span) + 0.5
      const v = 0.5 - (py / dropH) // 0 at top, 1 at hem
      const sag = 0.65 + 0.35 * v
      const pleat = Math.sin(u * panelFolds * Math.PI * 2) * pleatDepth * sag
      const secondary = Math.sin(u * panelFolds * Math.PI * 4 + v * 2.2) * pleatDepth * 0.18 * v
      const gatherFlare = (u - 0.5) * 0.012 * v
      pos.setXYZ(i, px + gatherFlare, py, pleat + secondary)
    }
    geo.computeVertexNormals()
    const mesh = new T.Mesh(geo, fabricMat)
    mesh.name = panelName
    mesh.position.set((xStart + xEnd) / 2, dropH / 2, 0)
    return mesh
  }

  if (openSide === 'both') {
    const panelSpan = (width * (1 - ratio)) / 2
    const halfFolds = Math.max(4, Math.round(folds / 2))
    g.add(
      makePanel(`${name}/left_panel`, -width / 2, -width / 2 + panelSpan, halfFolds),
      makePanel(`${name}/right_panel`, width / 2 - panelSpan, width / 2, halfFolds)
    )
  } else if (openSide === 'left') {
    const panelSpan = width * (1 - ratio)
    g.add(makePanel(`${name}/panel`, -width / 2, -width / 2 + panelSpan, folds))
  } else {
    const panelSpan = width * (1 - ratio)
    g.add(makePanel(`${name}/panel`, width / 2 - panelSpan, width / 2, folds))
  }

  return tagDecor(g, role, true)
}

export function blinds(name, {
  width = 1.2,
  height = 1.4,
  slatDepth = 0.025,
  slatCount,
  tiltDegrees = 25,
  material,
  cordMaterial,
  role = 'decor'
} = {}) {
  if (!name?.trim()) throw new Error('Give the blinds a unique name')
  dimensions(width, height, slatDepth)
  const count = slatCount ?? Math.max(6, Math.round(height / 0.036))
  if (!Number.isInteger(count) || count < 1) throw new Error('slatCount must be a positive integer')
  const slatMat = material ?? new T.MeshStandardMaterial({ color: '#ede7da', roughness: 0.42 })
  const stringMat = cordMaterial ?? new T.MeshStandardMaterial({ color: '#d0c9bc', roughness: 0.85 })

  const g = new T.Group()
  g.name = name

  const headH = Math.min(0.04, height * 0.08)
  const headrail = new T.Mesh(roundedBox(width, headH, slatDepth + 0.012, 0.004, 2), slatMat)
  headrail.name = `${name}/headrail`
  headrail.position.y = height - headH / 2
  g.add(headrail)

  const bottomH = Math.min(0.018, height * 0.04)
  const bottomRail = new T.Mesh(roundedBox(width, bottomH, slatDepth + 0.004, 0.003, 2), slatMat)
  bottomRail.name = `${name}/bottom_rail`
  bottomRail.position.y = bottomH / 2
  g.add(bottomRail)

  const tilt = T.MathUtils.degToRad(tiltDegrees)
  const spanY = Math.max(0.02, height - headH - bottomH)
  const slatGeos = []
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count
    const y = bottomH + t * spanY
    const sg = new T.BoxGeometry(width - 0.008, 0.0025, slatDepth)
    sg.rotateX(tilt)
    sg.translate(0, y, 0)
    slatGeos.push(sg)
  }
  const slatsMesh = new T.Mesh(mergeGeometries(slatGeos), slatMat)
  for (const sg of slatGeos) sg.dispose()
  slatsMesh.name = `${name}/slats`
  g.add(slatsMesh)

  const cordGeos = []
  const cordPositions = width >= 0.9 ? [-width * 0.34, 0, width * 0.34] : [-width * 0.3, width * 0.3]
  for (const cx of cordPositions) {
    const cg = new T.CylinderGeometry(0.0015, 0.0015, spanY, 6)
    cg.translate(cx, bottomH + spanY / 2, 0)
    cordGeos.push(cg)
  }
  const cordsMesh = new T.Mesh(mergeGeometries(cordGeos), stringMat)
  for (const cg of cordGeos) cg.dispose()
  cordsMesh.name = `${name}/cords`
  g.add(cordsMesh)

  return tagDecor(g, role, true)
}

export function drapedBedding(name, {
  width = 1.5,
  depth = 1.2,
  drop = 0.32,
  mattressHeight = 0.24,
  foldIntensity = 0.014,
  material,
  cuffMaterial,
  role = 'decor'
} = {}) {
  if (!name?.trim()) throw new Error('Give the drapedBedding a unique name')
  dimensions(width, depth, drop, mattressHeight)
  const clothMat = (material ?? wovenFabric({ color: '#c8d0c7', repeat: [10, 8], relief: 0.0007 })).clone()
  clothMat.side = T.DoubleSide

  const g = new T.Group()
  g.name = name

  const segU = 48, segV = 48
  const halfW = width / 2, halfD = depth / 2
  const r = Math.min(0.055, halfW * 0.25, halfD * 0.25, drop * 0.45)
  const arcLen = r * Math.PI * 0.5
  const totalU = (halfW - r) + arcLen + Math.max(0, drop - r)
  const totalVFront = (halfD - r) + arcLen + Math.max(0, drop - r)

  const positions = []
  const uvs = []
  const indices = []

  for (let iv = 0; iv <= segV; iv++) {
    const vNorm = iv / segV // 0 = head (-Z), 1 = foot drop (+Z)
    const distFromHead = vNorm * (halfD + totalVFront) - halfD
    let zBase, yDropZ, skirtZ
    if (distFromHead <= halfD - r) {
      zBase = distFromHead
      yDropZ = 0
      skirtZ = 0
    } else if (distFromHead <= halfD - r + arcLen) {
      const a = (distFromHead - (halfD - r)) / r
      zBase = (halfD - r) + Math.sin(a) * r
      yDropZ = (1 - Math.cos(a)) * r
      skirtZ = a / (Math.PI * 0.5) * 0.4
    } else {
      const rem = distFromHead - (halfD - r + arcLen)
      zBase = halfD + 0.015 + rem * 0.04
      yDropZ = r + rem
      skirtZ = 0.4 + 0.6 * Math.min(1, rem / Math.max(0.05, drop - r))
    }

    for (let iu = 0; iu <= segU; iu++) {
      const uSigned = (iu / segU) * 2 - 1 // -1..1
      const signX = uSigned < 0 ? -1 : 1
      const distX = Math.abs(uSigned) * totalU
      let xBase, yDropX, skirtX
      if (distX <= halfW - r) {
        xBase = signX * distX
        yDropX = 0
        skirtX = 0
      } else if (distX <= halfW - r + arcLen) {
        const a = (distX - (halfW - r)) / r
        xBase = signX * ((halfW - r) + Math.sin(a) * r)
        yDropX = (1 - Math.cos(a)) * r
        skirtX = a / (Math.PI * 0.5) * 0.4
      } else {
        const rem = distX - (halfW - r + arcLen)
        xBase = signX * (halfW + 0.015 + rem * 0.04)
        yDropX = r + rem
        skirtX = 0.4 + 0.6 * Math.min(1, rem / Math.max(0.05, drop - r))
      }

      // Combine X and Z drape smoothly at corners without overlapping inside mattress.
      const cornerBlend = Math.min(1, Math.max(skirtX, skirtZ))
      const yDrop = Math.max(yDropX, yDropZ)
      const ripple = (
        Math.sin(uSigned * 11 + vNorm * 3.5) * 0.55 +
        Math.sin(uSigned * 23 - vNorm * 6.0) * 0.25 +
        Math.cos(vNorm * 14 + uSigned * 4.0) * 0.2
      ) * foldIntensity * (0.45 + 0.9 * cornerBlend)

      const x = xBase + signX * Math.sin(vNorm * 12) * foldIntensity * 0.4 * skirtX
      const z = zBase + Math.sin(uSigned * 10) * foldIntensity * 0.4 * skirtZ
      const loft = 0.012 + Math.max(0, 1 - cornerBlend) * 0.008
      const y = loft - Math.min(drop, yDrop) + ripple * (1 - cornerBlend * 0.5)

      positions.push(x, y, z)
      uvs.push(iu / segU, vNorm)
    }
  }

  const stride = segU + 1
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu
      const b = a + 1
      const c = a + stride
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const clothGeo = new T.BufferGeometry()
  clothGeo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  clothGeo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  clothGeo.setIndex(indices)
  clothGeo.computeVertexNormals()
  const blanket = new T.Mesh(clothGeo, clothMat)
  blanket.name = `${name}/blanket`
  g.add(blanket)

  const cuffMat = (cuffMaterial ?? wovenFabric({ color: '#ece6da', repeat: [10, 4], relief: 0.0005 })).clone()
  cuffMat.side = T.DoubleSide
  const cuffDepth = Math.min(0.18, depth * 0.16)
  const cuffGeo = new T.BoxGeometry(width + 0.01, 0.022, cuffDepth, 28, 2, 6)
  const cPos = cuffGeo.attributes.position
  for (let i = 0; i < cPos.count; i++) {
    const u = cPos.getX(i) / (width * 0.5)
    cPos.setY(i, cPos.getY(i) + Math.sin(u * 9) * foldIntensity * 0.45)
  }
  cuffGeo.computeVertexNormals()
  const cuff = new T.Mesh(cuffGeo, cuffMat)
  cuff.name = `${name}/cuff`
  cuff.position.set(0, 0.022, -halfD + cuffDepth * 0.5)
  g.add(cuff)

  return tagDecor(g, role, true)
}

function proceduralArtTexture(palette = ['#ece4d7', '#4e6357', '#c27451', '#2c3539'], seed = 1) {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  const cols = (palette.length ? palette : ['#ece4d7', '#4e6357', '#c27451', '#2c3539'])
    .map(c => new T.Color(c).convertLinearToSRGB())
  const bg = cols[0]
  const c1 = cols[1 % cols.length]
  const c2 = cols[2 % cols.length]
  const c3 = cols[3 % cols.length]
  const rand = seededRandom(seed)
  const cx = 0.46 + (rand() - 0.5) * 0.14
  const cy = 0.42 + (rand() - 0.5) * 0.12
  const rad = 0.20 + rand() * 0.08
  const horizon = 0.58 + (rand() - 0.5) * 0.1

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const weave = (Math.sin(x * 1.4) + Math.sin(y * 1.4)) * 0.015
      let chosen = bg
      if (v > horizon) chosen = c1
      if (Math.hypot(u - cx, v - cy) < rad) chosen = c2
      if (Math.abs(u - (0.32 + Math.sin(v * 5 + seed) * 0.04)) < 0.025 && v > 0.22 && v < 0.82) chosen = c3
      const i = (y * size + x) * 4
      data[i] = Math.max(0, Math.min(255, Math.round((chosen.r + weave) * 255)))
      data[i + 1] = Math.max(0, Math.min(255, Math.round((chosen.g + weave) * 255)))
      data[i + 2] = Math.max(0, Math.min(255, Math.round((chosen.b + weave) * 255)))
      data[i + 3] = 255
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat)
  tex.colorSpace = T.SRGBColorSpace
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

export function framedArt(name, {
  width = 0.5,
  height = 0.7,
  depth = 0.035,
  frameWidth = 0.028,
  matWidth = 0.045,
  frameMaterial,
  matMaterial,
  artTexture,
  palette,
  role = 'decor'
} = {}) {
  if (!name?.trim()) throw new Error('Give the framedArt a unique name')
  dimensions(width, height, depth, frameWidth)
  if (frameWidth * 2 >= width || frameWidth * 2 >= height) throw new Error('frameWidth exceeds frame bounds')

  const g = new T.Group()
  g.name = name

  const fMat = frameMaterial ?? new T.MeshStandardMaterial({ color: '#6b4f39', roughness: 0.55 })
  const mMat = matMaterial ?? new T.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.92 })

  for (const side of [-1, 1]) {
    const stile = new T.Mesh(roundedBox(frameWidth, height, depth, 0.003, 2), fMat)
    stile.position.set(side * (width - frameWidth) / 2, 0, 0)
    const rail = new T.Mesh(roundedBox(width - frameWidth * 2, frameWidth, depth, 0.003, 2), fMat)
    rail.position.set(0, side * (height - frameWidth) / 2, 0)
    g.add(stile, rail)
  }

  const innerW = width - frameWidth * 2
  const innerH = height - frameWidth * 2
  const back = new T.Mesh(new T.BoxGeometry(innerW, innerH, depth * 0.35), mMat)
  back.name = `${name}/mat`
  back.position.z = -depth * 0.12
  g.add(back)

  const artW = Math.max(0.05, innerW - matWidth * 2)
  const artH = Math.max(0.05, innerH - matWidth * 2)
  const tex = artTexture ?? proceduralArtTexture(palette, name.length * 17 + 3)
  const canvasMesh = new T.Mesh(
    new T.PlaneGeometry(artW, artH),
    new T.MeshStandardMaterial({ map: tex, roughness: 0.85 })
  )
  canvasMesh.name = `${name}/canvas`
  canvasMesh.position.z = depth * 0.07
  g.add(canvasMesh)

  return tagDecor(g, role, false)
}

export function bookStack(name, {
  count = 5,
  horizontal = false,
  width = 0.22,
  height = 0.26,
  depth = 0.16,
  palette = ['#3d534b', '#8d493a', '#485a73', '#c8a96e', '#5a4d44', '#6f7e6c'],
  seed = 1,
  role = 'decor'
} = {}) {
  if (!name?.trim()) throw new Error('Give the bookStack a unique name')
  dimensions(width, height, depth)
  if (!Number.isInteger(count) || count < 1) throw new Error('bookStack count must be >= 1')
  const rand = seededRandom(seed)
  const pageMat = new T.MeshStandardMaterial({ color: '#ede4cc', roughness: 0.92 })

  const g = new T.Group()
  g.name = name

  function makeBook(bookName, w, h, d, coverColor) {
    const book = new T.Group()
    book.name = bookName
    const coverMat = new T.MeshStandardMaterial({ color: coverColor, roughness: 0.72 })
    const coverT = Math.min(0.0035, w * 0.12)
    const pages = new T.Mesh(new T.BoxGeometry(Math.max(0.005, w - coverT * 2), h - 0.008, d - 0.006), pageMat)
    pages.position.set(0, h / 2, 0.002)
    const spine = new T.Mesh(roundedBox(w, h, coverT * 1.6, 0.002, 2), coverMat)
    spine.position.set(0, h / 2, -d / 2 + coverT * 0.8)
    for (const side of [-1, 1]) {
      const board = new T.Mesh(roundedBox(coverT, h, d, 0.0012, 2), coverMat)
      board.position.set(side * (w - coverT) / 2, h / 2, 0)
      book.add(board)
    }
    book.add(pages, spine)
    return book
  }

  if (horizontal) {
    let curY = 0
    for (let i = 0; i < count; i++) {
      const thickness = (width / count) * (0.72 + rand() * 0.52)
      const bw = height * (0.82 + rand() * 0.18)
      const bd = depth * (0.85 + rand() * 0.15)
      const book = makeBook(`${name}/book_${i}`, thickness, bw, bd, palette[i % palette.length])
      book.rotation.z = Math.PI / 2
      book.rotation.y = (rand() - 0.5) * 0.18
      book.position.set((rand() - 0.5) * 0.012, curY + thickness / 2, (rand() - 0.5) * 0.012)
      // Align flat spine/cover cleanly to curY after rotating +90 deg around Z.
      book.position.x += bw / 2
      g.add(book)
      curY += thickness
    }
  } else {
    const thicknesses = Array.from({ length: count }, () => (width / count) * (0.78 + rand() * 0.44))
    const totalW = thicknesses.reduce((a, b) => a + b, 0)
    let curX = -totalW / 2
    for (let i = 0; i < count; i++) {
      const t = thicknesses[i]
      const bh = height * (0.78 + rand() * 0.22)
      const bd = depth * (0.84 + rand() * 0.16)
      const book = makeBook(`${name}/book_${i}`, t, bh, bd, palette[i % palette.length])
      book.position.set(curX + t / 2, 0, (rand() - 0.5) * 0.016)
      if (i === count - 1 && count > 2) {
        book.rotation.z = -0.06
        book.position.x += 0.008
      }
      g.add(book)
      curX += t
    }
  }

  return tagDecor(g, role, false)
}

export function vinylStack(name, {
  count = 6,
  leaning = false,
  sleeveSize = 0.315,
  palette = ['#28363c', '#b45f3e', '#d6b66f', '#42594a', '#534157', '#c5baa6'],
  seed = 1,
  role = 'decor'
} = {}) {
  if (!name?.trim()) throw new Error('Give the vinylStack a unique name')
  dimensions(sleeveSize)
  if (!Number.isInteger(count) || count < 1) throw new Error('vinylStack count must be >= 1')
  const rand = seededRandom(seed)
  const g = new T.Group()
  g.name = name

  const sleeveThick = 0.0055
  const gap = 0.002
  const pitch = sleeveThick + gap
  const totalSpan = count * pitch
  const tiltAngle = leaning ? 0.26 : 0.03

  const vinylMat = new T.MeshStandardMaterial({ color: '#141517', roughness: 0.22, metalness: 0.15 })
  const labelMat = new T.MeshStandardMaterial({ color: '#d45a3a', roughness: 0.65 })

  for (let i = 0; i < count; i++) {
    const color = palette[i % palette.length]
    const tex = proceduralArtTexture([color, palette[(i + 1) % palette.length], '#f0e6d2', '#1f2326'], seed + i * 19)
    const sleeveMat = new T.MeshStandardMaterial({ map: tex, roughness: 0.68 })
    const sleeve = new T.Mesh(roundedBox(sleeveThick, sleeveSize, sleeveSize, 0.001, 2), sleeveMat)
    sleeve.name = `${name}/sleeve_${i}`
    const x = -totalSpan / 2 + (i + 0.5) * pitch
    const yLift = (sleeveSize / 2) * Math.cos(tiltAngle) + (sleeveThick / 2) * Math.sin(tiltAngle)
    sleeve.position.set(x, yLift, (rand() - 0.5) * 0.008)
    sleeve.rotation.z = -tiltAngle
    g.add(sleeve)

    if (i === count - 1) {
      const discGeo = new T.CylinderGeometry(sleeveSize * 0.47, sleeveSize * 0.47, 0.0018, 36)
      discGeo.rotateZ(Math.PI / 2)
      const disc = new T.Mesh(discGeo, vinylMat)
      disc.name = `${name}/disc`
      disc.position.set(x + 0.001, yLift + 0.025, sleeveSize * 0.16)
      disc.rotation.z = -tiltAngle
      const centerLabel = new T.Mesh(
        new T.CylinderGeometry(sleeveSize * 0.15, sleeveSize * 0.15, 0.0022, 24).rotateZ(Math.PI / 2),
        labelMat
      )
      disc.add(centerLabel)
      g.add(disc)
    }
  }

  return tagDecor(g, role, false)
}

export function pottedPlant(name, {
  style = 'monstera',
  height = 0.55,
  potRadius = 0.12,
  potMaterial,
  leafMaterial,
  seed = 1,
  role = 'decor'
} = {}) {
  if (!name?.trim()) throw new Error('Give the pottedPlant a unique name')
  if (!['monstera', 'ficus', 'trailing', 'succulent'].includes(style)) {
    throw new Error('pottedPlant style must be monstera, ficus, trailing, or succulent')
  }
  dimensions(height, potRadius)
  const rand = seededRandom(seed)

  const g = new T.Group()
  g.name = name

  const potH = Math.min(height * 0.44, potRadius * 2.15)
  const pMat = potMaterial ?? new T.MeshStandardMaterial({ color: '#c8b8a4', roughness: 0.72 })
  const soilMat = new T.MeshStandardMaterial({ color: '#3b2e24', roughness: 0.96 })
  const lMat = (leafMaterial ?? new T.MeshStandardMaterial({
    color: style === 'succulent' ? '#6b9478' : '#3d6b47',
    roughness: 0.42,
    side: T.DoubleSide
  })).clone()
  lMat.side = T.DoubleSide
  const stemMat = new T.MeshStandardMaterial({ color: style === 'ficus' ? '#5e4c3c' : '#436942', roughness: 0.76 })

  const potProfile = [
    [0, 0],
    [potRadius * 0.72, 0],
    [potRadius * 0.96, potH * 0.85],
    [potRadius, potH * 0.92],
    [potRadius, potH],
    [potRadius * 0.88, potH],
    [potRadius * 0.86, potH * 0.84],
    [0, potH * 0.84]
  ].map(([r, y]) => new T.Vector2(r, y))
  const pot = new T.Mesh(new T.LatheGeometry(potProfile, 28), pMat)
  pot.name = `${name}/pot`
  g.add(pot)

  const soil = new T.Mesh(new T.CylinderGeometry(potRadius * 0.85, potRadius * 0.82, 0.02, 24), soilMat)
  soil.name = `${name}/soil`
  soil.position.y = potH * 0.84
  g.add(soil)

  const canopySpan = Math.max(0.08, height - potH * 0.84)
  const soilY = potH * 0.85

  function makeLeafBlade(len, wid, arch = 0.04, split = false) {
    const segU = 6, segV = 8
    const pos = [], uvs = [], idx = []
    for (let iv = 0; iv <= segV; iv++) {
      const t = iv / segV
      const z = t * len
      const contour = Math.sin(Math.pow(t, 0.75) * Math.PI) * wid * 0.5
      const notch = split && Math.abs(t - 0.42) < 0.08 ? 0.52 : (split && Math.abs(t - 0.68) < 0.07 ? 0.55 : 1)
      const w = contour * notch
      const bendY = Math.sin(t * Math.PI * 0.75) * arch - t * t * arch * 0.7
      for (let iu = 0; iu <= segU; iu++) {
        const s = (iu / segU) * 2 - 1
        const cup = (1 - Math.abs(s)) * 0.012
        pos.push(s * w, bendY + cup, z)
        uvs.push(iu / segU, t)
      }
    }
    const stride = segU + 1
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * stride + iu, b = a + 1, c = a + stride, d = c + 1
        idx.push(a, c, b, b, c, d)
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    return geo
  }

  if (style === 'monstera') {
    const leafCount = 8
    const bladeGeo = makeLeafBlade(canopySpan * 0.56, canopySpan * 0.42, 0.035, true)
    for (let i = 0; i < leafCount; i++) {
      const angle = (i / leafCount) * Math.PI * 2 + rand() * 0.4
      const reach = potRadius * 0.6 + rand() * canopySpan * 0.55
      const tipY = soilY + canopySpan * (0.55 + rand() * 0.42)
      const curve = new T.CatmullRomCurve3([
        new T.Vector3(Math.cos(angle) * potRadius * 0.15, soilY, Math.sin(angle) * potRadius * 0.15),
        new T.Vector3(Math.cos(angle) * reach * 0.55, soilY + (tipY - soilY) * 0.72, Math.sin(angle) * reach * 0.55),
        new T.Vector3(Math.cos(angle) * reach, tipY, Math.sin(angle) * reach)
      ])
      const stem = new T.Mesh(new T.TubeGeometry(curve, 10, 0.0045, 6, false), stemMat)
      const leaf = new T.Mesh(bladeGeo, lMat)
      leaf.position.set(Math.cos(angle) * reach, tipY, Math.sin(angle) * reach)
      leaf.rotation.y = Math.atan2(Math.cos(angle), Math.sin(angle))
      leaf.rotation.x = 0.25 + rand() * 0.35
      leaf.scale.setScalar(0.75 + rand() * 0.4)
      g.add(stem, leaf)
    }
  } else if (style === 'ficus') {
    const trunkH = canopySpan * 0.72
    const trunk = new T.Mesh(new T.CylinderGeometry(0.007, 0.014, trunkH, 8), stemMat)
    trunk.position.y = soilY + trunkH / 2
    g.add(trunk)
    const leafGeo = makeLeafBlade(0.095, 0.052, 0.012, false)
    for (let b = 0; b < 5; b++) {
      const ba = (b / 5) * Math.PI * 2 + rand() * 0.3
      const branchLen = canopySpan * (0.38 + rand() * 0.25)
      const startY = soilY + trunkH * (0.45 + 0.1 * b)
      const endPos = new T.Vector3(Math.cos(ba) * branchLen * 0.7, Math.min(height - 0.04, startY + branchLen * 0.75), Math.sin(ba) * branchLen * 0.7)
      const branchCurve = new T.LineCurve3(new T.Vector3(0, startY, 0), endPos)
      const branch = new T.Mesh(new T.TubeGeometry(branchCurve, 4, 0.004, 6, false), stemMat)
      g.add(branch)
      for (let l = 0; l < 5; l++) {
        const t = 0.45 + (l / 5) * 0.55
        const p = branchCurve.getPoint(t)
        const leaf = new T.Mesh(leafGeo, lMat)
        leaf.position.copy(p)
        leaf.rotation.y = ba + (l - 2) * 0.7
        leaf.rotation.x = 0.3 + rand() * 0.4
        g.add(leaf)
      }
    }
  } else if (style === 'trailing') {
    const vineCount = 6
    const leafGeo = makeLeafBlade(0.068, 0.046, 0.008, false)
    for (let v = 0; v < vineCount; v++) {
      const a = (v / vineCount) * Math.PI * 2 + rand() * 0.3
      const rOut = potRadius * 1.25 + rand() * 0.05
      const dropY = Math.max(0.04, soilY - canopySpan * (0.45 + rand() * 0.35))
      const vine = new T.CatmullRomCurve3([
        new T.Vector3(Math.cos(a) * potRadius * 0.25, soilY, Math.sin(a) * potRadius * 0.25),
        new T.Vector3(Math.cos(a) * potRadius * 0.95, soilY + canopySpan * 0.45, Math.sin(a) * potRadius * 0.95),
        new T.Vector3(Math.cos(a) * rOut, soilY - 0.02, Math.sin(a) * rOut),
        new T.Vector3(Math.cos(a) * (rOut + 0.02), dropY, Math.sin(a) * (rOut + 0.02))
      ])
      g.add(new T.Mesh(new T.TubeGeometry(vine, 14, 0.003, 5, false), stemMat))
      for (let k = 1; k <= 7; k++) {
        const pt = vine.getPoint(k / 7)
        const leaf = new T.Mesh(leafGeo, lMat)
        leaf.position.copy(pt)
        leaf.rotation.y = a + (k % 2 ? 0.65 : -0.65)
        leaf.rotation.x = 0.45 + k * 0.06
        g.add(leaf)
      }
    }
  } else {
    const petalCount = 16
    const golden = 2.39996323
    const petalGeo = makeLeafBlade(potRadius * 1.15, potRadius * 0.56, 0.015, false)
    for (let i = 0; i < petalCount; i++) {
      const t = i / petalCount
      const angle = i * golden
      const leaf = new T.Mesh(petalGeo, lMat)
      leaf.position.set(0, soilY + 0.015 + (1 - t) * 0.025, 0)
      leaf.rotation.y = angle
      leaf.rotation.x = -0.35 - t * 0.55
      leaf.scale.setScalar(0.55 + t * 0.65)
      g.add(leaf)
    }
  }

  return tagDecor(g, role, false)
}
