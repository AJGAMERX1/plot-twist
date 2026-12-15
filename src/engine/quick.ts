import { generateMap } from './map'
import { defaults } from './rules'
import { simulate } from './simulate'
import type { Board, Player } from './types'

// Find a safe first shot without fixing anyone’s spawn. The hint rounds the
// slope to one decimal so players can refine their aim with the preview.
export function openingSlope(board: Board): number | undefined {
  const shooter = board.soldiers[0]
  for (const target of board.soldiers) {
    if (target.team === shooter.team) continue
    const slope = Number(((target.y - shooter.y) / (target.x - shooter.x)).toFixed(2))
    if (Math.abs(slope) < 0.06 || Math.abs(slope) > 0.85) continue
    const { paths } = simulate(board, {
      soldierId: shooter.id,
      mode: 'function',
      direction: 1,
      expression: slope + 'x',
    })
    const hits = paths[0].hits
    if (
      hits.some((h) => h.soldierId === target.id) &&
      hits.every((h) => board.soldiers[h.soldierId].team !== shooter.team)
    )
      return slope
  }
}

// Pick a regular, shareable seed. Subsequent rounds use the normal generator
// without an opening constraint. Cap the search even if map rules change.
export function quickSeed(key: string, players: Player[]) {
  const base = 'QM-' + key
  for (let i = 0; i < 48; i++) {
    const candidate = i === 0 ? base : base + '.' + i
    const board = generateMap(
      candidate,
      players,
      defaults.soldiers,
      defaults.ffa,
      defaults.pickups,
      defaults.friendlyFire,
    )
    if (openingSlope(board) !== undefined) return candidate
  }
  return base
}
