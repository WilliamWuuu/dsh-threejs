// Helpers for placing wall-mounted props in each wall root's local coordinates.
export function wallAnchor(scene, wallName, worldX, worldY, worldZ, offset = 0.045) {
  const w = scene.getObjectByName(wallName)
  if (!w) throw new Error('No wall named ' + wallName)
  const baseY = w.userData.wallBaseY || 0
  const rot = w.rotation.y
  const dx = worldX - w.position.x, dz = worldZ - w.position.z
  const u = dx * Math.cos(rot) - dz * Math.sin(rot)
  const local = [u, worldY - baseY, (w.userData.thickness || 0.4) / 2 + offset]
  return { parent: w, local, wall: w, baseY }
}
export function wallAttach(scene, wallName, worldX, worldY, worldZ, obj, offset = 0.045) {
  const a = wallAnchor(scene, wallName, worldX, worldY, worldZ, offset)
  obj.position.set(a.local[0], a.local[1], a.local[2])
  a.parent.add(obj)
  return obj
}
