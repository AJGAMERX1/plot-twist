import type { Mode } from './types'

export const MAX_EXPRESSION = 200
const MAX_DEPTH = 24
const unary: Record<string, (a: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: Math.exp,
  log: Math.log,
  ln: Math.log,
  log10: Math.log10,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sign: Math.sign,
}
const binary: Record<string, (a: number, b: number) => number> = {
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
}
export const FUNCTIONS = [...Object.keys(unary), ...Object.keys(binary)]

type Evaluate = (x: number, y?: number, slope?: number) => number
export interface Formula {
  tex: string
  linear: boolean
  evaluate: Evaluate
  paramX?: Evaluate
  angle?: number
}
interface Term {
  run: Evaluate
  tex: string
  degree: number // Infinity means not provably polynomial.
  depth: number
}
function term(run: Evaluate, tex: string, degree: number, depth = 1): Term {
  if (depth > MAX_DEPTH) throw new Error('Expression is too deeply nested.')
  // Constant folding makes expensive constant subexpressions cost one lookup.
  if (degree === 0) {
    const value = run(0)
    run = () => value
  }
  return { run, tex, degree, depth }
}
function powerDegree(base: Term, exponent: Term): number {
  if (exponent.degree !== 0) return Infinity
  if (base.degree === 0) return 0
  const n = exponent.run(0)
  return n >= 1 && Number.isInteger(n) ? base.degree * n : Infinity
}

/**
 * Parse a single right-hand side. Only trusted operations and literal numbers
 * enter the expression tree. Display math is built from those same nodes.
 */
function compile(source: string, mode: Mode): Term {
  const input = source
    .toLowerCase()
    .replaceAll('π', 'pi')
    .replaceAll('−', '-')
    .replaceAll('×', '*')
    .replaceAll('÷', '/')
    .replaceAll('′', "'")
    .replaceAll('**', '^')
  const tokens = input.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|y'|log10|[a-z]+|\S/g) ?? []
  let cursor = 0
  const peek = () => tokens[cursor] ?? ''
  function take(expected: string) {
    if (peek() !== expected)
      throw new Error(`Expected “${expected}”${peek() ? ` before “${peek()}”` : ''}.`)
    cursor++
  }
  function atom(depth: number): Term {
    if (depth > MAX_DEPTH) throw new Error('Expression is too deeply nested.')
    const name = peek()
    cursor++
    if (!name) throw new Error('Enter a number, variable or function.')
    if (name === '(') {
      const a = expression(depth + 1)
      take(')')
      return term(a.run, `\\left(${a.tex}\\right)`, a.degree, a.depth + 1)
    }
    if (/^[\d.]/.test(name)) {
      const n = Number(name)
      if (!Number.isFinite(n)) throw new Error('Invalid number.')
      if (/^[\d.]/.test(peek())) throw new Error('Check the decimal point or add an operator.')
      return term(() => n, name.replace(/e([+-]?\d+)/, '\\cdot 10^{$1}'), 0)
    }
    if (name === 'pi' || name === 'e') {
      return name === 'pi' ? term(() => Math.PI, '\\pi ', 0) : term(() => Math.E, 'e', 0)
    }
    if (mode === 'parametric' ? name === 't' : name === 'x') return term((x) => x, name, 1)
    if ((mode === 'first' || mode === 'second') && name === 'y') return term((_, y = 0) => y, 'y', 1)
    if (mode === 'second' && (name === "y'" || name === 'v')) return term((_, __, v = 0) => v, "y'", 1)
    if (!Object.hasOwn(unary, name) && !Object.hasOwn(binary, name)) {
      throw new Error(`Unknown symbol “${name}”.`)
    }
    take('(')
    const a = expression(depth + 1)
    if (Object.hasOwn(binary, name)) {
      take(',')
      const b = expression(depth + 1)
      take(')')
      const fn = binary[name]
      const degree = name === 'pow' ? powerDegree(a, b) : a.degree || b.degree ? Infinity : 0
      return term(
        (x, y, v) => fn(a.run(x, y, v), b.run(x, y, v)),
        `\\operatorname{${name}}\\left(${a.tex},${b.tex}\\right)`,
        degree,
        Math.max(a.depth, b.depth) + 1,
      )
    }
    take(')')
    const fn = unary[name]
    const tex =
      name === 'sqrt'
        ? `\\sqrt{${a.tex}}`
        : name === 'abs'
          ? `\\left|${a.tex}\\right|`
          : `\\operatorname{${name}}\\left(${a.tex}\\right)`
    return term((x, y, v) => fn(a.run(x, y, v)), tex, a.degree ? Infinity : 0, a.depth + 1)
  }
  function factor(depth: number): Term {
    if (depth > MAX_DEPTH) throw new Error('Expression is too deeply nested.')
    if (peek() === '+' || peek() === '-') {
      const sign = tokens[cursor++]
      const a = factor(depth + 1)
      return sign === '+' ? a : term((x, y, v) => -a.run(x, y, v), '-' + a.tex, a.degree, a.depth + 1)
    }
    const a = atom(depth)
    if (peek() !== '^') return a
    cursor++
    const b = factor(depth + 1)
    return term(
      (x, y, v) => Math.pow(a.run(x, y, v), b.run(x, y, v)),
      `{${a.tex}}^{${b.tex}}`,
      powerDegree(a, b),
      Math.max(a.depth, b.depth) + 1,
    )
  }
  function product(depth: number): Term {
    let value = factor(depth)
    while (peek() === '*' || peek() === '/' || /^[a-z(\d.]/.test(peek())) {
      const op = peek() === '*' || peek() === '/' ? tokens[cursor++] : ''
      const a = value,
        b = factor(depth)
      const d = Math.max(a.depth, b.depth) + 1
      if (op === '/') {
        value = term(
          (x, y, v) => a.run(x, y, v) / b.run(x, y, v),
          `\\frac{${a.tex}}{${b.tex}}`,
          b.degree ? Infinity : a.degree,
          d,
        )
      } else {
        const join = op || /^[.\d]/.test(b.tex) ? '\\cdot ' : '\\,'
        value = term(
          (x, y, v) => a.run(x, y, v) * b.run(x, y, v),
          a.tex + join + b.tex,
          a.degree + b.degree,
          d,
        )
      }
    }
    return value
  }
  function expression(depth: number): Term {
    let value = product(depth)
    while (peek() === '+' || peek() === '-') {
      const op = tokens[cursor++]
      const a = value,
        b = product(depth)
      const run: Evaluate =
        op === '+'
          ? (x, y, v) => a.run(x, y, v) + b.run(x, y, v)
          : (x, y, v) => a.run(x, y, v) - b.run(x, y, v)
      value = term(run, a.tex + op + b.tex, Math.max(a.degree, b.degree), Math.max(a.depth, b.depth) + 1)
    }
    return value
  }
  const result = expression(1)
  if (peek()) throw new Error(`Unexpected “${peek()}”.`)
  return result
}

export function parse(expression: string, mode: Mode): Formula {
  if (
    typeof expression !== 'string' ||
    expression.length > MAX_EXPRESSION + (mode === 'second' ? 8 : 0)
  ) {
    throw new Error('Use at most 200 characters.')
  }
  if (!['function', 'first', 'second', 'parametric'].includes(mode))
    throw new Error('Unknown shot mode.')
  const parts = expression.split(';')
  if (mode === 'parametric') {
    if (parts.length !== 2) throw new Error('Enter both x(t) and y(t).')
    const x = compile(parts[0], mode),
      y = compile(parts[1], mode)
    return { linear: false, tex: `x(t)=${x.tex},\\quad y(t)=${y.tex}`, evaluate: y.run, paramX: x.run }
  }
  let angle: number | undefined
  if (mode === 'second') {
    const prefix = parts.shift()!
    angle = Number(prefix)
    if (prefix.length > 7 || !/^[+-]?\d+(?:\.\d+)?$/.test(prefix) || Math.abs(angle) > 89) {
      throw new Error('Choose a launch angle from −89° to 89°.')
    }
  }
  if (parts.length !== 1) throw new Error('Enter one expression.')
  if (parts[0].length > MAX_EXPRESSION) throw new Error('Use at most 200 characters.')
  const f = compile(parts[0], mode)
  return { tex: f.tex, linear: mode === 'function' && f.degree <= 1, evaluate: f.run, angle }
}
