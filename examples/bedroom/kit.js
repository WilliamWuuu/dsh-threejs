import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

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
      part(body,new T.Mesh(new T.CylinderGeometry(.026,.033,.18,32),walnut),x,.09,z)
    for(const x of [-.285,.285]) board(body,x,.36,0,.05,.45,.50,oak)
    board(body,0,.16,0,.56,.06,.50,oak)
    board(body,0,.36,-.225,.55,.40,.045,oak)
    const top = part(body,panel(.65,.065,.56,wood('#bb966e'),.024),0,.61,0)
    const drawer = board(body,0,.41,0,.53,.18,.44,walnut)
    const front = part(drawer,panel(.55,.229,.032,oak,.012),0,0,.244)
    const pull = board(drawer,0,0,.276,.15,.022,.036,brass)
    return {body,top,drawer,front,pull}
  }
  return { panel, wood, asset, nightstand }
}
