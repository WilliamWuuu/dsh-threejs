import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  TAU, PI, clamp, lerp, smoothstep, fbm2, mulberry32,
} from './procedural.js'
import { displacedRockGeometry } from './geometry-kit.js'

const SKY_VERT = `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_Position.z = gl_Position.w * 0.9999;
  }
`
const SKY_FRAG = `
  precision highp float;
  varying vec3 vDir;
  uniform float uTime;
  uniform float uNight;
  uniform float uCloudAmount;
  uniform float uSunDisc;
  uniform vec3 uTop, uMid, uHorizon, uHaze, uBottom, uSunDir, uSunColor;

  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0, n = 0.0;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); n += a; p = p * 2.04 + vec2(4.3, 7.7); a *= 0.5; }
    return s / n;
  }
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    float up = pow(clamp(h, 0.0, 1.0), 0.58);
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.085, h));
    col = mix(col, uTop, smoothstep(0.055, 0.42, up));
    if (h < 0.0) col = mix(uHorizon, uBottom, smoothstep(0.0, -0.32, h));

    // Warm/cool horizon band: lifts the sky behind the archipelago.
    float band = exp(-max(h, 0.0) * 22.0);
    col = mix(col, uHaze, band * 0.28);

    // High, wind-combed cirrus, projected onto an imaginary sky plane.
    if (h > 0.008) {
      vec2 p = d.xz / (h + 0.22);
      p = mat2(0.83, -0.56, 0.56, 0.83) * p;
      float streak = fbm(p * vec2(2.0, 4.2) + vec2(uTime * 0.004, 0.0));
      float fine = fbm(p * vec2(5.5, 13.0) + vec2(uTime * 0.007, 1.7));
      float c = smoothstep(0.52, 0.79, streak * 0.74 + fine * 0.26);
      c *= smoothstep(0.0, 0.13, h) * (1.0 - smoothstep(0.62, 0.92, h) * 0.5) * uCloudAmount;
      col = mix(col, mix(uHorizon, vec3(1.0), 0.35) + uSunColor * 0.06, c * 0.46);
    }

    // Stars — only revealed at night, with a gentle twinkle.
    if (uNight > 0.01) {
      vec2 st = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(h, -1.0, 1.0)) / 3.14159265 + 0.5);
      st *= vec2(270.0, 145.0);
      vec2 id = floor(st), f = fract(st) - 0.5;
      float rnd = hash21(id);
      float jitterOcc = step(0.915, hash21(id * 1.73 + 8.1));
      vec2 off = (vec2(hash21(id + 2.3), hash21(id + 9.1)) - 0.5) * 0.28;
      float s = smoothstep(0.19, 0.015, length(f - off)) * jitterOcc * smoothstep(0.04, 0.22, h);
      float tw = 0.62 + 0.38 * sin(uTime * (1.2 + rnd * 4.5) + rnd * 91.0);
      float bright = 0.6 + 1.3 * pow(hash21(id + 4.7), 5.0);
      col += vec3(0.72, 0.86, 1.0) * s * tw * bright * uNight * 1.45;
      // faint Milky Way band
      float mw = fbm(vec2(st.x * 0.045, st.y * 0.055) + vec2(0.0, uTime * 0.001));
      float mwMask = exp(-pow((st.y * 0.13 - 8.0 + sin(st.x * .018) * 2.0) * .62, 2.0));
      col += vec3(0.28, 0.38, 0.68) * smoothstep(0.48, 0.8, mw) * mwMask * uNight * 0.22 * smoothstep(0.08, 0.4, h);
    }

    // Sun / moon disc and its bloom.
    float sd = max(dot(d, normalize(uSunDir)), 0.0);
    float disc = smoothstep(0.99962, 0.99988, sd) * uSunDisc;
    float innerHalo = pow(sd, 450.0) * 0.65 * uSunDisc;
    float broadHalo = pow(sd, 22.0) * 0.22 + pow(sd, 5.0) * 0.09;
    col += uSunColor * (disc * 3.2 + innerHalo + broadHalo) * mix(1.0, 0.68, uNight);

    gl_FragColor = vec4(col, 1.0);
  }
`

const SEA_VERT = `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`
const SEA_FRAG = `
  precision highp float;
  varying vec3 vWorld;
  uniform float uTime;
  uniform float uFogDensity;
  uniform vec3 uLit, uShade, uHaze, uFog, uSunColor;
  uniform vec3 uSunDir;
  float hash21(vec2 p) { p = fract(p * vec2(127.34, 345.45)); p += dot(p, p + 25.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0, n = 0.0;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); n += a; p = p * 2.03 + vec2(5.2, 1.3); a *= 0.5; }
    return s / n;
  }
  void main() {
    vec2 p = vWorld.xz * 0.0165 + vec2(18.0, -7.0);
    float t = uTime * 0.010;
    vec2 q = vec2(fbm(p * 0.72 + vec2(t, 0.0)), fbm(p * 0.72 + vec2(5.2 - t, 1.3)));
    float f = fbm(p * 1.22 + 1.9 * q + vec2(t * 0.55, 0.0));
    float f2 = fbm(p * 2.75 - 1.2 * q + vec2(0.0, -t * 0.7));
    float f3 = fbm(p * 5.6 + q * 0.5 + vec2(t * 1.3, 0.0));
    float h = f * 0.68 + f2 * 0.24 + f3 * 0.08;
    vec2 sunShift = normalize(uSunDir.xz + 1e-5) * 0.24;
    float fs = fbm((p + sunShift) * 1.22 + 1.9 * q + vec2(t * 0.55, 0.0));
    float lit = clamp(0.35 + (h - fs) * 5.3 + f2 * 0.3 + f3 * 0.12, 0.0, 1.0);
    float mass = smoothstep(0.27, 0.78, h);
    vec3 col = mix(uShade, uLit, lit);
    col *= 0.6 + 0.54 * mass;
    col = mix(col, uShade * 0.82, smoothstep(0.04, 0.27, h) * 0.28);
    col += uSunColor * vec3(1.0, 0.92, 0.82) * 0.09 * smoothstep(0.78, 0.96, f2) * lit;
    col = mix(col, uHaze, smoothstep(0.5, 0.78, f) * 0.12);

    float dist = length(vWorld.xz - cameraPosition.xz);
    float fogF = smoothstep(42.0, 305.0, dist);
    float mistF = 1.0 - exp(-pow(dist * uFogDensity * 1.45, 2.0));
    col = mix(col, uHaze, clamp(fogF * 0.76 + mistF * 0.28, 0.0, 0.97));
    col = mix(col, uFog, smoothstep(225.0, 430.0, dist));
    gl_FragColor = vec4(col, 1.0);
  }
`

export function createSkyAndClouds({ T, scene, textures }) {
  const root = new T.Group()
  root.name = ''
  scene.add(root)

  // ------------------------------------------------------------- sky dome
  const skyUniforms = {
    uTime: { value: 0 }, uNight: { value: 0 }, uCloudAmount: { value: 0.65 }, uSunDisc: { value: 1.0 },
    uTop: { value: new T.Color('#2f76c8') }, uMid: { value: new T.Color('#78bce8') },
    uHorizon: { value: new T.Color('#e3eef2') }, uHaze: { value: new T.Color('#f0dfc5') },
    uBottom: { value: new T.Color('#9ebbd4') }, uSunDir: { value: new T.Vector3(-0.5, 0.6, -0.36) },
    uSunColor: { value: new T.Color('#fff2d0') },
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(450, 48, 32),
    new T.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: skyUniforms, side: T.BackSide, depthWrite: false, depthTest: false, fog: false })
  )
  sky.renderOrder = -1000
  sky.frustumCulled = false
  sky.userData.sky = true
  sky.name = 'sky_dome'
  root.add(sky)

  // ----------------------------------------------------------- cloud sea
  const seaUniforms = {
    uTime: { value: 0 }, uFogDensity: { value: 0.0026 },
    uLit: { value: new T.Color('#fff6e8') }, uShade: { value: new T.Color('#9fb9d0') },
    uHaze: { value: new T.Color('#d9e7ed') }, uFog: { value: new T.Color('#bcd6e7') },
    uSunColor: { value: new T.Color('#fff1d6') }, uSunDir: { value: new T.Vector3(-.5, .6, -.36) },
  }
  const sea = new T.Mesh(
    new T.PlaneGeometry(920, 920, 1, 1),
    new T.ShaderMaterial({ vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, uniforms: seaUniforms, side: T.DoubleSide })
  )
  sea.rotation.x = -PI / 2
  sea.position.y = -22.4
  sea.renderOrder = -5
  sea.frustumCulled = false
  sea.userData.cloudSea = true
  sea.name = ''
  root.add(sea)

  // -------------------------------------------------- fluffy cumulus clusters
  const cloudGroup = new T.Group()
  cloudGroup.name = ''
  root.add(cloudGroup)
  const puffGeo = makeCloudClusterGeometry(T, 5)
  const puffMat = new T.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new T.Vector3(-.5, .6, -.4) }, uLit: { value: new T.Color('#f7efdf') },
      uShade: { value: new T.Color('#6f93ba') }, uHaze: { value: new T.Color('#c5d9e5') },
      uNight: { value: 0 }, uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWN; varying vec3 vW; varying float vH;
      void main() {
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vec3 n = normalize(mat3(instanceMatrix) * normal);
        vWN = normalize(mat3(modelMatrix) * n);
        vH = position.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir; uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uHaze;
      uniform float uNight; uniform float uTime;
      varying vec3 vWN; varying vec3 vW; varying float vH;
      void main() {
        vec3 n = normalize(vWN);
        float ndl = dot(n, normalize(uSunDir));
        float top = clamp(vH * 0.36 + 0.48, 0.0, 1.0);
        float lit = smoothstep(-0.36, 0.7, ndl) * (0.72 + 0.34 * top);
        lit = clamp(lit, 0.0, 1.0);
        vec3 col = mix(uShade, uLit, lit);
        float rim = pow(1.0 - abs(n.y), 2.0) * smoothstep(-0.55, 0.65, ndl);
        col = mix(col, uLit * 1.04, rim * 0.16);
        col *= 0.9 + 0.13 * top;
        col += vec3(0.18, 0.28, 0.48) * uNight * 0.16 * top;
        float dist = length(vW - cameraPosition);
        vec3 horizon = uHaze;
        col = mix(col, horizon, smoothstep(72.0, 310.0, dist) * 0.68);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
  const clusterDefs = []
  const rand = mulberry32(8001)
  // Lower bank hugging the cloud sea around the islands.
  for (let c = 0; c < 28; c++) {
    const a = c / 28 * TAU + (rand() - .5) * .16
    const r = lerp(55, 104, Math.pow(rand(), .9))
    const s = lerp(2.2, 3.7, Math.pow(rand(), .8)) * (0.94 + (r / 104) * .14) * (r < 88 ? .86 : 1)
    const cy = lerp(-20.1, -16.5, rand())
    // keep clear pockets around the Beneath-the-Island and Waterfall cameras
    const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
    if (r < 88 && (angDist(a, .553) < .32 || angDist(a, .763) < .28)) continue
    clusterDefs.push({
      x: Math.cos(a) * r, y: cy, z: Math.sin(a) * r,
      sx: s * lerp(.95, 1.26, rand()), sy: s * lerp(.88, 1.12, rand()), sz: s * lerp(.86, 1.1, rand()),
      ry: a + PI * .5 + (rand() - .5) * .8, rz: (rand() - .5) * .07,
    })
  }
  // Tall cumulus ramparts at the horizon.
  for (let c = 0; c < 34; c++) {
    const a = c / 34 * TAU + (rand() - .5) * .14
    const r = lerp(108, 232, Math.pow(rand(), .82))
    const s = lerp(3.8, 6.8, Math.pow(rand(), .8)) * (0.92 + (r / 232) * .2)
    const cy = lerp(-18.4, -11.2, rand()) + (c % 5 === 0 ? 3.0 : 0) + (r > 155 ? lerp(0, 4.4, rand()) : 0)
    clusterDefs.push({
      x: Math.cos(a) * r, y: cy, z: Math.sin(a) * r,
      sx: s * lerp(.98, 1.32, rand()), sy: s * lerp(.92, 1.18, rand()), sz: s * lerp(.86, 1.08, rand()),
      ry: a + PI * .5 + (rand() - .5) * .8, rz: (rand() - .5) * .06,
    })
  }
  // A handful of high, sun-kissed outliers give the sky negative space some rhythm.
  ;[[2.45, 132, 12.5, 5.2], [3.25, 156, 15, 5.8], [4.2, 144, 10.4, 4.6], [5.15, 168, 16.5, 5.5], [.42, 150, 13.2, 5.0]].forEach(([a, r, cy, s]) => {
    clusterDefs.push({
      x: Math.cos(a) * r, y: cy, z: Math.sin(a) * r,
      sx: s * 1.2, sy: s * .82, sz: s, ry: a + PI * .5 + (rand() - .5) * .5, rz: 0,
    })
  })
  const puffs = new T.InstancedMesh(puffGeo, puffMat, clusterDefs.length)
  puffs.frustumCulled = false
  const dummy = new T.Object3D()
  const puffColor = new T.Color()
  clusterDefs.forEach((c, i) => {
    dummy.position.set(c.x, c.y, c.z); dummy.rotation.set(0, c.ry, c.rz)
    dummy.scale.set(c.sx, c.sy, c.sz); dummy.updateMatrix(); puffs.setMatrixAt(i, dummy.matrix)
    puffs.setColorAt(i, puffColor.setRGB(1, 1, 1).multiplyScalar(lerp(.9, 1.02, rand())))
  })
  puffs.instanceMatrix.needsUpdate = true
  puffs.instanceColor.needsUpdate = true
  cloudGroup.add(puffs)

  // Soft additive-free sprite layers push the horizon further back and soften silhouettes.
  const spriteMat = new T.SpriteMaterial({ map: textures.cloudPuff, color: '#fff4e0', transparent: true, opacity: 0.56, depthWrite: false, depthTest: true, fog: false })
  const sprites = []
  for (let i = 0; i < 22; i++) {
    const a = i / 22 * TAU + (rand() - .5) * .2
    const r = lerp(118, 258, rand())
    const s = new T.Sprite(spriteMat.clone())
    s.position.set(Math.cos(a) * r, lerp(-7.5, 5.5, rand()), Math.sin(a) * r)
    const w = lerp(48, 104, rand())
    s.scale.set(w, w * lerp(.32, .46, rand()), 1)
    s.material.opacity = lerp(.24, .48, rand())
    cloudGroup.add(s)
    sprites.push(s)
  }

  // -------------------------------------------------------- far peak silhouettes
  const farGroup = new T.Group()
  farGroup.name = ''
  root.add(farGroup)
  const farMat = new T.MeshLambertMaterial({ vertexColors: true, fog: true })
  const prand = mulberry32(5610)
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * TAU + (prand() - .5) * .28
    const r = lerp(165, 298, prand())
    let h = lerp(24, 54, Math.pow(prand(), 1.25))
    // Keep the sightline behind the temple from Sunset Panorama open to the sky.
    if (Math.abs(Math.atan2(Math.sin(a + 1.0), Math.cos(a + 1.0))) < .46) h *= .16
    const rad = lerp(16, 31, prand())
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r
    for (let k = 0; k < 3; k++) {
      const hh = k === 0 ? h : h * lerp(.48, .8, prand())
      const rr = rad * (k === 0 ? 1 : lerp(.6, .84, prand()))
      const g = makePeakGeometry(prand() * 100, rr, hh, 8, 5)
      const mesh = new T.Mesh(g, farMat)
      const ox = k === 0 ? 0 : (prand() - .5) * rad * 2.2
      const oz = k === 0 ? 0 : (prand() - .5) * rad * 2.2
      mesh.position.set(bx + ox, -24.5, bz + oz)
      mesh.rotation.y = prand() * TAU
      mesh.castShadow = false; mesh.receiveShadow = false
      farGroup.add(mesh)
    }
  }
  // distant floating fragments
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.9 + (prand() - .5) * .22
    const r = lerp(103, 158, prand())
    const g = new T.Group()
    g.position.set(Math.cos(a) * r, lerp(10, 22, prand()), Math.sin(a) * r)
    const rock = new T.Mesh(displacedRockGeometry(300 + i * 7, 1, [1, 1.25, .92], .44), new T.MeshLambertMaterial({ color: i % 2 ? '#7f8588' : '#918779', fog: true }))
    rock.scale.set(lerp(4.4, 6.1, prand()), lerp(3.9, 5.3, prand()), lerp(3.8, 5.2, prand()))
    rock.position.y = -2.6
    g.add(rock)
    const lawn = new T.Mesh(new T.CylinderGeometry(4.35, 4.85, .6, 18, 1, false), new T.MeshLambertMaterial({ color: '#537742', fog: true }))
    lawn.position.y = 1.82; lawn.scale.set(1, 1, .85); g.add(lawn)
    const rim = new T.Mesh(new T.TorusGeometry(4.36, .15, 5, 20), new T.MeshLambertMaterial({ color: '#b6a387', fog: true }))
    rim.rotation.x = PI / 2; rim.position.y = 1.82; rim.scale.y = .85; g.add(rim)
    const ruin = new T.Mesh(new T.BoxGeometry(.5, lerp(1.7, 2.8, prand()), .5), new T.MeshLambertMaterial({ color: '#c4b194', fog: true }))
    ruin.position.set(prand() * 1.4 - .7, 2.9, .3); ruin.rotation.z = (prand() - .5) * .18; g.add(ruin)
    const arch = new T.Mesh(new T.TorusGeometry(1.28, .19, 5, 12, Math.PI), new T.MeshLambertMaterial({ color: '#b6a489', fog: true }))
    arch.position.set(-.9, 3.25, -.2); arch.rotation.y = .8; g.add(arch)
    for (let k = 0; k < 2; k++) {
      const crown = new T.Mesh(new T.SphereGeometry(1, 6, 5), new T.MeshLambertMaterial({ color: k ? '#6e924c' : '#557b44', fog: true }))
      crown.position.set(1.25 + k * .72, 3.2 + k * .38, -.4 + k * .45); crown.scale.set(1.05, .8, 1.0); g.add(crown)
    }
    const stem = new T.Mesh(new T.CylinderGeometry(.16, .25, 1.5, 6), new T.MeshLambertMaterial({ color: '#6c5943', fog: true }))
    stem.position.set(1.65, 2.55, -.2); g.add(stem)
    g.scale.setScalar(lerp(.9, 1.2, prand()))
    farGroup.add(g)
  }

  // --------------------------------------------------------------- birds
  const birds = createBirds(T, root)

  // ------------------------------------------------------------- updates
  let currentTime = 0
  function setPalette(p) {
    skyUniforms.uTop.value.copy(p.skyTop)
    skyUniforms.uMid.value.copy(p.skyMid)
    skyUniforms.uHorizon.value.copy(p.skyHorizon)
    skyUniforms.uHaze.value.copy(p.skyHaze)
    skyUniforms.uBottom.value.copy(p.skyBottom)
    skyUniforms.uSunDir.value.copy(p.sunDir)
    skyUniforms.uSunColor.value.copy(p.sunColor)
    skyUniforms.uNight.value = p.night
    skyUniforms.uCloudAmount.value = p.cloudAmount
    skyUniforms.uSunDisc.value = p.sunDisc

    seaUniforms.uLit.value.copy(p.cloudLit)
    seaUniforms.uShade.value.copy(p.cloudShade)
    seaUniforms.uHaze.value.copy(p.skyHaze).lerp(p.cloudLit, 0.25)
    seaUniforms.uFog.value.copy(p.skyHorizon).lerp(p.fog, 0.4)
    seaUniforms.uFogDensity.value = p.fogDensity * 0.82
    seaUniforms.uSunColor.value.copy(p.sunColor)
    seaUniforms.uSunDir.value.copy(p.sunDir)

    puffMat.uniforms.uSunDir.value.copy(p.sunDir)
    puffMat.uniforms.uLit.value.copy(p.cloudLit)
    puffMat.uniforms.uShade.value.copy(p.cloudShade)
    puffMat.uniforms.uHaze.value.copy(p.skyHaze).lerp(p.cloudLit, 0.35)
    puffMat.uniforms.uNight.value = p.night
    for (const s of sprites) {
      s.material.color.copy(p.cloudLit).lerp(p.skyHaze, 0.2)
      s.material.opacity = lerp(.44, .25, p.night)
    }
    sea.material.uniforms.uTime.value = currentTime
  }

  function update(time, camera) {
    currentTime = time
    skyUniforms.uTime.value = time
    seaUniforms.uTime.value = time
    puffMat.uniforms.uTime.value = time
    sky.position.copy(camera.position)
    cloudGroup.rotation.y = time * 0.0017
    farGroup.rotation.y = time * 0.00045
    birds.update(time)
  }

  return { root, sky, sea, cloudGroup, farGroup, birds, setPalette, update, skyUniforms, seaUniforms }
}

function makePeakGeometry(seed, radius, height, radial = 8, levels = 5) {
  const rand = mulberry32(Math.floor(seed * 17) + 13)
  const pos = [], col = [], idx = []
  const lower = new T.Color('#637d9c'), mid = new T.Color('#8a9fb8'), top = new T.Color('#c5d4e0'), snow = new T.Color('#e4ebef')
  const c = new T.Color()
  for (let l = 0; l <= levels; l++) {
    const t = l / levels
    const rr = radius * Math.pow(1 - t, 0.8) * (0.86 + rand() * 0.28)
    const y = height * t + (rand() - .5) * height * .08
    for (let j = 0; j < radial; j++) {
      const a = j / radial * TAU + l * .17 + (rand() - .5) * .25
      pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr)
      c.copy(lower).lerp(mid, smoothstep(0.1, 0.55, t)).lerp(top, smoothstep(0.55, 0.86, t))
      if (t > 0.77 && hashPeak(seed, l, j) > .36) c.lerp(snow, .8)
      col.push(c.r, c.g, c.b)
    }
  }
  for (let l = 0; l < levels; l++) for (let j = 0; j < radial; j++) {
    const a = l * radial + j, b = l * radial + (j + 1) % radial, cc = (l + 1) * radial + (j + 1) % radial, d = (l + 1) * radial + j
    idx.push(a, b, cc, a, cc, d)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}
function hashPeak(seed, l, j) {
  const x = Math.sin(seed * 12.9898 + l * 78.233 + j * 37.719) * 43758.5453
  return x - Math.floor(x)
}

// A single cumulus cluster built from overlapping, softly displaced lobes.
// Instancing this multi-lobed mesh gives the far clouds readable fluffy silhouettes
// without thousands of separate draw calls.
function makeCloudClusterGeometry(T, seed = 5) {
  const rand = mulberry32(seed * 157 + 11)
  const parts = []
  const lobes = [
    { cx: .02, cy: .24, rx: 1.22, ry: 1.0, rz: 1.04 },
    { cx: -1.12, cy: -.05, rx: .96, ry: .72, rz: .9 },
    { cx: 1.18, cy: -.02, rx: 1.0, ry: .75, rz: .9 },
    { cx: -1.94, cy: -.3, rx: .72, ry: .47, rz: .68 },
    { cx: 2.0, cy: -.28, rx: .76, ry: .5, rz: .7 },
    { cx: -.45, cy: .62, rx: .66, ry: .58, rz: .66 },
    { cx: .68, cy: .55, rx: .76, ry: .62, rz: .7 },
    { cx: .05, cy: -.35, rx: 1.6, ry: .52, rz: .92 },
    { cx: -.1, cy: .08, rx: 1.05, ry: .82, rz: 1.1 },
  ]
  lobes.forEach((lobe, i) => {
    const g = new T.SphereGeometry(1, 16, 11)
    const p = g.attributes.position
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k)
      const n = 1 + .105 * (fbm2(x * 1.65 + i * 1.37 + seed, z * 1.55 + y * 1.08, seed + 13 + i, 3) - .5) * 2
      const yFlat = y < 0 ? y * .80 : y
      p.setXYZ(k, x * n, yFlat * n, z * n)
    }
    g.applyMatrix4(new T.Matrix4().compose(
      new T.Vector3(lobe.cx + (rand() - .5) * .18, lobe.cy + (rand() - .5) * .08, (rand() - .5) * .44),
      new T.Quaternion().setFromEuler(new T.Euler(0, (rand() - .5) * .35, 0)),
      new T.Vector3(lobe.rx * lerp(.93, 1.07, rand()), lobe.ry * lerp(.94, 1.06, rand()), lobe.rz * lerp(.93, 1.07, rand()))
    ))
    parts.push(g)
  })
  const merged = mergeGeometries(parts, false)
  merged.computeVertexNormals()
  return merged
}

function createBirds(T, parent) {
  const group = new T.Group()
  group.userData.role = 'decor'
  parent.add(group)
  const rand = mulberry32(1009)
  const mat = new T.MeshBasicMaterial({ color: '#304656', fog: true, side: T.DoubleSide })
  const bodyMat = new T.MeshBasicMaterial({ color: '#425c6d', fog: true })
  const wingGeo = new T.BufferGeometry()
  wingGeo.setAttribute('position', new T.Float32BufferAttribute([
    0, 0, 0, .92, .08, -.22, .55, .04, .28,
    0, 0, 0, .55, .04, .28, .14, 0, .16,
  ], 3))
  wingGeo.computeVertexNormals()
  const birds = []
  for (let i = 0; i < 9; i++) {
    const b = new T.Group()
    const body = new T.Mesh(new T.SphereGeometry(.16, 6, 4), bodyMat)
    body.scale.set(.7, .65, 2.0); b.add(body)
    const left = new T.Mesh(wingGeo, mat)
    const right = new T.Mesh(wingGeo, mat); right.scale.x = -1
    b.add(left, right)
    const tail = new T.Mesh(new T.ConeGeometry(.13, .5, 4), bodyMat); tail.rotation.x = PI / 2; tail.position.z = -.38; b.add(tail)
    group.add(b)
    birds.push({ group: b, left, right, radius: lerp(42, 61, rand()), height: lerp(21, 30, rand()), phase: i * .72 + rand() * .4, speed: lerp(.065, .115, rand()), bob: .5 + rand() * .8 })
  }
  function update(time) {
    for (const b of birds) {
      const a = time * b.speed + b.phase
      const x = Math.cos(a) * b.radius + 2, z = Math.sin(a) * b.radius - 3
      const y = b.height + Math.sin(time * .45 + b.phase * 2) * b.bob
      b.group.position.set(x, y, z)
      // tangent to orbit
      b.group.rotation.y = -a + PI * .5
      b.group.rotation.z = Math.sin(time * .6 + b.phase) * .12
      const flap = Math.sin(time * 5.2 + b.phase * 3.1) * .62
      b.left.rotation.z = flap
      b.right.rotation.z = -flap
    }
  }
  return { group, update, birds }
}
