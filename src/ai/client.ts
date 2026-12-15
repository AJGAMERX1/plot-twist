import type { Move } from '../engine/types'
import type { chooseMove } from './search'

type Args = Parameters<typeof chooseMove>
export type Job = { id: number; args: Args }
export type Reply = { id: number; move: Move }

let thread: Worker | undefined
let serial = 0
const inFlight = new Map<number, { resolve: (m: Move) => void; fallback: Move }>()

// Keep one search queue, including for volleys. The host still parses and validates
// every proposal, even in the exceptional case where workers are disabled.
function offline() {
  thread?.terminate()
  thread = undefined
  for (const job of inFlight.values()) job.resolve(job.fallback)
  inFlight.clear()
}

export function plan(...args: Args): Promise<Move> {
  const [board, soldierId, mode] = args
  const direction = board.soldiers.find((s) => s.id === soldierId)?.team === 1 ? -1 : 1
  const fallback: Move = {
    soldierId,
    mode,
    direction,
    expression: mode === 'parametric' ? 't;0' : mode === 'second' ? '0;0' : '0',
  }
  return new Promise<Move>((resolve) => {
    const id = ++serial
    inFlight.set(id, { resolve, fallback })
    try {
      if (!thread) {
        thread = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
        thread.onmessage = ({ data }: MessageEvent<Reply>) => {
          inFlight.get(data.id)?.resolve(data.move)
          inFlight.delete(data.id)
        }
        thread.onerror = thread.onmessageerror = offline
      }
      thread.postMessage({ id, args } satisfies Job)
    } catch {
      offline()
    }
  })
}
