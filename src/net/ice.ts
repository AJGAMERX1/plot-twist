import type { Turn } from './transport'

export const defaultRelay = (import.meta.env.VITE_TURN_WORKER_URL ?? '').trim()

function endpoint(value: string) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('Enter a complete relay Worker URL starting with https://.')
  }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (
    !(url.protocol === 'https:' || (local && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('Use an HTTPS Worker URL without passwords, query parameters or fragments.')
  }
  if (url.pathname === '/') url.pathname = '/turn-credentials'
  return url.href
}

function relayServers(payload: unknown): RTCIceServer[] {
  const entries = (payload as { iceServers?: RTCIceServer[] })?.iceServers
  if (!Array.isArray(entries) || entries.length > 12) return []
  const result: RTCIceServer[] = []
  for (const entry of entries) {
    if (
      !entry ||
      typeof entry.username !== 'string' ||
      !entry.username ||
      typeof entry.credential !== 'string' ||
      !entry.credential
    )
      continue
    const urls = (Array.isArray(entry.urls) ? entry.urls : [entry.urls]).filter(
      (url) =>
        typeof url === 'string' &&
        /^turns?:turn\.cloudflare\.com:\d+(\?transport=(udp|tcp))?$/.test(url),
    )
    if (urls.length) result.push({ urls, username: entry.username, credential: entry.credential })
  }
  return result
}

/** Relay passwords are fetched per connection, never saved or put into invite links. */
export async function iceServers(turn?: Turn): Promise<RTCIceServer[]> {
  const direct = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]
  const value = turn?.workerUrl.trim() ?? defaultRelay
  if (!value) return direct
  const url = endpoint(value)
  let res
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5500)
  try {
    res = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    })
    if (res.ok) {
      const servers = relayServers(await res.json())
      if (servers.length) return [...direct, ...servers]
    }
  } catch {
    if (controller.signal.aborted)
      throw new Error('The relay took too long to answer. Retry or use a direct connection.')
    if (!res)
      throw new Error(
        'Cannot reach the relay. Check its address and whether it allows this site, or try a direct connection.',
      )
  } finally {
    clearTimeout(timer)
  }
  if (res?.status === 429)
    throw new Error('Too many relay requests. Wait a minute or try a direct connection.')
  if (res?.status === 404)
    throw new Error('The relay URL was not found. Check the /turn-credentials path.')
  if (res?.status === 503)
    throw new Error('The relay is missing its server settings. Try a direct connection.')
  if (res?.ok)
    throw new Error(
      'The Worker did not return usable Cloudflare relay credentials. Try a direct connection.',
    )
  throw new Error(
    'The relay could not issue temporary credentials. Try again or use a direct connection.',
  )
}
