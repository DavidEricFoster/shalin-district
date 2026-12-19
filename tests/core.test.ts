import { describe, expect, it } from 'vitest'
import { CORE_PURE, mirroredExplorationDirection } from '@core/index'

describe('core foundation', () => {
  it('is usable without a browser or renderer', () => {
    expect(CORE_PURE).toBe(true)
  })

  it('mirrors west exploration directions to east as the design requires', () => {
    expect(mirroredExplorationDirection('W')).toBe('E')
  })
})
