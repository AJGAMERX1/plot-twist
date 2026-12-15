import { describe, it, expect } from 'vitest'
import { simulate, MAX_POINTS, SOLDIER_RADIUS, solid } from '../src/engine/simulate'
import type { Board, Mode, Path, Soldier } from '../src/engine/types'

function unit(id: number, x: number, y = 0, team = 1): Soldier {
  return { id, x, y, player: id, team, alive: true, powers: [] }
}
function field(...others: Soldier[]): Board {
  return {
    soldiers: [unit(0, 0, 0, 0), ...others],
    obstacles: [],
    craters: [],
    pickups: [],
    friendlyFire: true,
  }
}
function trace(expression: string, board = field(), mode: Mode = 'function', direction: 1 | -1 = 1) {
  return simulate(board, { soldierId: 0, expression, mode, direction }).paths[0]
}
const end = (p: Path) => p.points.at(-1)!

describe('path integration', () => {
  it('subtracts f(0) and uses the shooter as origin in either direction', () => {
    const b = field(unit(1, -5, 5))
    b.soldiers[0].x = 5
    expect(trace('x/2+100', b, 'function', -1).hits[0].soldierId).toBe(1)
    const line = trace('x/2+100', b)
    expect(line.points[0]).toEqual({ x: 5, y: 0 })
    expect(end(line)).toEqual({ x: 25, y: 10 })
    expect(line.length).toBeCloseTo(Math.hypot(20, 10))
    expect(line.stop).toBe('edge')
  })
  it('uses epsilon for a removable singularity at launch', () => {
    const path = trace('sin(x)/x')
    expect(path.stop).toBe('edge')
    expect(end(path).y).toBeCloseTo(Math.sin(25) / 25 - 1, 8)
  })
  it('breaks at invalid values and persistent jumps without a false hit', () => {
    for (const eq of ['floor(x)', '0.001floor(x)', '4sign(x-1)', 'sqrt(1-x)', '0/(x-1)']) {
      const path = trace(eq, field(unit(1, 1, 2)))
      expect(path.stop).toBe('break')
      expect(end(path).x).toBeCloseTo(1, 6)
      expect(path.hits).toEqual([])
    }
    expect(trace('1/0').points).toHaveLength(1)
    expect(trace('sqrt(-x)').stop).toBe('break')
  })
  it('does not jump across a pole to the other side', () => {
    const path = trace('1/(x-1)', field(unit(1, 1, 3)))
    expect(end(path).x).toBeLessThan(1)
    expect(end(path).y).toBeCloseTo(-15)
    expect(path.hits).toHaveLength(0)
  })
  it('subdivides steep continuous steps all the way through the rise', () => {
    const path = trace('8/(1+e^(-50000(x-3.007)))', field(unit(1, 3, 4), unit(2, 10, 8)))
    expect(path.stop).toBe('edge')
    expect(path.hits.map((h) => h.soldierId)).toEqual([1, 2])
    expect(path.length).toBeCloseTo(33, 1)
    expect(path.points.filter((p) => p.x > 3 && p.x < 3.01).length).toBeGreaterThan(32)
  })
  it('integrates both RK4 systems with fixed step and the specified initial values', () => {
    const first = trace('1+y', field(), 'first')
    expect(first.points[32]).toMatchObject({ x: 1 })
    expect(first.points[32].y).toBeCloseTo(Math.E - 1, 6)
    const second = trace('45;-y', field(), 'second')
    expect(second.points[32].y).toBeCloseTo(Math.sin(1), 6)
    const drag = trace("45;-y'", field(), 'second')
    expect(drag.points[32].y).toBeCloseTo(1 - Math.exp(-1), 6)
    expect(trace('0;1/(x-1)', field(), 'second').stop).toBe('break')
  })
  it('normalizes both axes of a parametric shot and allows reversing', () => {
    const p = trace('3-t;4+t', field(unit(1, -4, 4)), 'parametric')
    expect(p.hits[0].soldierId).toBe(1)
    expect(end(p)).toEqual({ x: -15, y: 15 })
  })
  it('bounds pathological shots', () => {
    for (const p of [
      trace('sin(50000x)'),
      trace('sin(4096pi*x)'),
      trace('0;0', field(), 'parametric'),
      trace('sin(t);cos(t)', field(), 'parametric'),
    ]) {
      expect(p.stop).toBe('limit')
      expect(p.points.length).toBeLessThanOrEqual(MAX_POINTS)
      expect(Number.isFinite(p.length)).toBe(true)
    }
  })
})

describe('collision events', () => {
  it('registers each victim once in flight order and never mutates the board', () => {
    const board = field(unit(1, 10), unit(2, 5, 0, 0), unit(3, 15))
    board.soldiers[3].shield = true
    const before = structuredClone(board)
    const p = trace('0', board)
    expect(board).toEqual(before)
    expect(p.hits.map((h) => h.soldierId)).toEqual([2, 1, 3])
    expect(p.hits[2].shielded).toBe(true)
    expect(p.hits[0].distance).toBeCloseTo(5 - SOLDIER_RADIUS)
    expect(p.closest).toBe(0)
    board.friendlyFire = false
    expect(trace('0', board).hits.map((h) => h.soldierId)).toEqual([1, 3])
    expect(trace('.001x', field(unit(1, 4, 1.2))).closest).toBeCloseTo(1.196 - SOLDIER_RADIUS, 4)
  })
  it('stops precisely at a disk boundary and carves a tunnel across overlapping craters', () => {
    const board = field(unit(1, 2), unit(2, 12))
    board.obstacles = [{ x: 6, y: 0, r: 3 }]
    const first = trace('0', board)
    expect(first.crater).toEqual({ x: 3, y: 0, r: 2.25 })
    expect(first.stop).toBe('wall')
    expect(first.hits.map((h) => h.soldierId)).toEqual([1])
    board.craters.push(first.crater!)
    expect(solid(board, 4, 0)).toBe(false)
    expect(solid(board, 6, 0)).toBe(true)
    const next = trace('0', board)
    expect(next.crater?.x).toBeCloseTo(5.25)
    board.craters.push(next.crater!, { x: 8, y: 0, r: 2 })
    expect(trace('0', board).hits.map((h) => h.soldierId)).toEqual([1, 2])
  })
  it('fully removes an obstacle carved by an identical crater', () => {
    const b = field()
    b.obstacles = [{ x: 5, y: 0, r: 2 }]
    b.craters = [{ x: 5, y: 0, r: 2 }]
    expect(trace('0', b).stop).toBe('edge')
  })
  it('sees thin slivers of terrain between two holes', () => {
    const b = field()
    b.obstacles = [{ x: 4, y: 0, r: 2 }]
    b.craters = [
      { x: 2, y: 0, r: 2.012 },
      { x: 6, y: 0, r: 1.987 },
    ]
    expect(trace('0', b).crater?.x).toBeCloseTo(4.012, 8)
  })
  it('applies pierce and mega independently, and collects only reachable pickups', () => {
    const b = field()
    b.obstacles = [
      { x: 8, y: 0, r: 2 },
      { x: 4, y: 0, r: 1 },
    ]
    b.pickups = [
      { x: 1, y: 0, id: 0, type: 'shield' },
      { x: 9, y: 0, id: 1, type: 'time' },
    ]
    b.soldiers[0].powers = ['pierce', 'mega']
    const p = trace('0', b)
    expect(p.crater).toEqual({ x: 6, y: 0, r: 4 })
    expect(p.pickups).toEqual([0])
  })
  it('mirrors twin shots after integration', () => {
    const b = field(unit(1, 3, 3), unit(2, 3, -3))
    b.soldiers[0].powers = ['twin']
    const shot = simulate(b, { soldierId: 0, mode: 'second', expression: '45;0', direction: 1 })
    expect(shot.paths.map((p) => p.hits[0].soldierId)).toEqual([1, 2])
  })
})
