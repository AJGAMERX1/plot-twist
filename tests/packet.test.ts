import { expect, it } from 'vitest'
import { createMatch, defaults, resolveTurn } from '../src/engine/rules'
import { simulate } from '../src/engine/simulate'
import { validPacket, type Packet } from '../src/net/packet'
const m = createMatch(
  [0, 1].map((id) => ({ id, team: id, name: 'Player ' + id, bot: null })),
  { ...defaults, seed: 'START-ABC' },
)
const shot = simulate(m.board, { mode: 'function', expression: '0', soldierId: 0, direction: 1 })
const p: Packet = { m, shots: [shot], next: resolveTurn(m, [shot]), deadline: 0, locked: [0] }
it('accepts wire paths, results and replay snapshots', () => {
  expect(validPacket(JSON.parse(JSON.stringify(p)))).toBe(true)
  expect(
    validPacket({
      m: p.next,
      recent: shot,
      recap: { shot, score: 1, board: m.board },
      locked: [],
      deadline: 0,
    }),
  ).toBe(true)
})
it('bounds peer-supplied drawing, score and expression fields', () => {
  const x = structuredClone(p)
  x.m.board.obstacles[0].r = 1e12
  expect(validPacket(x)).toBe(false)
  const y = structuredClone(p)
  y.shots![0].move.expression = '('.repeat(50) + 'x' + ')'.repeat(50)
  expect(validPacket(y)).toBe(false)
  expect(validPacket({ ...p, m: { ...m, score: { 0: '<b>', 1: 0 } } })).toBe(false)
  expect(validPacket({ ...p, typing: { expression: 'e'.repeat(100_000), mode: 'function' } })).toBe(
    false,
  )
})
