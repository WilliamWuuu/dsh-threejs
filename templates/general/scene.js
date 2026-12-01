// Replace the ground, lights and viewpoints to suit the subject.
export function buildScene({ THREE: T, scene, plan }) {
  const [width, , depth] = plan.room
  scene.background = new T.Color('#d5dce0')
  const surface = new T.MeshStandardMaterial({color:'#999995', roughness:0.9})
  const floor = new T.Mesh(new T.PlaneGeometry(width, depth), surface)
  floor.geometry.rotateX(-Math.PI / 2)
  floor.receiveShadow = true
  floor.name = 'ground'
  floor.userData.ground = true
  scene.add(floor, new T.HemisphereLight('#fffaf1', '#70818c', 1.7))
  const key = new T.DirectionalLight('#fff2de', 2)
  key.position.set(3, 6, 2)
  key.castShadow = true
  scene.add(key)
}
