import { describe, it, expect } from 'vitest'
import { defaults, createMatch, resolveTurn, nextRound, legalTurn } from '../src/engine/rules'
import { generateMap, distance } from '../src/engine/map'
import type { Shot } from '../src/engine/types'
const players = [0, 1, 2, 3].map((id) => ({ id, name: String(id), team: id % 2, bot: null }))
const duel = () => createMatch(players.slice(0, 2), { ...defaults, soldiers: 1 })
function shot(id: number): Shot {
  return {
    move: { mode: 'function', direction: id === 0 ? 1 : -1, soldierId: id, expression: '0' },
    paths: [
      {
        points: [],
        hits: [{ soldierId: 1 - id, shielded: false, x: 0, y: 0, distance: 8 }],
        closest: 0,
        length: 20,
        pickups: [],
        stop: 'edge',
      },
    ],
  }
}
describe('match rules', () => {
  it('rotates among teams, seats and soldiers even on timeouts', () => {
    let m = createMatch(players, { ...defaults, sudden: true })
    for (let i = 0; i < 10; i++) {
      expect(m.active).toEqual([i % 8])
      expect(m.seconds).toBe(60 - i * 3)
      m = resolveTurn(m, [])
    }
  })
  it('validates owner, mode, direction and turn', () => {
    const m = duel(),
      a = shot(0).move
    expect(legalTurn(m, 0, a)).toBe(true)
    expect(legalTurn(m, 1, a)).toBe(false)
    expect(legalTurn(m, 0, { ...a, direction: -1 })).toBe(false)
    expect(legalTurn(m, 0, { ...a, mode: 'second' })).toBe(false)
  })
  it('applies simultaneous volleys even when the shooter dies', () => {
    const m = createMatch(players.slice(0, 2), { ...defaults, soldiers: 1, volley: true })
    const n = resolveTurn(m, [shot(1), shot(0)])
    expect(n.roundWinner).toBe(-1)
    expect(m.board.soldiers.every((s) => s.alive)).toBe(true)
    expect(n.stats[1].kills).toBe(1)
  })
  it('scores series with rotating opening side', () => {
    let m = nextRound(resolveTurn(duel(), [shot(0)]))
    expect(m.active).toEqual([1])
    expect(m.score[0]).toBe(1)
    m = resolveTurn(resolveTurn(m, []), [shot(0)])
    expect(m.winner).toBe(0)
  })
  it('produces deterministic spacious maps', () => {
    const a = generateMap('a', players, 4, false, true, true)
    expect(a).toEqual(generateMap('a', players, 4, false, true, true))
    for (const s of a.soldiers)
      for (const o of a.obstacles) expect(distance(s, o)).toBeGreaterThan(o.r + 2)
  })
})
