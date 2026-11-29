import { describe, expect, it } from 'vitest'
import { emptyLine, patchLine } from './dropoffDraft'

describe('weight of one helper', () => {
  const weighed = patchLine(patchLine(emptyLine(), { count: '567' }), { unitViss: '11', unitTical: '25' })

  it('fills the total: 567 × 11 viss 25 = 6378 viss 75', () => {
    expect([weighed.viss, weighed.tical]).toEqual(['6378', '75'])
  })
  it('follows a changed count, and empties the total when the count is removed', () => {
    expect(patchLine(weighed, { count: '2' })).toMatchObject({ viss: '22', tical: '50' })
    expect(patchLine(weighed, { count: '' })).toMatchObject({ viss: '', tical: '' })
  })
  it('lets a typed total win', () => {
    expect(patchLine(weighed, { viss: '6000' })).toMatchObject({ viss: '6000', tical: '75', unitViss: '', unitTical: '' })
  })
  it('leaves a typed total alone when no weight of one is given', () => {
    const typed = patchLine(emptyLine(), { viss: '40', tical: '5' })
    expect(patchLine(typed, { count: '3' })).toMatchObject({ viss: '40', tical: '5', count: '3' })
  })
  it('gives no total for something that is not a whole number', () => {
    expect(patchLine(weighed, { unitTical: '2.5' })).toMatchObject({ viss: '', tical: '' })
  })
})
