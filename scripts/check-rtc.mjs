// Optional smoke test. Uses real WebRTC in two browser processes on one machine.
// The boards keep one clear, level firing lane to make comparisons deterministic.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('..', import.meta.url))
const relay = { workerUrl: process.env.TURN_WORKER_URL ?? '', relayOnly: !!process.env.TURN_WORKER_URL }
const server = await createServer({
  root,
  cacheDir: 'node_modules/.vite-rtc',
  optimizeDeps: { include: ['peerjs'] },
  server: { port: 5376, strictPort: true, host: '127.0.0.1', hmr: false, watch: null },
})
await server.listen()
let browsers = []
try {
  console.log(relay.relayOnly ? 'Testing relay-only connections' : 'Testing direct connections')
  browsers = await Promise.all([chromium.launch(), chromium.launch()])
  const [host, guest] = await Promise.all(
    browsers.map(async (browser, i) => {
      const tab = await browser.newPage()
      tab.on('pageerror', (e) => console.log('pageerror', i, e))
      tab.on('console', (e) => {
        if (e.type() === 'error') console.warn(i, e.text())
      })
      await tab.route('**/network.html*', (route) =>
        route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>RTC integration check</h1>' }),
      )
      await tab.addInitScript(async (relay) => {
        window.relay = relay
        const [{ openGuest, openHost }, rules, { simulate }] = await Promise.all([
          import('/src/net/room.ts'),
          import('/src/engine/rules.ts'),
          import('/src/engine/simulate.ts'),
        ])
        Object.assign(window, { openGuest, openHost, rules, simulate })
        window.packets = []
        window.events = {
          state: (packet, rejoined) => window.packets.push({ packet, rejoined }),
          move: (id, move) => {
            if (!rules.legalTurn(window.match, id, move)) return
            const shots = [simulate(window.match.board, move)]
            window.match = rules.resolveTurn(window.match, shots)
            window.latest = { match: window.match, shots }
            window.room.publish(window.latest)
          },
          end: (reason) => (window.ended = reason),
        }
      }, relay)
      await tab.goto(server.resolvedUrls.local[0] + 'network.html')
      await tab.waitForFunction(() => !!window.events)
      return tab
    }),
  )
  const code = await host.evaluate(async () => {
    window.room = await openHost({ ...rules.defaults, rounds: 3, soldiers: 1 }, events, window.relay)
    return room.code
  })
  console.log('host started')
  const join = () =>
    guest.evaluate(async (code) => {
      window.room = await openGuest(code, events, window.relay)
      return room.me
    }, code)
  assert.equal(await join(), 1)
  console.log('joined')
  await guest.evaluate(() => room.ready(true))
  await host.waitForFunction(() => room.canStart)
  await host.evaluate(() => {
    room.start()
    window.match = rules.createMatch(room.players, room.lobby.settings)
    match.board.obstacles = []
    match.board.soldiers.forEach((s) => (s.y = 0))
    room.publish({ match, shots: [] })
  })
  await guest.waitForFunction(() => packets.length === 1)
  for (let round = 1; round <= 3; round++) {
    if (round > 1) {
      await host.evaluate(() => {
        window.match = rules.nextRound(match)
        match.board.obstacles = []
        match.board.soldiers.forEach((s) => (s.y = 0))
        room.publish({ match, shots: [] })
      })
      await guest.waitForFunction((r) => packets.at(-1).packet.match.round === r, round)
    }
    const move = await host.evaluate(() => {
      const shooter = rules.getSoldier(match, match.active[0])
      return {
        soldierId: shooter.id,
        mode: 'function',
        expression: '0',
        direction: rules.directionFor(shooter),
      }
    })
    if (round === 2) {
      await guest.reload()
      await guest.waitForFunction(() => !!window.events)
      await host.waitForFunction(() => room.players.some((p) => p.disconnected && p.bot))
      console.log('bot takeover')
      assert.equal(await join(), 1)
      await guest.waitForFunction(() => packets.length === 1)
      assert.equal(await guest.evaluate(() => packets[0].rejoined), true)
      console.log('rejoined')
    }
    await (round === 2 ? guest : host).evaluate((move) => room.submit(move), move)
    await guest.waitForFunction(() => packets.at(-1).packet.shots.length > 0)
    const [packet, latest] = await Promise.all([
      guest.evaluate(() => packets.at(-1).packet),
      host.evaluate(() => window.latest),
    ])
    assert.deepEqual(packet, latest)
    console.log(
      'Identical paths and outcomes',
      round,
      packet.shots[0].paths[0].points.length,
      packet.match.score,
    )
    if (round === 3) assert.equal(packet.match.winner, 0)
  }
  await host.evaluate(() => room.close())
  await guest.waitForFunction(() => !!window.ended)
  console.log('Host left', await guest.evaluate(() => window.ended))
} finally {
  await Promise.all([...browsers.map((browser) => browser.close()), server.close()])
}
