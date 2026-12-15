import { describe, it, expect } from 'vitest'
import type { Board, Mode, Player, Tier } from '../src/engine/types'
import { soldier } from '../src/engine/map'
import { parse } from '../src/engine/parser'
import { simulate } from '../src/engine/simulate'
import { createMatch, defaults, legalTurn } from '../src/engine/rules'
import { chooseMove } from '../src/ai/search'
import { staircase } from '../src/ai/route'
import { formula, target, type Shape } from '../src/ai/curves'

const modes: Mode[] = ['function', 'first', 'second', 'parametric']
const tiers: Tier[] = ['Rookie', 'Cadet', 'Veteran', 'Mathemagician']
const names = ['Professor Sine', 'Lady Linear', 'Step-Function Steve', 'Dr. Delta']
const players: Player[] = names.map((name, id) => ({ id, team: id, bot: 'Cadet', name }))
const shapes: Shape[] = ['line', 'arc', 'wave', 'step', 'bridge']
const clear: Board = {
  soldiers: [soldier(0, players[0], -15, -2), soldier(1, players[1], 15, 3)],
  obstacles: [],
  craters: [],
  pickups: [],
  friendlyFire: true,
}

describe('bot moves', () => {
  it.each(tiers)('every %s proposal parses and passes the host turn checks', (tier) => {
    for (const [i, mode] of modes.entries()) {
      for (const ffa of [true, false]) {
        const seed = [mode, ffa, tier].join('/')
        const m = createMatch(ffa ? players : players.slice(0, 2), {
          ...defaults,
          seed,
          mode,
          ffa,
          pickups: true,
        })
        const move = chooseMove(m.board, m.active[0], mode, tier, names[i], seed, ffa)
        expect(legalTurn(m, 0, move)).toBe(true)
        expect(parse(move.expression, mode).tex).toBeTruthy()
        expect(simulate(m.board, move).paths[0].points.length).toBeGreaterThan(1)
      }
    }
  })

  it.each(modes)('uses equivalent %s curves in the ordinary shot simulator', (mode) => {
    const base = target(clear.soldiers[1], clear.soldiers[0], false)
    for (const shape of shapes) {
      const expression = formula({ ...base, shape, lift: -6, rate: 2 }, mode)
      const shot = simulate(clear, { expression, mode, direction: base.direction, soldierId: 1 })
      expect(
        shot.paths[0].hits.map((h) => h.soldierId),
        expression,
      ).toEqual([0])
    }
  })

  it.each(modes)('can find a two-step %s route over a wall', (mode) => {
    const board: Board = { ...clear, obstacles: [{ x: 0, y: 0, r: 4 }] }
    const base = target(clear.soldiers[0], clear.soldiers[1], false)
    const route = staircase(board, board.soldiers[0], base)!
    expect(route.steps?.length).toBeGreaterThanOrEqual(2)
    const expression = formula(route, mode)
    const shot = simulate(board, { expression, mode, direction: 1, soldierId: 0 })
    expect(
      shot.paths[0].hits.map((h) => h.soldierId),
      expression,
    ).toEqual([1])
  })

  it('Lady Linear uses only lines even with blocked geometry', () => {
    const board: Board = { ...clear, obstacles: [{ x: 0, y: 0, r: 4 }] }
    const move = chooseMove(board, 0, 'function', 'Mathemagician', 'Lady Linear', 'wall', false)
    expect(parse(move.expression, 'function').linear).toBe(true)
    expect(simulate(board, move).paths[0].hits).toHaveLength(0)
  })

  it('chooses the correct direction in free-for-all and respects styles', () => {
    for (const [name, marker] of [
      ['Professor Sine', 'sin'],
      ['Step-Function Steve', 'e^'],
    ]) {
      const move = chooseMove(clear, 1, 'function', 'Veteran', name, 'open', true)
      expect(move.direction).toBe(-1)
      expect(move.expression).toContain(marker)
    }
  })
})
