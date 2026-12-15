// Deploy separately from the game. Both TURN values are encrypted Worker
// secrets. Requests cannot set the upstream hostname, key ID, TTL or method.
interface Environment {
  ALLOWED_ORIGINS: string
  TURN_KEY_ID: string
  TURN_KEY_API_TOKEN: string
  TURN_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

export default {
  async fetch(request: Request, env: Environment) {
    if (new URL(request.url).pathname !== '/turn-credentials') return new Response(null, { status: 404 })
    const origin = request.headers.get('Origin')
    if (
      !origin ||
      origin === 'null' ||
      !env.ALLOWED_ORIGINS?.split(',')
        .map((s) => s.trim())
        .includes(origin)
    ) {
      return new Response(null, { status: 403 })
    }
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'private, no-store',
      Vary: 'Origin',
    }
    const empty = (status: number) => new Response(null, { status, headers })
    if (request.method === 'OPTIONS') return empty(204)
    if (request.method !== 'POST') return empty(405)
    if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN || !env.TURN_LIMITER) return empty(503)
    try {
      const key = request.headers.get('CF-Connecting-IP') || 'unknown'
      if (!(await env.TURN_LIMITER.limit({ key })).success) return empty(429)
      const id = encodeURIComponent(env.TURN_KEY_ID)
      const result = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + env.TURN_KEY_API_TOKEN,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ttl: 7200 }),
          redirect: 'error',
        },
      )
      if (!result.ok) return empty(result.status === 429 ? 429 : 502)
      const { iceServers } = (await result.json()) as { iceServers: RTCIceServer[] }
      if (!Array.isArray(iceServers) || !iceServers.length) return empty(502)
      const servers = iceServers.map(({ urls, username, credential }) => ({
        urls,
        username,
        credential,
      }))
      return Response.json({ iceServers: servers }, { headers })
    } catch {
      return empty(502)
    }
  },
}
