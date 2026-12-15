import { defaults } from '../engine/rules'
import type { Player, Settings, Tier } from '../engine/types'
import { icon } from '../game/icons'
import {
  BOTS,
  defaultSlots,
  EMOTES,
  openGuest,
  openHost,
  TIERS,
  type Lobby,
  type Room,
  type RoomEvents,
  type Slot,
  type Turn,
} from './room'
import { defaultRelay } from './ice'
import './lobby.css'

type Callbacks<T> = RoomEvents<T> & {
  start(players: Player[], settings: Settings, room?: Room<T>): void
  exit(): void
  notice(text: string): void
}

const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const freshSeed = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => n.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
const option = (value: string | number, selected: string | number, label: string) =>
  `<option value="${value}" ${value === selected ? 'selected' : ''}>${label}</option>`
const copyButton = (key: string, label: string) =>
  `<button class="icon flat" data-act="${key}" title="${label}" aria-label="${label}">${icon('Copy', 17)}</button>`
const closeButton = `<button class="icon flat" data-act="exit" aria-label="Leave multiplayer" title="Leave multiplayer">${icon('X', 21)}</button>`

async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    const text = document.createElement('textarea')
    text.value = value
    text.style.cssText = 'position:fixed;left:-10000px'
    const original = document.activeElement
    ;(document.querySelector('dialog[open]') ?? document.body).append(text)
    text.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      text.remove()
      if (original instanceof HTMLElement) original.focus()
    }
  }
}

function pickSlot(slot: Slot, online: boolean, me: number, ffa: boolean, canEdit: boolean) {
  const { id, kind, connected, ready, tier } = slot
  const disabled = !canEdit || (online && connected)
  const team = id % 2 ? 'Red' : 'Blue'
  const status =
    !online || kind !== 'human'
      ? ''
      : !connected
        ? 'Open'
        : [id === 0 ? 'Host' : ready ? 'Ready' : 'Waiting', id === me ? 'you' : '']
            .filter(Boolean)
            .join(' · ')
  const who =
    kind === 'bot'
      ? BOTS[id]
      : kind === 'closed'
        ? 'Closed'
        : !online || connected
          ? 'Player ' + (id + 1)
          : 'Open seat'
  const label = `${ffa ? '' : team + ' team, '}seat ${id + 1}`
  return `<div class="pt-seat ${kind}" data-team="${ffa ? 'solo' : team}">
    <span class="pt-badge" aria-label="${label}"><b>${id + 1}</b></span>
    <div class="pt-person" title="${who}"><strong>${who}</strong>
      ${status ? `<small class="${ready && connected ? 'pt-online' : ''}">${status}</small>` : ''}
    </div>
    ${
      kind === 'bot'
        ? `<select data-slot="${id}" data-field="tier" aria-label="${label}, difficulty" ${canEdit ? '' : 'disabled'}>
      ${TIERS.map((v) => option(v, tier, v)).join('')}</select>`
        : ''
    }
    <select data-slot="${id}" data-field="kind" aria-label="${label}, player type" ${disabled ? 'disabled' : ''}>
      ${option('human', kind, 'Human')}${option('bot', kind, 'AI')}${option('closed', kind, 'Closed')}
    </select>
  </div>`
}

function settingsForm(s: Settings, locked: boolean) {
  const flag = (id: 'friendlyFire' | 'sudden' | 'pickups' | 'volley', title: string, hint: string) =>
    `<label class="pt-switch"><input type="checkbox" data-rule="${id}" ${s[id] ? 'checked' : ''}>
      <span><b>${title}</b><small>${hint}</small></span></label>`
  const numbers = (id: 'timer' | 'soldiers' | 'rounds', label: string, values: number[]) =>
    `<label>${label}<select data-rule="${id}">${values
      .map((v) => option(v, s[id], id === 'timer' ? (v ? v + ' sec' : 'Off') : String(v)))
      .join('')}</select></label>`
  return `<fieldset class="pt-rules" ${locked ? 'disabled' : ''}>
    <div class="pt-team-mode">
      <button data-act="team" aria-pressed="${!s.ffa}">${icon('Swords', 17)} Team Battle</button>
      <button data-act="ffa" aria-pressed="${s.ffa}">${icon('Crosshair', 17)} Free-for-all</button>
    </div>
    <label>Shot mode<select data-rule="mode">
      ${option('function', s.mode, 'Graph  ·  y = f(x)')}
      ${option('first', s.mode, 'First order  ·  y′ = f(x, y)')}
      ${option('second', s.mode, 'Second order  ·  y″ = f(x, y, y′)')}
      ${option('parametric', s.mode, 'Parametric  ·  x(t), y(t)')}
    </select></label>
    <div class="pt-nums">
      ${numbers('timer', 'Timer', [15, 30, 45, 60, 90, 120, 180, 0])}
      ${numbers('soldiers', 'Soldiers', [1, 2, 3, 4])}
      ${numbers('rounds', 'Best of', [1, 3, 5, 7])}
    </div>
    <div class="pt-flags">
      ${flag('volley', 'Volley', 'All fire at once')}
      ${flag('friendlyFire', 'Friendly fire', 'Teammates can die')}
      ${flag('pickups', 'Pickups', 'Collect powers')}
      ${flag('sudden', 'Sudden death', 'Shorter turns')}
    </div>
    <div class="pt-seed">
      <label>Map seed<input type="text" data-rule="seed" maxlength="32" autocomplete="off" spellcheck="false" value="${esc(s.seed)}"></label>
      <button class="icon flat" data-act="roll" aria-label="Randomize map seed" title="Randomize seed">${icon('Dices', 19)}</button>
    </div>
  </fieldset>`
}

/** Shared local and peer room flow. Only the active lobby owns the dialog. */
export function multiplayer<T>(dialog: HTMLDialogElement, callbacks: Callbacks<T>, inviteCode = '') {
  let room: Room<T> | undefined
  let pending: AbortController | undefined
  let local: Lobby = {
    settings: { ...defaults, seed: freshSeed() },
    slots: defaultSlots(),
    playing: false,
  }
  let pane: 'landing' | 'lobby' = 'landing'
  let busy = false,
    inGame = false,
    disposed = false,
    generation = 0
  let code = inviteCode.trim().toUpperCase().slice(0, 6)
  const turn: Turn = { workerUrl: defaultRelay }
  let connectionError = ''
  let noteTimer: ReturnType<typeof setTimeout> | undefined
  const get = () => room?.lobby ?? local
  const players = (): Player[] =>
    room?.players ??
    local.slots
      .filter((s) => s.kind !== 'closed')
      .map((s) => ({
        id: s.id,
        team: local.settings.ffa ? s.id : s.id % 2,
        name: s.kind === 'bot' ? BOTS[s.id] : 'Player ' + (s.id + 1),
        bot: s.kind === 'bot' ? s.tier : null,
      }))

  function message(text: string) {
    const status = dialog.querySelector<HTMLElement>('.pt-status')
    if (!status || inGame) return callbacks.notice(text)
    clearTimeout(noteTimer)
    status.textContent = text
    status.hidden = false
    noteTimer = setTimeout(() => (status.hidden = true), 3500)
  }

  function landing() {
    return `<header><h2 id="pt-title">Multiplayer</h2>${closeButton}</header>
      <fieldset ${busy ? 'disabled' : ''}>
        <div class="pt-actions">
          <button data-act="local"><span>${icon('Keyboard', 28)}</span><strong>Pass &amp; play</strong><small>Share one device</small></button>
          <button data-act="host" class="primary"><span>${icon('Globe', 28)}</span><strong>Host online</strong><small>Invite with a code</small></button>
        </div>
        <div class="pt-join">
          <label>Have a room code?<input id="pt-code" value="${esc(code)}" placeholder="ABC123" spellcheck="false" autocapitalize="characters" autocomplete="off" maxlength="6"></label>
          <button data-act="join">${icon('Link', 18)} Join room</button>
        </div>
        <details ${connectionError && turn.workerUrl ? 'open' : ''}>
          <summary>Connection settings</summary>
          <p>Leave this blank for direct connections. On strict networks, use your game site's Cloudflare Worker to get a temporary relay password. Never enter a secret key.</p>
          <label>Optional relay Worker URL<input data-turn="workerUrl" value="${esc(turn.workerUrl)}" placeholder="https://your-worker.workers.dev" autocomplete="off" spellcheck="false"></label>
        </details>
      </fieldset>
      ${connectionError ? `<p class="pt-error" role="alert">${esc(connectionError)}</p>` : ''}
      ${busy ? `<div role="status" class="pt-busy">${icon('LoaderCircle', 20)} Connecting…</div>` : ''}`
  }

  function setup() {
    const { settings: s, slots } = get()
    const guest = !!room && !room.host
    const ready = !!room && slots[room.me].ready
    const list = players()
    const opposing = new Set(list.map((p) => p.team)).size > 1
    const canLaunch = room ? room.canStart : opposing
    const hint = !opposing
      ? s.ffa
        ? 'Add another player'
        : 'Add a player on each team'
      : !canLaunch
        ? 'Waiting for ready players'
        : s.ffa
          ? `${list.length} players`
          : `${list.filter((p) => !p.team).length} vs ${list.filter((p) => p.team).length}`
    return `<header>
        <button data-act="back" aria-label="Back to multiplayer" class="icon flat">${icon('ArrowLeft', 20)}</button>
        <h2 id="pt-title">${room ? 'Online' : 'Local'} lobby</h2>
        ${room ? `<button class="pt-copy" data-act="invite" title="Copy invite link" aria-label="Copy invite link for room ${room.code}">${room.code} ${icon('Copy', 16)}</button>` : ''}
        ${closeButton}
      </header>
      <section class="pt-columns">
        <div class="pt-roster">
          <h3>${icon('Users', 18)} Players <small>${esc(hint)}</small></h3>
          ${slots.map((slot) => pickSlot(slot, !!room, room?.me ?? -1, s.ffa, !guest)).join('')}
        </div>
        <div class="pt-settings">
          <h3>${icon('SlidersHorizontal', 18)} Match settings <small>${guest ? 'Host controls' : ''}</small></h3>
          ${settingsForm(s, guest)}
          ${copyButton('seed', 'Copy map seed')}
        </div>
      </section>
      <footer>
        ${
          room
            ? `<div class="pt-emotes" aria-label="Quick emotes">${EMOTES.map(
                (text, i) => `<button class="flat" data-act="emote" data-n="${i}">${text}</button>`,
              ).join('')}</div>`
            : `<small>Pass the keyboard on each turn.</small>`
        }
        ${
          guest
            ? `<button data-act="ready" class="${ready ? '' : 'primary'}">${icon('Check', 18)}${ready ? 'Unready' : 'Ready up'}</button>`
            : `<button class="primary" data-act="play" ${canLaunch ? '' : 'disabled'}>${icon('Play', 18)} Start match</button>`
        }
      </footer>`
  }

  function draw() {
    if (disposed || inGame) return
    const el = document.activeElement
    const prior =
      dialog.open && el instanceof HTMLElement && dialog.contains(el)
        ? [...dialog.querySelectorAll('input,button,select')].indexOf(el)
        : -1
    const seed = el instanceof HTMLInputElement && el.dataset.rule === 'seed'
    const caret = seed ? el.selectionStart : null
    const scroll = dialog.scrollTop
    dialog.className = 'pt-party pt-' + pane
    dialog.setAttribute('aria-labelledby', 'pt-title')
    dialog.innerHTML =
      (pane === 'landing' ? landing() : setup()) + '<div class="pt-status" role="status" hidden></div>'
    if (!dialog.open) dialog.showModal()
    dialog.querySelectorAll<HTMLElement>('input,button,select')[prior]?.focus({ preventScroll: true })
    if (seed) dialog.querySelector<HTMLInputElement>('[data-rule=seed]')?.setSelectionRange(caret, caret)
    dialog.scrollTop = scroll
  }

  function hide() {
    if (!dialog.classList.contains('pt-party')) return
    dialog.close()
    dialog.className = ''
    dialog.removeAttribute('aria-labelledby')
    dialog.innerHTML = ''
    clearTimeout(noteTimer)
  }

  function launch() {
    if (disposed || inGame) return
    inGame = true
    hide()
    callbacks.start(players(), { ...get().settings }, room)
  }

  // Refreshing a guest's tab should reopen the same room. Hosts keep their
  // normal URL so a refresh never attempts to join their own former room.
  function roomQuery(next = '') {
    const url = new URL(location.href)
    if (next) url.searchParams.set('room', next)
    else url.searchParams.delete('room')
    // A sandboxed embed may deny history writes. Rejoining by code still works.
    if (url.href !== location.href) {
      try {
        history.replaceState(history.state, '', url)
      } catch {}
    }
  }

  function leave() {
    generation++
    pending?.abort()
    pending = undefined
    roomQuery()
    room?.close()
    room = undefined
    busy = false
    pane = 'landing'
  }

  async function connect(host: boolean) {
    if (busy || disposed) return
    if (!host && !/^[A-Z0-9]{6}$/.test(code)) {
      dialog.querySelector<HTMLInputElement>('#pt-code')?.focus()
      return message('Enter the six-character room code.')
    }
    busy = true
    connectionError = ''
    draw()
    const serial = ++generation
    pending = new AbortController()
    const events: RoomEvents<T> = {
      signal: pending.signal,
      lobby(lobby) {
        if (serial !== generation) return
        if (lobby.playing) {
          if (!inGame) launch()
          else callbacks.lobby?.(lobby)
        } else {
          if (inGame) {
            inGame = false
            callbacks.exit()
          }
          draw()
        }
      },
      move: callbacks.move,
      validate: callbacks.validate,
      state: callbacks.state,
      emote(id, text) {
        if (inGame) callbacks.emote?.(id, text)
        else message('Player ' + (id + 1) + '   ' + text)
      },
      end(reason) {
        if (serial !== generation) return
        const playing = inGame
        inGame = false
        leave()
        if (playing) callbacks.exit()
        connectionError = reason
        draw()
        callbacks.end?.(reason)
      },
    }
    try {
      const relay = { ...turn }
      const result = host
        ? await openHost({ ...defaults, seed: freshSeed() }, events, relay)
        : await openGuest(code, events, relay)
      if (serial !== generation) {
        result.close()
        return
      }
      room = result
      pending = undefined
      roomQuery(host ? '' : room.code)
      busy = false
      pane = 'lobby'
      if (room.lobby.playing) launch()
      else draw()
    } catch (error) {
      if (serial !== generation) return
      busy = false
      pending = undefined
      connectionError = error instanceof Error ? error.message : 'Could not connect to this room.'
      draw()
    }
  }

  function save(lobby: Lobby) {
    if (room) room.configure(lobby.settings, lobby.slots)
    else {
      local = lobby
      draw()
    }
  }
  function click(e: MouseEvent) {
    if (inGame || !(e.target instanceof Element)) return
    const b = e.target.closest<HTMLButtonElement>('[data-act]')
    if (!b || b.matches(':disabled')) return
    const data = get()
    switch (b.dataset.act) {
      case 'exit':
        return exit()
      case 'back':
        leave()
        draw()
        return
      case 'local':
        roomQuery()
        pane = 'lobby'
        draw()
        return
      case 'host':
        void connect(true)
        return
      case 'join':
        void connect(false)
        return
      case 'team':
      case 'ffa':
        data.settings.ffa = b.dataset.act === 'ffa'
        return save(data)
      case 'roll':
        data.settings.seed = freshSeed()
        return save(data)
      case 'invite':
      case 'seed': {
        const invite = b.dataset.act === 'invite'
        const value = invite ? room!.invite : data.settings.seed
        void copy(value).then((ok) => {
          if (!disposed && !inGame)
            message(ok ? (invite ? 'Invite link copied!' : 'Map seed copied!') : value)
        })
        return
      }
      case 'play':
        if (room) room.start()
        else launch()
        return
      case 'ready':
        room?.ready(!data.slots[room.me].ready)
        return
      case 'emote':
        room?.emote(EMOTES[Number(b.dataset.n)])
        return
    }
  }

  function edit(e: Event) {
    if (inGame || !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement))
      return
    const el = e.target
    if (el.matches(':disabled')) return
    if (el.id === 'pt-code') {
      code = el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
      return
    }
    if (el.dataset.turn) {
      turn.workerUrl = el.value
      return
    }
    const data = get()
    const key = el.dataset.rule
    if (el.dataset.slot) {
      const slot = data.slots[+el.dataset.slot]
      if (el.dataset.field === 'tier') slot.tier = el.value as Tier
      else slot.kind = el.value as Slot['kind']
    } else if (key === 'seed') {
      data.settings.seed = el.value.replace(/[<>]/g, '')
    } else if (key === 'mode') data.settings.mode = el.value as Settings['mode']
    else if (key === 'timer' || key === 'soldiers' || key === 'rounds')
      data.settings[key] = Number(el.value)
    else if (key && el instanceof HTMLInputElement) {
      data.settings[key as 'friendlyFire' | 'sudden' | 'volley' | 'pickups'] = el.checked
    } else return
    save(data)
  }

  function keydown(e: KeyboardEvent) {
    if (
      !inGame &&
      e.key === 'Enter' &&
      e.target instanceof HTMLInputElement &&
      e.target.id === 'pt-code'
    ) {
      e.preventDefault()
      void connect(false)
    }
  }
  function cancel(e: Event) {
    if (inGame) return
    e.preventDefault()
    exit()
  }
  function exit() {
    close()
    callbacks.exit()
  }
  function close() {
    if (disposed) return
    disposed = true
    leave()
    hide()
    dialog.removeEventListener('click', click)
    dialog.removeEventListener('input', edit)
    dialog.removeEventListener('keydown', keydown)
    dialog.removeEventListener('cancel', cancel)
  }
  dialog.addEventListener('click', click)
  dialog.addEventListener('input', edit)
  dialog.addEventListener('keydown', keydown)
  dialog.addEventListener('cancel', cancel)
  if (code) void connect(false)
  else draw()
  return {
    close,
    back() {
      if (disposed) return
      if (room?.host && room.lobby.playing) room.back()
      else if (room?.lobby.playing) exit()
      else {
        inGame = false
        draw()
      }
    },
  }
}
