export type Mode = 'function' | 'first' | 'second' | 'parametric'
export type Tier = 'Rookie' | 'Cadet' | 'Veteran' | 'Mathemagician'
export type PickupType = 'pierce' | 'mega' | 'shield' | 'time' | 'twin'
export interface Point {
  x: number
  y: number
}
export interface Circle extends Point {
  r: number
}
export interface Pickup extends Point {
  id: number
  type: PickupType
}
export interface Soldier extends Point {
  id: number
  player: number
  team: number
  alive: boolean
  shield?: boolean
  powers: PickupType[]
}
export interface Board {
  soldiers: Soldier[]
  obstacles: Circle[]
  craters: Circle[]
  pickups: Pickup[]
  friendlyFire: boolean
}
export interface Move {
  soldierId: number
  mode: Mode
  expression: string
  direction: 1 | -1
}
export interface Hit extends Point {
  soldierId: number
  shielded: boolean
  distance: number
}
export interface Path {
  points: Point[]
  hits: Hit[]
  pickups: number[]
  crater?: Circle
  length: number
  stop: 'wall' | 'edge' | 'break' | 'limit'
  closest: number
}
export interface Shot {
  move: Move
  paths: Path[]
}
export interface Player {
  id: number
  team: number
  name: string
  bot: Tier | null
  disconnected?: boolean
}
export interface Settings {
  mode: Mode
  timer: number
  soldiers: number
  rounds: number
  friendlyFire: boolean
  ffa: boolean
  volley: boolean
  pickups: boolean
  sudden: boolean
  seed: string
}
