import { expect, it } from 'vitest'
import { openingSlope, quickSeed } from '../src/engine/quick'
import { createMatch, defaults, nextRound } from '../src/engine/rules'
import { simulate } from '../src/engine/simulate'
import type { Player } from '../src/engine/types'

const players: Player[] = [
  { id: 0, team: 0, name: 'Player', bot: null },
  { id: 1, team: 1, name: 'Ada', bot: 'Cadet' },
]

it('varies Quick Match openings while leaving a safe angled shot for new players', () => {
  const spawns = new Set<string>()
  const slopes = new Set<number>()
  const terrain = new Set<string>()
  for (let i = 0; i < 200; i++) {
    const seed = quickSeed(String(i), players)
    const { board } = createMatch(players, { ...defaults, seed })
    const slope = openingSlope(board)
    expect(slope, seed).toBeDefined()
    if (slope === undefined) throw new Error('Missing opening')
    const shot = simulate(board, {
      soldierId: 0,
      mode: 'function',
      direction: 1,
      expression: slope + 'x',
    })
    const hits = shot.paths[0].hits
    expect(hits.length, seed).toBeGreaterThan(0)
    expect(
      hits.every((h) => board.soldiers[h.soldierId].team === 1),
      seed,
    ).toBe(true)
    slopes.add(slope)
    const { x, y } = board.soldiers[0]
    spawns.add(x + ',' + y)
    terrain.add(JSON.stringify(board.obstacles))
  }
  expect(spawns.size).toBe(200)
  expect(terrain.size).toBe(200)
  expect(slopes.size).toBeGreaterThan(50)
  expect(Math.min(...slopes)).toBeLessThan(-0.3)
  expect(Math.max(...slopes)).toBeGreaterThan(0.3)
})

it('recreates the displayed seed in a lobby and uses fresh maps in later rounds', () => {
  const seed = quickSeed('SKY', players)
  const first = createMatch(players, { ...defaults, seed })
  const second = nextRound(first)
  const humans = players.map((p) => ({ ...p, bot: null }))
  for (const round of [first, second]) {
    expect(createMatch(humans, { ...defaults, seed: round.seed }).board).toEqual(round.board)
  }
  expect(first.board.soldiers).not.toEqual(second.board.soldiers)
  expect(first.board.obstacles).not.toEqual(second.board.obstacles)
})
