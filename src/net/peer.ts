import type { DataConnection, Peer } from 'peerjs'
import { iceServers } from './ice'
import { frames, receiver, type Link, type Transport } from './transport'

const LOST = 'Lost contact with the host. Rejoin by code if the room is still open.'
const SIGNAL = 'Could not reach the PeerJS signaling service. Check your connection and try again.'

function channel(conn: DataConnection, host: boolean, opened: (link: Link) => void, fail: () => void) {
  let closed = false,
    online = false
  let grace: ReturnType<typeof setTimeout> | undefined
  const link: Link = {
    onClose() {},
    onText() {},
    send(text) {
      if (closed) return
      for (const frame of frames(text)) {
        if (!conn.open) break
        conn.send(frame)
      }
    },
    close() {
      if (closed) return
      closed = true
      clearTimeout(grace)
      conn.close()
      if (online) link.onClose()
      else if (!host) fail()
    },
  }
  conn.on('error', link.close)
  conn.on('close', link.close)
  conn.on('iceStateChanged', (state) => {
    clearTimeout(grace)
    // Allow a brief ICE interruption when changing networks.
    if (state === 'disconnected') grace = setTimeout(link.close, 5500)
  })
  conn.on('data', receiver(host, link))
  conn.on('open', () => {
    if (closed) return
    online = true
    opened(link)
  })
}

export const peerTransport: Transport = ({ host, code, turn, connect, end, ready }) => {
  let peer: Peer | undefined, retry: ReturnType<typeof setTimeout> | undefined
  let closed = false,
    registered = false,
    joined = false
  const roomId = 'plotwist-v1-' + code
  const stop = () => {
    closed = true
    clearTimeout(retry)
    peer?.destroy()
    window.removeEventListener('pagehide', stop)
  }

  const init = async () => {
    if (!navigator.onLine)
      return end('Your browser is offline. Reconnect to the internet and try again.')
    if (!window.RTCPeerConnection) return end('Your browser needs WebRTC to join online rooms.')
    const { Peer } = await import('peerjs')
    if (closed) return
    let servers
    try {
      servers = await iceServers(turn)
    } catch (e) {
      return end(e instanceof Error ? e.message : 'Could not set up the relay.')
    }
    if (closed) return
    const config: RTCConfiguration = {
      iceServers: servers,
      iceTransportPolicy: turn?.relayOnly ? 'relay' : 'all',
    }
    try {
      new RTCPeerConnection(config).close()
    } catch {
      return end('The browser rejected these network settings. Check the relay configuration.')
    }
    const clientId = 'plotwist-guest-' + crypto.getRandomValues(new Uint32Array(4)).join('-')
    const endpoint = (peer = new Peer(host ? roomId : clientId, { config, secure: true }))
    window.addEventListener('pagehide', stop)
    endpoint.on('error', (error) => {
      if (closed) return
      if (error.type === 'unavailable-id')
        return end('This room code is in use. Please open another room.')
      if (error.type === 'webrtc' && !host && !joined)
        return end('The browser could not set up a WebRTC connection. Try another network or browser.')
      if (error.type === 'peer-unavailable' && !host && !joined)
        return end('Room not found. Check the code with the host.')
      if (!registered) end(SIGNAL)
    })
    endpoint.on('connection', (conn) => {
      if (!host || conn.serialization !== 'raw' || !conn.reliable) return conn.close()
      channel(conn, host, connect, () => {})
    })
    endpoint.on('call', (call) => call.close())
    endpoint.on('open', () => {
      if (closed || registered) return
      registered = true
      if (host) return ready()
      let conn: DataConnection
      try {
        conn = endpoint.connect(roomId, { reliable: true, serialization: 'raw' })
      } catch {
        return end('The browser could not open a peer connection. Try a different browser or network.')
      }
      if (!conn) return end(SIGNAL)
      const fail = () =>
        end(
          servers.length > 2
            ? 'The host could not be reached, even through the relay. Check the host is online or try another network.'
            : 'The host could not be reached directly. Try the Cloudflare relay or a different network.',
        )
      channel(
        conn,
        host,
        (link) => {
          joined = true
          connect(link)
        },
        fail,
      )
    })
    endpoint.on('close', () => {
      if (!closed) end(host ? SIGNAL : LOST)
    })
    // Signaling may go away without disrupting established RTC channels.
    // Reconnect the rendezvous so new guests and returning players can join.
    endpoint.on('disconnected', () => {
      if (closed) return
      if (!registered || (!host && !joined)) return end(SIGNAL)
      if (!host) return
      clearTimeout(retry)
      retry = setTimeout(() => {
        if (!closed && endpoint.disconnected && !endpoint.destroyed) endpoint.reconnect()
      }, 2500)
    })
  }
  init().catch(() => end(SIGNAL))
  return { close: stop }
}
