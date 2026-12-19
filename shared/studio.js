export const studioPath = '/threejs-studio'
export const channel = 'dsh-threejs:studio'
export const versionLimit = 24
export const defaultFov = 45

export function validCamera(value) {
  const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
  return vector(value?.eye) && vector(value.target) && value.fov > 0 && value.fov < 180 && Number.isFinite(value.fov)
}
