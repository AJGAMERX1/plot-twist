import type { Packet, Replay } from '../net/packet'
import type { Move, Player, Settings, Shot } from '../engine/types'
import {
  createMatch,
  resolveTurn,
  nextRound,
  getSoldier,
  directionFor,
  owner,
  legalTurn,
  type Match,
} from '../engine/rules'
import { parse } from '../engine/parser'
import { openingSlope } from '../engine/quick'
import { simulate } from '../engine/simulate'
import type { Level } from '../engine/levels'
import { plan } from '../ai/client'
import type { Room } from '../net/room'
import { EMOTES } from '../net/room'
import { icon } from './icons'
import { Editor, math, esc } from './editor'
import { Field, colors } from './field'
import { sound } from './audio'
import { reward, profile, save, achievements } from './profile'
import './battle.css'

export type Kind = 'quick' | 'multi' | 'training' | 'daily' | 'tutorial' | 'puzzle'
interface Actions {
  notice: (text: string) => void
  modal: (title: string, html: string, locked?: boolean) => void
  dismiss: () => void
}
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export function action(a: string, t: string, i: string, primary = false) {
  return `<button data-do="${a}" class="${primary ? 'primary' : ''}">${icon(i, 18)} ${t}</button>`
}
function short(a: string, label: string, i: string) {
  return `<button class="icon" title="${label}" aria-label="${label}" data-do="${a}">${icon(i, 21)}</button>`
}
export class Battle {
  m!: Match
  room?: Room<Packet>
  kind: Kind
  level?: Level
  field: Field
  editor: Editor
  private ui: Actions
  private deadline = 0
  private playing = false
  private timer = 0
  private pending = new Map<number, Move>()
  private locked: number[] = []
  private working = new Set<number>()
  private typing?: Move
  private revision = 0
  private showing = 0
  private clockText = ''
  private best?: Replay
  private ghosts: Record<number, Shot> = {}
  private last: Shot[] = []
  private result?: { title: string; body: string }
  private finished = false
  private handoff = false
  constructor(
    app: HTMLElement,
    kind: Kind,
    players: Player[],
    settings: Settings,
    ui: Actions,
    level?: Level,
    room?: Room<Packet>,
  ) {
    this.ui = ui
    this.kind = kind
    this.level = level
    this.room = room
    app.innerHTML = `<section id="game">
  <div class="gamebar"><div class="lefttools">${short('leave', 'Leave match', 'House')}${short('guide', 'Function guide', 'BookOpen')}</div>
  <div id="hud"></div>
  <div class="righttools">${room ? short('emote', 'Emotes', 'Smile') : short('reset', 'Restart', 'RotateCcw')}${short('settings', 'Settings', 'Settings')}</div>
  </div>
  <div id="status"><span>Connecting to host…</span></div>
  <div class="arena"><div class="stage">
  <canvas aria-label="Graph battlefield, x from minus 25 to 25 and y from minus 15 to 15" id="field"></canvas>
  <div id="handoff" hidden></div></div></div>
  <div class="controlarea"><div id="editor"></div>
  <div class="under"><button data-do="seed" id="seed" title="Copy map seed"></button><button id="feed" data-do="feed" aria-label="Shot history"></button>
  <button data-do="targets" title="Target coordinates">${icon('Crosshair', 16)} Coordinates</button></div></div></section>`
    this.field = new Field(el('field'))
    this.field.me = this.me
    this.editor = new Editor(
      el('editor'),
      (move) => {
        this.field.dir = this.editor.direction
        // Only the local player's editable draft reaches this callback. Fired paths still come from the host.
        this.field.preview =
          move && (kind === 'training' || kind === 'multi' || kind === 'quick')
            ? simulate(this.m.board, move)
            : undefined
      },
      (move) => {
        this.editor.lock(settings.volley ? 'Locked' : 'Fire')
        if (room) room.submit(move)
        else this.receive(owner(this.m, move.soldierId).id, move)
      },
    )
    this.timer = window.setInterval(() => this.tick(), 140)
    if (this.host) this.begin(createMatch(players, settings, level?.board))
  }
  get me() {
    return this.room?.me ?? 0
  }
  get host() {
    return !this.room || this.room.host
  }
  private tick() {
    if (!this.m || this.playing || this.finished) return
    const left = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000))
    if (this.deadline && left <= 0 && this.host) {
      this.fire()
      return
    }
    const label = this.deadline ? left + 's' : '∞'
    if (label !== this.clockText && el('count')) {
      el('count').textContent = this.clockText = label
      el('count').classList.toggle('low', !!this.deadline && left <= 10)
    }
  }
  destroy() {
    clearInterval(this.timer)
    this.field.dispose()
    this.revision++
    this.playing = false
    this.finished = true
  }
  private packet(): Packet {
    const p: Packet = { m: this.m, deadline: this.deadline, locked: this.locked, typing: this.typing }
    if (this.finished) {
      p.recap = this.best
      p.recent = this.last[0]
    }
    return p
  }
  private sync() {
    this.room?.publish(this.packet())
  }
  private begin(m: Match) {
    this.deadline = m.seconds ? Date.now() + m.seconds * 1000 : 0
    if (this.room) m.players = this.room.players
    this.applyTurn(m, [])
    this.sync()
    this.bots()
  }
  private applyTurn(m: Match, locked: number[]) {
    if (!this.m || this.m.round !== m.round || m.turn === 0) {
      this.last = []
      this.ghosts = {}
      this.editor.prev = {}
      if (m.round === 1) this.best = undefined
      this.ui.dismiss()
    }
    this.result = undefined
    this.finished = false
    this.field.reset()
    this.revision++
    this.m = m
    this.playing = false
    this.pending.clear()
    this.working.clear()
    this.typing = undefined
    this.locked = locked
    this.present()
    this.tick()
  }
  private canControl(id: number) {
    const p = owner(this.m, id)
    return !p.bot && (!this.room || p.id === this.me) && !this.locked.includes(id)
  }
  private present() {
    const m = this.m,
      s = m.settings
    this.showing =
      m.active.find((id) => this.canControl(id)) ??
      m.active.find((id) => !this.locked.includes(id)) ??
      m.active[0]
    const actor = getSoldier(m, this.showing),
      p = owner(m, actor.id),
      editing = this.canControl(actor.id)
    const dir = s.ffa ? (actor.x >= 0 ? -1 : 1) : directionFor(actor)
    this.field.set(m.board, actor.id, dir)
    this.field.ghost =
      this.ghosts[actor.id] ?? this.last.find((h) => owner(m, h.move.soldierId).id === p.id)
    this.editor.mount(
      s.mode,
      actor.id,
      dir,
      editing,
      s.ffa,
      editing ? (this.level?.example ?? '0') : '',
      this.level?.linear,
    )
    this.hud()
    const n = m.board.soldiers.filter((q) => q.player === p.id && q.id <= actor.id).length
    const name =
      this.kind === 'quick' && !p.bot ? 'Your turn' : p.name + (p.bot ? ' is aiming' : ' · Soldier ' + n)
    const slope =
      this.kind === 'quick' && m.round === 1 && m.turn === 0 && editing
        ? openingSlope(m.board)
        : undefined
    const status = this.level
      ? this.level.hint
      : s.volley
        ? `Volley · ${this.locked.length} / ${m.active.length} locked in · ${editing ? p.name + ' to aim' : 'Waiting for shots'}`
        : name +
          (slope !== undefined
            ? ` · Try ${slope.toFixed(1)}x and adjust the slope to aim the dashed line.`
            : editing
              ? ' · Aim from (0, 0)'
              : '')
    el('status').innerHTML =
      `<span>${esc(status)}${actor.powers.length ? ' · ' + esc(actor.powers.join(' + ')) : ''}</span>`
    el('seed').innerHTML = `${icon('Copy', 14)} ${esc(m.seed)}`
    this.feed()
    this.handoff =
      !this.level &&
      !this.room &&
      editing &&
      m.players.filter((x) => !x.bot).length > 1 &&
      (m.turn > 0 || this.locked.length > 0)
    const h = el('handoff')
    h.hidden = !this.handoff
    this.editor.root.inert = this.handoff
    if (this.handoff) {
      h.innerHTML = `<b>Pass to ${esc(p.name)}</b>${action('take', 'Take turn', 'Play', true)}`
      h.querySelector('button')!.focus()
    }
  }
  take() {
    this.handoff = false
    this.editor.root.inert = false
    el('handoff').hidden = true
    this.editor.input.focus()
    this.editor.input.select()
  }
  private hud() {
    const m = this.m
    const badge = (team: number) => {
      const people = m.players.filter((p) => p.team === team)
      const n = m.board.soldiers.filter((s) => s.team === team && s.alive).length
      const title = people.length === 1 ? people[0].name : team ? 'Red team' : 'Blue team'
      const count = people.length === 1 && people[0].bot ? people[0].bot + ' · ' : ''
      return `<div class="side s${team} ${team === getSoldier(m, this.showing).team ? 'current' : ''}"><img src="./${team ? 'red' : 'blue'}.png" alt=""><div><b>${esc(title)}</b><small>${count}${team ? '◆' : '●'} ${n} left</small></div><strong>${m.score[team]}</strong></div>`
    }
    const center = this.level
      ? `${esc(this.level.title)} · ${m.turn} shot${m.turn === 1 ? '' : 's'} · Par ${this.level.par}`
      : m.round > m.settings.rounds
        ? `Tiebreak ${m.round - m.settings.rounds}`
        : `Round ${m.round} / ${m.settings.rounds}`
    const clock = `<div class="clock"><span>${center}</span><b>${icon('Timer', 17)}<span id="count"></span></b></div>`
    const seat = m.players.find((p) => p.id === this.me)
    el('hud').innerHTML = m.settings.ffa
      ? `<div class="ffarow">${m.players.map((p) => `<b style="border-color:${colors[p.team]}">${p.id === this.me ? 'You' : 'P' + (p.id + 1)} · ${m.score[p.team]}</b>`).join('')}</div>${clock}`
      : badge(0) + clock + badge(1)
    if (this.room && seat) el('hud').title = 'You are ' + seat.name
    this.clockText = ''
  }
  private feed() {
    const last = this.last[0]
    el('feed').innerHTML = last
      ? `${icon('Zap', 15)} ${esc(owner(this.m, last.move.soldierId).name)} ${math(last.move)} ${last.paths.flatMap((p) => p.hits).some((h) => !h.shielded) ? ' · HIT' : ''}`
      : 'Shot history'
  }
  log() {
    return this.last.length
      ? this.last
          .map((s) => {
            const hits = s.paths
              .flatMap((p) => p.hits)
              .map((h) => esc(owner(this.m, h.soldierId).name) + (h.shielded ? ' blocked' : ''))
            return `<div class="logrow"><b>${esc(owner(this.m, s.move.soldierId).name)} → ${hits.join(', ') || 'Miss'}</b><div>${math(s.move)}</div></div>`
          })
          .join('')
      : '<p>No shots yet.</p>'
  }
  targets() {
    const a = getSoldier(this.m, this.editor.id)
    return (
      '<p>Forward distance and height from your soldier. Positive height points up.</p>' +
      this.m.board.soldiers
        .filter((s) => s.alive && s.id !== a.id)
        .map(
          (s) =>
            `<p>${s.team === a.team ? 'Ally' : 'Target'} · ${esc(owner(this.m, s.id).name)} &nbsp; <code>(${((s.x - a.x) * this.field.dir).toFixed(2)}, ${(s.y - a.y).toFixed(2)})</code></p>`,
        )
        .join('')
    )
  }
  private bots() {
    if (this.finished || this.playing || !this.host) return
    const m = this.m,
      rev = this.revision
    for (const id of m.active) {
      const p = owner(m, id)
      if (!p.bot || this.working.has(id) || this.pending.has(id)) continue
      this.working.add(id)
      const valid = () =>
        this.revision === rev && !this.playing && !!owner(m, id).bot && !this.pending.has(id)
      void plan(
        m.board,
        id,
        m.settings.mode,
        p.bot,
        p.name,
        m.seed + '/' + m.turn + '/' + id,
        m.settings.ffa,
      ).then((move) => {
        if (!valid()) return
        if (!m.settings.volley) {
          this.typing = move
          this.sync()
          this.type(move)
        }
        window.setTimeout(
          () => {
            if (valid()) this.receive(p.id, move)
          },
          1180 + Math.min(1970, move.expression.length * 57),
        )
      })
    }
  }
  private type(move: Move) {
    const rev = this.revision
    let cursor = 0
    const next = () => {
      if (
        this.revision !== rev ||
        this.playing ||
        this.showing !== move.soldierId ||
        !owner(this.m, move.soldierId).bot
      )
        return
      this.editor.write(move.expression.slice(0, ++cursor))
      if (cursor % 2) sound.play('type')
      if (cursor < move.expression.length) setTimeout(next, Math.min(57, 1900 / move.expression.length))
    }
    setTimeout(next, 700)
  }
  roster() {
    if (!this.room || !this.m) return
    const old = this.m.players
    this.m.players = this.room.players
    for (const p of this.m.players) {
      const q = old.find((f) => f.id === p.id)
      if (!!q?.disconnected !== !!p.disconnected) {
        this.ui.notice(p.name + (p.disconnected ? ' disconnected. A bot is taking over.' : ' rejoined.'))
        for (const s of this.m.board.soldiers) if (s.player === p.id) this.working.delete(s.id)
      }
    }
    if (!this.playing && !this.finished && this.host) {
      if (!owner(this.m, this.showing).bot) this.typing = undefined
      if (!this.canControl(this.showing) && !this.locked.includes(this.showing)) this.present()
      else this.hud()
      this.sync()
      this.bots()
    }
  }
  state(p: Packet) {
    if (this.host) return
    // A reconnect can receive the cached pre-reconnect packet before the fresh snapshot.
    // The live room roster is the authority for who gets the keyboard.
    const players = this.room!.players
    if (p.m.players.some((p) => !players.some((q) => p.id === q.id && q.team === p.team))) return
    p.m.players = players
    if (p.next) p.next.players = p.m.players
    if (p.typing && !p.m.players.find((q) => q.id === getSoldier(p.m, p.typing!.soldierId)?.player)?.bot)
      p.typing = undefined
    this.deadline = p.deadline
    if (p.shots && p.next) {
      if (!this.m || this.m.turn !== p.m.turn || this.m.round !== p.m.round) this.applyTurn(p.m, [])
      this.m = p.m
      this.animate(p.shots, p.next)
      return
    }
    if (this.playing || this.finished) this.field.reset()
    if (p.m.roundWinner !== null) {
      if (!this.finished) {
        const resumed = !this.m
        this.m = p.m
        this.best = p.recap ?? this.best
        if (resumed && p.recent) {
          this.last = [p.recent]
          this.showing = p.recent.move.soldierId
          this.editor.mount(
            p.m.settings.mode,
            this.showing,
            p.recent.move.direction,
            false,
            p.m.settings.ffa,
            p.recent.move.expression,
          )
          el('seed').textContent = p.m.seed
        }
        this.endRound(resumed)
      }
      return
    }
    if (
      this.playing ||
      !this.m ||
      this.finished ||
      this.m.round !== p.m.round ||
      this.m.turn !== p.m.turn
    ) {
      this.applyTurn(p.m, p.locked)
    } else {
      this.m = p.m
      this.locked = p.locked
      if (this.locked.includes(this.showing)) this.editor.lock('Locked')
      else if (this.canControl(this.showing) && this.editor.disabled) this.present()
      else this.hud()
      if (this.m.settings.volley)
        el('status').innerHTML =
          `<span>Volley · ${this.locked.length} / ${this.m.active.length} locked in · ${this.canControl(this.showing) ? esc(owner(this.m, this.showing).name) + ' to aim' : 'Waiting for shots'}</span>`
    }
    if (p.typing && !this.typing) {
      this.typing = p.typing
      this.type(p.typing)
    }
  }
  receive(pid: number, move: Move) {
    if (
      !this.host ||
      this.playing ||
      this.finished ||
      !legalTurn(this.m, pid, move) ||
      this.pending.has(move.soldierId)
    )
      return
    if (this.deadline && Date.now() > this.deadline) {
      this.fire()
      return
    }
    try {
      const f = parse(move.expression, move.mode)
      if (this.level?.linear && !f.linear) return
    } catch {
      return
    }
    this.pending.set(move.soldierId, move)
    this.locked.push(move.soldierId)
    if (this.pending.size === this.m.active.length) this.fire()
    else {
      this.sync()
      if (this.locked.includes(this.showing)) this.present()
      else if (this.m.settings.volley)
        el('status').innerHTML =
          `<span>Volley · ${this.locked.length} / ${this.m.active.length} locked in · ${this.canControl(this.showing) ? esc(owner(this.m, this.showing).name) + ' to aim' : 'Waiting for shots'}</span>`
    }
  }
  private fire() {
    const m = this.m,
      linear: Record<number, boolean> = {}
    const shots = m.active.flatMap((id) => {
      const move = this.pending.get(id)
      if (!move) return []
      linear[id] = parse(move.expression, move.mode).linear
      return [simulate(m.board, move)]
    })
    const next = resolveTurn(m, shots, linear)
    if (this.level && next.roundWinner === null) {
      next.active = [0]
      if (this.level.limit && next.turn >= this.level.limit) next.winner = next.roundWinner = 1
    }
    this.room?.publish({ ...this.packet(), shots, next })
    this.animate(shots, next)
  }
  private animate(shots: Shot[], next: Match) {
    this.playing = true
    this.revision++
    this.editor.lock('Firing')
    el('handoff').hidden = true
    if (!shots.length) this.ui.notice('Time’s up. Turn passed.')
    else
      this.editor.write(
        (shots.find((s) => s.move.soldierId === this.editor.id) ?? shots[0]).move.expression,
      )
    for (const shot of shots) {
      const id = shot.move.soldierId
      ;(this.editor.prev[id] ??= []).push(shot.move.expression)
      this.ghosts[id] = shot
      const score = shot.paths.reduce(
        (a, p) =>
          a +
          p.hits.filter(
            (h) => !h.shielded && getSoldier(this.m, h.soldierId).team !== getSoldier(this.m, id).team,
          ).length *
            500 +
          p.length,
        0,
      )
      if (!this.best || score > this.best.score) this.best = { score, shot, board: this.m.board }
    }
    this.last = [...shots, ...this.last].slice(0, 30)
    if (shots.length) el('feed').innerHTML = icon('Zap', 15) + math(shots[0].move)
    el('status').innerHTML =
      `<span>${shots.length > 1 ? 'Volley!' : shots.length ? 'Shot in flight' : 'Time’s up'}</span>`
    const finish = () => {
      this.feed()
      this.playing = false
      if (next.roundWinner !== null) {
        this.m = next
        this.endRound()
        if (this.host) {
          this.deadline = 0
          this.sync()
        }
      } else if (this.host) this.begin(next)
      else {
        this.field.set(next.board, next.active[0], directionFor(getSoldier(next, next.active[0])))
        this.editor.lock('Wait')
      }
    }
    if (shots.length) this.field.animate(shots, finish)
    else finish()
  }
  next() {
    if (this.host && this.finished && this.m.winner === null) this.begin(nextRound(this.m))
  }
  rematch() {
    if (!this.host) return
    this.ui.dismiss()
    this.field.reset()
    this.begin(createMatch(this.room?.players ?? this.m.players, this.m.settings, this.level?.board))
  }
  private endRound(resumed = false) {
    const m = this.m
    this.playing = false
    this.finished = true
    this.revision++
    this.field.set(m.board, this.showing, 1)
    this.hud()
    el('count').textContent = 'Done'
    this.feed()
    this.field.ghost = undefined
    el('status').innerHTML = '<span>Round complete</span>'
    const over = m.winner !== null
    const id = over ? m.winner! : m.roundWinner!
    const team = m.players.find((p) => p.id === this.me)?.team ?? 0
    const victory = id === team
    const name = m.settings.ffa ? m.players.find((p) => p.team === id)?.name : id === 0 ? 'Blue' : 'Red'
    const s = m.stats[this.me] ?? m.stats[m.players[0].id]
    const human = m.players.some((p) => !p.bot && p.id === this.me)
    const stats = `<div class="metrics">${[
      [s.kills, 'Kills'],
      [Math.round((100 * s.accurate) / Math.max(1, s.shots)) + '%', 'Accuracy'],
      [s.longest.toFixed(1), 'Longest shot'],
      [s.multi, 'Multi-kills'],
    ]
      .map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`)
      .join('')}</div>`
    let title = id < 0 ? 'Round drawn' : name + (over ? ' wins!' : ' takes the round')
    if (over && !this.level && this.kind !== 'multi') title = victory ? 'Victory!' : 'Defeat'
    if (this.level) title = victory ? 'Targets cleared!' : 'Out of shots'
    let body = this.level
      ? `<p>${esc(this.level.title)} · ${s.shots} shot${s.shots === 1 ? '' : 's'} · Par ${this.level.par}</p>`
      : `<p>Round ${m.round} &nbsp; · &nbsp; ${Object.values(m.score).join(' – ')}</p>`
    if (this.level && victory) {
      const k = this.level.seed
      profile.best[k] = Math.min(s.shots, profile.best[k] ?? Infinity)
      save()
    }
    if (over) {
      if (this.kind === 'multi') {
        body +=
          '<b>' +
          esc((m.players.find((p) => p.id === this.me) ?? m.players[0]).name) +
          ' · Match stats</b>'
      }
      body += stats
      if (!resumed && human && this.kind !== 'training' && (victory || !this.level)) {
        const { xp, badges } = reward(s, victory, this.kind === 'daily')
        body += `<p class="earned">+${xp} XP${badges.map((b) => ' · ' + achievements[b][0]).join('')}</p>`
      }
      if (victory) sound.play('win')
      if (this.best)
        body += `<div class="best">${action('replay', 'Shot of the Match', 'Play')}<div>${math(this.best.shot.move)}</div></div>`
      if (this.kind === 'daily' && victory) body += action('share', 'Copy result', 'Copy')
    }
    const advance = victory && this.level && (this.kind === 'tutorial' || this.kind === 'puzzle')
    body +=
      '<div class="endactions">' +
      action(
        this.kind === 'multi' && this.host ? 'lobby' : 'home',
        this.kind === 'multi' && this.host ? 'Lobby' : 'Home',
        'House',
      ) +
      (this.host
        ? action(
            !over ? 'next' : advance ? 'advance' : 'rematch',
            !over ? 'Next round' : advance ? 'Continue' : this.level ? 'Try again' : 'Rematch',
            !over || advance ? 'ArrowRight' : 'RotateCcw',
            true,
          )
        : '<span>Waiting for host…</span>') +
      '</div>'
    this.result = { title, body }
    this.ui.modal(title, body, true)
  }
  replay() {
    if (!this.best || !this.finished) return
    const { board, shot } = this.best
    this.ui.dismiss()
    this.field.set(board, shot.move.soldierId, shot.move.direction)
    el('status').innerHTML = '<span>Shot of the Match</span>'
    this.field.animate([shot], () => {
      if (!this.result) return
      this.field.set(this.m.board, this.showing, 1)
      this.ui.modal(this.result.title, this.result.body, true)
    })
  }
  emotes() {
    return EMOTES.map((e, i) => action('emote' + i, e, 'Smile')).join(' ')
  }
}
