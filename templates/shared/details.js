import * as T from 'three'
import { wovenFabric } from './materials.js'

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
