/**
 * Two bots play complete single-round matches. The tier comparison shares
 * map seeds, seat assignments and aim-error random streams across tiers.
 * No training preview, human input, server, UI or privileged shots.
 */
import { chooseMove } from '../src/ai/search'
import { parse } from '../src/engine/parser'
import { createMatch, defaults, getSoldier, legalTurn, resolveTurn } from '../src/engine/rules'
import { simulate } from '../src/engine/simulate'
import type { Player, Tier } from '../src/engine/types'

const tiers: Tier[] = ['Rookie', 'Cadet', 'Veteran', 'Mathemagician']
const names = [
  'Professor Sine',
  'Lady Linear',
  'Step-Function Steve',
  'Dr. Delta',
  'Captain Cos',
  'Vector',
  'Ace',
  'Pascal',
]
const maps = Number(process.argv[2] || 200)
const prefix = process.argv[3] || 'PLOT-DUEL'
if (!Number.isSafeInteger(maps) || maps < 1) throw new Error('Expected a positive number of maps')
const percent = (hits: number, shots: number) => (shots ? ((100 * hits) / shots).toFixed(1) + '%' : '—')

function measure(tier: Tier) {
  let shots = 0,
    accurate = 0,
    safetyStops = 0,
    multi = 0,
    friendly = 0
  const results = names.map((name) => ({ name, shots: 0, hits: 0 }))
  const costs: number[] = []
  for (let i = 0; i < maps; i++) {
    const seed = prefix + '-' + i
    const players: Player[] = [0, 1].map((id) => ({
      name: names[(i + id * (1 + (Math.floor(i / names.length) % (names.length - 1)))) % names.length],
      id,
      team: id,
      bot: tier,
    }))
    let match = createMatch(players, { ...defaults, seed, rounds: 1, soldiers: 2, timer: 0 })
    while (match.roundWinner === null && match.turn < 100) {
      const id = match.active[0]
      const player = players[getSoldier(match, id).player]
      const start = performance.now()
      const move = chooseMove(
        match.board,
        id,
        'function',
        tier,
        player.name,
        seed + '/' + match.turn,
        false,
      )
      costs.push(performance.now() - start)
      if (!legalTurn(match, player.id, move)) throw new Error('Illegal move on ' + seed)
      const linear = parse(move.expression, move.mode).linear
      const shot = simulate(match.board, move)
      match = resolveTurn(match, [shot], { [id]: linear })
      const hits = shot.paths[0].hits
      const kills = hits.filter((h) => getSoldier(match, h.soldierId).team !== player.team).length
      const row = results.find((r) => r.name === player.name)!
      shots++
      row.shots++
      if (kills) {
        accurate++
        row.hits++
      }
      if (kills > 1) multi++
      friendly += hits.length - kills
    }
    if (match.roundWinner === null) safetyStops++
  }
  costs.sort((a, b) => a - b)
  console.log({
    tier,
    maps,
    accurate,
    shots,
    rate: percent(accurate, shots),
    multi,
    friendly,
    safetyStops,
    p95ms: +costs[Math.floor(costs.length * 0.95)].toFixed(2),
  })
  console.table(results.map((r) => ({ ...r, rate: percent(r.hits, r.shots) })))
}

console.log('Seeds', prefix + '-0', 'through', prefix + '-' + (maps - 1))
for (const tier of tiers) measure(tier)
