import { describe, expect, it } from 'vitest'
import { emptyLine, patchLine } from './dropoffDraft'

// weighed goods are not counted, so the helper has its own count box
describe('weight of one helper', () => {
  const weighed = patchLine(patchLine(emptyLine(), { unitCount: '567' }), { unitViss: '11', unitTical: '25' })

  it('fills the total: 567 × 11 viss 25 = 6378 viss 75', () => {
    expect([weighed.viss, weighed.tical]).toEqual(['6378', '75'])
  })
  it('follows a changed count, and empties the total when the count is removed', () => {
    expect(patchLine(weighed, { unitCount: '2' })).toMatchObject({ viss: '22', tical: '50' })
    expect(patchLine(weighed, { unitCount: '' })).toMatchObject({ viss: '', tical: '' })
  })
  it('lets a typed total win', () => {
    expect(patchLine(weighed, { viss: '6000' })).toMatchObject({ viss: '6000', tical: '75', unitCount: '', unitViss: '', unitTical: '' })
  })
  it('leaves a typed total alone until both helper numbers are given', () => {
    const typed = patchLine(emptyLine(), { viss: '40', tical: '5' })
    expect(patchLine(typed, { unitCount: '3' })).toMatchObject({ viss: '40', tical: '5', unitCount: '3' })
    expect(patchLine(typed, { unitViss: '3' })).toMatchObject({ viss: '40', tical: '5', unitViss: '3' })
  })
  it('gives no total for something that is not a whole number', () => {
    expect(patchLine(weighed, { unitTical: '2.5' })).toMatchObject({ viss: '', tical: '' })
  })
  it('forgets the helper when another product is chosen, keeping the total', () => {
    expect(patchLine(weighed, { productId: '2' })).toMatchObject({ viss: '6378', unitCount: '', unitViss: '' })
  })
})
