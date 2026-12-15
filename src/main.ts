import { esc } from './game/editor'
import '@fontsource-variable/fredoka'
import '@fontsource-variable/nunito-sans'
import '@fontsource/kalam/latin-700.css'
import 'katex/dist/katex.min.css'
import './style.css'
import { icon } from './game/icons'
import { logo, scenery } from './game/title'
import { level, profile as pr, themes, skins } from './game/profile'
import { save } from './game/profile'
import { panel } from './game/panels'
import { sound } from './game/audio'
import { guide } from './game/guide'
import { validPacket, type Packet } from './net/packet'
import { Battle, action, type Kind } from './game/battle'
import { defaults } from './engine/rules'
import { tutorials, puzzles, daily, training } from './engine/levels'
import { multiplayer } from './net/lobby'
import { BOTS, EMOTES } from './net/room'
import { quickSeed } from './engine/quick'
import type { Player } from './engine/types'

const app = document.querySelector('main')!
const btn = (action: string, label: string, i: string) =>
  `<button class="icon" title="${label}" aria-label="${label}" data-do="${action}">${icon(i, 23)}</button>`

function home() {
  app.innerHTML = `<section id="home">
 ${scenery()}
 <header class="top">
 <button class="player" data-do="profile" aria-label="Player profile and achievements">
 <div class="avatar"><img style="filter:${skins[pr.equipment[0]]}" src="./blue.png" alt=""></div>
 <div><b>${esc(pr.name)}</b><div class="progress"><span>LVL ${level()}</span><div class="track"><span style="width:${pr.xp % 100}%"></span></div></div></div>
 </button>
 <div class="actions">${btn('locker', 'Customize', 'Shirt')}${btn('profile', 'Achievements', 'Trophy')}${btn('sound', pr.muted ? 'Unmute' : 'Mute', pr.muted ? 'VolumeX' : 'Volume2')}${btn('settings', 'Settings', 'Settings')}</div>
 </header>
 <div class="menu">
 <h1>${logo()}</h1>
 <nav aria-label="Play">
 <button data-do="quick" class="primary big">${icon('Play', 28)} Quick Match <span class="tag">VS AI</span></button>
 <button data-do="multi" class="big">${icon('Users', 27)} Multiplayer ${icon('ChevronRight', 24)}</button>
 <div class="pair"><button data-do="training">${icon('Crosshair', 23)} Training</button><button data-do="puzzles">${icon('Puzzle', 22)} Puzzles</button></div>
 <button data-do="daily" class="daily">${icon('CalendarDays', 23)} Daily Challenge<span class="pip"></span></button>
 </nav>
 </div>
 <footer class="bottom"><button data-do="tutorial">${icon('BookOpen', 20)}How to play</button>
 <button data-do="theme">${icon('Palette', 20)}${themes[pr.theme]}${icon('ChevronRight', 16)}</button></footer></section>`
}
let battle: Battle | undefined, party: ReturnType<typeof multiplayer<Packet>> | undefined
const overlay = document.querySelector<HTMLDialogElement>('#overlay')!
const roomPanel = document.querySelector<HTMLDialogElement>('#panel')!
const toast = document.querySelector<HTMLElement>('#notice')!
let toastTimer = 0
function notice(text: string) {
  clearTimeout(toastTimer)
  toast.textContent = text
  toastTimer = window.setTimeout(() => (toast.textContent = ''), 3200)
}
function dismiss() {
  overlay.close()
  overlay.className = ''
  overlay.replaceChildren()
}
function modal(title: string, body: string, locked = false) {
  overlay.className = locked ? 'locked' : ''
  overlay.innerHTML = `<header><h2>${esc(title)}</h2>${locked ? '' : btn('dismiss', 'Close', 'X')}</header><div class="dialogtext">${body}</div>`
  if (!overlay.open) overlay.showModal()
  overlay.scrollTop = 0
}
const ui = { modal, notice, dismiss }
function refresh() {
  const root = document.documentElement
  root.dataset.theme = String(pr.theme)
  root.classList.toggle('reduced', pr.reduce)
  root.style.setProperty('--scale', String(pr.scale / 100))
  sound.volume(pr.muted ? 0 : pr.effects, pr.muted ? 0 : pr.music)
  if (!battle) home()
}
function exit() {
  battle?.destroy()
  battle = undefined
  dismiss()
  home()
}
function leave() {
  party?.close()
  party = undefined
  exit()
}
function openMultiplayer(code = '') {
  leave()
  party = multiplayer<Packet>(
    roomPanel,
    {
      exit,
      notice,
      validate: validPacket,
      start: (players, s, room) => {
        dismiss()
        battle?.destroy()
        battle = new Battle(app, 'multi', players, s, ui, undefined, room)
      },
      state: (p) => battle?.state(p),
      move: (pid, move) => battle?.receive(pid, move),
      lobby: () => battle?.roster(),
      emote: (id, t) => notice('Player ' + (id + 1) + ' · ' + t),
    },
    code,
  )
}
function seed() {
  return Math.random().toString(36).slice(2, 9).toUpperCase()
}
let lastQuickBot: string | undefined
let current = 0
const today = () => new Date().toISOString().slice(0, 10)
let dailyDate: string | undefined
function solo(kind: Exclude<Kind, 'multi'>, i = 0) {
  leave()
  current = i
  const level =
    kind === 'training'
      ? training('LAB-' + seed())
      : kind === 'daily'
        ? daily(dailyDate ?? today())
        : kind === 'tutorial'
          ? tutorials[i]
          : kind === 'puzzle'
            ? puzzles[i]
            : undefined
  const players: Player[] = [
    { id: 0, name: pr.name, team: 0, bot: null },
    { id: 1, name: 'Targets', team: 1, bot: null },
  ]
  if (!level) {
    const choices = BOTS.filter((name) => name !== lastQuickBot)
    lastQuickBot = choices[Math.floor(Math.random() * choices.length)]
    players[1] = { id: 1, name: lastQuickBot, team: 1, bot: 'Cadet' }
  }
  const settings = level
    ? { ...defaults, timer: 0, soldiers: 1, rounds: 1, seed: level.seed }
    : { ...defaults, seed: quickSeed(seed(), players) }
  battle = new Battle(app, kind, players, settings, ui, level)
}
function puzzleList() {
  modal(
    'Puzzles',
    `<div class="puzzle-list">${puzzles.map((p, i) => `<button data-do="puzzle${i}"><span class="num">${i + 1}</span>${p.title}<small>${pr.best[p.seed] ? 'Best ' + pr.best[p.seed] + ' · ' : ''}Par ${p.par}</small>${icon('ChevronRight', 17)}</button>`).join('')}</div>`,
  )
}
function copy(text: string) {
  if (!navigator.clipboard) {
    modal('Copy this text', '<p>' + esc(text) + '</p>')
    return
  }
  void navigator.clipboard.writeText(text).then(
    () => {
      if (overlay.open) {
        const b = overlay.querySelector('[data-do=share]')
        if (b) b.textContent = 'Copied!'
      } else notice('Copied!')
    },
    () => modal('Copy this text', '<p>' + esc(text) + '</p>'),
  )
}
function dispatch(a: string) {
  switch (a) {
    case 'home':
      leave()
      break
    case 'dismiss':
      dismiss()
      break
    case 'quick':
    case 'tutorial':
    case 'daily':
    case 'training':
      solo(a)
      break
    case 'puzzles':
      puzzleList()
      break
    case 'multi':
      openMultiplayer()
      break
    case 'settings':
    case 'theme':
    case 'profile':
    case 'locker':
      panel(a, overlay, refresh)
      break
    case 'sound':
      pr.muted = !pr.muted
      save()
      refresh()
      break
    case 'guide':
      modal(
        'Function guide',
        guide() +
          '<h3>Pickups</h3><p>P pierces a blob. M makes a mega crater. S shields one hit. +15 adds seconds. ×2 adds a mirrored shot.</p>',
      )
      break
    case 'take':
      battle?.take()
      break
    case 'targets':
      if (battle?.m) modal('Target coordinates', battle.targets())
      break
    case 'feed':
      if (battle?.m) modal('Shot history', battle.log())
      break
    case 'emote':
      if (battle) modal('Quick emotes', battle.emotes())
      break
    case 'seed':
      if (battle?.m) copy(battle.m.seed)
      break
    case 'next':
      battle?.next()
      break
    case 'reset':
      modal(
        'Restart this match?',
        '<p>The current score and craters will be cleared.</p><div class="panel-buttons">' +
          action('dismiss', 'Cancel', 'X') +
          action('restart', 'Restart', 'RotateCcw', battle?.kind !== 'quick') +
          (battle?.kind === 'quick' ? action('quick', 'New match', 'Dices', true) : '') +
          '</div>',
      )
      break
    case 'rematch':
      if (battle?.kind === 'quick') solo('quick')
      else battle?.rematch()
      break
    case 'restart':
      battle?.rematch()
      break
    case 'replay':
      battle?.replay()
      break
    case 'lobby':
      exit()
      party?.back()
      break
    case 'leave':
      modal(
        'Leave the match?',
        `<p>${battle?.room?.host ? 'Leaving closes the room for everyone.' : battle?.room ? 'A bot will take your seat until you rejoin.' : 'Your current round will end.'}</p><div class="panel-buttons">${action('dismiss', 'Keep playing', 'Play', true)}${battle?.kind === 'multi' && (!battle.room || battle.room.host) ? action('lobby', 'Lobby', 'Users') : ''}${action('home', 'Leave', 'House')}</div>`,
      )
      break
    case 'advance':
      if (battle?.kind === 'tutorial') {
        if (tutorials[current + 1]) solo('tutorial', current + 1)
        else solo('quick')
      } else if (battle?.kind === 'puzzle') {
        if (puzzles[current + 1]) solo('puzzle', current + 1)
        else {
          leave()
          puzzleList()
        }
      }
      break
    case 'share':
      if (battle)
        copy(
          'Plot Twist · ' +
            battle.m.seed +
            ' · ' +
            battle.m.stats[0].shots +
            ' shots · Par ' +
            battle.level!.par +
            ' 🏆 ' +
            location.origin +
            location.pathname +
            '?daily=' +
            battle.m.seed.slice(6),
        )
      break
    default:
      if (/^puzzle\d$/.test(a)) solo('puzzle', +a.slice(6))
      if (/^emote\d$/.test(a)) {
        battle?.room?.emote(EMOTES[+a.slice(5)])
        dismiss()
      }
  }
}
document.addEventListener('pointerdown', () => sound.unlock(), { once: true })
document.addEventListener('keydown', () => sound.unlock(), { once: true })
document.addEventListener('click', (e) => {
  if (!(e.target instanceof Element)) return
  const b = e.target.closest('button')
  if (b && !b.disabled) sound.play('click')
  if (b?.dataset.do) dispatch(b.dataset.do)
  if (e.target === overlay && overlay.className !== 'locked') {
    const r = overlay.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss()
  }
})
overlay.addEventListener('cancel', (e) => {
  e.preventDefault()
  if (overlay.className !== 'locked') dismiss()
})
document.addEventListener('keydown', (e) => {
  if (overlay.open || roomPanel.open || e.defaultPrevented) return
  if (e.key === 'Escape' && battle) {
    e.preventDefault()
    dispatch('leave')
  } else if (e.key === 'Enter' && !battle && document.activeElement === document.body) solo('quick')
})
refresh()
const query = new URLSearchParams(location.search)
if (query.has('room')) openMultiplayer(query.get('room')!)
else if (/^\d{4}-\d{2}-\d{2}$/.test(query.get('daily') ?? '')) {
  dailyDate = query.get('daily')!
  solo('daily')
  dailyDate = undefined
  history.replaceState(null, '', location.pathname)
}
