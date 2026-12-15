import type { Board, Player, Point, Soldier, Circle, Pickup, PickupType } from './types'

export function rng(seed: string) {
  let n = 2166136261
  for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
  return () => {
    let t = (n = (n + 0x6d2b79f5) | 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export function soldier(id: number, p: Player, x: number, y: number): Soldier {
  return { id, player: p.id, team: p.team, x, y, alive: true, powers: [] }
}
export const POWER_TYPES: PickupType[] = ['pierce', 'mega', 'shield', 'time', 'twin']
export function generateMap(
  seed: string,
  players: Player[],
  count: number,
  ffa: boolean,
  pickups: boolean,
  friendlyFire: boolean,
): Board {
  const rand = rng(seed),
    range = (a: number, b: number) => a + (b - a) * rand()
  const soldiers: Soldier[] = [],
    obstacles: Circle[] = [],
    items: Pickup[] = []
  const easy = seed.startsWith('START-') && !ffa && players.length === 2 && count === 2
  for (let i = 0; i < count; i++)
    for (const p of players) {
      for (let t = 0; t < 500; t++) {
        const side = p.team === 0 ? -1 : 1
        const s = soldier(
          soldiers.length,
          p,
          ffa ? range(-22, 22) : side * range(6, 22),
          range(-11.6, 11.6),
        )
        if (easy) {
          s.x = side * (i === 0 ? 19 : range(10, 16))
          s.y = i === 0 ? -5 : range(5, 10)
        }
        if (t < 499 && soldiers.some((q) => distance(s, q) < (t < 200 ? 4 : 2.6))) continue
        soldiers.push(s)
        break
      }
    }
  const n = 8 + Math.floor(rand() * 4)
  for (let i = 0; i < n; i++) {
    for (let t = 0; t < 120; t++) {
      const c = { x: range(-21, 21), y: range(-13, 13), r: range(1.4, 4.2) }
      if (easy && Math.abs(c.y + 5) < c.r + 1.4) continue
      if (
        soldiers.some((s) => distance(s, c) < c.r + 2.6) ||
        obstacles.some((o) => distance(c, o) < (o.r + c.r) * 0.86)
      )
        continue
      obstacles.push(c)
      break
    }
  }
  if (pickups)
    for (const type of POWER_TYPES)
      for (let t = 0; t < 100; t++) {
        const p = { id: items.length, x: range(-18, 18), y: range(-12, 12), type }
        if (
          obstacles.some((o) => distance(p, o) < o.r + 1) ||
          [...soldiers, ...items].some((s) => distance(s, p) < 2.8)
        )
          continue
        items.push(p)
        break
      }
  return { soldiers, obstacles, craters: [], pickups: items, friendlyFire }
}
