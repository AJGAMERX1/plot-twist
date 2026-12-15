export type Cue = 'click' | 'type' | 'charge' | 'whoosh' | 'impact' | 'kill' | 'win' | 'miss' | 'pickup'

// Scott Joplin, The Entertainer (John Stark & Son, 1902), first strain,
// pp. 2–3. Reduced to two voices with octave displacement for the lead.
// Library of Congress, Music Division, https://www.loc.gov/item/2023864238/
// Each column is a sixteenth in the lead and an eighth in the bass.
// Pitch numbers are MIDI semitones. Zero continues the previous note.
const lead = [
  [64, 72, 0, 64, 72, 0, 64, 72],
  [0, 0, 0, 0, 0, 72, 74, 75],
  [76, 72, 74, 76, 0, 71, 74, 0],
  [72, 0, 0, 0, 0, 0, 62, 63],
  [64, 72, 0, 64, 72, 0, 64, 72],
  [0, 0, 0, 0, 0, 0, 71, 67],
  [66, 71, 74, 77, 0, 76, 74, 71],
  [76, 0, 0, 0, 0, 0, 62, 63],
  [64, 72, 0, 64, 72, 0, 64, 72],
  [0, 0, 0, 0, 0, 72, 74, 75],
  [76, 72, 74, 76, 0, 71, 74, 0],
  [72, 0, 0, 0, 0, 0, 72, 74],
  [76, 72, 74, 76, 0, 72, 74, 72],
  [74, 71, 72, 74, 0, 71, 72, 71],
  [76, 72, 74, 76, 0, 71, 74, 0],
  [72, 0, 0, 0, 0, 0, 62, 63],
].flat()
const bass = [
  [48, 52, 43, 55],
  [41, 57, 40, 55],
  [43, 52, 43, 53],
  [48, 52, 52, 55],
  [48, 52, 43, 55],
  [41, 57, 40, 39],
  [36, 50, 50, 57],
  [55, 43, 45, 47],
  [48, 52, 43, 55],
  [41, 57, 40, 55],
  [43, 52, 43, 53],
  [48, 52, 55, 0],
  [48, 55, 46, 55],
  [45, 55, 44, 55],
  [43, 50, 43, 50],
  [48, 43, 45, 47],
].flat()

// Render once, then let the audio thread loop the buffer sample-accurately.
// This keeps sequencing independent of frame rate and browser timer throttling.
function makeLoop(ctx: AudioContext) {
  const rate = 22050
  const tick = Math.round(rate * 0.16)
  const loop = ctx.createBuffer(1, lead.length * tick, rate)
  const samples = loop.getChannelData(0)
  const table = Float32Array.from({ length: 2048 }, (_, i) => {
    const a = (i * Math.PI) / 1024
    return Math.sin(a) + 0.28 * Math.sin(2 * a) + 0.18 * Math.sin(3 * a) + 0.06 * Math.sin(5 * a)
  })
  function voice(notes: number[], step: number, level: number) {
    for (let i = 0; i < notes.length; i++) {
      if (!notes[i]) continue
      let end = i + 1
      while (notes[end] === 0) end++
      const length = (end - i) * step
      const period = (440 * 2 ** ((notes[i] - 69) / 12) * 2048) / rate
      const decay = Math.exp(-3 / length)
      const start = i * step
      let amp = level * (i % 2 ? 0.88 : 1)
      for (let j = 0; j < length; j++) {
        const envelope = Math.min(1, j / 66, (length - j) / 420)
        samples[start + j] += table[Math.floor(j * period) & 2047] * amp * envelope
        amp *= decay
      }
    }
  }
  voice(lead, tick, 0.18)
  voice(bass, tick * 2, 0.13)
  return loop
}

const clamp = (volume: number) => (Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0)
class InkAudio {
  private ctx?: AudioContext
  private effects = 0.65
  private music = 0
  private fxBus!: GainNode
  private musicBus!: GainNode
  private loop?: AudioBuffer
  private player?: AudioBufferSourceNode
  private noise!: AudioBuffer
  private motion = new Set<{ source: AudioScheduledSourceNode; gain: GainNode }>()
  private last = new Map<Cue, number>()

  unlock() {
    if (typeof AudioContext === 'undefined') return
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      this.fxBus = ctx.createGain()
      this.musicBus = ctx.createGain()
      this.fxBus.gain.value = this.effects
      this.musicBus.gain.value = this.music
      // Keep transients clear while limiting peaks when several cues coincide.
      const mix = ctx.createGain()
      mix.gain.value = 0.5
      const limiter = ctx.createWaveShaper()
      limiter.curve = Float32Array.from({ length: 2049 }, (_, i) => {
        const x = (i - 1024) / 512
        return Math.abs(x) <= 0.6
          ? x
          : Math.sign(x) * (0.6 + 0.38 * Math.tanh((Math.abs(x) - 0.6) / 0.38))
      })
      this.fxBus.connect(mix)
      this.musicBus.connect(mix)
      mix.connect(limiter).connect(ctx.destination)
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      this.volume(this.effects, this.music)
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
  }

  volume(effects: number, music: number) {
    this.effects = clamp(effects)
    this.music = clamp(music)
    const ctx = this.ctx
    if (!ctx) return
    this.fxBus.gain.setTargetAtTime(this.effects, ctx.currentTime, 0.012)
    this.musicBus.gain.setTargetAtTime(this.music, ctx.currentTime, 0.012)
    if (this.music && !this.player) {
      this.loop ??= makeLoop(ctx)
      const source = (this.player = ctx.createBufferSource())
      source.buffer = this.loop
      source.loop = true
      source.connect(this.musicBus)
      source.start()
    } else if (!this.music && this.player) {
      this.player.stop(ctx.currentTime + 0.06)
      this.player = undefined
    }
  }

  stop() {
    const now = this.ctx?.currentTime ?? 0
    for (const { source, gain } of this.motion) {
      gain.gain.setValueAtTime(1, now)
      gain.gain.linearRampToValueAtTime(0, now + 0.022)
      source.stop(now + 0.025)
    }
    this.motion.clear()
  }

  play(kind: Cue) {
    const ctx = this.ctx
    if (!ctx || !this.effects || ctx.state === 'closed') return
    const now = ctx.currentTime
    // A single impact should still sound like one event in an eight-way volley.
    if (now - (this.last.get(kind) ?? -1) < 0.025) return
    this.last.set(kind, now)
    const moving = kind === 'charge' || kind === 'whoosh'
    const noise = this.noise,
      bus = this.fxBus,
      motion = this.motion
    function sweep(
      wave: OscillatorType | 'air' | 'dust',
      from: number,
      to: number,
      seconds: number,
      level: number,
      attack = 0.003,
      delay = 0,
    ) {
      const start = now + delay,
        end = start + seconds
      let source: AudioScheduledSourceNode, frequency: AudioParam
      const gain = ctx!.createGain()
      if (wave === 'air' || wave === 'dust') {
        const src = ctx!.createBufferSource()
        src.buffer = noise
        const filter = ctx!.createBiquadFilter()
        filter.type = wave === 'air' ? 'bandpass' : 'lowpass'
        filter.Q.value = wave === 'air' ? 1.1 : 0.65
        src.connect(filter).connect(gain)
        frequency = filter.frequency
        source = src
      } else {
        const src = ctx!.createOscillator()
        src.type = wave
        src.connect(gain)
        frequency = src.frequency
        source = src
      }
      frequency.setValueAtTime(from, start)
      frequency.exponentialRampToValueAtTime(to, end)
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(level, start + attack)
      gain.gain.exponentialRampToValueAtTime(0.0001, end)
      if (moving) {
        const gate = ctx!.createGain()
        gain.connect(gate).connect(bus)
        const entry = { source, gain: gate }
        motion.add(entry)
        source.onended = () => motion.delete(entry)
      } else gain.connect(bus)
      source.start(start)
      source.stop(end + 0.005)
    }
    switch (kind) {
      case 'type':
        sweep('air', 2600, 1200, 0.042, 0.11, 0.001)
        sweep('sine', 480 + Math.random() * 160, 215, 0.041, 0.075, 0.002)
        break
      case 'click':
        sweep('triangle', 670, 320, 0.09, 0.16)
        sweep('dust', 5800, 1200, 0.075, 0.14, 0.001)
        break
      case 'charge':
        sweep('triangle', 140, 1160, 0.32, 0.12, 0.245)
        sweep('air', 460, 5400, 0.35, 0.21, 0.255)
        break
      case 'whoosh':
        sweep('dust', 5300, 380, 0.29, 0.32)
        sweep('air', 3100, 460, 0.95, 0.24, 0.09)
        sweep('sine', 560, 93, 0.57, 0.14, 0.01)
        break
      case 'impact':
        sweep('sine', 137, 32, 0.66, 0.43)
        sweep('dust', 6700, 260, 0.82, 0.46, 0.002)
        sweep('air', 4900, 1800, 0.14, 0.25, 0.002, 0.023)
        break
      case 'kill':
        sweep('sine', 620, 115, 0.14, 0.31)
        sweep('triangle', 470, 1950, 0.21, 0.17, 0.004, 0.035)
        sweep('air', 4900, 2850, 0.4, 0.18, 0.005, 0.045)
        break
      case 'miss':
        sweep('air', 1450, 370, 0.39, 0.12, 0.04)
        sweep('sine', 312, 125, 0.24, 0.08)
        break
      case 'pickup':
        sweep('sine', 482, 1880, 0.24, 0.22, 0.044)
        sweep('sine', 1570, 2200, 0.37, 0.08, 0.015, 0.065)
        break
      case 'win':
        sweep('air', 410, 3200, 0.46, 0.28, 0.31)
        sweep('sine', 193, 1660, 0.48, 0.19, 0.21)
        for (let i = 0; i < 12; i++) {
          const f = 700 + Math.random() * 2600
          sweep('sine', f, 1.06 * f, 0.3, 0.063, 0.002, 0.3 + i * 0.04)
        }
        break
    }
  }
}
export const sound = new InkAudio()
