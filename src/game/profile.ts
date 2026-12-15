import type { Stats } from '../engine/rules'
export const themes = ['Graph paper', 'Chalkboard', 'Blueprint', 'Neon']
export const loot = [
  ['Classic', 'Grape soda', 'Lime zest', 'Sunset'],
  ['Team color', 'Laser gold', 'Ultraviolet', 'Rose fizz'],
  ['Ink splash', 'Starburst', 'Confetti', 'Fireflies'],
]
export const required = [
  [1, 2, 4, 6],
  [1, 2, 3, 5],
  [1, 3, 4, 5],
]
export const achievements = [
  ['First Blood', 'Hit your first opponent.'],
  ['Straight Shooter', 'Win a match using only lines.'],
  ['Asymptote Assassin', 'Get a kill with a pole or a broken curve.'],
  ['Double Take', 'Hit two or more opponents in one shot.'],
  ['Going the Distance', 'Land a hit more than 40 units along the curve.'],
  ['Daily Dose', 'Complete a Daily Challenge.'],
]
export const skins = ['', 'hue-rotate(67deg)', 'hue-rotate(-98deg)', 'hue-rotate(166deg)']
export const trails = ['', '#ffb000', '#ae56ff', '#fa3c99']
const initial = {
  xp: 0,
  name: 'Player 1',
  badges: [] as number[],
  equipment: [0, 0, 0],
  muted: false,
  effects: 0.55,
  music: 0,
  theme: 0,
  reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  scale: 100,
  best: {} as Record<string, number>,
}
function load() {
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem('plot-twist:v1') || '{}') } as typeof initial
  } catch {
    return initial
  }
}
export const profile = load()
export const level = () => 1 + Math.floor(profile.xp / 100)
export function save() {
  try {
    localStorage.setItem('plot-twist:v1', JSON.stringify(profile))
  } catch {
    /* still playable when storage is disabled */
  }
}
export function reward(stats: Stats, win: boolean, daily: boolean) {
  const xp = 10 + stats.kills * 12 + (win ? 30 : 0)
  profile.xp += xp
  const earned = [
    stats.kills,
    win && stats.shots && stats.linear,
    stats.asymptote,
    stats.multi,
    stats.longest > 40,
    daily && win,
  ]
  const badges = earned.flatMap((v, i) => (v && !profile.badges.includes(i) ? [i] : []))
  profile.badges.push(...badges)
  save()
  return { xp, badges }
}
