import { SOLDIER_RADIUS } from '../engine/simulate'
import type { Board, Soldier } from '../engine/types'
import type { Aim } from './curves'

// Propose a short sum of sigmoids for a cluttered lane. Each column spans
// roughly one unit. A vertical change inside a free interval adds one step.
// The search only proposes parameters. The same simulator as every other
// shot judges the actual curve, including all craters, pickups and shields.
export function staircase(board: Board, shooter: Soldier, aim: Aim, fine = false): Aim | undefined {
  if (aim.dx < 2) return
  const obstacles = [...board.obstacles]
  if (board.friendlyFire)
    for (const s of board.soldiers) {
      if (s.alive && shooter.team === s.team && s.id !== shooter.id) {
        obstacles.push({ x: s.x, y: s.y, r: SOLDIER_RADIUS })
      }
    }
  const columns = Math.floor(aim.dx * (fine ? 2 : 1))
  const width = aim.dx / columns
  const goal = shooter.y + aim.dy
  const rows = fine ? 57 : 29
  const lanes = Array.from({ length: rows }, (_, i) => i * (fine ? 0.5 : 1) - 14)
  const levels = [...new Set([shooter.y, goal, ...lanes])].sort((a, b) => a - b)
  type Route = { cost: number; steps: { lift: number; center: number }[] }
  let prev: (Route | undefined)[] = []
  prev[levels.indexOf(shooter.y)] = { cost: 0, steps: [] }
  for (let i = 0; i < columns; i++) {
    const center = (i + 0.5) * width
    const x = shooter.x + aim.direction * center
    const intervals: { lo: number; hi: number }[] = []
    for (const o of obstacles) {
      // Project the circle over the full column, leaving a little space
      // for the rounded corners of the step and small aiming errors.
      const d = Math.max(0, Math.abs(o.x - x) - width / 2)
      const h2 = (o.r + (fine ? 0.06 : 0.25)) ** 2 - d * d
      if (h2 > 0) {
        const h = Math.sqrt(h2)
        intervals.push({ lo: o.y - h, hi: o.y + h })
      }
    }
    const next: (Route | undefined)[] = []
    for (let from = 0; from < levels.length; from++) {
      const path = prev[from]
      if (!path) continue
      const y = levels[from]
      let lo = -15,
        hi = 15
      for (const zone of intervals) {
        if (zone.hi < y) lo = Math.max(zone.hi, lo)
        else if (zone.lo > y) hi = Math.min(zone.lo, hi)
        else {
          lo = hi = y
          break
        }
      }
      for (let to = 0; to < levels.length; to++) {
        const z = levels[to]
        if (z <= lo || z >= hi) continue
        const cost = path.cost + (from === to ? 0 : 20 + Math.abs(y - z) * 0.15)
        if ((next[to]?.cost ?? Infinity) <= cost) continue
        next[to] =
          from === to
            ? path
            : { cost, steps: [...path.steps, { lift: Math.round((z - y) * 100) / 100, center }] }
      }
    }
    if (!next.length) return
    prev = next
  }
  const steps = prev[levels.indexOf(goal)]?.steps
  if (!steps?.length || steps.length > 6) return
  return { ...aim, shape: 'route', rate: fine ? 22 : 13, steps }
}
