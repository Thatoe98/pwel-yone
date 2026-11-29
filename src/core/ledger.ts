export type SlipStatus = 'unpaid' | 'partly_paid' | 'paid'

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0)

export function slipRemaining(net: number, payments: number[]): number {
  return net - sum(payments)
}

export function slipStatus(net: number, payments: number[]): SlipStatus {
  const paid = sum(payments)
  if (paid <= 0) return 'unpaid'
  return paid >= net ? 'paid' : 'partly_paid'
}

export interface PaymentNote {
  date: string
  amount: number
  method: string
  note: string
}

/** The notes shown wherever a slip is seen: live payments that have one, in the given order. */
export function paymentNotes(payments: (PaymentNote & { voided: boolean })[]): PaymentNote[] {
  return payments
    .filter((p) => !p.voided && p.note.trim() !== '')
    .map((p) => ({ date: p.date, amount: p.amount, method: p.method, note: p.note.trim() }))
}

/** Cash-book balance owed to the merchant: sum of non-voided slip nets minus all payments. */
export function merchantBalance(slips: { net: number; voided: boolean }[], payments: number[]): number {
  const owed = sum(slips.filter((s) => !s.voided).map((s) => s.net))
  return owed - sum(payments)
}
