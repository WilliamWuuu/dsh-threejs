import * as T from 'three'
import { RoundedBoxGeometry } from 'three/rounded'

export function createKit(cup) {
  function panel(w, h, d, material, radius = 0.025) {
    return new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material)
  }
  function wood(color) {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 128
    const g = c.getContext('2d')
    g.fillStyle = color
    g.fillRect(0, 0, c.width, c.height)
    for (let i = 0; i < 150; i++) {
      const y = (i * 73.7) % 128
      g.strokeStyle = i % 4 ? 'rgba(48,24,13,.10)' : 'rgba(255,228,190,.24)'
      g.beginPath()
      g.moveTo(0, y)
      g.bezierCurveTo(86, y + 9 * Math.sin(i), 140, y - 4, 256, y)
      g.stroke()
    }
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    return new T.MeshStandardMaterial({ map, roughness: 0.64 })
  }
  function asset(id) {
    if (id !== 'cup' || !cup) throw new Error('Asset unavailable in this mode: ' + id)
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(cup.position, 3))
    geometry.setAttribute('normal', new T.Float32BufferAttribute(cup.normal, 3))
    geometry.setIndex(cup.index)
    return new T.Mesh(geometry, new T.MeshStandardMaterial({ color: '#6caaa4', roughness: 0.24 }))
  }
  return { panel, wood, asset }
}
