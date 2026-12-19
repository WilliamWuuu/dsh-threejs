import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {
  createTerrain,
  scatterRocks,
  createWater,
  scatterFoliage,
  createPath,
  createAtmosphericSky
} from '../templates/shared/landscape.js'
import { starterFiles, projectSnapshot } from '../src/project.js'
import { inspect } from '../src/browser.js'

test('createTerrain and scatterRocks preserve existing signatures and behavior', () => {
  const terrain = createTerrain({
    width: 30,
    depth: 30,
    segments: 24,
    seed: 5,
    elevation: (x, z) => 0.4 * Math.sin(x * 0.2) + 0.3 * Math.cos(z * 0.2)
  })
  assert.equal(terrain.mesh.name, 'terrain')
  assert.equal(terrain.mesh.userData.ground, true)
  assert.ok(Number.isFinite(terrain.heightAt(0, 0)))
  assert.equal(terrain.heightAt(20, 0), undefined)

  const rocks = scatterRocks({ terrain, count: 24, seed: 3 })
  assert.ok(rocks.isGroup)
  assert.ok(rocks.children.length > 0)
  assert.ok(rocks.children.every(c => c.isInstancedMesh))
})

test('createWater builds wave-displaced transmissive surface with valid level and ripples', () => {
  const water = createWater({
    width: 28,
    depth: 22,
    y: -0.4,
    waveScale: 0.05,
    segments: 32,
    name: 'pond_water'
  })
  assert.equal(water.level, -0.4)
  assert.equal(water.mesh.name, 'pond_water')
  assert.equal(water.mesh.position.y, -0.4)
  assert.equal(water.mesh.castShadow, false)
  assert.equal(water.mesh.receiveShadow, true)
  assert.ok(water.mesh.material.isMeshPhysicalMaterial)
  assert.ok(water.mesh.material.transmission > 0)
  assert.equal(water.mesh.material.bumpMap.colorSpace, T.NoColorSpace)
  for (const attr of Object.values(water.mesh.geometry.attributes)) {
    assert.ok(attr.array.every(Number.isFinite))
  }
  assert.throws(() => createWater({ width: 0 }), /Invalid water/)
})

test('createPath conforms to terrain and computes accurate distanceAt(x, z)', () => {
  const terrain = createTerrain({
    width: 40,
    depth: 40,
    segments: 32,
    elevation: (x, z) => 0.1 * x + 0.2 * Math.sin(z * 0.2)
  })
  const path = createPath({
    terrain,
    points: [[0, -14], [0, 0], [0, 14]],
    width: 2.0,
    segments: 40,
    yOffset: 0.03
  })
  assert.equal(path.mesh.name, 'trail_path')
  assert.equal(path.mesh.receiveShadow, true)
  assert.equal(path.mesh.castShadow, false)
  assert.ok(path.distanceAt(0, 0) < 0.05)
  assert.ok(Math.abs(path.distanceAt(5, 0) - 5) < 0.1)
  assert.ok(Math.abs(path.distanceAt(-3.5, 4) - 3.5) < 0.1)
  for (const attr of Object.values(path.mesh.geometry.attributes)) {
    assert.ok(attr.array.every(Number.isFinite))
  }
  assert.throws(() => createPath({ points: [[0, 0]] }), /at least 2/)
})

test('scatterFoliage creates InstancedMesh trunks and canopies and honors pathClearance', () => {
  const terrain = createTerrain({ width: 40, depth: 40, segments: 24, elevation: () => 0 })
  const path = createPath({ terrain, points: [[0, -18], [0, 18]], width: 2.0 })

  for (const style of ['pine', 'broadleaf', 'shrub']) {
    const foliage = scatterFoliage({
      terrain,
      count: 60,
      seed: 11,
      style,
      minHeight: 1.2,
      maxHeight: 4.5,
      pathClearance: { path, minDistance: 3.0 }
    })
    assert.ok(foliage.isGroup, style)
    assert.equal(foliage.children.length, 2, style)
    assert.ok(foliage.children.every(c => c.isInstancedMesh), style)
    const mat = new T.Matrix4()
    const pos = new T.Vector3()
    const canopies = foliage.children[1]
    assert.ok(canopies.count > 0, style)
    for (let i = 0; i < canopies.count; i++) {
      canopies.getMatrixAt(i, mat)
      pos.setFromMatrixPosition(mat)
      assert.ok(path.distanceAt(pos.x, pos.z) >= 2.99, `Foliage ${style} too close to path`)
    }
  }
  assert.throws(() => scatterFoliage({ terrain, style: 'palm' }), /style/)
})

test('createAtmosphericSky builds seamless equirectangular texture and tagged sky dome', () => {
  const sky = createAtmosphericSky({
    sunDirection: [-0.4, 0.35, -0.8],
    radius: 110
  })
  assert.ok(sky.texture.isTexture)
  assert.equal(sky.texture.colorSpace, T.SRGBColorSpace)
  assert.equal(sky.texture.mapping, T.EquirectangularReflectionMapping)
  assert.ok(sky.dome.isMesh)
  assert.equal(sky.dome.userData.sky, true)
  assert.equal(sky.dome.castShadow, false)
  assert.equal(sky.dome.material.side, T.BackSide)
  assert.throws(() => createAtmosphericSky({ radius: -5 }), /positive/)
})

test('Playwright inspect passes physicalStatus and sky checks on full landscape scene', async () => {
  const files = await starterFiles('procedural', 'landscape')
  const plan = JSON.parse(files.get('scene-plan.json'))
  plan.room = [60, 24, 60]
  plan.views = [
    { id: 'vista', eye: [-6, 4.5, 18], target: [2, 2.2, -16] },
    { id: 'trail', eye: [1.5, 2.0, 8], target: [-2, 1.5, -10] }
  ]
  plan.objects = [
    { id: 'terrain', placementRole: 'foundation' },
    { id: 'water', role: 'decor' },
    { id: 'trail_path', role: 'decor' },
    { id: 'foliage_scatter', role: 'decor' },
    { id: 'rock_scatter', role: 'decor' }
  ]
  plan.ground = { surfaces: ['terrain'], maxSlopeDegrees: 35, coverage: [-24, -24, 24, 24] }
  plan.route = [[0, 12], [0.5, 4], [-0.5, -6], [0, -14]]
  files.set('scene-plan.json', JSON.stringify(plan, null, 2))
  files.set('scene.js', `
    import {
      createTerrain,
      scatterRocks,
      createWater,
      scatterFoliage,
      createPath,
      createAtmosphericSky
    } from './landscape.js'

    export function buildScene({ THREE: T, scene }) {
      const terrain = createTerrain({
        width: 60,
        depth: 60,
        segments: 64,
        seed: 9,
        elevation(x, z) {
          const ridge = Math.max(0, Math.abs(x) - 6) * 0.28
          const basin = -1.6 * Math.exp(-((x - 10) ** 2 + (z + 6) ** 2) / 36)
          return ridge + basin + 0.18 * Math.sin(x * 0.18 + z * 0.15)
        }
      })
      scene.add(terrain.mesh)

      const water = createWater({ width: 16, depth: 16, y: -0.45, name: 'water' })
      water.mesh.position.set(10, water.level, -6)
      scene.add(water.mesh)

      const trail = createPath({
        terrain,
        points: [[0, 16], [0.8, 4], [-0.8, -6], [0, -18]],
        width: 1.8,
        name: 'trail_path'
      })
      scene.add(trail.mesh)

      const foliage = scatterFoliage({
        terrain,
        count: 60,
        seed: 14,
        style: 'pine',
        minHeight: 1.6,
        maxHeight: 4.2,
        pathClearance: { path: trail, minDistance: 2.8 },
        density: (x, z) => terrain.heightAt(x, z) > -0.2 ? 0.9 : 0,
        name: 'foliage_scatter'
      })
      scene.add(foliage)

      const rocks = scatterRocks({
        terrain,
        count: 60,
        seed: 5,
        density: (x, z) => trail.distanceAt(x, z) > 2.2 ? 0.6 : 0
      })
      rocks.name = 'rock_scatter'
      scene.add(rocks)

      const sunDir = new T.Vector3(-0.45, 0.38, -0.8).normalize()
      const sky = createAtmosphericSky({ sunDirection: sunDir, radius: 120 })
      scene.background = sky.texture
      scene.environment = sky.texture
      scene.environmentIntensity = 0.4
      scene.add(sky.dome)

      scene.add(new T.HemisphereLight('#dfeeff', '#7d705c', 0.9))
      const sun = new T.DirectionalLight('#ffe4ba', 2.2)
      sun.position.copy(sunDir).multiplyScalar(40)
      sun.castShadow = true
      sun.shadow.mapSize.set(1024, 1024)
      Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 100 })
      sun.shadow.camera.updateProjectionMatrix()
      scene.add(sun)

      return { groundHeight: terrain.heightAt }
    }
  `)

  const project = projectSnapshot(new Map([...files].map(([name, val]) => [name, Buffer.from(val)])))
  const result = await inspect({ ...project, preview: false, config: { executablePath: process.env.CHROME_PATH } })
  assert.deepEqual(result.errors, [])
  assert.equal(result.physicalStatus, 'passed', JSON.stringify(result.summary))
  assert.equal(result.status, 'passed', JSON.stringify(result.summary))
  assert.equal(result.checked.placements.anonymous, 0)
  assert.deepEqual(result.checked.placements.unverified, [])
})
