import { describe, expect, it } from 'vitest'
import katex from 'katex'
import { parse, MAX_EXPRESSION } from '../src/engine/parser'

const math = (s: string) => parse(s, 'function')
describe('expression grammar', () => {
  it('respects exponents, implicit multiplication and unary minus', () => {
    expect(math('-2^2 + 2^3^2').evaluate(0)).toBe(508)
    expect(math('2^-3').evaluate(0)).toBe(0.125)
    expect(math('0.5x(x+1)+(x-2)(x+2)').evaluate(3)).toBe(11)
    expect(math('2sin(π/2)+.5cos(0)+3e^0').evaluate(0)).toBe(5.5)
    expect(math('1e-3x').evaluate(10)).toBeCloseTo(0.01)
  })
  it('supports legal variables for each mode', () => {
    expect(parse('x+y', 'first').evaluate(1, 2)).toBe(3)
    const second = parse("45;2y'+x-v", 'second')
    expect(second.evaluate(1, 0, 2)).toBe(3)
    expect(second.angle).toBe(45)
    const curve = parse('2t;cos(t)', 'parametric')
    expect(curve.paramX?.(2)).toBe(4)
    expect(curve.evaluate(0)).toBe(1)
    expect(() => math('y+1')).toThrow()
    expect(() => parse('x+1;t', 'parametric')).toThrow()
    expect(() => parse("y'", 'first')).toThrow()
    expect(() => parse('90;0', 'second')).toThrow()
    expect(() => parse('45;0;0', 'second')).toThrow()
  })
  it('distinguishes linear expressions from curves', () => {
    for (const source of ['0', '0.5x', 'x+3', '(2x-1)/sqrt(5)', 'x^1'])
      expect(math(source).linear).toBe(true)
    for (const source of ['x*x', 'sin(x)', '1/x', 'pow(x,2)', 'abs(x)'])
      expect(math(source).linear).toBe(false)
  })
  it('renders math only from validated tokens', () => {
    const steps = ['5/(1+e^(-200(x-4)))', 'sqrt(abs(x))+ln(1+x)', 'min(2,max(1,x))', '2.5e-6x']
    for (const source of steps)
      expect(() => katex.renderToString(math(source).tex, { throwOnError: true })).not.toThrow()
  })
  it.each([
    '',
    'sin',
    '1+',
    '1..2',
    '1 2',
    '()',
    'x)',
    'sin(,)',
    'max(2)',
    '__proto__',
    'constructor(x)',
    'x=2',
    'globalThis',
    '1;alert(1)',
    'Math.sin(x)',
    '1/2;1/3',
    '1e999',
    'x[0]',
    '\\htmlClass{x}{x}',
  ])('rejects invalid input %s', (source) => {
    expect(() => math(source)).toThrow()
  })
  it('caps both raw length and depth before evaluation', () => {
    expect(() => math(' '.repeat(MAX_EXPRESSION) + '0')).toThrow()
    expect(() => math('('.repeat(50) + 'x' + ')'.repeat(50))).toThrow()
    expect(() => math('2^'.repeat(60) + '2')).toThrow()
    expect(() => math('2+'.repeat(60) + 'x')).toThrow()
    expect(() => math('-'.repeat(60) + 'x')).toThrow()
  })
})
