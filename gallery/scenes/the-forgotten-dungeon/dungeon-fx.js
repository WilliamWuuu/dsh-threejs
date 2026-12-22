// Animated fire, water, smoke, sparks, portal energy and floating particles.
import * as THREE from 'three'
import { rng, TAU, clamp, lerp, makeCanvasTexture, makeRuneTexture, addPlane } from './dungeon-core.js'

let _flameGeo = null
function flameGeometry() {
  if (!_flameGeo) {
    const pts = [
      new THREE.Vector2(0.28, 0), new THREE.Vector2(0.5, 0.1), new THREE.Vector2(0.47, 0.25),
      new THREE.Vector2(0.35, 0.48), new THREE.Vector2(0.22, 0.7), new THREE.Vector2(0.09, 0.9), new THREE.Vector2(0, 1),
    ]
    _flameGeo = new THREE.LatheGeometry(pts, 9)
  }
  return _flameGeo
}

let _smokeTex = null
function smokeTexture() {
  if (!_smokeTex) {
    _smokeTex = makeCanvasTexture(96, 96, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2)
      gr.addColorStop(0, 'rgba(203,215,230,.62)'); gr.addColorStop(.42, 'rgba(145,160,184,.26)'); gr.addColorStop(1, 'rgba(90,100,130,0)')
      g.fillStyle = gr; g.fillRect(0, 0, w, h)
    }, { clamp: true })
  }
  return _smokeTex
}

let _glowTex = null
export function glowTexture() {
  if (!_glowTex) {
    _glowTex = makeCanvasTexture(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.22, 'rgba(255,255,255,.7)'); gr.addColorStop(.55, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = gr; g.fillRect(0, 0, w, h)
    }, { clamp: true })
  }
  return _glowTex
}

const FLAME_MAT_CACHE = new Map()
function flameMat(color, intensity, opacity = 0.88) {
  const key = color + ':' + intensity + ':' + opacity
  if (!FLAME_MAT_CACHE.has(key)) {
    FLAME_MAT_CACHE.set(key, new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity), toneMapped: false,
      transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }))
  }
  return FLAME_MAT_CACHE.get(key)
}

/**
 * A small fire rig. The caller flips `rig.target` (0/1); flicker, shrinking flames,
 * light variation, rising sparks and smoke all run here.
 */
export function createFire({
  scale = 1, phase = 0, lightColor = '#ff9b4e', lightIntensity = 24, lightDistance = 8.5,
  lightHeight = 0.55, lightOffset = [0, 0, 0], sparks = 22, smoke = true, kind = 'campfire',
  blue = false,
} = {}) {
  const g = new THREE.Group(); g.name = 'fire_rig'; g.userData.dynamic = true; g.userData.noBatch = true
  const coreMat = flameMat(blue ? '#b3b2ff' : '#ffe6a6', blue ? 1.85 : 1.65, 0.9)
  const midMat = flameMat(blue ? '#7378ff' : '#ffb64c', blue ? 1.35 : 1.08, 0.8)
  const outerMat = flameMat(blue ? '#4d4ee8' : '#ff6f24', blue ? .95 : .7, 0.62)
  const flames = []
  const addFlame = (x, y, z, h, w, mat, ph, speed = 1) => {
    const m = new THREE.Mesh(flameGeometry(), mat)
    m.position.set(x, y, z); m.scale.set(w, h, w)
    m.rotation.y = ph * 3.1; m.renderOrder = 5; m.castShadow = false; m.receiveShadow = false
    g.add(m)
    flames.push({ mesh: m, bx: x, by: y, bz: z, bw: w, bh: h, ph, speed })
  }
  const r = rng(3041 + Math.round(phase * 1000))
  const S = scale
  addFlame(0, 0, 0, 1.02 * S, 0.64 * S, outerMat, phase, 0.84)
  addFlame(0.08 * S, 0.06 * S, 0.03 * S, 0.8 * S, 0.45 * S, midMat, phase + 1.7, 1.04)
  addFlame(-0.07 * S, 0.02 * S, -0.02 * S, 0.72 * S, 0.38 * S, midMat, phase + 3.9, 0.96)
  addFlame(0, 0.1 * S, 0, 0.62 * S, 0.3 * S, coreMat, phase + 2.3, 1.24)
  addFlame(0.18 * S, 0, 0.07 * S, 0.46 * S, 0.24 * S, outerMat, phase + 4.6, 1.3)
  addFlame(-0.19 * S, 0.01 * S, -0.05 * S, 0.42 * S, 0.23 * S, outerMat, phase + 5.3, 1.17)

  let light = null
  if (lightIntensity > 0) {
    light = new THREE.PointLight(lightColor, 0, lightDistance, 2)
    light.position.set(lightOffset[0], lightHeight, lightOffset[2] + (lightOffset[1] || 0))
    light.userData.lightRole = kind === 'campfire' ? 'hearth' : 'fixture'
    g.add(light)
  }

  // Rising sparks (Points). They are reset continuously so the fire never empties.
  let sparkCloud = null, sparkState = []
  if (sparks > 0) {
    const pos = new Float32Array(sparks * 3)
    for (let i = 0; i < sparks; i++) {
      const life = 0.5 + r() * 1.3, st = { life, max: life, x: (r() - .5) * .45 * S, y: .1 + r() * .5 * S, z: (r() - .5) * .45 * S, vx: (r() - .5) * .28 * S, vy: .45 + r() * .95 * S, vz: (r() - .5) * .28 * S, ph: r() * TAU }
      sparkState.push(st); pos[i * 3] = st.x; pos[i * 3 + 1] = st.y; pos[i * 3 + 2] = st.z
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const mat = new THREE.PointsMaterial({ color: new THREE.Color(blue ? '#a09aff' : '#ffc46e').multiplyScalar(2.8), size: 0.075 * Math.max(.7, S), transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false })
    sparkCloud = new THREE.Points(geo, mat); sparkCloud.frustumCulled = false; g.add(sparkCloud)
  } else sparkState = []

  const smokePuffs = []
  if (smoke) {
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.SpriteMaterial({ map: smokeTexture(), color: '#8c99ad', transparent: true, opacity: 0, depthWrite: false })
      const sp = new THREE.Sprite(mat); sp.position.set(0, 0.8 * S, 0); sp.scale.setScalar(.55 * S); g.add(sp)
      const life = 2.4 + r() * 2.1
      smokePuffs.push({ sprite: sp, life, max: life, x: (r() - .5) * .22 * S, z: (r() - .5) * .22 * S, drift: (r() - .5) * .2 })
    }
  }

  const rig = {
    group: g, light, flames, sparkCloud, smokePuffs, kind, phase: phase * 7.13, baseIntensity: lightIntensity,
    power: 1, target: 1, snap(p) { rig.power = p; rig.target = p; },
    update(dt, t) {
      rig.power += (rig.target - rig.power) * (1 - Math.exp(-5.2 * dt))
      if (rig.target === 0 && rig.power < 0.008) rig.power = 0
      const p = rig.power, time = t
      g.visible = p > 0.006
      if (!g.visible) return
      const baseFlicker = 0.86 + 0.09 * Math.sin(time * 8.3 + rig.phase) + 0.055 * Math.sin(time * 15.7 + rig.phase * 1.7) + 0.035 * Math.sin(time * 27.1 + rig.phase * .5)
      for (const f of flames) {
        const k = 0.84 + 0.19 * Math.sin(time * (7.2 + f.speed * 2.4) * f.speed + f.ph) + 0.08 * Math.sin(time * 17.3 * f.speed + f.ph * 2.3)
        const sx = p * (0.86 + 0.18 * Math.sin(time * 9.7 + f.ph * 1.7)) * f.bw
        f.mesh.scale.set(sx, p * f.bh * Math.max(.45, k), sx)
        f.mesh.position.x = f.bx + Math.sin(time * 6.1 + f.ph) * 0.035 * S * p
        f.mesh.position.z = f.bz + Math.cos(time * 5.3 + f.ph) * 0.035 * S * p
        f.mesh.position.y = f.by + Math.sin(time * 4.4 + f.ph) * 0.025 * S
        f.mesh.rotation.y = f.ph * 3.1 + Math.sin(time * 1.5 + f.ph) * .3
      }
      if (light) light.intensity = rig.baseIntensity * p * baseFlicker
      if (sparkCloud) {
        sparkCloud.visible = p > .04
        if (sparkCloud.visible) {
          const pos = sparkCloud.geometry.attributes.position.array
          for (let i = 0; i < sparkState.length; i++) {
            const s = sparkState[i]; s.life -= dt
            if (s.life <= 0) {
              s.max = s.life = 0.55 + r() * 1.25
              s.x = (r() - .5) * .36 * S; s.y = .2 * S + r() * .35 * S; s.z = (r() - .5) * .36 * S
              s.vx = (r() - .5) * .32 * S; s.vy = .45 + r() * 1.05 * S; s.vz = (r() - .5) * .32 * S; s.ph = r() * TAU
            }
            s.vy -= .16 * dt * S; s.x += (s.vx + Math.sin(time * 3.4 + s.ph) * .13 * S) * dt; s.z += (s.vz + Math.cos(time * 2.8 + s.ph) * .13 * S) * dt; s.y += s.vy * dt
            pos[i * 3] = s.x; pos[i * 3 + 1] = s.y; pos[i * 3 + 2] = s.z
          }
          sparkCloud.geometry.attributes.position.needsUpdate = true
          sparkCloud.material.opacity = .9 * p
        }
      }
      for (const s of smokePuffs) {
        s.life -= dt
        if (s.life <= 0) { s.life = s.max = 2.7 + r() * 1.9; s.x = (r() - .5) * .2 * S; s.z = (r() - .5) * .2 * S; s.drift = (r() - .5) * .18 }
        const k = 1 - s.life / s.max
        s.sprite.position.set(s.x + Math.sin(k * 4 + s.max) * .14 * S + s.drift * k, (.66 + k * 2.25) * S, s.z + Math.cos(k * 3.4) * .1 * S)
        s.sprite.scale.setScalar((.34 + k * 1.15) * S)
        s.sprite.material.opacity = p * Math.sin(Math.min(1, k * 1.1) * Math.PI) * 0.21
      }
    },
  }
  return rig
}

// ------------------------------------------------------------------------------------------ Water
export function createRiverWater(parent, { x0, x1, z0, z1, y, seed = 1 }) {
  const width = x1 - x0, depth = z1 - z0
  const geo = new THREE.PlaneGeometry(1, 1, 26, 120)
  geo.rotateX(-Math.PI / 2)
  geo.scale(width, 1, depth)
  geo.translate((x0 + x1) / 2, y, (z0 + z1) / 2)
  const uniforms = {
    uTime: { value: 0 }, uFlow: { value: 1 }, uGlow: { value: 0.62 },
    uXMin: { value: x0 }, uXMax: { value: x1 }, uZMin: { value: z0 }, uZMax: { value: z1 },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime; varying vec3 vW; varying vec2 vUv; varying float vWave;
      void main(){
        vec3 p = position;
        float w = sin(p.x*4.1 + uTime*1.25) * .032 + sin(p.z*2.15 - uTime*1.55 + p.x*1.6) * .028 + sin((p.x+p.z)*7.3 + uTime*2.1) * .011;
        p.y += w; vWave=w; vW=p; vUv=uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0);
      }`,
    fragmentShader: `
      precision highp float; uniform float uTime; uniform float uFlow; uniform float uGlow; uniform float uXMin; uniform float uXMax; uniform float uZMin; uniform float uZMax;
      varying vec3 vW; varying vec2 vUv; varying float vWave;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        vec2 p = vW.xz;
        float t = uTime;
        // Layered flowing caustics; the main phase drifts along Z faster than it undulates across X.
        float a = sin(p.x*7.6 + sin(p.y*1.34 + t*0.95)*1.6 + t*1.0);
        float b = sin(p.y*5.4 - p.x*4.6 - t*1.72 + sin(p.x*2.2+t*.4));
        float c = sin((p.x*2.9 + p.y*3.8) + t*.82 + a*1.3);
        float caust = smoothstep(.36,1.05, abs(a + b*.66 + c*.36)*.62);
        caust = pow(caust, 2.2);
        float slow = noise(vec2(p.x*1.9 + sin(p.y*.7+t*.6)*.7, p.y*1.05 - t*.22));
        float streak = pow(noise(vec2(p.x*9.0 + sin(t*.8)*.6, p.y*1.5 - t*.8)), 3.0) * .38;
        vec3 deep = vec3(.008,.065,.102);
        vec3 mid = vec3(.018,.215,.255);
        vec3 teal = vec3(.10,.56,.52);
        vec3 col = mix(deep, mid, .32 + slow*.54);
        col = mix(col, teal, clamp(caust*.76 + streak*.55, 0., .9));
        col += vec3(.25,.55,.76) * pow(caust,3.0) * .34;
        // Cold rim reflections along the stone bank and soft scrolling foam lines.
        float edge = min(p.x - uXMin, uXMax - p.x);
        float shore = smoothstep(.0,.26,edge);
        float foam = smoothstep(.84,1.,noise(vec2(p.y*3.4 - t*.38, p.x*13.0 + sin(t*.5)))) * (1.-smoothstep(0.,.64,edge));
        col = mix(vec3(.49,.78,.76), col, shore*.86);
        col += vec3(.45,.72,.7) * foam * .64;
        col += vec3(.10,.20,.25) * abs(vWave) * 3.5;
        col *= uGlow;
        gl_FragColor = vec4(col, .93);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'river_surface'; mesh.receiveShadow = false; mesh.renderOrder = 1
  parent.add(mesh)

  // Thin edging sheets: drifting, lace-like bank foam.
  const foamTex = makeCanvasTexture(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h)
    const r = rng(552)
    for (let i = 0; i < 46; i++) {
      const y = h * .5 + Math.sin(i * 1.4) * h * .26 + (r() - .5) * h * .2
      g.strokeStyle = `rgba(196,244,235,${.04 + r() * .12})`; g.lineWidth = .7 + r() * 2.2
      g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * .08 + i) * 3.5); g.stroke()
    }
  }, { repeat: [1, 6] })
  const foamMat = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: .24, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color('#8ee1d6').multiplyScalar(.5) })
  const foams = []
  for (const side of [x0 + .09, x1 - .09]) {
    const fg = new THREE.PlaneGeometry(.32, depth - .2); fg.rotateX(-Math.PI / 2)
    const fm = new THREE.Mesh(fg, foamMat.clone()); fm.position.set(side, y + .055, (z0 + z1) / 2); fm.renderOrder = 2; parent.add(fm); foams.push(fm)
  }
  return {
    mesh, material: mat, uniforms, foams,
    update(t, dt) {
      uniforms.uTime.value = t
      for (let i = 0; i < foams.length; i++) foams[i].material.map.offset.y = (t * .055 * (i ? -1 : 1)) % 1
    },
  }
}

// A small falling-water ribbon, used by pipes and a modest drain waterfall.
export function createWaterfall(parent, { x, y, z, width = .36, height = 1.05, rotY = 0, color = '#72d6cc' }) {
  const geo = new THREE.PlaneGeometry(width, height, 2, 10); geo.translate(0, -height / 2, 0)
  const tex = makeCanvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = 'rgba(42,125,135,.42)'; g.fillRect(0, 0, w, h)
    const r = rng(61)
    for (let i = 0; i < 54; i++) {
      const x = r() * w, wd = 1 + r() * 5, len = 24 + r() * 130
      g.fillStyle = `rgba(205,248,244,${.08 + r() * .35})`
      g.fillRect(x, r() * h, wd, len); g.fillRect(x, r() * h + h, wd, len)
    }
  }, { repeat: [1, 1.4] })
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(color).multiplyScalar(1.15), transparent: true, opacity: .82, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = rotY; m.renderOrder = 3; parent.add(m)
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.5, .3, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color('#a5f1e9').multiplyScalar(.65), transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending }))
  halo.rotation.x = -Math.PI / 2; halo.position.set(x, y - height + .02, z); parent.add(halo)
  return { mesh: m, halo, update(t) { tex.offset.y = (t * .85) % 1; halo.scale.setScalar(1 + .05 * Math.sin(t * 4.2)) } }
}

// ------------------------------------------------------------------------------------------ Portal
export function createPortalEffect(parent, { floorY = 0, runeCount = 12 } = {}) {
  // Parent for the visual effect; meshes are anchored to the portal root by the caller.
  const energyMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0.06 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      precision highp float; uniform float uTime; uniform float uPower; varying vec2 vUv;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=noise(p)*a;p=p*2.03+vec2(5.1,3.7);a*=.5;}return v;}
      void main(){
        vec2 p=(vUv-.5)*2.; float r=length(p); float a=atan(p.y,p.x);
        float t=uTime;
        float swirl=a + r*5.2 - t*(.8 + (1.-r)*.9) + sin(r*9.-t*.7)*.4;
        vec2 q=vec2(cos(swirl),sin(swirl))*r*2.6;
        float n=fbm(q*1.9+vec2(t*.12,-t*.17));
        float n2=fbm(q*3.7-vec2(t*.27,t*.08));
        float arms = smoothstep(.28,.86, .5+.5*sin(a*3. + r*11. - t*1.9 + n*4.5));
        float fil = smoothstep(.34,.75,n*.72+n2*.4);
        vec3 violet=vec3(.3,.09,.95); vec3 blue=vec3(.05,.17,.96); vec3 cyan=vec3(.13,.68,1.0);
        vec3 col=mix(violet,blue,clamp(n*1.35,0.,1.)); col=mix(col,cyan,clamp(arms*arms*.44 + n2*.13,0.,1.));
        float core=exp(-r*r*5.)*1.7;
        float edge=smoothstep(1.0,.84,r);
        float alpha=smoothstep(1.0,.77,r)*clamp(.4 + uPower*.3 + fil*.1, 0., .92);
        vec3 finalCol=col*(.35+uPower*(.46+fil*.46+arms*.26)) + vec3(.2,.34,.95)*core*uPower*.28;
        // dormant glass keeps an alluring indigo mist, awake glass burns brighter
        finalCol += (vec3(.26,.19,.7)*fil + vec3(.08,.12,.34)*arms) * (1.-uPower) * .82 + vec3(.06,.035,.17)*(1.-uPower);
        gl_FragColor=vec4(finalCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.37, 64), energyMat)
  disc.name = 'portal_energy_disc'; disc.userData.dynamic = true; disc.userData.noBatch = true
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8067ff').multiplyScalar(.45), toneMapped: false, transparent: true, opacity: .8 })
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.39, .038, 8, 64), ringMat)
  const outerRuneRing = new THREE.Mesh(new THREE.TorusGeometry(1.66, .018, 6, 72), new THREE.MeshBasicMaterial({ color: new THREE.Color('#a78bff').multiplyScalar(.5), toneMapped: false, transparent: true, opacity: .6 }))
  return { disc, innerRing, outerRuneRing, energyMat, ringMat, ringBase: ringMat.color.clone(), outerBase: outerRuneRing.material.color.clone() }
}

export function createPortalParticles(parent, { radius = 1.7, count = 130, seed = 4 } = {}) {
  const r = rng(seed * 131 + 7)
  const base = []
  for (let i = 0; i < count; i++) base.push({
    angle: r() * TAU, rad: radius * (0.25 + r() * 1.1), speed: .22 + r() * .85, lift: .12 + r() * .8,
    phase: r() * TAU, size: .5 + r(), type: r(),
  })
  const positions = new Float32Array(count * 3), colors = new Float32Array(count * 3)
  const c1 = new THREE.Color('#a780ff'), c2 = new THREE.Color('#6fe4ee'), c3 = new THREE.Color('#7189ff')
  base.forEach((p, i) => { const c = p.type < .45 ? c1 : p.type < .75 ? c2 : c3; colors[i * 3] = c.r * 2; colors[i * 3 + 1] = c.g * 2; colors[i * 3 + 2] = c.b * 2 })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const mat = new THREE.PointsMaterial({ size: .105, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, sizeAttenuation: true })
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.name = 'portal_particles'; parent.add(points)
  return {
    points, mat,
    update(t, power) {
      mat.opacity = clamp(power * .95)
      points.visible = power > .02
      if (!points.visible) return
      const pos = geo.attributes.position.array
      for (let i = 0; i < count; i++) {
        const p = base[i]
        const life = (t * p.speed * .34 + p.phase) % 1
        const rad = p.rad * (0.65 + life * .58)
        const a = p.angle + t * (1.1 + p.speed * 1.25) + life * 2.6
        pos[i * 3] = Math.cos(a) * rad * (1 + Math.sin(life * 6 + p.phase) * .06)
        pos[i * 3 + 1] = Math.sin(a) * rad + (life - .5) * 1.6 * p.lift
        pos[i * 3 + 2] = .1 + Math.sin(t * .9 + p.phase + i) * .22 + life * .65
      }
      geo.attributes.position.needsUpdate = true
    },
  }
}

// Slow ambient motes: low cool dust over the whole diorama plus a few violet magical motes.
export function createDustField(parent, { count = 160, seed = 8, bounds = [-13, 2.4, -10.5, 13.2, 10.3], color = '#a9c4e8', size = .035, opacity = .32, magic = false } = {}) {
  const r = rng(seed * 53 + 19)
  const [x0, y0, z0, x1, z1] = bounds
  const base = [], pos = new Float32Array(count * 3), colors = new Float32Array(count * 3)
  const cA = new THREE.Color(color), cB = new THREE.Color(magic ? '#c5a1ff' : '#9bdcdc')
  for (let i = 0; i < count; i++) {
    const b = { x: x0 + r() * (x1 - x0), y: .6 + r() * (y0 - .6), z: y0 * 0 + z0 + r() * (z1 - z0), phase: r() * TAU, vy: .05 + r() * .09, amp: .12 + r() * .3, speed: .2 + r() * .4 }
    base.push(b); pos[i * 3] = b.x; pos[i * 3 + 1] = b.y; pos[i * 3 + 2] = b.z
    const c = r() < .72 ? cA : cB; colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const mat = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false })
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.name = magic ? 'arcane_motes' : 'dust_motes'; parent.add(points)
  return {
    points, mat,
    update(t) {
      const p = geo.attributes.position.array
      for (let i = 0; i < count; i++) {
        const b = base[i], h = y0 * .88
        p[i * 3] = b.x + Math.sin(t * b.speed + b.phase) * b.amp
        p[i * 3 + 1] = .55 + ((b.y - .55 + t * b.vy) % (h - .55))
        p[i * 3 + 2] = b.z + Math.cos(t * b.speed * .83 + b.phase * 1.7) * b.amp
      }
      geo.attributes.position.needsUpdate = true
    },
  }
}

// Soft floating glow sprites for small magic accents (crystals, key, candle tips remain meshes).
export function makeGlowSprite(color = '#b08cff', size = 1.2, opacity = .5) {
  const mat = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(color).multiplyScalar(1.5), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const s = new THREE.Sprite(mat); s.scale.setScalar(size)
  return s
}

export { makeRuneTexture }
