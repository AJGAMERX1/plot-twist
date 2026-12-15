import type { Mode, Move, Soldier } from '../engine/types'

export type Shape = 'line' | 'arc' | 'wave' | 'step' | 'bridge' | 'route'
export interface Aim {
  direction: Move['direction']
  dx: number // distance along the local x-axis
  dy: number
  shape: Shape
  lift: number
  // For waves: number of half-periods. For steps: steepness.
  rate: number
  center: number
  end: number
  steps?: { lift: number; center: number }[]
}

export function target(shooter: Soldier, mark: Soldier, ffa: boolean): Aim {
  const direction = (ffa ? shooter.x > mark.x : shooter.team === 1) ? -1 : 1
  const dx = Math.max(0.35, (mark.x - shooter.x) * direction)
  return {
    direction,
    dx,
    dy: mark.y - shooter.y,
    shape: 'line',
    lift: 0,
    rate: 1,
    center: dx / 3,
    end: (dx * 2) / 3,
  }
}

const clamp = (x: number, limit: number) => Math.min(limit, Math.max(-limit, x))
const round = (x: number, digits = 4) => Number(x.toFixed(digits))
const sum = (parts: string[]) => parts.filter(Boolean).join('+').replaceAll('+-', '-') || '0'
function term(coefficient: number, body = '', digits = 4): string {
  const n = round(coefficient, digits)
  if (!n) return ''
  if (!body) return String(n)
  return (n === 1 ? '' : n === -1 ? '-' : String(n)) + body
}

// Construct a curve in position space. For the ODE modes use its analytic
// derivative(s), with the launch slope converted to degrees for y''.
// All results still go through the normal parser and numerical integrator.
export function formula(a: Aim, mode: Mode, jitter = 0): string {
  const { dx, shape, lift, rate } = a
  const x = mode === 'parametric' ? 't' : 'x'
  const order = mode === 'second' ? 2 : mode === 'first' ? 1 : 0
  const parts: string[] = []
  let initial = 0
  let rise = a.dy + jitter
  if (shape === 'arc') {
    const k = round((-4 * lift) / (dx * dx), 6)
    rise -= k * dx * dx
    parts.push([term(k, x + '^2', 6), term(2 * k, x, 6), term(2 * k, '', 6)][order])
  } else if (shape === 'wave') {
    const w = round((Math.PI * rate) / dx, 5)
    const freq = term(w, x, 5)
    rise -= lift * Math.sin(w * dx)
    initial = w * lift
    parts.push(
      [
        term(lift, 'sin(' + freq + ')'),
        term(w * lift, 'cos(' + freq + ')', 5),
        term(-w * w * lift, 'sin(' + freq + ')', 6),
      ][order],
    )
  } else if (shape === 'step' || shape === 'bridge' || shape === 'route') {
    function step(height: number, at: number) {
      if (!height) return
      const c = round(at, 2)
      const f = (t: number) => 1 / (1 + Math.exp(-rate * (t - c)))
      rise -= height * (f(dx) - f(0))
      initial += height * rate * f(0) * (1 - f(0))
      const shift = '(' + x + '-' + c + ')'
      // tanh keeps both derivatives compact enough for a two-step bridge.
      const u = 'tanh(' + term(rate / 2, shift) + ')'
      parts.push(
        [
          height + '/(1+e^(' + term(-rate, shift) + '))',
          term((height * rate) / 4, '(1-' + u + '^2)'),
          term((-height * rate * rate) / 4, '(1-' + u + '^2)' + u),
        ][order],
      )
    }
    if (a.steps) {
      for (const s of a.steps) step(s.lift, s.center)
    } else step(lift, a.center)
    if (shape === 'bridge') step(-lift, a.end)
  }
  const slope = round(clamp(rise / dx, 55))
  if (order === 2) {
    const angle = round(clamp((180 * Math.atan(slope + initial)) / Math.PI, 89), 3)
    return angle + ';' + sum(parts)
  }
  return (mode === 'parametric' ? 't;' : '') + sum([term(slope, order ? '' : x), ...parts])
}
