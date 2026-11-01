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

/** Cash-book balance owed to the merchant: sum of non-voided slip nets minus all payments. */
export function merchantBalance(slips: { net: number; voided: boolean }[], payments: number[]): number {
  const owed = sum(slips.filter((s) => !s.voided).map((s) => s.net))
  return owed - sum(payments)
}
