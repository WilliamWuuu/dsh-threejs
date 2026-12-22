// World layout for The Forgotten Dungeon (metres; X east, Z south, Y up).
import { DEG } from './dungeon-core.js'

export const ROOM = [28, 12, 24]

export const ZONES = {
  camp: {
    id: 'camp', label: '冒险者营地', labelEn: 'Adventurer’s Camp', view: 'camp',
    x0: -12.7, x1: -5.3, z0: 3.4, z1: 10.6, y: 0.15, baseY: 0.0,
    center: [-9.0, 7.0], accent: '#ffad5c', icon: '◆',
  },
  armory: {
    id: 'armory', label: '武器库', labelEn: 'The Old Armory', view: 'armory',
    x0: -12.6, x1: -6.2, z0: -9.8, z1: -3.2, y: 0.28, baseY: 0.0,
    center: [-9.4, -6.5], accent: '#ffb454', icon: '⚔',
  },
  prison: {
    id: 'prison', label: '废弃监牢', labelEn: 'The Forgotten Cells', view: 'cells',
    x0: -3.5, x1: 3.15, z0: -10.2, z1: -4.25, y: 0.10, baseY: 0.0,
    center: [-0.18, -7.2], accent: '#7bb6e6', icon: '⛓',
  },
  library: {
    id: 'library', label: '魔法图书馆', labelEn: 'The Arcane Athenaeum', view: 'library',
    x0: -3.35, x1: 2.85, z0: 1.35, z1: 9.4, y: 0.36, baseY: 0.0,
    center: [-0.25, 5.4], accent: '#b185ff', icon: '✦',
  },
  river: {
    id: 'river', label: '地下水道', labelEn: 'The Whispering River', view: 'bridge',
    center: [4.5, 4.5], accent: '#5cdbd2', icon: '≈',
  },
  treasure: {
    id: 'treasure', label: '宝藏室', labelEn: 'The Vault of Echoes', view: 'treasure',
    center: [9.72, 4.0], accent: '#e8bd62', icon: '♛',
  },
}

export const CIRCULATION = {
  armoryCorridor: { x0: -5.45, x1: -4.15, z0: -9.25, z1: 0.72, y: 0.11 },
  armoryEntry: { x0: -6.25, x1: -5.45, z0: -7.0, z1: -5.2, y: 0.13 },
  central: { x0: -4.55, x1: 3.32, z0: -0.9, z1: 0.72, y: 0.10 },
  prisonEntry: { x0: -0.82, x1: 0.82, z0: -4.3, z1: -0.9, y: 0.11 },
  antechamber: { x0: 0.78, x1: 3.3, z0: -2.86, z1: -0.9, y: 0.10 },
  campLink: { x0: -5.32, x1: -3.35, z0: 5.72, z1: 7.38, y: 0.25 },
  librarySteps: { x0: -0.78, x1: 0.78, z0: 0.72, z1: 1.35, y: 0.24 },
  quayLanding: { x0: 2.85, x1: 3.5, z0: 4.72, z1: 7.9, y: 0.32 },
}

export const RIVER = {
  x0: 3.35, x1: 5.65, z0: -11.35, z1: 11.25,
  waterY: -0.29, bedY: -0.8, midX: 4.5,
}

export const TREASURE = {
  cx: 9.72, cz: 4.0, apothem: 3.62, radius: 3.62 / Math.cos(Math.PI / 8),
  outerRadius: 4.15, y: 0.62, ledgeY: 0.47,
  gate: { x: 7.16, z: 6.56, rotY: -45 * DEG },
  portal: { x: 9.86, z: 3.24, rotY: 30 * DEG },
  heroChest: { x: 9.56, z: 5.46, rotY: 12 * DEG },
  guardians: [
    { x: 8.02, z: 4.62, rotY: 28 * DEG, flip: 1 },
    { x: 11.92, z: 2.40, rotY: -6 * DEG, flip: -1 },
  ],
  columns: [
    { x: 6.60, z: 4.20, angle: 184 * DEG },
    { x: 12.50, z: 1.20, angle: 300 * DEG },
  ],
}

export const BRIDGE = {
  hingeX: 3.45, y: 0.455, z: 6.56, length: 3.68, width: 2.15,
  upAngle: 0.95, downAngle: 0.0,
  lever: { x: 3.02, y: 0.34, z: 5.16 },
  winch: { x: 3.0, y: 0.34, z: 4.72 },
  chainPosts: [{ x: 3.28, z: 5.34 }, { x: 3.28, z: 7.78 }],
}

export const SECRET = {
  facadeZ: -2.8, facadeX0: 0.8, facadeX1: 3.33, height: 2.3,
  openingX0: 1.78, openingX1: 3.08, openingTop: 2.04,
  slabCenterX: 2.43, slabZ: -2.66, slabW: 1.32, slabH: 2.04, slabD: 0.16, slideBy: 1.0,
  pedestal: [2.48, 0.10, -3.48], keyY: 1.0,
  bookPos: [-2.85, 1.565, 2.42],
}

export const CHEST_SPOTS = {
  camp: { x: -5.86, z: 5.32, y: 0.15, rotY: 14 * DEG, w: 0.82, h: 0.56, d: 0.58, label: '营地补给箱' },
  armory: { x: -11.35, z: -3.82, y: 0.28, rotY: 138 * DEG, w: 0.78, h: 0.54, d: 0.58, label: '军需箱' },
  library: { x: 2.03, z: 8.55, y: 0.36, rotY: -175 * DEG, w: 0.76, h: 0.52, d: 0.54, label: '藏书箱' },
}

export const TORCH_SPOTS = {
  camp: { x: -12.36, y: 1.85, z: 4.55, face: 1, zone: 'camp' },
  armoryA: { x: -12.35, y: 2.12, z: -6.4, face: 1, zone: 'armory' },
  library: { x: -1.28, y: 2.18, z: 1.62, face: 0, zone: 'library' },
  corridor: { x: -5.45, y: 1.94, z: 0.50, face: 1, zone: 'corridor' },
}

export const VIEW_HINTS = [
  { id: 'overview', label: '沙盘全景', en: 'Diorama', keys: '1' },
  { id: 'camp', label: '冒险者营地', en: 'Camp', keys: '2' },
  { id: 'armory', label: '武器库', en: 'Armory', keys: '3' },
  { id: 'library', label: '魔法图书馆', en: 'Library', keys: '4' },
  { id: 'bridge', label: '机关吊桥', en: 'River & Drawbridge', keys: '5' },
  { id: 'treasure', label: '宝藏室', en: 'Treasure Hall', keys: '6' },
  { id: 'corridor', label: '走廊人眼', en: 'Corridor Eye', keys: '7' },
]

export function zoneAt(x, z) {
  const inside = (r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1
  for (const id of ['camp', 'armory', 'prison', 'library']) if (inside(ZONES[id])) return id
  if (x >= RIVER.x0 && x <= RIVER.x1) return 'river'
  const dx = x - TREASURE.cx, dz = z - TREASURE.cz
  if (dx * dx + dz * dz <= TREASURE.outerRadius * TREASURE.outerRadius) return 'treasure'
  return null
}
