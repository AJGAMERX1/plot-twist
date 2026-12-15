import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../relay/worker'
import { iceServers } from '../src/net/ice'

const origin = 'https://example.github.io'
const url = 'https://relay.example/turn-credentials'
const query = (method = 'POST', site = origin) => new Request(url, { method, headers: { Origin: site } })
const env = {
  ALLOWED_ORIGINS: origin,
  TURN_KEY_ID: 'worker-only-identifier',
  TURN_KEY_API_TOKEN: 'worker-only-key',
  TURN_LIMITER: { limit: async () => ({ success: true }) },
}
const response = {
  iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478'] },
    {
      urls: [
        'turn:turn.cloudflare.com:3478?transport=udp',
        'turns:turn.cloudflare.com:443?transport=tcp',
      ],
      username: 'session',
      credential: 'temporary',
    },
  ],
}

afterEach(() => vi.unstubAllGlobals())

describe('optional relay', () => {
  it('uses public STUN without contacting a Worker in direct mode', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const servers = await iceServers({ workerUrl: '' })
    expect(servers.every((s) => String(s.urls).startsWith('stun:'))).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('requests fresh credentials only from a configured Worker', async () => {
    const fetch = vi.fn(async () => Response.json(response))
    vi.stubGlobal('fetch', fetch)
    const servers = await iceServers({ workerUrl: 'https://relay.example/' })
    expect(servers.at(-1)).toMatchObject(response.iceServers[1])
    expect(fetch).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ method: 'POST', cache: 'no-store', credentials: 'omit' }),
    )
    await expect(iceServers({ workerUrl: 'http://relay.example' })).rejects.toThrow('HTTPS')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('distinguishes throttling, bad responses and network failures', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(
        Response.json({ iceServers: [{ urls: 'turn:non-cloudflare.example:3478' }] }),
      )
      .mockRejectedValueOnce(new Error('unreachable'))
    vi.stubGlobal('fetch', fetch)
    await expect(iceServers({ workerUrl: url })).rejects.toThrow('Wait a minute')
    await expect(iceServers({ workerUrl: url })).rejects.toThrow('usable Cloudflare')
    await expect(iceServers({ workerUrl: url })).rejects.toThrow('Cannot reach')
  })
  it('checks origin, method, server configuration and rate before fetching', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await worker.fetch(query('POST', 'https://other.example'), env)).status).toBe(403)
    expect((await worker.fetch(query('GET'), env)).status).toBe(405)
    expect((await worker.fetch(query('OPTIONS'), env)).status).toBe(204)
    expect((await worker.fetch(query(), { ...env, TURN_KEY_ID: '' })).status).toBe(503)
    expect(
      (
        await worker.fetch(query(), {
          ...env,
          TURN_LIMITER: { limit: async () => ({ success: false }) },
        })
      ).status,
    ).toBe(429)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('only returns ephemeral ICE fields, with exact CORS and no caching or upstream error body', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...response, internal: env.TURN_KEY_API_TOKEN }))
      .mockResolvedValueOnce(new Response('upstream detail', { status: 401 }))
    vi.stubGlobal('fetch', fetch)
    const result = await worker.fetch(query(), env)
    expect(await result.json()).toEqual(response)
    expect(result.headers.get('access-control-allow-origin')).toBe(origin)
    expect(result.headers.get('cache-control')).toContain('no-store')
    const [endpoint, init] = fetch.mock.calls[0]
    expect(endpoint).toBe(
      'https://rtc.live.cloudflare.com/v1/turn/keys/' +
        env.TURN_KEY_ID +
        '/credentials/generate-ice-servers',
    )
    expect(init.headers.Authorization).toBe('Bearer ' + env.TURN_KEY_API_TOKEN)
    expect(JSON.parse(init.body).ttl).toBe(7200)
    const denied = await worker.fetch(query(), env)
    expect(denied.status).toBe(502)
    expect(await denied.text()).toBe('')
  })
})
