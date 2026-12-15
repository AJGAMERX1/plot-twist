import { afterEach, describe, it, expect, vi } from 'vitest'
import {
  createMatch,
  defaults,
  directionFor,
  getSoldier,
  legalTurn,
  resolveTurn,
  type Match,
} from '../src/engine/rules'
import { simulate } from '../src/engine/simulate'
import type { Move, Shot } from '../src/engine/types'
import { defaultSlots, EMOTES, openGuest, openHost } from '../src/net/room'
import { frames, receiver, type Link, type Transport } from '../src/net/transport'

// A transport with the same ordering as the RTC data channel, plus direct
// access to the guest's link for invalid packet tests.
function loopback() {
  const keys = new Map()
  const backup = new Map()
  vi.stubGlobal('localStorage', {
    setItem: (k: string, v: string) => backup.set(k, v),
    getItem: (k: string) => backup.get(k),
  })
  vi.stubGlobal('sessionStorage', {
    setItem: (k: string, v: string) => keys.set(k, v),
    getItem: (k: string) => keys.get(k),
  })
  let listen: (peer: Link) => void
  const guests: Link[] = []
  const transport: Transport = (opts) => {
    if (opts.host) {
      listen = opts.connect
      opts.ready()
      return { close: () => guests.forEach((g) => g.close()) }
    }
    let closed = false
    const to = (other: () => Link): Link => ({
      onText: () => {},
      onClose: () => {},
      send(text: string) {
        queueMicrotask(() => {
          if (!closed) other().onText(text)
        })
      },
      close() {
        if (closed) return
        closed = true
        other().onClose()
        this.onClose()
      },
    })
    const guest: Link = to(() => host)
    const host: Link = to(() => guest)
    guests.push(guest)
    listen(host)
    opts.connect(guest)
    return { close: () => guest.close() }
  }
  return { transport, guests, keys, backup }
}

afterEach(() => vi.unstubAllGlobals())
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

describe('ordered transport', () => {
  it('splits long volleys across RTC frames without breaking UTF-8', () => {
    const packet =
      'a'.repeat(11999) + '🤯' + JSON.stringify(Array(20_000).fill({ x: 1.25555555, y: -1 }))
    const link = { onText: vi.fn(), close: vi.fn(), onClose: vi.fn(), send: vi.fn() }
    const send = receiver(false, link)
    frames(packet).forEach(send)
    expect(link.close).not.toHaveBeenCalled()
    expect(link.onText).toHaveBeenCalledExactlyOnceWith(packet)
    frames('ok').forEach(send)
    expect(link.onText).toHaveBeenLastCalledWith('ok')
  })
  it('bounds incoming messages before parsing', () => {
    const link = { onText: vi.fn(), close: vi.fn(), onClose: vi.fn(), send: vi.fn() }
    const send = receiver(true, link)
    send(frames('x'.repeat(50000))[0])
    send('object')
    send(new Uint8Array([1, 255, 255]).buffer)
    expect(link.close).toHaveBeenCalledTimes(3)
    expect(link.onText).not.toHaveBeenCalled()
  })
})

describe('rooms', () => {
  it('lets users cancel a room handshake and bounds a stalled connection', async () => {
    const close = vi.fn()
    const offline: Transport = () => ({ close })
    const controller = new AbortController()
    const pending = openGuest('ABC123', { signal: controller.signal }, undefined, offline)
    controller.abort()
    await expect(pending).rejects.toThrow('cancelled')
    expect(close).toHaveBeenCalledTimes(1)
    vi.useFakeTimers()
    try {
      const stalled = openGuest('ABC123', {}, undefined, offline)
      vi.advanceTimersByTime(18001)
      await expect(stalled).rejects.toThrow('Could not reach')
      expect(close).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
  it('uses host settings, readiness, slot identity and preset emotes', async () => {
    const { transport, guests } = loopback()
    const emote = vi.fn(),
      move = vi.fn(),
      end = vi.fn()
    const host = await openHost(defaults, { emote, move }, undefined, transport)
    expect(host.code).toMatch(/^[A-Z0-9]{6}$/)
    expect(host.invite).toContain('?room=' + host.code)
    const guest = await openGuest(host.code.toLowerCase(), { end }, undefined, transport)
    expect(guest.me).toBe(1)
    expect(host.canStart).toBe(false)
    expect(guest.start()).toBe(false)
    const slots = defaultSlots()
    slots[1].kind = 'closed'
    slots[2].kind = 'bot'
    slots[2].tier = 'Veteran'
    host.configure({ ...defaults, ffa: true }, slots)
    await flush()
    expect(guest.players).toEqual(host.players)
    expect(host.players.map((p) => [p.team, p.bot])).toEqual([
      [0, null],
      [1, null],
      [2, 'Veteran'],
    ])
    guest.ready(true)
    guest.emote('free text')
    guest.emote(EMOTES[0])
    await flush()
    expect(emote).toHaveBeenCalledExactlyOnceWith(1, EMOTES[0])
    expect(host.start()).toBe(true)
    await flush()
    const m: Move = { soldierId: 1, expression: 'x', direction: 1, mode: 'function' }
    for (const bad of [
      { ...m, player: 0 },
      { ...m, expression: 'x'.repeat(201) },
      { ...m, mode: 'first' },
      { ...m, direction: 0 },
      null,
    ]) {
      guests[0].send(JSON.stringify(bad))
    }
    guests[0].send('invalid')
    guest.submit(m)
    await flush()
    expect(move).toHaveBeenCalledExactlyOnceWith(1, m)
    host.submit(m)
    expect(move).toHaveBeenLastCalledWith(0, m)
    host.back()
    await flush()
    expect(guest.lobby.playing).toBe(false)
    expect(host.canStart).toBe(false)
    host.close()
    await flush()
    expect(end).toHaveBeenCalledWith('The host closed this room.')
  })
  it('reserves a disconnected seat for a bot and restores its snapshot only to the same session', async () => {
    const { transport, keys, backup } = loopback()
    const host = await openHost<{ turn: number }>(defaults, {}, undefined, transport)
    const guest = await openGuest(host.code, {}, undefined, transport)
    const [key, token] = [...keys.entries()][0]
    guest.ready(true)
    await flush()
    host.start()
    const data = { turn: 12 }
    host.publish(data)
    data.turn++
    guest.close()
    expect(host.players[1]).toMatchObject({ id: 1, disconnected: true, bot: 'Cadet' })
    keys.clear()
    backup.clear()
    await expect(openGuest(host.code, {}, undefined, transport)).rejects.toThrow('No open seats')
    keys.set(key, token)
    const state = vi.fn()
    const again = await openGuest(host.code, { state }, undefined, transport)
    await flush()
    expect(again.me).toBe(1)
    expect(state).toHaveBeenCalledExactlyOnceWith({ turn: 12 }, true)
    expect(host.players[1]).toMatchObject({ id: 1, disconnected: false, bot: null })
    expect(keys.get(key)).not.toBe(token)
    host.close()
  })
  it('lets eight people play and restores a closed tab without evicting other guests', async () => {
    const { transport, keys } = loopback()
    const host = await openHost(defaults, {}, undefined, transport)
    const slots = defaultSlots()
    slots.forEach((slot) => (slot.kind = 'human'))
    host.configure({ ...defaults, ffa: true, volley: true }, slots)
    const guests = []
    for (let i = 1; i < 8; i++) {
      keys.clear()
      const guest = await openGuest(host.code, {}, undefined, transport)
      guests.push(guest)
      expect(guest.me).toBe(i)
      guest.ready(true)
    }
    await flush()
    expect(host.players).toHaveLength(8)
    expect(host.start()).toBe(true)
    guests[6].close()
    await flush()
    expect(guests[0].players[7].disconnected).toBe(true)
    keys.clear()
    const restored = await openGuest(host.code, {}, undefined, transport)
    expect(restored.me).toBe(7)
    expect(restored.players.every((p) => !p.bot)).toBe(true)
    host.close()
  })
  it('finishes a host-simulated round with identical sampled paths and deaths', async () => {
    const { transport } = loopback()
    type Packet = { match: Match; shots: Shot[] }
    const state = vi.fn()
    const host = await openHost<Packet>(
      { ...defaults, soldiers: 1, rounds: 1 },
      {
        move(id, move) {
          if (!legalTurn(match, id, move)) return
          const shots = [simulate(match.board, move)]
          match = resolveTurn(match, shots)
          host.publish({ match, shots })
        },
      },
      undefined,
      transport,
    )
    const guest = await openGuest<Packet>(host.code, { state }, undefined, transport)
    guest.ready(true)
    await flush()
    host.start()
    let match = createMatch(host.players, host.lobby.settings)
    match.board.obstacles = []
    match.board.soldiers.forEach((s) => (s.y = 0))
    host.publish({ match, shots: [] })
    const shooter = getSoldier(match, match.active[0])
    const line: Move = {
      soldierId: shooter.id,
      expression: '0',
      direction: directionFor(shooter),
      mode: 'function',
    }
    await flush()
    guest.submit(line) // wrong owner
    await flush()
    expect(match.turn).toBe(0)
    const expected = simulate(match.board, line)
    host.submit(line)
    await flush()
    expect(match.winner).toBe(0)
    expect(state).toHaveBeenLastCalledWith({ match, shots: [expected] }, false)
    host.close()
  })
})
