import { parse, FUNCTIONS } from '../engine/parser'
import type { Mode, Move } from '../engine/types'
import katex from 'katex'
import { icon } from './icons'
import { sound } from './audio'
export const esc = (s: string) => s.replace(/[&<>"']/g, (x) => '&#' + x.charCodeAt(0) + ';')
const lhs = { function: 'y', first: 'y′', second: 'y″', parametric: 'y(t)' }
export function math(move: Move) {
  const f = parse(move.expression, move.mode)
  const tex =
    (move.mode === 'parametric' ? '' : lhs[move.mode].replaceAll('′', "'").replaceAll('″', "''") + '=') +
    f.tex +
    (f.angle === undefined ? '' : '\\quad ' + f.angle + '^{\\circ}')
  return katex.renderToString(tex, {
    throwOnError: false,
    strict: 'ignore',
    trust: false,
    maxSize: 12,
    output: 'htmlAndMathml',
  })
}
const templates = ['0.5x', '8/(1+e^(-2(x-9)))', '6e^(-((x-12)/4)^2)', '3sin(pi*x/8)']
const labels = ['Line', 'Smooth step', 'Bump', 'Wave']
const keys = [
  '7',
  '8',
  '9',
  '+',
  '-',
  'x',
  '4',
  '5',
  '6',
  '*',
  '/',
  'y',
  '1',
  '2',
  '3',
  '^',
  '(',
  ')',
  '0',
  '.',
  'pi',
  'sin(',
  'cos(',
  '⌫',
]
export class Editor {
  root: HTMLElement
  input!: HTMLInputElement
  aux?: HTMLInputElement
  target!: HTMLInputElement
  fire!: HTMLButtonElement
  prev: Record<number, string[]> = {}
  index = 0
  disabled = true
  id = 0
  direction: 1 | -1 = 1
  mode: Mode = 'function'
  linear = false
  valid = false
  changed: (move?: Move) => void
  submit: (m: Move) => void
  constructor(root: HTMLElement, changed: (move?: Move) => void, submit: (m: Move) => void) {
    this.root = root
    this.changed = changed
    this.submit = submit
  }
  mount(
    mode: Mode,
    id: number,
    d: 1 | -1,
    editable: boolean,
    ffa: boolean,
    initial: string,
    linear = false,
  ) {
    this.id = id
    this.mode = mode
    this.direction = d
    this.index = 0
    this.disabled = !editable
    this.linear = linear
    const aux = mode === 'second' || mode === 'parametric'
    this.root.innerHTML = `<div class="editrow">
  ${ffa ? `<button id="direction" title="Switch direction" aria-label="Switch direction">${icon(d > 0 ? 'ArrowRight' : 'ArrowLeft')}</button>` : ''}
  <div class="formula">
  ${aux ? `<label>${mode === 'second' ? 'Angle' : 'x(t) ='}<input aria-label="${mode === 'second' ? 'Launch angle' : 'x of t'}" id="aux" maxlength="${mode === 'second' ? 7 : 200}" spellcheck="false" autocomplete="off">${mode === 'second' ? '°' : ''}</label>` : ''}
  <label>${lhs[mode]} = <input type="text" maxlength="200" aria-label="Shot expression" id="expression" placeholder="${editable ? 'Enter a function' : 'Waiting…'}" spellcheck="false" autocorrect="off" autocapitalize="off" autocomplete="off"></label>
  <button id="keytoggle" aria-label="Math keypad" title="Math keypad">${icon('Keyboard')}</button>
  </div>
  <button id="fire" class="primary">${icon('Send')} <span>${editable ? 'Fire' : 'Wait'}</span></button></div>
  <div class="editfoot"><div id="preview" aria-live="polite"></div><div class="snips">${labels.map((n, i) => `<button data-snip="${i}" ${linear && i ? 'disabled' : ''}>${icon(['TrendingUp', 'StepForward', 'Mountain', 'Waves'][i], 16)}${n}</button>`).join('')}</div></div>
  <div id="suggest"></div><div id="keypad" hidden>${keys.map((k) => `<button data-key="${k}">${mode === 'parametric' && k === 'x' ? 't' : k}</button>`).join('')}</div>`
    this.input = this.target = this.root.querySelector('#expression')!
    this.aux = this.root.querySelector('#aux') ?? undefined
    this.fire = this.root.querySelector('#fire')!
    this.root.querySelectorAll('button,input').forEach((e) => {
      if (!editable) e.setAttribute('disabled', '')
    })
    this.fire.onclick = () => {
      if (!this.disabled && this.valid) this.submit(this.move())
    }
    const dir = this.root.querySelector<HTMLButtonElement>('#direction')
    if (dir)
      dir.onclick = () => {
        this.direction = this.direction === 1 ? -1 : 1
        dir.innerHTML = icon(this.direction > 0 ? 'ArrowRight' : 'ArrowLeft')
        this.update()
      }
    this.root.querySelector<HTMLButtonElement>('#keytoggle')!.onclick = () => {
      const pad = this.root.querySelector<HTMLElement>('#keypad')!
      pad.hidden = !pad.hidden
    }
    for (const input of [this.input, this.aux]) {
      if (!input) continue
      input.onfocus = () => (this.target = input)
      input.oninput = () => {
        this.index = 0
        sound.play('type')
        this.update(true)
      }
      input.onkeydown = (e) => {
        const suggestion = this.root.querySelector<HTMLButtonElement>('#suggest button')
        if (e.key === 'Tab' && suggestion && !e.shiftKey) {
          e.preventDefault()
          suggestion.click()
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          if (this.valid) this.fire.click()
          else suggestion?.click()
        }
        if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault()
          const h = this.prev[id] ?? []
          this.index = Math.max(0, Math.min(h.length, this.index + (e.key === 'ArrowUp' ? 1 : -1)))
          this.write(h[h.length - this.index] ?? initial)
        }
      }
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(
      (b) =>
        (b.onclick = () => {
          const key = b.innerText,
            t = this.target
          if (t.value === '0' && /^[0-9xytsc]/.test(key)) t.setSelectionRange(0, 1)
          let start = t.selectionStart ?? 0,
            end = t.selectionEnd ?? 0
          if (key === '⌫' && start === end) start = Math.max(0, start - 1)
          if (t.value.length - (end - start) + key.length <= t.maxLength || key === '⌫')
            t.setRangeText(key === '⌫' ? '' : key, start, end, 'end')
          this.update()
        }),
    )
    this.root.querySelectorAll<HTMLButtonElement>('[data-snip]').forEach(
      (b) =>
        (b.onclick = () => {
          const i = Number(b.dataset.snip)
          let source = templates[i]
          if (mode === 'parametric') source = source.replaceAll('x', 't')
          if (mode === 'first')
            source = ['0.5', '4/(cosh(x-9)^2)', '-0.75(x-12)e^(-((x-12)/4)^2)', '1.2cos(pi*x/8)'][i]
          if (mode === 'second')
            source = [
              '0',
              '-8tanh(x-9)/cosh(x-9)^2',
              '(0.094(x-12)^2-0.75)e^(-((x-12)/4)^2)',
              '-0.46sin(pi*x/8)',
            ][i]
          if (mode === 'second' && this.aux) this.aux.value = i === 0 ? '26.565' : i === 3 ? '49.7' : '0'
          const input = this.input
          if (input.value === '0' || input.selectionStart === input.selectionEnd) input.select()
          input.setRangeText(source, input.selectionStart!, input.selectionEnd!, 'end')
          input.focus()
          this.update()
        }),
    )
    this.write(initial)
    if (editable && matchMedia('(pointer:fine)').matches) {
      this.input.focus({ preventScroll: true })
      this.input.select()
    }
  }
  write(value: string) {
    const parts = value.split(';')
    if (this.aux) this.aux.value = parts.length === 2 ? parts[0] : this.mode === 'second' ? '0' : 't'
    this.input.value = parts.at(-1)!
    this.update()
  }
  move(): Move {
    return {
      soldierId: this.id,
      mode: this.mode,
      direction: this.direction,
      expression: (this.aux ? this.aux.value + ';' : '') + this.input.value,
    }
  }
  update(complete = false) {
    const move = this.move(),
      box = this.root.querySelector<HTMLElement>('#preview')!
    const sug = this.root.querySelector<HTMLElement>('#suggest')!
    sug.replaceChildren()
    if (complete && !this.disabled) {
      const t = this.target,
        pos = t.selectionStart ?? t.value.length
      const prefix = t.value.slice(0, pos).match(/[a-z]+$/i)?.[0]
      if (prefix)
        for (const fn of FUNCTIONS.filter((f) => f.startsWith(prefix.toLowerCase())).slice(0, 5)) {
          const b = document.createElement('button')
          b.textContent = fn + '()'
          b.onclick = () => {
            if (t.value.length + fn.length + 2 - prefix.length > t.maxLength) return
            t.setRangeText(fn + '()', pos - prefix.length, pos, 'end')
            t.focus()
            t.selectionEnd = t.selectionStart = pos - prefix.length + fn.length + 1
            this.update()
          }
          sug.append(b)
        }
    }
    try {
      if (this.linear && !parse(move.expression, move.mode).linear)
        throw Error('Lines only. Try a number times x.')
      box.innerHTML = math(move)
      box.className = ''
      this.valid = true
    } catch (e) {
      this.valid = false
      box.textContent = this.disabled ? '' : (e as Error).message
      box.className = 'error'
    }
    this.input.setAttribute('aria-invalid', String(!this.valid && !this.disabled))
    this.fire.disabled = !this.valid || this.disabled
    this.changed(this.valid && !this.disabled ? move : undefined)
  }
  lock(label: string) {
    this.disabled = true
    this.changed()
    this.root.querySelectorAll('button,input').forEach((e) => e.setAttribute('disabled', ''))
    this.fire.querySelector('span')!.textContent = label
    this.root.querySelector('#suggest')!.replaceChildren()
    this.root.querySelector<HTMLElement>('#keypad')!.hidden = true
  }
}
