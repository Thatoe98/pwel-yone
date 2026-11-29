import { describe, expect, it } from 'vitest'
import { paymentNotes } from './ledger'

const pay = (over: Partial<{ date: string; amount: number; method: string; note: string; voided: boolean }>) => ({
  date: '2026-11-02',
  amount: 1000,
  method: 'cash',
  note: '',
  voided: false,
  ...over
})

describe('payment notes shown with a slip', () => {
  it('keeps only payments that have a note, in the given order, trimmed', () => {
    const notes = paymentNotes([pay({ note: '  ဦးလှ မှ ဒေါ်မြ သို့ ' }), pay({}), pay({ note: '   ' }), pay({ note: 'ဒုတိယ', amount: 500, method: 'KBZ' })])
    expect(notes).toEqual([
      { date: '2026-11-02', amount: 1000, method: 'cash', note: 'ဦးလှ မှ ဒေါ်မြ သို့' },
      { date: '2026-11-02', amount: 500, method: 'KBZ', note: 'ဒုတိယ' }
    ])
  })
  it('leaves out voided payments', () => {
    expect(paymentNotes([pay({ note: 'ပယ်ဖျက်', voided: true })])).toEqual([])
  })
})
