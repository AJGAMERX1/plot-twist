import type { Mode, Move, Player, Settings, Tier } from '../engine/types'
import { peerTransport } from './peer'
import type { Link, Transport, Turn } from './transport'
export type { Turn } from './transport'

export const EMOTES = ['Nice shot!', 'Oops!', 'Good game!', '🤯']
export interface Slot {
  id: number
  team: number
  kind: 'human' | 'bot' | 'closed'
  name: string
  tier: Tier
  ready: boolean
  connected: boolean
  reserved?: boolean
}
export interface Lobby {
  settings: Settings
  slots: Slot[]
  playing: boolean
}
export interface RoomEvents<T> {
  signal?: AbortSignal
  lobby?(lobby: Lobby): void
  /** The host verifies turn ownership before accepting a parsed move. */
  move?(playerId: number, move: Move): void
  /** Optional game-level validation of a complete host snapshot. */
  validate?(data: unknown): boolean
  state?(data: T, rejoining: boolean): void
  emote?(playerId: number, text: string): void
  end?(reason: string): void
}
export interface Room<T> {
  readonly code: string
  readonly invite: string
  readonly me: number
  readonly host: boolean
  readonly lobby: Lobby
  readonly canStart: boolean
  readonly players: Player[]
  configure(settings: Settings, slots: Slot[]): void
  ready(value: boolean): void
  start(): boolean
  publish(data: T): void
  submit(move: Move): void
  emote(text: string): void
  back(): void
  close(): void
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const BOTS = [
  'Ada',
  'Professor Sine',
  'Step-Function Steve',
  'Lady Linear',
  'Euler',
  'Noether',
  'Fermat',
  'Gauss',
]
export const TIERS: Tier[] = ['Rookie', 'Cadet', 'Veteran', 'Mathemagician']
const MODES: Mode[] = ['function', 'first', 'second', 'parametric']
const DISCONNECTED = 'Lost contact with the host. Rejoin by code if the room is still open.'

function random(length: number) {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(length)),
    (n) => ALPHABET[n % ALPHABET.length],
  ).join('')
}

export function defaultSlots(): Slot[] {
  return Array.from({ length: 8 }, (_, id) => ({
    id,
    team: id % 2,
    kind: id < 2 ? 'human' : 'closed',
    name: 'Player ' + (id + 1),
    tier: 'Cadet',
    ready: id === 0,
    connected: id === 0,
  }))
}

function validMove(value: unknown, mode: Mode): value is Move {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 4) return false
  const move = value as Move
  return (
    Number.isSafeInteger(move.soldierId) &&
    move.soldierId >= 0 &&
    move.mode === mode &&
    (move.direction === 1 || move.direction === -1) &&
    typeof move.expression === 'string' &&
    move.expression.length > 0 &&
    move.expression.length <= (mode === 'second' ? 208 : 200) &&
    !/[<>\x00-\x1f]/.test(move.expression)
  )
}

function validLobby(value: unknown): value is Lobby {
  const l = value as Lobby
  const s = l?.settings
  return (
    !!s &&
    MODES.includes(s.mode) &&
    typeof s.seed === 'string' &&
    s.seed.length <= 200 &&
    !/[<>]/.test(s.seed) &&
    Number.isInteger(s.soldiers) &&
    s.soldiers >= 1 &&
    s.soldiers <= 4 &&
    Number.isInteger(s.timer) &&
    s.timer >= 0 &&
    s.timer <= 3600 &&
    Number.isInteger(s.rounds) &&
    s.rounds >= 1 &&
    s.rounds <= 99 &&
    [s.friendlyFire, s.ffa, s.volley, s.pickups, s.sudden, l.playing].every(
      (v) => typeof v === 'boolean',
    ) &&
    Array.isArray(l.slots) &&
    l.slots.length === 8 &&
    l.slots.every(
      (slot, i) =>
        slot?.id === i &&
        slot.team === (s.ffa ? i : i % 2) &&
        ['human', 'bot', 'closed'].includes(slot.kind) &&
        TIERS.includes(slot.tier) &&
        typeof slot.name === 'string' &&
        slot.name.length <= 40 &&
        !/[<>]/.test(slot.name) &&
        typeof slot.connected === 'boolean' &&
        typeof slot.ready === 'boolean',
    )
  )
}

// Session storage lets a tab refresh immediately. A single local backup can
// reclaim a disconnected seat after the whole tab has closed. This never goes
// into a room link or lobby snapshot and is replaced on every successful join.
function rememberSeat(code: string, token: string) {
  try {
    sessionStorage.setItem('plot-twist:seat:' + code, token)
  } catch {}
  try {
    localStorage.setItem('plot-twist:last-seat', code + ':' + token)
  } catch {}
}

function claimSeat(code: string) {
  try {
    const ticket = sessionStorage.getItem('plot-twist:seat:' + code)
    if (ticket) return { join: ticket, refresh: true }
  } catch {}
  try {
    const last = localStorage.getItem('plot-twist:last-seat')
    if (last?.startsWith(code + ':')) return { join: last.slice(7) }
  } catch {}
  return { join: '' }
}

export function openHost<T>(
  settings: Settings,
  events: RoomEvents<T>,
  turn?: Turn,
  transport = peerTransport,
) {
  return open(random(6), settings, events, turn, transport)
}

export function openGuest<T>(
  code: string,
  events: RoomEvents<T>,
  turn?: Turn,
  transport = peerTransport,
) {
  return open(code.trim().toUpperCase(), undefined, events, turn, transport)
}

function open<T>(
  code: string,
  settings: Settings | undefined,
  events: RoomEvents<T>,
  turn: Turn | undefined,
  transport: Transport,
) {
  return new Promise<Room<T>>((resolve, reject) => {
    if (!/^[A-Z0-9]{6}$/.test(code)) return reject(new Error('Enter the six-character room code.'))
    const url = new URL(globalThis.location?.href ?? 'http://localhost/')
    url.search = '?room=' + code
    url.hash = ''
    const host = !!settings
    const slots = defaultSlots()
    if (settings?.ffa) slots.forEach((s) => (s.team = s.id))
    // A guest is only exposed after receiving its authoritative lobby.
    let lobby: Lobby = { settings: settings!, slots, playing: false }
    let me = host ? 0 : -1
    let opened = false,
      closed = false,
      rejoining = false
    let latest: string | undefined, server: Link | undefined
    const clients = new Map<number, Link>()
    const tokens = new Map<number, string>()
    let wire: ReturnType<Transport> | undefined
    const timer = setTimeout(
      () =>
        end(
          host
            ? 'The signaling service did not respond. Please try again.'
            : 'Could not reach this room. Check the code or try a TURN relay.',
        ),
      18_000,
    )

    const cancel = () => end('Connection cancelled.')
    function begin() {
      if (closed || opened) return
      clearTimeout(timer)
      opened = true
      resolve(room)
    }
    function end(reason?: string) {
      if (closed) return
      closed = true
      clearTimeout(timer)
      events.signal?.removeEventListener('abort', cancel)
      if (!reason && host && clients.size) {
        // Give the reliable channel a chance to deliver a voluntary departure.
        broadcast(JSON.stringify({ left: true }))
        setTimeout(() => wire?.close(), 180)
      } else wire?.close()
      if (!opened) reject(new Error(reason))
      else if (reason) events.end?.(reason)
    }
    function broadcast(text: string, except = -1) {
      for (const [id, client] of clients) if (id !== except) client.send(text)
    }
    function sync(except = -1) {
      broadcast(JSON.stringify({ lobby }), except)
      events.lobby?.(room.lobby)
    }
    function emote(id: number, text: string) {
      if (closed || !EMOTES.includes(text)) return
      if (host) broadcast(JSON.stringify({ id, emote: text }))
      events.emote?.(id, text)
    }

    // Guest -> host. Credentials and slot IDs never travel in move messages.
    // The authenticated link supplies the sender identity.
    function accept(client: Link) {
      if (closed) return client.close()
      let id = -1,
        lastEmote = -Infinity,
        lastMove = -Infinity,
        lastReady = -Infinity
      const hello = setTimeout(() => client.close(), 8000)
      client.onClose = () => {
        clearTimeout(hello)
        if (closed || clients.get(id) !== client) return
        clients.delete(id)
        lobby.slots[id].connected = lobby.slots[id].ready = false
        if (!lobby.playing) tokens.delete(id)
        else lobby.slots[id].reserved = true
        sync()
      }
      client.onText = (text) => {
        if (closed || text.length > 2048) return
        let msg
        try {
          msg = JSON.parse(text)
        } catch {
          return
        }
        if (!msg || typeof msg !== 'object') return
        if (id === -1) {
          if (typeof msg.join !== 'string' || msg.join.length > 32) return client.close()
          clearTimeout(hello)
          const prior = [...tokens].find(
            ([id, secret]) => secret === msg.join && (msg.refresh === true || !clients.has(id)),
          )?.[0]
          const seat =
            prior ??
            (!lobby.playing
              ? lobby.slots.find((s) => s.kind === 'human' && !s.connected)?.id
              : undefined)
          if (!seat) {
            client.send(JSON.stringify({ busy: true }))
            client.onText = () => {}
            setTimeout(() => client.close(), 500)
            return
          }
          id = seat
          const replaced = clients.get(id)
          const token = random(26)
          tokens.set(id, token)
          clients.set(id, client)
          replaced?.close()
          lobby.slots[id].connected = true
          delete lobby.slots[id].reserved
          client.send(JSON.stringify({ seat, token, lobby }))
          if (latest) client.send(latest)
          sync(id)
          return
        }
        if (clients.get(id) !== client) return
        const now = performance.now()
        if (typeof msg.ready === 'boolean' && !lobby.playing && now - lastReady > 100) {
          lastReady = now
          lobby.slots[id].ready = msg.ready
          sync()
        } else if (EMOTES.includes(msg.emote) && now - lastEmote > 400) {
          lastEmote = now
          emote(id, msg.emote)
        } else if (lobby.playing && validMove(msg, lobby.settings.mode) && now - lastMove > 100) {
          lastMove = now
          events.move?.(id, msg)
        }
      }
    }

    function join(link: Link) {
      server = link
      link.onClose = () => end(DISCONNECTED)
      link.onText = (text) => {
        if (closed) return
        let msg
        try {
          msg = JSON.parse(text)
        } catch {
          return end('Unreadable room data.')
        }
        if (!msg || typeof msg !== 'object') return
        if (msg.left === true) return end('The host closed this room.')
        if (msg.busy) return end('No open seats. Ask the host to open a Human slot before starting.')
        if (msg.lobby) {
          if (!validLobby(msg.lobby))
            return end('Incompatible lobby. Check that both games are up to date.')
          lobby = msg.lobby
          if (!opened) {
            if (
              !Number.isInteger(msg.seat) ||
              msg.seat < 1 ||
              msg.seat > 7 ||
              typeof msg.token !== 'string' ||
              !/^[A-Z0-9]{26}$/.test(msg.token)
            )
              return end('Invalid seat assignment.')
            me = msg.seat
            rememberSeat(code, msg.token)
            rejoining = lobby.playing
            begin()
          } else {
            if (!lobby.playing) rejoining = false
            events.lobby?.(room.lobby)
          }
        } else if (opened && lobby.playing && 'state' in msg) {
          if (events.validate && !events.validate(msg.state))
            return end('Invalid game update from host.')
          events.state?.(msg.state, rejoining)
          rejoining = false
        } else if (
          opened &&
          Number.isInteger(msg.id) &&
          lobby.slots[msg.id] &&
          EMOTES.includes(msg.emote)
        ) {
          emote(msg.id, msg.emote)
        }
      }
      link.send(JSON.stringify(claimSeat(code)))
    }

    const room: Room<T> = {
      code,
      invite: url.href,
      host,
      get me() {
        return me
      },
      get lobby() {
        return structuredClone(lobby)
      },
      get players() {
        return lobby.slots
          .filter(
            (s) =>
              s.kind === 'bot' || (s.kind === 'human' && (s.connected || (lobby.playing && s.reserved))),
          )
          .map((s) => {
            const disconnected = s.kind === 'human' && !s.connected
            return {
              id: s.id,
              team: s.team,
              name: s.name,
              bot: disconnected || s.kind === 'bot' ? s.tier : null,
              disconnected,
            }
          })
      },
      get canStart() {
        const players = room.players
        return (
          !closed &&
          !lobby.playing &&
          new Set(players.map((p) => p.team)).size >= 2 &&
          players.every((p) => p.bot || lobby.slots[p.id].ready)
        )
      },
      configure(settings, slots) {
        if (!host || closed || lobby.playing) return
        const next = {
          settings: { ...settings },
          playing: false,
          slots: lobby.slots.map((old, id) => {
            const slot = slots[id] ?? old
            const kind = old.connected ? 'human' : slot.kind
            const name = kind === 'bot' ? BOTS[id] : 'Player ' + (id + 1)
            return {
              id,
              team: settings.ffa ? id : id % 2,
              kind,
              name,
              tier: slot.tier,
              ready: !id || kind === 'bot',
              connected: old.connected,
            }
          }),
        }
        if (!validLobby(next)) return
        lobby = next
        sync()
      },
      ready(value) {
        if (!host && !closed && !lobby.playing) server?.send(JSON.stringify({ ready: value }))
      },
      start() {
        if (!host || !room.canStart) return false
        lobby.playing = true
        sync()
        return true
      },
      publish(state) {
        if (!host || closed || !lobby.playing) return
        // Freeze exactly the packet sent to the guests, including sampled points.
        latest = JSON.stringify({ state })
        broadcast(latest)
      },
      submit(move) {
        if (closed || !lobby.playing || !validMove(move, lobby.settings.mode)) return
        if (host) events.move?.(me, move)
        else server?.send(JSON.stringify(move))
      },
      emote(text) {
        if (closed || !EMOTES.includes(text)) return
        if (host) emote(me, text)
        else server?.send(JSON.stringify({ emote: text }))
      },
      back() {
        if (!host || closed || !lobby.playing) return
        lobby.playing = false
        latest = undefined
        for (const s of lobby.slots) {
          delete s.reserved
          if (!s.connected) tokens.delete(s.id)
          s.ready = !s.id || s.kind === 'bot'
        }
        sync()
      },
      close() {
        end()
      },
    }
    if (events.signal?.aborted) return cancel()
    events.signal?.addEventListener('abort', cancel, { once: true })
    try {
      wire = transport({ host, code, turn, ready: begin, connect: host ? accept : join, end })
    } catch (error) {
      end(error instanceof Error ? error.message : 'Could not open the connection.')
    }
  })
}
