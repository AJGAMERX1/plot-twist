// A real game on the published site, in two browsers on different networks.
// Run without ROOM to host. The guest needs the printed six-character code.
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const code = process.env.ROOM
if (code && !/^[A-Z0-9]{6}$/.test(code)) throw Error('Expected a room code')
const guest = !!code
const url = process.env.PAGES_URL || 'https://ajgamerx1.github.io/plot-twist/'
const browser = await chromium.launch()
try {
  const tab = await browser.newPage({ viewport: { width: 1366, height: 880 } })
  tab.setDefaultTimeout(26000)
  const errors = []
  tab.on('pageerror', (e) => errors.push(e))
  // Inspect the actual polyline drawn by the ink pass. This reads no game state.
  await tab.addInitScript(() => {
    let points = []
    window.ink = []
    window.aimPath = []
    const ctx = CanvasRenderingContext2D.prototype
    for (const key of ['beginPath', 'moveTo', 'lineTo', 'stroke']) {
      const draw = ctx[key]
      ctx[key] = function (...args) {
        if (this.canvas.id === 'field') {
          if (key === 'beginPath') points = []
          else if (key === 'stroke') {
            if (this.strokeStyle === '#079cf5' && this.getLineDash().length) window.aimPath = points.slice()
            if (this.lineWidth === 18 && points.length > window.ink.length) window.ink = points.slice()
          } else points.push(args)
        }
        return draw.apply(this, args)
      }
    }
  })
  await tab.goto(url)
  const click = (a) => tab.click('[data-act=' + a + ']')
  await tab.click('[data-do=multi]')
  if (guest) {
    await tab.fill('#pt-code', code)
    await click('join')
    await tab.waitForSelector('[data-act=ready],.pt-error')
    if (await tab.locator('.pt-error').count()) throw Error(await tab.innerText('.pt-error'))
    await click('ready')
    console.log('Joined the host over WebRTC.')
  } else {
    await click('host')
    await tab.waitForSelector('[data-act=invite]')
    await tab.selectOption('[data-rule=soldiers]', '1')
    await tab.fill('[data-rule=seed]', 'INTERNET-42')
    console.log('Room', (await tab.textContent('[data-act=invite]')).trim())
    await tab.click('[data-act=play]:enabled', { timeout: 180000 })
  }
  const shots = ['-0.53247x', '-0.30111x', '-0.65440x']
  const counts = [249, 233, 260]
  const result = createHash('sha256')
  for (let i = 0; i < 3; i++) {
    await tab.waitForSelector('#expression')
    const myTurn = (i === 1) === guest
    if (myTurn) {
      await tab.waitForSelector('#fire:enabled')
      await tab.waitForTimeout(500)
      await tab.fill('#expression', shots[i])
      await tab.waitForFunction((n) => window.aimPath.length === n, counts[i])
      await tab.click('#fire')
    }
    await tab.waitForSelector('#overlay.locked[open]')
    assert.match(await tab.innerText('#feed'), /HIT/)
    const path = await tab.evaluate(() => window.ink)
    assert.equal(path.length, counts[i])
    const aim = await tab.evaluate(() => window.aimPath)
    // The shooter's private preview should match the host path to subpixel precision.
    const pixels = (ps) => ps.map((pair) => pair.map((n) => Math.round(n * 1000)))
    assert.deepEqual(pixels(aim), myTurn ? pixels(path) : [])
    result.update(JSON.stringify(path))
    console.log('Round', i + 1, path.length, 'points', await tab.innerText('#overlay h2'))
    await tab.evaluate(() => {
      window.ink = []
      window.aimPath = []
    })
    if (i < 2) {
      if (!guest) {
        await tab.waitForTimeout(1100)
        await tab.click('[data-do=next]')
      }
      await tab.waitForSelector('#overlay[open]', { state: 'hidden' })
    }
  }
  assert.match(await tab.innerText('#overlay'), /Blue wins!/)
  assert.match((await tab.innerText('#overlay')).replace(/\s+/g, ' '), /2 – 1/)
  assert.deepEqual(errors, [])
  console.log('Rendered path SHA-256', result.digest('hex'))
  if (!guest) await tab.waitForTimeout(1800)
} finally {
  await browser.close()
}
