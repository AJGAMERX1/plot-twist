import type { Player, Board, Settings, Shot, Soldier, Move } from './types'
import { generateMap } from './map'
export const defaults: Settings = {
  mode: 'function',
  timer: 60,
  soldiers: 2,
  rounds: 3,
  friendlyFire: true,
  ffa: false,
  volley: false,
  pickups: false,
  sudden: false,
  seed: 'ORBIT',
}
export interface Stats {
  shots: number
  accurate: number
  kills: number
  multi: number
  longest: number
  linear: boolean
  asymptote: boolean
}
export interface Match {
  board: Board
  players: Player[]
  settings: Settings
  seed: string
  round: number
  turn: number
  active: number[]
  score: Record<number, number>
  stats: Record<number, Stats>
  lastTeam: number
  lastPlayer: Record<number, number>
  lastSoldier: Record<number, number>
  roundWinner: number | null
  winner: number | null
  seconds: number
}
export function createMatch(players: Player[], settings: Settings, board?: Board): Match {
  const score: Record<number, number> = {},
    stats: Record<number, Stats> = {}
  for (const p of players) {
    score[p.team] = 0
    stats[p.id] = {
      shots: 0,
      accurate: 0,
      kills: 0,
      multi: 0,
      longest: 0,
      linear: true,
      asymptote: false,
    }
  }
  const m: Match = {
    players,
    settings,
    score,
    stats,
    round: 1,
    turn: 0,
    seed: settings.seed,
    board: board ?? mapFor(players, settings, settings.seed),
    active: [],
    lastTeam: -1,
    lastPlayer: {},
    lastSoldier: {},
    roundWinner: null,
    winner: null,
    seconds: settings.timer,
  }
  chooseActive(m)
  return m
}
const mapFor = (players: Player[], s: Settings, seed: string) =>
  generateMap(seed, players, s.soldiers, s.ffa, s.pickups, s.friendlyFire)
export function nextRound(prev: Match) {
  const m = createMatch(prev.players, prev.settings)
  m.round = prev.round + 1
  m.seed = m.settings.seed + '-' + m.round
  m.board = mapFor(m.players, m.settings, m.seed)
  m.score = { ...prev.score }
  m.stats = structuredClone(prev.stats)
  const teams = Object.keys(m.score).map(Number)
  m.lastTeam = teams[(m.round - 2) % teams.length]
  chooseActive(m)
  return m
}
export function getSoldier(m: Match, id: number) {
  return m.board.soldiers.find((s) => s.id === id)!
}
export function owner(m: Match, id: number) {
  return m.players.find((p) => p.id === getSoldier(m, id).player)!
}
export const directionFor = (s: Soldier): 1 | -1 => (s.team === 0 ? 1 : -1)
function next(ids: number[], last = -1) {
  return ids.find((id) => id > last) ?? ids[0]
}
function chooseActive(m: Match) {
  const { settings, board } = m
  const live = board.soldiers.filter((s) => s.alive)
  const teams = [...new Set(live.map((s) => s.team))].sort((a, b) => a - b)
  const activeTeam = next(teams, m.lastTeam)
  const available = m.players.filter((p) => live.some((s) => s.player === p.id))
  const turnPlayer = next(
    available.filter((p) => p.team === activeTeam).map((p) => p.id),
    m.lastPlayer[activeTeam],
  )
  const chosen = settings.volley ? available : available.filter((p) => p.id === turnPlayer)
  m.active = chosen.map((p) =>
    next(
      live.filter((s) => s.player === p.id).map((s) => s.id),
      m.lastSoldier[p.id],
    ),
  )
  m.seconds = settings.timer
    ? Math.max(Math.min(10, settings.timer), settings.timer - (settings.sudden ? 3 * m.turn : 0))
    : 0
  if (m.seconds && m.active.some((id) => getSoldier(m, id).powers.includes('time'))) m.seconds += 15
}
export function legalTurn(m: Match, playerId: number, move: Move) {
  return (
    m.roundWinner === null &&
    m.active.includes(move.soldierId) &&
    owner(m, move.soldierId).id === playerId &&
    move.mode === m.settings.mode &&
    (move.direction === 1 || move.direction === -1) &&
    (m.settings.ffa || move.direction === directionFor(getSoldier(m, move.soldierId))) &&
    typeof move.expression === 'string' &&
    move.expression.length <= 208
  )
}
// All paths in a volley are traced against the unchanged starting board.
// Resolve overlaps in seat order, crediting each victim and pickup only once.
export function resolveTurn(
  previous: Match,
  shots: Shot[],
  linear: Record<number, boolean> = {},
): Match {
  const m = structuredClone(previous)
  const b = m.board
  const consumed = new Set<number>()
  for (const id of m.active) {
    const s = getSoldier(m, id)
    m.lastPlayer[s.team] = s.player
    m.lastSoldier[s.player] = id
    m.lastTeam = s.team
    s.powers = s.powers.filter((p) => p !== 'time')
  }
  for (const id of m.active) {
    const shot = shots.find((s) => s.move.soldierId === id)
    if (!shot) continue
    const s = getSoldier(m, id),
      stats = m.stats[s.player]
    s.powers = []
    stats.shots++
    stats.linear &&= !!linear[id]
    let kills = 0
    for (const path of shot.paths) {
      if (path.crater) b.craters.push(path.crater)
      for (const hit of path.hits) {
        const victim = getSoldier(m, hit.soldierId)
        if (!victim.alive) continue
        if (hit.shielded) {
          victim.shield = false
          continue
        }
        victim.alive = false
        if (victim.team !== s.team) {
          kills++
          stats.longest = Math.max(stats.longest, hit.distance)
          if (path.stop === 'break' || /tan\(|\/\s*\(?\s*x/.test(shot.move.expression))
            stats.asymptote = true
        }
      }
      for (const index of path.pickups) {
        const p = b.pickups.find((p) => p.id === index)
        if (!p || consumed.has(index)) continue
        consumed.add(index)
        if (p.type === 'shield') s.shield = true
        else s.powers.push(p.type)
      }
    }
    stats.kills += kills
    if (kills > 0) stats.accurate++
    if (kills > 1) stats.multi++
  }
  b.pickups = b.pickups.filter((p) => !consumed.has(p.id))
  m.turn++
  const teams = [...new Set(b.soldiers.filter((s) => s.alive).map((s) => s.team))]
  if (teams.length < 2) {
    m.active = []
    m.roundWinner = teams[0] ?? -1
    if (m.roundWinner >= 0) m.score[m.roundWinner]++
    const leader = Math.max(...Object.values(m.score))
    const leaders = Object.keys(m.score)
      .map(Number)
      .filter((t) => m.score[t] === leader)
    if (leader > m.settings.rounds / 2 || (m.round >= m.settings.rounds && leaders.length === 1))
      m.winner = leaders[0]
  } else chooseActive(m)
  return m
}
