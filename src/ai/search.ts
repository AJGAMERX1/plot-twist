import type { Board, Mode, Move, Shot, Soldier, Tier } from '../engine/types'
import { rng } from '../engine/map'
import { staircase } from './route'
import { simulate } from '../engine/simulate'
import { formula, target, type Aim, type Shape } from './curves'

const levels = {
  Rookie: { trials: 8, ms: 24, noise: 2.2, shapes: ['arc', 'wave'] },
  Cadet: { trials: 20, ms: 50, noise: 0.82, shapes: ['arc', 'wave', 'step'] },
  Veteran: { trials: 46, ms: 110, noise: 0.59, shapes: ['arc', 'wave', 'step', 'bridge'] },
  Mathemagician: { trials: 150, ms: 190, noise: 0.08, shapes: ['arc', 'wave', 'step', 'bridge'] },
} satisfies Record<Tier, { trials: number; ms: number; noise: number; shapes: Shape[] }>

function signature(name: string): Shape | undefined {
  if (/linear/i.test(name)) return 'line'
  if (/sine/i.test(name)) return 'wave'
  if (/step/i.test(name)) return 'step'
}

/** Only information observable from the normal shot simulator is scored. */
function value(shot: Shot, team: number, soldiers: Map<number, Soldier>) {
  const touched = new Set<number>()
  let distance = 60
  let score = 0
  let frags = 0
  for (const p of shot.paths) {
    for (const h of p.hits) {
      if (touched.has(h.soldierId)) continue
      touched.add(h.soldierId)
      const victim = soldiers.get(h.soldierId)!
      if (victim.team === team) score -= h.shielded ? 35 : 180
      else if (h.shielded) score += 55
      else {
        // Prefer a robust center hit to a grazing hit of similar complexity.
        let closest = 1
        for (const q of p.points) {
          closest = Math.min(closest, (q.x - victim.x) ** 2 + (q.y - victim.y) ** 2)
        }
        score += 100 + (frags++ ? 60 : 0) + 2 * (1 - closest)
      }
    }
    distance = Math.min(distance, p.closest)
    if (p.crater) score += 1.5
    score += p.pickups.length * 4
  }
  return score - distance * 1.6 - shot.move.expression.length * 0.08
}

const rnd = (n: number) => Math.round(n * 100) / 100
const bound = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

export function chooseMove(
  board: Board,
  soldierId: number,
  mode: Mode,
  tier: Tier,
  name: string,
  seed: string,
  ffa: boolean,
): Move {
  const deadline = performance.now() + levels[tier].ms
  const { trials, noise, shapes } = levels[tier]
  const style = signature(name)
  const rand = rng(seed + '/search')
  const shooter = board.soldiers.find((s) => s.id === soldierId)!
  const soldiers = new Map(board.soldiers.map((s) => [s.id, s]))
  const targets = board.soldiers
    .filter((s) => s.alive && s.team !== shooter.team)
    .map((s) => target(shooter, s, ffa))
    .map((a) => ({ a, rank: Math.hypot(a.dx, a.dy) + rand() * 16 }))
    .sort((a, b) => a.rank - b.rank)
    .map((t) => t.a)

  function proposal(a: Aim, error = 0): Move {
    return { soldierId, mode, direction: a.direction, expression: formula(a, mode, error) }
  }
  if (!targets.length) return proposal(target(shooter, shooter, false))

  let best = targets[0]
  let top = -Infinity
  const seen = new Set<string>()
  function consider(a: Aim) {
    const move = proposal(a)
    // Reserve space in the expression budget for post-search aim noise.
    if (move.expression.length > 188) return
    const key = move.direction + '/' + move.expression
    if (seen.has(key)) return
    seen.add(key)
    const shot = simulate(board, move)
    let score = value(shot, shooter.team, soldiers)
    // A line specialist can drill a blocked lane for her next turn.
    if (style === 'line' && targets.includes(a) && shot.paths[0].crater && !shot.paths[0].hits.length) {
      score += 55
    }
    if (style === a.shape || (style === 'step' && a.shape === 'bridge')) score += 6
    if (score > top) {
      best = a
      top = score
    }
  }

  // First sample a few targets with simple lines. Then vary curvature while
  // holding the intended endpoint fixed, including two opposite smooth steps.
  const count = Math.min(targets.length, Math.ceil(trials / 4))
  const explore = Math.ceil(trials * 0.72)
  for (let i = 0; i < explore; i++) {
    if (i && performance.now() >= deadline) break
    const a = targets[i % count]
    if (i < count) {
      consider(a)
      continue
    }
    if (style === 'line') {
      if (i >= 5 * count) break
      const offset = [0.62, -0.62, 0.35, -0.35][Math.floor(i / count) - 1]
      consider({ ...a, dy: a.dy + offset })
      continue
    }
    const j = i - count
    const shape = style && j % 3 === 0 ? style : shapes[Math.floor(rand() * shapes.length)]
    const lift = (Math.floor(rand() * 11) + 2) * (rand() < 0.5 ? 1 : -1)
    const rate = shape === 'wave' ? 1 + Math.floor(rand() * 3) : 1 + Math.floor(rand() * 4)
    const center = a.dx * (0.08 + rand() * (shape === 'bridge' ? 0.29 : 0.84))
    const end = a.dx * (0.63 + rand() * 0.29)
    consider({ ...a, shape, lift, rate, center, end })
  }

  if (top < 96 && style !== 'line' && (tier === 'Veteran' || tier === 'Mathemagician')) {
    for (const a of targets.slice(0, count)) {
      if (performance.now() >= deadline) break
      const route = staircase(board, shooter, a)
      if (route) consider(route)
      if (top < 60 && tier === 'Mathemagician' && performance.now() < deadline) {
        const narrow = staircase(board, shooter, a, true)
        if (narrow) consider(narrow)
      }
    }
  }

  // Hill climb around the best candidate. Small changes near the end can
  // turn a glancing miss into a hit or find a line through two enemies.
  for (let i = explore; i < trials && performance.now() < deadline; i++) {
    const delta = (rand() * 2 - 1) * (0.15 + (3 * (trials - i)) / (trials - explore))
    const a = { ...best }
    if (best.shape === 'line' || best.shape === 'route' || rand() < 0.3) a.dy += delta
    else if (rand() < 0.45) a.lift = rnd(a.lift + delta)
    else if (a.shape === 'wave') a.rate = rnd(bound(a.rate + delta / 4, 0.4, 4))
    else if (a.shape === 'bridge' && rand() < 0.5) a.end = bound(a.end + delta, a.center, a.dx)
    else if (a.shape === 'arc') a.lift = rnd(a.lift - delta)
    else a.center = bound(a.center + delta, 0.01, a.dx)
    consider(a)
  }

  // Independent aim error, applied once after planning. Never inspect the
  // perturbed result to decide whether to keep it.
  const drift = rng(seed + '/aim')
  const normal = Math.sqrt(-2 * Math.log(1 - drift())) * Math.cos(2 * Math.PI * drift())
  return proposal(best, normal * noise)
}
