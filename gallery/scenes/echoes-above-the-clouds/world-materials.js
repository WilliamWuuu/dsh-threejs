export function createMaterials(T, tex) {
  const std = (opts) => new T.MeshStandardMaterial(opts)
  const stoneShared = {
    map: tex.stone, bumpMap: tex.stoneBump, bumpScale: 0.065, metalness: 0, roughness: 0.9,
    envMapIntensity: 0.42,
  }
  const stone = std({ ...stoneShared, color: '#fbf4e8' })
  const stoneLight = std({ ...stoneShared, color: '#fffaf0', roughness: 0.84 })
  const stoneDark = std({ ...stoneShared, color: '#b9ad9e', roughness: 0.95 })
  const stoneMoss = std({ ...stoneShared, color: '#c3cda9', roughness: 0.98 })
  const stoneWarm = std({ ...stoneShared, color: '#ead5b7', roughness: 0.9 })
  const stoneWet = std({ ...stoneShared, color: '#817b70', roughness: 0.45, envMapIntensity: 0.8 })

  const cliffSide = std({
    map: tex.cliff, bumpMap: tex.cliffBump, bumpScale: 0.2, vertexColors: true,
    roughness: 0.95, metalness: 0, flatShading: true, envMapIntensity: 0.32,
  })
  const cliffRock = std({
    map: tex.cliff, bumpMap: tex.cliffBump, bumpScale: 0.14, vertexColors: true,
    roughness: 0.94, metalness: 0, flatShading: true, envMapIntensity: 0.32,
  })
  const rockPlain = std({
    map: tex.cliff, bumpMap: tex.cliffBump, bumpScale: 0.12, color: '#b3a794',
    roughness: 0.93, flatShading: true, envMapIntensity: 0.34,
  })
  const rockDark = std({
    map: tex.cliff, bumpMap: tex.cliffBump, bumpScale: 0.12, color: '#817a73',
    roughness: 0.95, flatShading: true, envMapIntensity: 0.25,
  })
  const islandTop = std({
    map: tex.grass, bumpMap: tex.stoneBump, bumpScale: 0.04, vertexColors: true,
    roughness: 0.93, metalness: 0, envMapIntensity: 0.3,
  })

  const bark = std({
    map: tex.bark, bumpMap: tex.barkBump, bumpScale: 0.14, color: '#dbc5a9',
    roughness: 0.96, metalness: 0, envMapIntensity: 0.24,
  })
  const barkDark = std({
    map: tex.bark, bumpMap: tex.barkBump, bumpScale: 0.16, color: '#9f8d79',
    roughness: 0.98, metalness: 0, envMapIntensity: 0.2,
  })
  const wood = std({
    map: tex.wood, bumpMap: tex.stoneBump, bumpScale: 0.035, color: '#dfc6a2',
    roughness: 0.88, metalness: 0, envMapIntensity: 0.28,
  })
  const woodDark = std({
    map: tex.wood, bumpMap: tex.stoneBump, bumpScale: 0.04, color: '#8a6c4e',
    roughness: 0.92, metalness: 0, envMapIntensity: 0.22,
  })
  const rope = std({ color: '#a88b63', roughness: 0.96, metalness: 0 })

  const moss = std({ map: tex.grass, color: '#87a45f', roughness: 1, metalness: 0 })
  const mossDeep = std({ map: tex.grass, color: '#587642', roughness: 1, metalness: 0 })

  const bronze = std({ color: '#b78a50', metalness: 0.82, roughness: 0.36, envMapIntensity: 1.55 })
  const bronzeDark = std({ color: '#725b3c', metalness: 0.8, roughness: 0.48, envMapIntensity: 1.25 })
  const gold = std({ color: '#e2b65c', metalness: 0.86, roughness: 0.28, envMapIntensity: 1.65 })
  const darkMetal = std({ color: '#414c55', metalness: 0.82, roughness: 0.34, envMapIntensity: 1.3 })
  const iron = std({ color: '#252d35', metalness: 0.78, roughness: 0.45, envMapIntensity: 1.0 })

  const crystal = new T.MeshPhysicalMaterial({
    color: '#0b7cc6', emissive: '#053d87', emissiveIntensity: 0.46,
    roughness: 0.16, metalness: 0, transmission: 0.0, thickness: 1.0, ior: 1.46,
    transparent: true, opacity: 0.88, clearcoat: 1, clearcoatRoughness: 0.08,
    envMapIntensity: 1.05, flatShading: true, side: T.FrontSide, depthWrite: false,
  })
  const crystalInner = new T.MeshBasicMaterial({
    color: new T.Color('#8feeff').multiplyScalar(1.0), transparent: true, opacity: 0.42,
    blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, side: T.DoubleSide,
  })
  const crystalRim = new T.ShaderMaterial({
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.FrontSide,
    uniforms: {
      uColor: { value: new T.Color('#56d9ff') },
      uIntensity: { value: 0.8 },
      uTime: { value: 0 },
      uPower: { value: 2.4 },
    },
    vertexShader: `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vP = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor; uniform float uIntensity; uniform float uTime; uniform float uPower;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float f = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), uPower);
        float vein = 0.55 + 0.45 * sin(vP.y * 4.8 + vP.x * 3.0 + uTime * 1.4);
        float a = (f * 0.82 + 0.05 + vein * 0.05) * uIntensity;
        gl_FragColor = vec4(uColor * (1.1 + f * 1.4), a);
      }
    `,
  })
  const cyanLamp = std({
    color: '#b8f6ff', emissive: '#24cfff', emissiveIntensity: 3.4, roughness: 0.22,
    metalness: 0.1, toneMapped: true,
  })
  const amberLamp = std({
    color: '#ffe9b0', emissive: '#ffad45', emissiveIntensity: 3.0, roughness: 0.22,
    metalness: 0.1, toneMapped: true,
  })
  const pinkLamp = std({
    color: '#ffd9ec', emissive: '#ff6fb1', emissiveIntensity: 2.4, roughness: 0.3,
    metalness: 0.0, toneMapped: true,
  })
  const oreCyan = std({
    color: '#60e6ff', emissive: '#0ba9ff', emissiveIntensity: 2.1, roughness: 0.28,
    metalness: 0.05, flatShading: true, toneMapped: true,
  })
  const oreGold = std({
    color: '#ffd38c', emissive: '#ff8c2c', emissiveIntensity: 1.9, roughness: 0.3,
    metalness: 0.05, flatShading: true, toneMapped: true,
  })

  const leaf = std({
    color: '#ffffff', vertexColors: true, roughness: 0.82, metalness: 0,
    side: T.DoubleSide, envMapIntensity: 0.36,
  })
  const leafTranslucent = std({
    color: '#ffffff', vertexColors: true, roughness: 0.78, metalness: 0,
    side: T.DoubleSide, envMapIntensity: 0.4,
  })
  const grassBlade = std({
    color: '#ffffff', vertexColors: true, roughness: 0.9, metalness: 0,
    side: T.DoubleSide, envMapIntensity: 0.25,
  })
  const petal = std({
    color: '#ffffff', roughness: 0.78, metalness: 0, side: T.DoubleSide,
  })
  const stem = std({ color: '#4f7734', roughness: 0.9, metalness: 0 })
  const vine = std({ color: '#3e673c', roughness: 0.9, metalness: 0 })

  return {
    stone, stoneLight, stoneDark, stoneMoss, stoneWarm, stoneWet,
    cliffSide, cliffRock, rockPlain, rockDark, islandTop,
    bark, barkDark, wood, woodDark, rope, moss, mossDeep,
    bronze, bronzeDark, gold, darkMetal, iron,
    crystal, crystalInner, crystalRim, cyanLamp, amberLamp, pinkLamp, oreCyan, oreGold,
    leaf, leafTranslucent, grassBlade, petal, stem, vine,
  }
}
