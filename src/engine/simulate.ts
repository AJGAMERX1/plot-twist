import { parse, type Formula } from './parser'
import type { Board, Circle, Move, Path, Point, Shot, Soldier } from './types'

export const SOLDIER_RADIUS = 0.78
export const PICKUP_RADIUS = 0.82
export const RK_STEP = 1 / 32
export const MAX_POINTS = 2400
const MAX_SAMPLES = 7200
const MAX_DISTANCE = 200

export function solid(board: Board, x: number, y: number) {
  const inside = (c: Circle) => (c.x - x) ** 2 + (c.y - y) ** 2 <= c.r * c.r
  return board.obstacles.some(inside) && !board.craters.some(inside)
}

// Return the interval on a segment inside a disk. Solving this analytically
// prevents tunneling even on nearly vertical segments or tiny terrain slivers.
function interval(a: Point, dx: number, dy: number, len2: number, c: Point, r: number) {
  const x = c.x - a.x,
    y = c.y - a.y
  if (Math.abs(x) > r + Math.abs(dx) || Math.abs(y) > r + Math.abs(dy)) return
  const dot = x * dx + y * dy
  const det = len2 * r * r - (x * dy - y * dx) ** 2
  if (det < 0) return
  const h = Math.sqrt(det)
  if (dot + h < 0 || dot - h > len2) return
  return { start: Math.max(0, (dot - h) / len2), end: (dot + h) / len2 }
}

function wallContact(
  board: Board,
  a: Point,
  dx: number,
  dy: number,
  len2: number,
  pierced: Set<Circle>,
  charges: number,
) {
  const candidates = []
  let holes: { start: number; end: number }[] | undefined
  for (const c of board.obstacles) {
    if (pierced.has(c)) continue
    const span = interval(a, dx, dy, len2, c, c.r)
    if (!span) continue
    let t = span.start
    let carved = false
    if (board.craters.length) {
      // A connected chain of overlapping craters can carve a path through
      // several overlapping obstacles. Subtract their union from every disk.
      if (!holes) {
        holes = []
        for (const hole of board.craters) {
          const span = interval(a, dx, dy, len2, hole, hole.r)
          if (span) holes.push(span)
        }
        if (holes.length > 1) holes.sort((p, q) => p.start - q.start)
      }
      for (const gap of holes) {
        if (gap.start > t) break
        if (gap.end >= t) {
          carved = true
          t = gap.end
        }
      }
    }
    if (t <= 1 && (!carved || t < span.end)) candidates.push({ c, t })
  }
  if (!candidates.length) return Infinity
  if (candidates.length > 1) candidates.sort((p, q) => p.t - q.t)
  for (const contact of candidates) {
    if (pierced.size < charges) pierced.add(contact.c)
    else return contact.t
  }
  return Infinity
}

function trace(
  board: Board,
  shooter: Soldier,
  direction: 1 | -1,
  f: Formula,
  ode: boolean,
  sign: number,
): Path {
  const origin = { x: shooter.x, y: shooter.y }
  const path: Path = { points: [origin], hits: [], pickups: [], stop: 'limit', length: 0, closest: 60 }
  const victims = board.soldiers.filter(
    (s) => s.alive && s !== shooter && (s.team !== shooter.team || board.friendlyFire),
  )
  const pierced = new Set<Circle>()
  const charges = shooter.powers.includes('pierce') ? 1 : 0
  const hit = new Set<number>()
  let samples = 0
  let best2 = 60 * 60
  function append(x: number, y: number): boolean {
    const a = path.points[path.points.length - 1]
    const dx = x - a.x,
      dy = y - a.y
    const len2 = dx * dx + dy * dy
    if (!Number.isFinite(len2)) {
      path.stop = 'break'
      return false
    }
    if (len2 < 1e-24) return true
    const length = Math.sqrt(len2)
    const tx = x > 25 ? (25 - a.x) / dx : x < -25 ? (-25 - a.x) / dx : Infinity
    const ty = y > 15 ? (15 - a.y) / dy : y < -15 ? (-15 - a.y) / dy : Infinity
    const wall = wallContact(board, a, dx, dy, len2, pierced, charges)
    const until = Math.min(wall, tx, ty, (MAX_DISTANCE - path.length) / length)
    const t = Math.min(1, until)
    const point = { x: a.x + t * dx, y: a.y + t * dy }
    for (const s of victims) {
      if (hit.has(s.id)) continue
      const u = s.x - a.x,
        v = s.y - a.y
      const k = Math.min(t, Math.max(0, (u * dx + v * dy) / len2))
      const dist2 = (u - k * dx) ** 2 + (v - k * dy) ** 2
      if (s.team !== shooter.team && dist2 < best2) best2 = dist2
      if (dist2 > SOLDIER_RADIUS ** 2) continue
      const entry = interval(a, dx, dy, len2, s, SOLDIER_RADIUS)?.start ?? k
      hit.add(s.id)
      path.hits.push({
        x: a.x + entry * dx,
        y: a.y + entry * dy,
        distance: path.length + length * entry,
        soldierId: s.id,
        shielded: !!s.shield,
      })
    }
    for (const pickup of board.pickups) {
      const span = interval(a, dx, dy, len2, pickup, PICKUP_RADIUS)
      if (span && span.start <= t && !path.pickups.includes(pickup.id)) path.pickups.push(pickup.id)
    }
    if (t > 0) {
      path.points.push(point)
      path.length += length * t
    }
    if (until <= 1) {
      if (until === wall) {
        path.stop = 'wall'
        path.crater = { ...point, r: shooter.powers.includes('mega') ? 4 : 2.25 }
      } else if (until === tx || until === ty) path.stop = 'edge'
      return false
    }
    return path.points.length < MAX_POINTS
  }

  const evaluate = f.evaluate
  if (ode) {
    // RK4 on (y, v), with the first-order case using only the y equation.
    const h = RK_STEP
    const second = f.angle !== undefined
    let y = 0,
      v = Math.tan(((f.angle ?? 0) * Math.PI) / 180)
    for (let x = 0; x <= 50; x += h) {
      const a = evaluate(x, y, v)
      const k1 = second ? v : a
      const b = evaluate(x + h / 2, y + (k1 * h) / 2, v + (a * h) / 2)
      const k2 = second ? v + (a * h) / 2 : b
      const c = evaluate(x + h / 2, y + (k2 * h) / 2, v + (b * h) / 2)
      const k3 = second ? v + (b * h) / 2 : c
      const d = evaluate(x + h, y + k3 * h, v + c * h)
      const k4 = second ? v + c * h : d
      if (!Number.isFinite(a + b + c + d)) {
        path.stop = 'break'
        break
      }
      y += (h * (k1 + 2 * k2 + 2 * k3 + k4)) / 6
      if (second) v += (h * (a + 2 * b + 2 * c + d)) / 6
      if (!append(origin.x + direction * (x + h), origin.y + sign * y)) break
    }
  } else {
    const fx = f.paramX
    const initial = (fn: Formula['evaluate']) => {
      const zero = fn(0)
      return Number.isFinite(zero) ? zero : fn(1e-7)
    }
    const x0 = fx ? initial(fx) : 0,
      y0 = initial(evaluate)
    const sample = (t: number) => ({
      x: origin.x + direction * (fx ? fx(t) - x0 : t),
      y: origin.y + sign * (evaluate(t) - y0),
    })
    // Bisect only the difficult portions. A steep sigmoid resolves into
    // short segments while a true jump keeps its height at the depth limit.
    function needsSplit(a: number, b: number, middle: number) {
      const span = Math.abs(a - b)
      const bend = Math.abs((a + b) / 2 - middle)
      // A very small step can be hidden by the forward motion on the other
      // axis. Look for a persistent one-sided change on each axis separately.
      return !(span <= 0.22 && bend <= 0.01 && (bend <= 0.00001 || bend < 0.45 * span))
    }
    function refine(t: number, h: number, a: Point, b: Point, depth: number): boolean {
      if (++samples > MAX_SAMPLES) return false
      const m = sample(t + h / 2)
      let split = needsSplit(a.x, b.x, m.x) || needsSplit(a.y, b.y, m.y)
      if (!split && !f.linear) {
        // Guard against waves whose periods align with the dyadic sample grid.
        const alpha = 0.3819660112501051
        const q = sample(t + h * alpha)
        split = !(
          Math.abs(a.x + (b.x - a.x) * alpha - q.x) <= 0.01 &&
          Math.abs(a.y + (b.y - a.y) * alpha - q.y) <= 0.01
        )
      }
      if (split) {
        if (depth === 24) {
          path.stop = 'break'
          return false
        }
        return refine(t, h / 2, a, m, depth + 1) && refine(t + h / 2, h / 2, m, b, depth + 1)
      }
      return append(b.x, b.y)
    }
    if (!Number.isFinite(x0) || !Number.isFinite(y0)) path.stop = 'break'
    else {
      let a = origin
      const step = 1 / 8
      for (let t = 0; t <= (fx ? 100 : 50); t += step) {
        const b = sample(t + step)
        if (!refine(t, step, a, b, 0)) break
        a = b
      }
    }
  }
  path.hits.sort((a, b) => a.distance - b.distance)
  path.closest = Math.max(0, Math.sqrt(best2) - SOLDIER_RADIUS)
  return path
}

export function simulate(board: Board, move: Move): Shot {
  const shooter = board.soldiers.find((s) => s.id === move.soldierId && s.alive)
  if (!shooter) throw new Error('Choose a living soldier.')
  if (move.direction !== 1 && move.direction !== -1) throw new Error('Choose a firing direction.')
  const f = parse(move.expression, move.mode)
  const run = (sign: number) =>
    trace(board, shooter, move.direction, f, move.mode === 'first' || move.mode === 'second', sign)
  return { move, paths: shooter.powers.includes('twin') ? [run(1), run(-1)] : [run(1)] }
}
