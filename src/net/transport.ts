/** A transport supplies ordered, reliable, point-to-point text messages. */
export interface Link {
  send(text: string): void
  close(): void
  onText: (text: string) => void
  onClose: () => void
}

export interface Turn {
  workerUrl: string
  relayOnly?: boolean
}

export type Transport = (options: {
  host: boolean
  code: string
  turn?: Turn
  ready(): void
  connect(link: Link): void
  end(reason: string): void
}) => { close(): void }

/** Wire messages travel in-order. A packet may span many RTC messages in Volley. */
const MTU = 12_000
export function frames(text: string): ArrayBuffer[] {
  const bytes = new TextEncoder().encode(text)
  const result: ArrayBuffer[] = []
  for (let i = 0; i < bytes.length; i += MTU) {
    const data = bytes.subarray(i, i + MTU)
    const chunk = new Uint8Array(1 + data.length)
    chunk[0] = i + MTU >= bytes.length ? 1 : 0
    chunk.set(data, 1)
    result.push(chunk.buffer)
  }
  return result
}

export function receiver(host: boolean, link: Link) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const limit = host ? 2048 : 24 * 1024 * 1024
  let packet = '',
    bytes = 0
  return (raw: unknown) => {
    if (!(raw instanceof ArrayBuffer) || raw.byteLength < 2 || raw.byteLength > MTU + 1) {
      return link.close()
    }
    const [last] = new Uint8Array(raw)
    bytes += raw.byteLength - 1
    if (bytes > limit || last > 1 || (!last && raw.byteLength !== MTU + 1)) return link.close()
    try {
      packet += decoder.decode(new Uint8Array(raw, 1), { stream: !last })
    } catch {
      return link.close()
    }
    if (last) {
      const text = packet
      bytes = 0
      packet = ''
      link.onText(text)
    }
  }
}
