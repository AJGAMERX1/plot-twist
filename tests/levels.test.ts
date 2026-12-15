import { describe, expect, it } from 'vitest'
import { daily, puzzles, training, tutorials, type Level } from '../src/engine/levels'
import { parse } from '../src/engine/parser'
import { createMatch, defaults, legalTurn, resolveTurn } from '../src/engine/rules'
import { simulate } from '../src/engine/simulate'
import type { Move, Player } from '../src/engine/types'

const players: Player[] = [
  { id: 0, team: 0, name: 'Player', bot: null },
  { id: 1, team: 1, name: 'Targets', bot: null },
]
function attempt(level: Level, expressions: string[]) {
  let game = createMatch(
    players,
    {
      ...defaults,
      rounds: 1,
      seed: level.seed,
      timer: 0,
    },
    level.board,
  )
  for (const expression of expressions) {
    // In solo play only the human takes turns.
    game.active = [0]
    const move: Move = { soldierId: 0, mode: 'function', expression, direction: 1 }
    expect(legalTurn(game, 0, move)).toBe(true)
    const { linear } = parse(expression, 'function')
    if (level.linear) expect(linear).toBe(true)
    game = resolveTurn(game, [simulate(game.board, move)], { 0: linear })
  }
  return game
}

function solve(level: Level, expressions: string[]) {
  expect(expressions.length).toBeLessThanOrEqual(level.limit ?? Infinity)
  expect(expressions.length).toBeLessThanOrEqual(level.par)
  const game = attempt(level, expressions)
  expect(game.winner, level.title).toBe(0)
  expect(game.stats[0].kills).toBe(level.board.soldiers.length - 1)
}

describe('tutorial and campaign', () => {
  it.each(tutorials)('teaches a winning shot in $title', (lesson) => {
    solve(lesson, [lesson.example!])
  })

  const solutions = [
    ['0.25x'],
    ['0', '0', '-0.3x'],
    ['1.6x-0.04x^2'],
    ['9exp(-((x-29)/3.5)^2)'],
    ['6sin(pi*x/6)'],
    ['15/(1+e^(-2(x-6)))-15/(1+e^(-2(x-28)))'],
  ]
  it.each(puzzles.map((p, i) => [p.title, p, solutions[i]] as const))(
    'can clear %s at par',
    (_, p, answer) => solve(p, answer),
  )

  it('drills through the block in Punch through without changing a reset board', () => {
    const first = attempt(puzzles[1], ['0'])
    expect(first.stats[0].kills).toBe(0)
    expect(first.board.craters.length).toBe(1)
    expect(attempt(puzzles[1], ['0', '0']).stats[0].kills).toBe(2)
    expect(puzzles[1].board.craters).toHaveLength(0)
  })
})

describe('seeded practice', () => {
  it('keeps the two first lessons available in training', () => {
    for (let i = 0; i < 20; i++) {
      const l = training('TEST-' + i)
      expect(l).toEqual(training(l.seed))
      const result = attempt(l, ['0', '0.5x'])
      expect(result.stats[0].kills).toBe(2)
    }
  })
  it('reproduces daily challenges and varies them across dates', () => {
    expect(daily('2026-12-15')).toEqual(daily('2026-12-15'))
    expect(daily('2026-12-15').board).not.toEqual(daily('2026-12-16').board)
  })
  it('keeps all dates in a leap year solvable at par through the game simulator', () => {
    for (let i = 0; i < 366; i++) {
      const date = new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(0, 10)
      const l = daily(date)
      const [origin, ...targets] = l.board.soldiers
      const [a, b, c] = targets.map((t) => ({ x: t.x - origin.x, y: t.y - origin.y }))
      const k = (c.y / c.x - a.y / a.x) / (c.x - a.x)
      const arc = a.y / a.x - k * a.x + 'x+' + k + 'x^2'
      solve(l, [arc, b.y / b.x + 'x'])
    }
  })
})
