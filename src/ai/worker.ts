import type { Job, Reply } from './client'
import { chooseMove } from './search'

self.onmessage = ({ data: { id, args } }: MessageEvent<Job>) => {
  self.postMessage({ id, move: chooseMove(...args) } satisfies Reply)
}
