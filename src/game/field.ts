import type { Board, Point, Path, Shot, Soldier } from '../engine/types'
import { rng } from '../engine/map'
import { profile as pref, skins, trails } from './profile'
import { sound } from './audio'
export const colors = [
  '#0486ee',
  '#f44230',
  '#8d45e9',
  '#079578',
  '#be5312',
  '#d52681',
  '#53710c',
  '#505673',
]
const ink = '#14263f'
const U = 24,
  X = (x: number) => 600 + x * U,
  Y = (y: number) => 360 - y * U
const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x))
type Pen = CanvasRenderingContext2D
const tau = 2 * Math.PI
const images = ['blue', 'red'].map((c) => {
  const i = new Image()
  i.src = './' + c + '.png'
  return i
})
function disk(
  ctx: Pen,
  x: number,
  y: number,
  r: number,
  fill: string | CanvasGradient,
  edge?: string,
  width = 2,
) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, tau)
  ctx.fillStyle = fill
  ctx.fill()
  if (edge) {
    ctx.strokeStyle = edge
    ctx.lineWidth = width
    ctx.stroke()
  }
}
function segment(ctx: Pen, x: number, y: number, u: number, v: number, color: string, width = 1) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(u, v)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}
const paper = [
  ['#fcfdf9', '#aecfe56e', '#92b7d68a', '#5881a2', '#243855', '#101935'],
  ['#193e34', '#92cbaa29', '#92cbaa59', '#e0fdec', '#8aafa6', '#537f72'],
  ['#12407f', '#a5dcff21', '#95d9ff61', '#a9deff', '#58b0e2', '#2265a3'],
  ['#120e29', '#9573f42c', '#a179ff55', '#c2aeff', '#9046f0', '#361b75'],
]
// Grid and subtractive terrain are rasterized once per board change, off the animation loop.
function landscape(ctx: Pen, board: Board) {
  const [bg, minor, major, axis, high, low] = paper[pref.theme]
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 1200, 720)
  ctx.font = '600 15px "Nunito Sans Variable"'
  ctx.fillStyle = axis
  for (let i = -25; i <= 25; i++) {
    const color = i === 0 ? axis : i % 5 ? minor : major
    const thick = i === 0 ? 2.2 : i % 5 ? 1 : 1.7
    segment(ctx, X(i), 0, X(i), 720, color, thick)
    if (Math.abs(i) <= 15) segment(ctx, 0, Y(i), 1200, Y(i), color, thick)
    if (i % 5 === 0) {
      ctx.textAlign = 'center'
      if (i) ctx.fillText(String(i), clamp(X(i), 18, 1184), 380)
      ctx.textAlign = 'right'
      if (Math.abs(i) <= 15) ctx.fillText(String(i), 590, clamp(Y(i) + 6, 18, 714))
    }
  }
  for (const [x, y, dx, dy] of [
    [1195, 360, -10, -6],
    [600, 5, -6, 10],
  ]) {
    segment(ctx, x, y, x + dx, y + dy, axis, 2)
    segment(ctx, x, y, x + (y === 5 ? -dx : dx), y + (y === 5 ? dy : -dy), axis, 2)
  }
  const plane = document.createElement('canvas')
  plane.width = ctx.canvas.width
  plane.height = ctx.canvas.height
  const c = plane.getContext('2d')!
  const scale = plane.width / 1200
  c.scale(scale, scale)
  const random = rng('ink')
  for (const o of board.obstacles) {
    const x = X(o.x),
      y = Y(o.y),
      r = o.r * U
    const grad = c.createRadialGradient(x - 0.37 * r, y - 0.49 * r, r * 0.045, x, y, r)
    grad.addColorStop(0, pref.theme === 0 ? '#405575' : high)
    grad.addColorStop(0.66, high)
    grad.addColorStop(1, low)
    disk(c, x, y, r, grad, pref.theme ? '#c4e4ffb0' : '#101b31', 2.5)
    c.save()
    c.clip()
    for (let i = -r * 2; i < r * 2; i += 7)
      segment(c, x + i, y - r, x + i - r * 1.6, y + r, '#02081931', 1.7)
    for (let i = 0; i < r * 4; i++)
      disk(c, x + (random() * 2 - 1) * r, y + (random() * 2 - 1) * r, random() * 1.7, '#d4eeff20')
    c.beginPath()
    c.arc(x, y, r * 0.89, 3.5, 4.65)
    c.lineWidth = 3
    c.strokeStyle = '#ffffff55'
    c.stroke()
    c.restore()
    for (let i = 0; i < r * 0.5; i++) {
      const a = random() * tau,
        dr = r + random() ** 3 * 13,
        k = random() ** 2 * 3.8
      disk(c, x + dr * Math.cos(a), y + dr * Math.sin(a), k, low)
    }
  }
  c.globalCompositeOperation = 'destination-out'
  for (const o of board.craters) disk(c, X(o.x), Y(o.y), o.r * U, '#000')
  c.globalCompositeOperation = 'source-atop'
  for (const o of board.craters) disk(c, X(o.x), Y(o.y), o.r * U, 'transparent', '#9ec5d6', 5)
  ctx.drawImage(plane, 0, 0, 1200, 720)
}
function route(ctx: Pen, path: Path, color: string, amount: number, dotted = false) {
  const points = path.points
  let here = points[0],
    remaining = amount
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(X(here.x), Y(here.y))
  for (let i = 1; i < points.length; i++) {
    const b = points[i],
      dx = b.x - here.x,
      dy = b.y - here.y,
      len = Math.sqrt(dx * dx + dy * dy)
    if (len > remaining) {
      here = { x: here.x + (dx * remaining) / len, y: here.y + (dy * remaining) / len }
      ctx.lineTo(X(here.x), Y(here.y))
      break
    }
    remaining -= len
    here = b
    ctx.lineTo(X(b.x), Y(b.y))
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  if (dotted) {
    ctx.setLineDash([8, 9])
    ctx.lineWidth = 3
    ctx.stroke()
  } else {
    ctx.globalAlpha *= 0.18
    ctx.lineWidth = 18
    ctx.stroke()
    ctx.globalAlpha /= 0.18
    ctx.lineWidth = 8
    ctx.stroke()
    ctx.strokeStyle = '#fffcde'
    ctx.lineWidth = 2.75
    ctx.stroke()
    ctx.shadowBlur = 16
    ctx.shadowColor = color
    disk(ctx, X(here.x), Y(here.y), 10, '#fffbc6', color, 4)
  }
  ctx.restore()
  return here
}
interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  color: string
  life: number
  size: number
}
interface Label {
  text: string
  x: number
  y: number
  age: number
  color: string
}
export class Field {
  canvas: HTMLCanvasElement
  ctx: Pen
  base = document.createElement('canvas')
  board!: Board
  me = 0
  active = 0
  dir = 1
  ghost?: Shot
  preview?: Shot
  hover?: Point
  private particles: Particle[] = []
  private labels: Label[] = []
  private shake = 0
  private slow = 0
  private dead = new Set<number>()
  private frame = 0
  private delayed = 0
  private animation?: {
    shots: Shot[]
    done: () => void
    time: number
    duration: number
    wait: number
    walls: Set<Path>
    kills: number
    focus: Point
  }
  private destroyResize: ResizeObserver
  private prev = 0
  private lastTheme = -1
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.destroyResize = new ResizeObserver(() => this.cache())
    this.destroyResize.observe(canvas)
    canvas.onpointermove = canvas.onpointerdown = (e) => {
      const r = canvas.getBoundingClientRect()
      this.hover = {
        x: ((e.clientX - r.left) / r.width) * 50 - 25,
        y: 15 - ((e.clientY - r.top) / r.height) * 30,
      }
    }
    canvas.onpointerleave = () => (this.hover = undefined)
    this.frame = requestAnimationFrame(this.tick)
  }
  set(board: Board, id: number, dir: number) {
    this.active = id
    this.dir = dir
    this.preview = undefined
    if (this.board !== board) {
      this.board = board
      this.cache()
    }
  }
  cache() {
    if (!this.board) return
    this.lastTheme = pref.theme
    const w = Math.ceil(clamp(this.canvas.clientWidth * devicePixelRatio, 960, 1920) / 10) * 10
    this.canvas.width = this.base.width = w
    this.canvas.height = this.base.height = w * 0.6
    const ctx = this.base.getContext('2d')!
    ctx.scale(w / 1200, w / 1200)
    landscape(ctx, this.board)
    this.ctx.setTransform(w / 1200, 0, 0, w / 1200, 0, 0)
  }
  animate(shots: Shot[], done: () => void) {
    this.reset()
    const length = Math.max(0, ...shots.flatMap((s) => s.paths.map((p) => p.length)))
    const duration = clamp(length * 38, 250, 2230)
    this.animation = {
      shots,
      done,
      time: -255,
      duration,
      wait: 0,
      walls: new Set(),
      kills: 0,
      focus: { x: 0, y: 0 },
    }
    this.preview = undefined
    this.hover = undefined
    sound.play('charge')
    this.delayed = window.setTimeout(() => this.finish(), duration + 1550)
  }
  private finish() {
    const a = this.animation
    if (!a) return
    this.reset()
    a.done()
  }
  reset() {
    window.clearTimeout(this.delayed)
    this.animation = undefined
    this.dead.clear()
    this.particles = []
    this.labels = []
    this.slow = 0
    this.shake = 0
  }
  dispose() {
    this.reset()
    cancelAnimationFrame(this.frame)
    this.destroyResize.disconnect()
    sound.stop()
  }
  private blast(point: Point, color: string) {
    if (pref.reduce) return
    this.shake = 8
    const style = pref.equipment[2]
    for (let i = 0; i < 38 && this.particles.length < 320; i++) {
      const a = Math.random() * tau,
        v = 0.07 + Math.random() * 0.54
      this.particles.push({
        x: X(point.x),
        y: Y(point.y),
        vx: v * Math.cos(a),
        vy: v * Math.sin(a),
        age: 0,
        color: style === 2 ? colors[i % 8] : [ink, color, color, '#ffca20', '#fff'][i % 5],
        life: 300 + Math.random() * 510,
        size: 2 + Math.random() * 7,
      })
    }
  }
  private label(p: Point, text: string, color = ink) {
    this.labels.push({
      x: clamp(X(p.x), 129, 1070),
      y: clamp(Y(p.y) - 35, 93, 690),
      age: 0,
      text,
      color,
    })
  }
  private drawSoldier(s: Soldier, t: number) {
    const c = this.ctx,
      col = colors[s.team],
      active = s.id === this.active,
      mirror = active ? this.dir : s.team % 2 ? -1 : 1
    const x = X(s.x),
      y = Y(s.y)
    c.save()
    c.translate(x, y)
    c.beginPath()
    c.ellipse(0, 22, 27, 5, 0, 0, tau)
    c.fillStyle = '#0c224342'
    c.fill()
    if (active) {
      disk(c, 0, 0, 35, col + '18', col, 2.7)
      c.save()
      c.translate(0, (y > 83 ? -51 : 51) + (pref.reduce ? 0 : Math.sin(t * 0.004) * 3))
      if (y <= 83) c.scale(1, -1)
      c.beginPath()
      c.moveTo(-11, -7)
      c.lineTo(11, -7)
      c.lineTo(0, 6)
      c.closePath()
      c.fillStyle = '#ffcf32'
      c.fill()
      c.strokeStyle = ink
      c.lineWidth = 3
      c.stroke()
      c.restore()
    }
    if (s.shield) disk(c, 0, 0, 31, '#68e6ff44', '#33dfff', 3)
    c.save()
    c.scale(mirror, 1)
    const filter = s.player === this.me ? skins[pref.equipment[0]] : ''
    if (filter) c.filter = filter
    const im = images[s.team % 2]
    if (im.naturalWidth) c.drawImage(im, -26, -29, 58, 57)
    c.restore()
    const n = this.board.soldiers.filter((f) => f.player === s.player && f.id <= s.id).length
    const many = new Set(this.board.soldiers.map((f) => f.player)).size > 2
    c.translate(-16 * mirror, 16)
    if (s.team % 2 === 0) disk(c, 0, 0, 10.5, col, ink, 2)
    else {
      c.save()
      c.rotate(Math.PI / 4)
      c.fillStyle = col
      c.strokeStyle = ink
      c.lineWidth = 2
      c.beginPath()
      c.roundRect(-9, -9, 18, 18, 3)
      c.fill()
      c.stroke()
      c.restore()
    }
    c.font = '900 14px "Nunito Sans Variable"'
    c.fillStyle = 'white'
    c.textAlign = 'center'
    c.fillText('' + (many ? s.player + 1 : n), 0, 5)
    c.restore()
  }
  private advance(dt: number) {
    const a = this.animation
    if (!a) return
    const before = a.time
    a.time += dt * (this.slow > 0 ? 0.31 : 1)
    this.slow -= dt
    if (a.time >= 0 && before < 0) sound.play('whoosh')
    if (a.time >= a.duration) {
      if (!a.wait && !a.kills) {
        const p = a.shots[0]?.paths[0]
        if (p) {
          this.label(
            p.points.at(-1)!,
            p.stop === 'break'
              ? 'Curve broke!'
              : p.closest < 4
                ? 'Missed by ' + p.closest.toFixed(1)
                : p.crater
                  ? 'Crater!'
                  : 'Miss!',
          )
          if (!p.crater) sound.play('miss')
        }
      }
      a.wait += dt
      if (a.wait > 685) this.finish()
    }
  }
  private tick = (t: number) => {
    this.frame = requestAnimationFrame(this.tick)
    if (!this.board) return
    if (this.lastTheme !== pref.theme) this.cache()
    const dt = clamp(t - this.prev, 1, 80)
    this.prev = t
    this.advance(dt)
    const c = this.ctx,
      a = this.animation
    c.save()
    if (a && !pref.reduce) {
      const z = 1 + 0.045 * Math.sin(Math.PI * clamp(a.time / a.duration))
      const rand = () => this.shake * (Math.random() - 0.5)
      c.translate(X(a.focus.x) * (1 - z) + rand(), Y(a.focus.y) * (1 - z) + rand())
      c.scale(z, z)
      this.shake *= Math.exp(-dt / 83)
    }
    c.drawImage(this.base, 0, 0, 1200, 720)
    if (!a && this.ghost) {
      c.globalAlpha = 0.37
      for (const p of this.ghost.paths) route(c, p, pref.theme ? 'white' : '#475777', Infinity, true)
      c.globalAlpha = 1
    }
    if (!a && this.preview) for (const p of this.preview.paths) route(c, p, '#079cf5', Infinity, true)
    for (const p of this.board.pickups) {
      disk(c, X(p.x), Y(p.y), 19, '#ffd931', ink, 2.5)
      c.fillStyle = ink
      c.font = '700 17px "Fredoka Variable"'
      c.textAlign = 'center'
      c.fillText(
        { pierce: 'P', mega: 'M', shield: 'S', time: '+15', twin: '×2' }[p.type],
        X(p.x),
        Y(p.y) + 6,
      )
    }
    for (const s of this.board.soldiers) if (s.alive && !this.dead.has(s.id)) this.drawSoldier(s, t)
    if (a) {
      for (const shot of a.shots) {
        const shooter = this.board.soldiers.find((s) => s.id === shot.move.soldierId)!
        const col = (shooter.player === this.me && trails[pref.equipment[1]]) || colors[shooter.team]
        for (const path of shot.paths) {
          const f = clamp(a.time / Math.min(a.duration, Math.max(250, path.length * 38)))
          const here = route(c, path, col, path.length * f)
          if (a.shots.length === 1) a.focus = here
          for (const h of path.hits) {
            if (h.distance > f * path.length || this.dead.has(h.soldierId)) continue
            if (h.shielded) {
              if (!this.labels.some((l) => l.text === 'Blocked!')) this.label(h, 'Blocked!')
              continue
            }
            this.dead.add(h.soldierId)
            this.blast(h, col)
            const friendly = this.board.soldiers.find((s) => s.id === h.soldierId)!.team === shooter.team
            if (!friendly) a.kills++
            this.slow = pref.reduce ? 0 : 118
            sound.play('kill')
            this.label(
              h,
              friendly
                ? 'Friendly fire!'
                : a.kills === 1
                  ? 'HIT!'
                  : a.kills === 2
                    ? 'DOUBLE KILL!'
                    : a.kills + '× KILL!',
              col,
            )
          }
          if (f === 1 && !a.walls.has(path)) {
            a.walls.add(path)
            if (path.crater) {
              this.blast(path.crater, ink)
              sound.play('impact')
            }
            if (path.pickups.length) {
              sound.play('pickup')
              this.label(here, 'Power up!')
            }
          }
        }
      }
    }
    for (const p of this.particles) {
      p.age += dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += dt * 0.00086
      c.globalAlpha = clamp(1 - p.age / p.life)
      const style = pref.equipment[2]
      if (style === 1 || style === 2) {
        c.save()
        c.translate(p.x, p.y)
        c.rotate(p.age / 90)
        c.fillStyle = p.color
        c.fillRect(-p.size, -2, p.size * 2, 4)
        if (style === 1) c.fillRect(-2, -p.size, 4, p.size * 2)
        c.restore()
      } else disk(c, p.x, p.y, p.size, style === 3 ? '#ffec4f' : p.color)
    }
    this.particles = this.particles.filter((p) => p.age < p.life)
    c.globalAlpha = 1
    for (const l of this.labels) {
      l.age += dt
      c.font = '700 34px "Fredoka Variable"'
      c.textAlign = 'center'
      c.lineWidth = 8
      c.lineJoin = 'round'
      c.strokeStyle = '#fff'
      const y = l.y - (pref.reduce ? 0 : 30 * clamp(l.age / 500))
      c.strokeText(l.text, l.x, y)
      c.fillStyle = l.color
      c.fillText(l.text, l.x, y)
    }
    if (this.hover && !a) {
      const s = this.board.soldiers.find((s) => s.id === this.active)!
      const p =
        this.board.soldiers.find(
          (s) => s.alive && Math.hypot(s.x - this.hover!.x, s.y - this.hover!.y) < 1.03,
        ) ?? this.hover
      const x = X(p.x),
        y = Y(p.y)
      segment(c, x, 0, x, 720, '#1583e073', 1.8)
      segment(c, 0, y, 1200, y, '#1583e073', 1.8)
      const u = clamp(x + 12, 0, 1040),
        v = y > 55 ? y - 44 : y + 17
      c.fillStyle = ink
      c.beginPath()
      c.roundRect(u, v, 155, 33, 9)
      c.fill()
      c.fillStyle = 'white'
      c.textAlign = 'center'
      c.font = 'bold 17px monospace'
      c.fillText(
        '(' + ((p.x - s.x) * this.dir).toFixed(1) + ', ' + (p.y - s.y).toFixed(1) + ')',
        u + 77,
        v + 22,
      )
    }
    c.restore()
  }
}
