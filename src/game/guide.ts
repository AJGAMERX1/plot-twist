import { FUNCTIONS } from '../engine/parser'

/** Only static copy and names from the parser's own allowlist enter this HTML. */
export function guide(): string {
  return `
    <p>Your soldier is <strong>(0, 0)</strong>. Positive x points forward, even when you face left. Positive y points up. Enter just the expression after the equals sign.</p>
    <h3>Aim a line</h3>
    <p>Divide height by distance. For a target 12 across and 3 up, type <code>0.25x</code>. For 3 down, use <code>-0.25x</code>. Type <code>0</code> to shoot straight.</p>
    <h3>Clear an obstacle</h3>
    <p><code>6/(1+e^(-4(x-8)))</code><br>Rise 6 units near x = 8. Increase 4 for a sharper step.</p>
    <p><code>5e^(-((x-10)/3)^2)</code><br>Hop up near x = 10 and come back down. Increase 3 for a wider bump.</p>
    <p><code>3sin(pi*x/8)</code><br>Weave 3 units above and below your line. Cross it every 8 units.</p>
    <p>In Graph mode, adding a constant leaves the path unchanged because the shot starts at your soldier. In Quick Match, Training, and Multiplayer, the dashed blue line previews your shot as you type. Online, only you can see your aim.</p>
    <details><summary>Other shot modes</summary>
      <p><strong>First order</strong> sets the slope. Try <code>0.5</code> for a steady climb or <code>1-0.1x</code> to crest at x = 10.</p>
      <p><strong>Second order</strong> sets the change in slope. Try 45° and <code>-0.1</code> to land at x = 20. Use <code>v</code> or <code>y′</code> for the current slope.</p>
      <p><strong>Parametric</strong> controls both coordinates. Try <code>t</code> for x and <code>3sin(t)</code> for y.</p>
    </details>
    <details><summary>Operators and functions</summary>
      <p>Use <code>+ - * / ^ ( )</code>, <code>pi</code> and <code>e</code>. Trig uses radians. Both <code>ln</code> and <code>log</code> use base e.</p>
      <p>${FUNCTIONS.map((name) => `<code>${name}</code>`).join(' ')}</p>
      <p>Put arguments in parentheses. Use two arguments for <code>min</code>, <code>max</code> and <code>pow</code>, as in <code>min(x,4)</code>.</p>
    </details>
    <p>Press <kbd>↑</kbd> and <kbd>↓</kbd> for this soldier’s history. Press <kbd>Enter</kbd> to fire.</p>
  `
}
