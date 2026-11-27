import { createTerrain, scatterRocks } from './landscape.js'

export function buildScene({ THREE: T, scene }) {
  const terrain = createTerrain({width:140, depth:140, segments:144, seed:17,
    soilColor:'#c1a785', rockColor:'#827367', detailMeters:2.4,
    elevation(x,z) {
      const valley = x - 5*Math.sin(z*0.064)
      const sides = 1-Math.exp(-Math.pow(valley/23, 4))
      const hills = 8+3*Math.sin(z*0.13+x*0.085)+2*Math.sin(x*0.23-z*0.07)
      const escarpment = Math.tanh((x-17+4*Math.sin(z*0.12))*0.7)*2
      const strata = 0.38*Math.sin(x*1.8+z*0.7)+0.56*Math.cos(x*0.29-z*0.42)
      const back = 15*Math.exp(-((z+47)**2)/100)*(0.7+0.22*Math.cos(x*0.17)+0.08*Math.sin(x*0.56))
      return sides*(hills+escarpment+strata)+back+0.38*Math.sin(x*0.15+z*0.09)
    }})
  scene.add(terrain.mesh)
  const rocks = scatterRocks({terrain,count:1100,seed:23,minSize:0.09,maxSize:1.55,
    density(x,z) {
      if (Math.abs(x) < 4 && Math.abs(z) < 24) return 0.05
      return 0.35+0.27*Math.sin(x*0.28+z*0.17)
    }})
  rocks.name = 'rock_scatter'
  scene.add(rocks)
  const sky = document.createElement('canvas')
  sky.width=8; sky.height=256
  const ctx=sky.getContext('2d')
  const gradient=ctx.createLinearGradient(0,0,0,256)
  gradient.addColorStop(0,'#6589ad')
  gradient.addColorStop(0.37,'#a3bcca')
  gradient.addColorStop(0.5,'#e3d5bb')
  gradient.addColorStop(1,'#c1b098')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,sky.width,sky.height)
  const skyTexture=new T.CanvasTexture(sky)
  skyTexture.mapping=T.EquirectangularReflectionMapping
  skyTexture.colorSpace=T.SRGBColorSpace
  scene.background=skyTexture
  scene.fog = new T.FogExp2('#dfd3bd',0.014)
  scene.add(new T.HemisphereLight('#e9f3ff','#aa8568',1.45))
  const sun = new T.DirectionalLight('#ffe5bc',2.5)
  sun.position.set(-24,20,-13)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-35,right:35,top:35,bottom:-35,near:0.5,far:100})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.035
  scene.add(sun)
  return {groundHeight:terrain.heightAt}
}
