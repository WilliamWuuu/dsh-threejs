import test from 'node:test'
import assert from 'node:assert/strict'
import { inspect } from '../src/browser.js'
import { starterFiles, projectSnapshot } from '../src/project.js'

async function inspectCustom({plan, source, brief, artDirection, preview = false, previewPass = 'review'}) {
  const files = await starterFiles('procedural', plan.sceneType ?? 'interior')
  files.set('scene-plan.json', JSON.stringify(plan))
  files.set('scene.js', source)
  if (brief) files.set('scene-brief.json', JSON.stringify(brief))
  else files.delete('scene-brief.json')
  if (artDirection) files.set('art-direction.json', JSON.stringify(artDirection))
  else files.delete('art-direction.json')
  const project = projectSnapshot(new Map([...files].map(([k, v]) => [k, Buffer.from(v)])))
  const result = await inspect({...project, preview, previewPass, config: {executablePath: process.env.CHROME_PATH}})
  assert.deepEqual(result.errors, [])
  const {shots, ...report} = result
  assert.deepEqual(report, JSON.parse(JSON.stringify(report)), 'Lossless JSON round-trip failed')
  return result
}

test('144x96 visual diagnostics measure framing, clipping, balance and local luminance separation without failing status', async () => {
  const source = `
    export function buildScene({THREE:T, scene}) {
      const floor = new T.Mesh(new T.BoxGeometry(40, 0.2, 10), new T.MeshStandardMaterial({color:'#8a8a8a', roughness:0.9}))
      floor.name = 'floor'; floor.position.y = -0.1
      const wall = new T.Mesh(new T.BoxGeometry(6, 4, 0.2), new T.MeshStandardMaterial({color:'#777777', roughness:0.9}))
      wall.name = 'back_wall'; wall.position.set(12, 2, -2)
      const tiny = new T.Mesh(new T.BoxGeometry(0.18, 0.18, 0.18), new T.MeshStandardMaterial({color:'#2266aa'}))
      tiny.name = 'tiny_box'; tiny.position.set(-12, 0.09, 0)
      const big = new T.Mesh(new T.BoxGeometry(2.6, 2.2, 1.2), new T.MeshStandardMaterial({color:'#c85a32', roughness:0.6}))
      big.name = 'huge_box'; big.position.set(0, 1.1, 0)
      const corner = new T.Mesh(new T.BoxGeometry(0.7, 0.7, 0.7), new T.MeshStandardMaterial({color:'#228844'}))
      corner.name = 'corner_box'; corner.position.set(-6 + 1.35, 0.35, 0)
      const flatMatch = new T.Mesh(new T.BoxGeometry(0.9, 0.9, 0.5), new T.MeshStandardMaterial({color:'#787878', roughness:0.9}))
      flatMatch.name = 'camo_box'; flatMatch.position.set(12, 0.45, -1.5)
      const amb = new T.AmbientLight('#ffffff', 2.2)
      const dir = new T.DirectionalLight('#ffffff', 0.4)
      dir.position.set(0, 4, 4)
      scene.add(floor, wall, tiny, big, corner, flatMatch, amb, dir)
    }
  `
  const plan = {
    mode: 'procedural', sceneType: 'general', room: [40, 4, 10], ground: {surfaces: ['floor']}, route: [],
    objects: [
      {id: 'floor', placementRole: 'foundation'},
      {id: 'back_wall', placementRole: 'foundation'},
      {id: 'tiny_box', mount: {on: 'floor', at: [-12, 0]}},
      {id: 'huge_box', mount: {on: 'floor', at: [0, 0]}},
      {id: 'corner_box', mount: {on: 'floor', at: [-4.65, 0]}},
      {id: 'camo_box', mount: {on: 'floor', at: [12, -1.5]}}
    ],
    views: [
      {id: 'small_view', eye: [-12, 1.5, 5], target: [-12, 0.2, 0], fov: 45},
      {id: 'over_view', eye: [0, 1.1, 1.4], target: [0, 1.1, 0], fov: 45},
      {id: 'imbalance_view', eye: [-6, 0.7, 2.2], target: [-6, 0.4, 0], fov: 45},
      {id: 'camo_view', eye: [12, 0.6, 1.2], target: [12, 0.45, -1.5], fov: 45}
    ]
  }
  const brief = {
    intent: 'visual framing diagnostics',
    objects: [{id: 'tiny_box'}, {id: 'camo_box'}, {id: 'huge_box'}, {id: 'corner_box'}],
    views: [
      {id: 'small_view', subjects: ['tiny_box']},
      {id: 'over_view', subjects: ['huge_box']},
      {id: 'imbalance_view', subjects: ['corner_box']},
      {id: 'camo_view', subjects: ['camo_box']}
    ]
  }
  const artDirection = {
    style: 'custom', source: 'request', concept: 'contrast test', focalPoint: 'camo_box',
    composition: 'centered', lighting: 'even',
    palette: {dominant: 'mid gray', secondary: 'slate', accent: 'terracotta', luminanceContrast: 'high'}
  }
  const res = await inspectCustom({plan, source, brief, artDirection})
  assert.equal(res.physicalStatus, 'passed', JSON.stringify(res.summary))
  assert.equal(res.status, 'passed')
  assert.equal(res.ok, true)

  const vSmall = res.checked.quality.views.find(v => v.view === 'small_view')
  const vOver = res.checked.quality.views.find(v => v.view === 'over_view')
  const vImbal = res.checked.quality.views.find(v => v.view === 'imbalance_view')
  const vCamo = res.checked.quality.views.find(v => v.view === 'camo_view')

  assert.ok(vSmall.subjectCoverage > 0 && vSmall.subjectCoverage < 0.04, JSON.stringify(vSmall))
  assert.ok(vOver.subjectCoverage > 0.78, JSON.stringify(vOver))
  assert.ok(vOver.subjects[0].clippedEdges.length >= 2, JSON.stringify(vOver.subjects[0]))
  assert.ok(Array.isArray(vOver.subjects[0].bbox) && vOver.subjects[0].bbox.length === 4)
  assert.ok(vImbal.whitespaceBalance < 0.45, JSON.stringify(vImbal))
  assert.ok(vCamo.subjects[0].luminanceSeparation < 0.12, JSON.stringify(vCamo.subjects[0]))

  const kinds = new Set(res.stagingReview.map(r => r.kind))
  for (const expected of ['framing_too_small', 'framing_overfilled', 'subject_edge_clipped', 'composition_imbalance', 'low_luminance_separation']) {
    assert.ok(kinds.has(expected), `missing ${expected} in ${JSON.stringify([...kinds])}`)
  }
  assert.ok(res.aestheticScore < 100 && res.aestheticScore >= 0)
})

test('collision-aware camera trial framing ignores glass and pulls back inside opaque blockers', async () => {
  const source = `
    export function buildScene({THREE:T, scene}) {
      const floor = new T.Mesh(new T.BoxGeometry(8, 0.2, 8), new T.MeshStandardMaterial({color:'#8b7b6b'}))
      floor.name = 'floor'; floor.position.y = -0.1
      const hero = new T.Mesh(new T.BoxGeometry(0.6, 0.6, 0.6), new T.MeshStandardMaterial({color:'#cc6633'}))
      hero.name = 'hero'; hero.position.set(0, 0.3, 0)
      const screen = new T.Mesh(new T.BoxGeometry(0.9, 1.4, 0.08), new T.MeshStandardMaterial({color:'#334455'}))
      screen.name = 'occluder_screen'; screen.position.set(0, 0.7, 1.2)
      const rightWall = new T.Mesh(new T.BoxGeometry(0.12, 3, 6), new T.MeshStandardMaterial({color:'#dddddd'}))
      rightWall.name = 'right_wall'; rightWall.position.set(0.9, 1.5, 0)
      const glass = new T.Mesh(new T.BoxGeometry(4, 2, 0.02), new T.MeshPhysicalMaterial({color:'#ffffff', transparent:true, opacity:0.25, transmission:0.8}))
      glass.name = 'glass_pane'; glass.position.set(0, 1.0, 0.6)
      const light = new T.DirectionalLight('#ffffff', 2)
      light.position.set(2, 4, 3)
      scene.add(floor, hero, screen, rightWall, glass, light, new T.AmbientLight('#ffffff', 0.8))
    }
  `
  const plan = {
    mode: 'procedural', sceneType: 'general', room: [8, 3, 8], ground: {surfaces: ['floor']}, route: [],
    objects: [
      {id: 'floor', placementRole: 'foundation'},
      {id: 'right_wall', placementRole: 'foundation'},
      {id: 'hero', mount: {on: 'floor', at: [0, 0]}},
      {id: 'occluder_screen', mount: {on: 'floor', at: [0, 1.2]}},
      {id: 'glass_pane', role: 'decor'}
    ],
    views: [{id: 'main', eye: [0, 0.6, 2.8], target: [0, 0.3, 0], fov: 45}]
  }
  const brief = {
    intent: 'occluded hero behind screen',
    objects: [{id: 'hero'}],
    views: [{id: 'main', subjects: ['hero']}]
  }
  const res = await inspectCustom({plan, source, brief})
  const view = res.checked.quality.views[0]
  assert.ok(view.suggestedView, JSON.stringify(view))
  // Must not place suggestedView.eye on or beyond right_wall (inner face at x = 0.84 -> pullback <= 0.62)
  assert.ok(view.suggestedView.eye[0] < 0.84, JSON.stringify(view.suggestedView))
  assert.ok(view.suggestedView.subjects[0].pixels >= 4)
})

test('preview captureViews forwards artDirection and collects brief-less views into checked.views without creating checked.quality', async () => {
  const files = await starterFiles('procedural', 'interior')
  const plan = JSON.parse(files.get('scene-plan.json'))
  const artDirection = {
    style: 'minimalist',
    rendering: 'realistic',
    source: 'assumption',
    concept: 'Calm morning study desk',
    focalPoint: 'table',
    composition: 'Asymmetric wide shot',
    lighting: 'Cool daylight through window',
    zones: [{id: 'study', purpose: 'Reading and writing', focal: 'table', objects: ['table', 'lamp', 'journal']}],
    hierarchy: {tier1: ['shell'], tier2: ['table'], tier3: ['lamp'], tier4: ['journal']},
    palette: {dominant: 'warm plaster', secondary: 'oak wood', accent: 'forest green', luminanceContrast: 'medium', temperature: 'neutral'}
  }
  const res = await inspectCustom({plan, source: files.get('scene.js'), artDirection, preview: true, previewPass: 'review'})
  assert.equal(res.physicalStatus, 'passed', JSON.stringify(res.summary))
  assert.equal(res.status, 'passed')
  assert.equal(res.checked.quality, undefined)
  assert.equal(res.checked.views.length, plan.views.length)
  for (const v of res.checked.views) {
    assert.equal(v.subjectCoverage, 0)
    assert.ok(typeof v.meanLuma === 'number')
    assert.ok(Array.isArray(v.stagingReview))
  }
  assert.ok(res.shots.length === plan.views.length * 3)
  assert.ok(typeof res.aestheticScore === 'number')
})
