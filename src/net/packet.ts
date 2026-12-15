import { parse } from '../engine/parser'
import type { Match } from '../engine/rules'
import type { Board, Move, Point, Shot } from '../engine/types'

export interface Replay {
  board: Board
  shot: Shot
  score: number
}
export interface Packet {
  m: Match
  deadline: number
  locked: number[]
  shots?: Shot[]
  next?: Match
  typing?: Move
  recap?: Replay
  recent?: Shot
}
const inRange = (n: number, lo: number, hi: number) => Number.isFinite(n) && n >= lo && n <= hi
const id = (n: number, max = 31) => Number.isInteger(n) && inRange(n, 0, max)
const point = (p: Point) => inRange(p.x, -25.01, 25.01) && inRange(p.y, -15.01, 15.01)
const integer = (n: number) => Number.isSafeInteger(n) && n >= 0
function validBoard(b: Board, m: Match) {
  return (
    Array.isArray(b.soldiers) &&
    b.soldiers.length >= 2 &&
    b.soldiers.length <= 32 &&
    b.soldiers.every(
      (s, i) =>
        s.id === i &&
        point(s) &&
        typeof s.alive === 'boolean' &&
        m.players.some((p) => p.id === s.player && p.team === s.team) &&
        Array.isArray(s.powers) &&
        s.powers.length <= 5 &&
        s.powers.every((k) => ['time', 'pierce', 'mega', 'twin', 'shield'].includes(k)),
    ) &&
    Array.isArray(b.obstacles) &&
    b.obstacles.length <= 32 &&
    Array.isArray(b.craters) &&
    b.craters.length <= 10000 &&
    [...b.obstacles, ...b.craters].every((c) => point(c) && inRange(c.r, 0.001, 10)) &&
    Array.isArray(b.pickups) &&
    b.pickups.length <= 8 &&
    b.pickups.every((p) => point(p) && id(p.id, 7))
  )
}
function validMatch(m: Match) {
  return (
    m &&
    Array.isArray(m.players) &&
    m.players.length >= 2 &&
    m.players.length <= 8 &&
    m.players.every((p) => {
      if (
        !id(p.id, 7) ||
        !id(p.team, 7) ||
        typeof p.name !== 'string' ||
        p.name.length > 48 ||
        !integer(m.score[p.team])
      )
        return false
      const s = m.stats[p.id]
      return [s.shots, s.accurate, s.kills, s.multi].every(integer) && inRange(s.longest, 0, 201)
    }) &&
    Object.values(m.score).length <= 8 &&
    Object.values(m.score).every(integer) &&
    id(m.settings.rounds, 99) &&
    ['function', 'first', 'second', 'parametric'].includes(m.settings.mode) &&
    (m.winner === null || id(m.winner, 7)) &&
    (m.roundWinner === null || m.roundWinner === -1 || id(m.roundWinner, 7)) &&
    validBoard(m.board, m) &&
    Array.isArray(m.active) &&
    m.active.length <= 8 &&
    (m.active.length > 0 || m.roundWinner !== null) &&
    m.active.every((n) => id(n) && !!m.board.soldiers[n]) &&
    typeof m.seed === 'string' &&
    m.seed.length <= 240 &&
    integer(m.round) &&
    integer(m.turn) &&
    integer(m.seconds)
  )
}
function validShot(s: Shot, b: Board) {
  if (!id(s.move.soldierId) || !b.soldiers[s.move.soldierId] || Math.abs(s.move.direction) !== 1)
    return false
  parse(s.move.expression, s.move.mode)
  return (
    Array.isArray(s.paths) &&
    s.paths.length >= 1 &&
    s.paths.length <= 2 &&
    s.paths.every(
      (path) =>
        Array.isArray(path.points) &&
        path.points.length > 0 &&
        path.points.length <= 2400 &&
        path.points.every(point) &&
        inRange(path.length, 0, 201) &&
        Array.isArray(path.hits) &&
        path.hits.length <= 32 &&
        path.hits.every(
          (h) => point(h) && id(h.soldierId) && !!b.soldiers[h.soldierId] && inRange(h.distance, 0, 201),
        ) &&
        inRange(path.closest, 0, 60) &&
        Array.isArray(path.pickups) &&
        path.pickups.length <= 8 &&
        (!path.crater || point(path.crater)),
    )
  )
}
// Validate on receipt. Geometry in these packets is only read for drawing, never recomputed.
export function validPacket(data: unknown) {
  try {
    const p = data as Packet
    if (!validMatch(p.m) || !Array.isArray(p.locked) || p.locked.length > 8 || !integer(p.deadline))
      return false
    if (p.typing) parse(p.typing.expression, p.typing.mode)
    if (p.recent && !validShot(p.recent, p.m.board)) return false
    if (
      p.recap &&
      (!validBoard(p.recap.board, p.m) ||
        !validShot(p.recap.shot, p.recap.board) ||
        !Number.isFinite(p.recap.score))
    )
      return false
    if (p.shots === undefined) return p.next === undefined
    if (!p.next || !validMatch(p.next) || !Array.isArray(p.shots) || p.shots.length > 8) return false
    return p.shots.every((s) => p.m.active.includes(s.move.soldierId) && validShot(s, p.m.board))
  } catch {
    return false
  }
}
