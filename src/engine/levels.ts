import { distance, rng, soldier } from './map'
import type { Board, Circle, Player, Point } from './types'

export interface Level {
  title: string
  hint: string
  par: number
  linear?: boolean
  limit?: number
  example?: string
  board: Board
  seed: string
}

const human: Player = { id: 0, team: 0, name: 'You', bot: null }
const dummy: Player = { id: 1, team: 1, name: 'Targets', bot: null }
type XY = [number, number]
type Disk = [number, number, number]

function range(start: XY, marks: XY[], walls: Disk[] = []): Board {
  return {
    soldiers: [soldier(0, human, ...start), ...marks.map((p, i) => soldier(i + 1, dummy, ...p))],
    obstacles: walls.map(([x, y, r]) => ({ x, y, r })),
    craters: [],
    pickups: [],
    friendlyFire: true,
  }
}

export const tutorials: Level[] = [
  {
    seed: 'LESSON-1',
    title: 'Straight ahead',
    par: 1,
    example: '0',
    hint: 'Your soldier is the origin. Fire y = 0 to hit the target at the same height.',
    board: range(
      [-18, -2],
      [[14, -2]],
      [
        [-19, 8, 2.5],
        [-10, -9, 3.1],
        [-3, 6, 3.7],
        [5, -10, 2.2],
        [11, 9, 1.8],
        [20, 5, 3.3],
      ],
    ),
  },
  {
    seed: 'LESSON-2',
    title: 'On the rise',
    par: 1,
    example: '0.5x',
    hint: 'The target is 30 across and 15 up. Fire y = 0.5x to rise 1 for every 2 across.',
    board: range(
      [-18, -8],
      [[12, 7]],
      [
        [-19, 6, 3.2],
        [-8, 8, 2.4],
        [-3, -9, 4.2],
        [5, 11, 2.1],
        [10, -4, 3.3],
        [20, -9, 2.6],
      ],
    ),
  },
  {
    seed: 'LESSON-3',
    title: 'Hop the wall',
    par: 1,
    example: '8/(1+e^(-2(x-9)))',
    hint: 'This smooth step climbs 8 units near x = 9. Fire to hop the wall and level out.',
    board: range(
      [-18, -5],
      [[14, 3]],
      [
        [-18, 8, 3],
        [-12, -11, 2],
        [-2, -5, 4.6],
        [1, 11, 2.5],
        [9, -9, 2.6],
        [19, -5, 3.8],
      ],
    ),
  },
]

export const puzzles: Level[] = [
  {
    seed: 'PUZZLE-1',
    title: 'Triple take',
    par: 1,
    limit: 1,
    linear: true,
    hint: 'Lines only. Hit all three in one shot. Divide the rise by the run.',
    board: range(
      [-20, -6],
      [
        [4, 0],
        [12, 2],
        [20, 4],
      ],
      [
        [-18, 6, 3.4],
        [-11, -11, 2],
        [-6, 4, 3.7],
        [0, -8, 3],
        [9, 10, 3],
        [17, -6, 4],
      ],
    ),
  },
  {
    seed: 'PUZZLE-2',
    title: 'Punch through',
    par: 3,
    linear: true,
    hint: 'Lines only. Drill a hole, fire through it, then find the low target.',
    board: range(
      [-19, 1],
      [
        [9, 1],
        [17, 1],
        [11, -8],
      ],
      [
        [-19, -10, 2],
        [-11, 9, 3.6],
        [-2, 1, 1.08],
        [-2, -10, 2.5],
        [5, 8, 2.8],
        [19, -6, 3.5],
      ],
    ),
  },
  {
    seed: 'PUZZLE-3',
    title: 'The high arc',
    par: 1,
    limit: 2,
    hint: 'Try a parabola that peaks 16 units up at x = 20 and lands at x = 40.',
    board: range(
      [-20, -8],
      [
        [5, 7],
        [10, 4],
        [20, -8],
      ],
      [
        [-19, 9, 2.7],
        [-11, -6, 3.6],
        [-3, 1, 4.1],
        [0, 12, 2.3],
        [9, -6, 3.6],
        [18, 9, 4.3],
      ],
    ),
  },
  {
    seed: 'PUZZLE-4',
    title: 'Bell curve',
    par: 1,
    limit: 1,
    hint: 'One shot. Center a bump at x = 29. Its peak needs to be 9 units high.',
    board: range(
      [-20, -5],
      [
        [1, -5],
        [9, 4],
        [17, -5],
      ],
      [
        [-17, 5, 4],
        [-8, -11, 2.5],
        [-3, 5, 2.8],
        [9, -5, 3.5],
        [10, 12, 2.1],
        [20, 6, 3.1],
      ],
    ),
  },
  {
    seed: 'PUZZLE-5',
    title: 'Standing wave',
    par: 1,
    limit: 1,
    hint: 'One wave, four hits. The peaks are 12 units apart and 6 units high.',
    board: range(
      [-20, 0],
      [
        [1, -6],
        [7, 6],
        [13, -6],
        [19, 6],
      ],
      [
        [-17, -6, 2.8],
        [-11, 6, 2.8],
        [-5, -6, 2.8],
        [1, 6, 2.8],
        [7, -6, 2.8],
        [13, 6, 2.8],
        [19, -6, 2.8],
      ],
    ),
  },
  {
    seed: 'PUZZLE-6',
    title: 'Switchback',
    par: 1,
    limit: 1,
    hint: 'Climb 15 units before the first wall. Subtract a second step just after x = 26.',
    board: range(
      [-20, -8],
      [
        [2, 7],
        [6, 7],
        [19, -8],
      ],
      [
        [-19, 8, 2.3],
        [-8, -11, 3.3],
        [-8, -5, 3.3],
        [-8, 1, 3.3],
        [1, -8, 3.5],
        [13, 11, 3.3],
        [13, 5, 3.3],
        [13, -1, 3.3],
        [21, 5, 2],
      ],
    ),
  },
]

// Keep a corridor around the intended paths, with room for small aim errors.
// Other solutions, including a better-than-par single shot, are always fair.
function scatter(board: Board, random: () => number, lanes: ((x: number) => number)[]) {
  const start = board.soldiers[0]
  const clear: Point[] = []
  for (const y of lanes)
    for (let x = 0; x <= 42; x += 0.5) {
      clear.push({ x: start.x + x, y: start.y + y(x) })
    }
  for (let trial = 0; trial < 300 && board.obstacles.length < 9; trial++) {
    const c: Circle = { x: random() * 42 - 21, y: random() * 24 - 12, r: 1.35 + random() * 2.2 }
    if (board.soldiers.some((s) => distance(c, s) < c.r + 2.5)) continue
    if (board.obstacles.some((w) => distance(c, w) < c.r + w.r + 0.6)) continue
    if (clear.some((p) => distance(c, p) < c.r + 1.1)) continue
    board.obstacles.push(c)
  }
}

export function daily(date: string): Level {
  const seed = 'DAILY-' + date
  const random = rng(seed)
  const roll = (lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1))
  const sign = random() < 0.5 ? -1 : 1
  const y = roll(-2, 2)
  const a = roll(22, 25),
    b = roll(30, 33),
    c = roll(37, 41)
  const p = sign * roll(6, 10),
    q = -sign * roll(4, 10),
    r = sign * roll(1, 5)
  const board = range(
    [-20, y],
    [
      [a - 20, y + p],
      [b - 20, y + q],
      [c - 20, y + r],
    ],
  )
  // A quadratic through the origin and the outer targets leaves the
  // middle one on a separate straight lane.
  const k = (r / c - p / a) / (c - a)
  scatter(board, random, [(x) => x * (p / a + k * (x - a)), (x) => (q * x) / b])
  return {
    seed,
    board,
    title: 'Daily Challenge',
    par: 2,
    hint: 'An arc through the outer targets and a line through the middle will make par.',
  }
}

export function training(seed: string): Level {
  const board = range(
    [-19, -5],
    [
      [5, -5],
      [9, 9],
      [13, -9],
      [19, 2],
    ],
  )
  scatter(board, rng(seed), [() => 0, (x) => x / 2])
  return {
    seed,
    board,
    title: 'Training',
    par: 4,
    hint: 'Try 0 or 0.5x, then use the live preview to bend a shot toward the other targets.',
  }
}
