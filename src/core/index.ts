export const CORE_PURE = true

export type Direction = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'

export function mirroredExplorationDirection(direction: Direction): Direction {
  if (direction === 'W') return 'E'
  return direction
}
