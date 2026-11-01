import { and, eq } from 'drizzle-orm'
import { merchantBalance, slipRemaining, slipStatus, type SlipStatus } from '../../core/ledger'
import type { Db } from '../db/connection'
import { payments, slips } from '../db/schema'
import { assertDayOpen, audit, getSetting, setSetting, type Tx } from './common'
import { AppError } from './errors'
import { getSlipTotals } from './slips'

export interface PaymentInput {
  date: string
  slipId: number
  /** 'cash' or a bank name */
  method: string
  amount: number
  voucherNo?: string
  note?: string
}

export function recordPayment(db: Db, input: PaymentInput): { id: number; overpaid: boolean } {
  return db.transaction((tx) => {
    if (!Number.isInteger(input.amount) || input.amount <= 0) throw new AppError('INVALID_AMOUNT')
    assertDayOpen(tx, input.date)
    const slip = tx.select().from(slips).where(eq(slips.id, input.slipId)).get()
    if (!slip) throw new AppError('NOT_FOUND', 'slip')
    if (slip.voided) throw new AppError('SLIP_VOIDED')

    const remainingBefore = slipRemaining(getSlipTotals(tx, slip.id).net, slipPayments(tx, slip.id))

    let voucherNo = input.voucherNo
    if (!voucherNo) {
      const n = Number(getSetting(tx, 'next_voucher_no', '1'))
      voucherNo = String(n).padStart(4, '0')
      setSetting(tx, 'next_voucher_no', String(n + 1))
    }
    const row = tx
      .insert(payments)
      .values({
        date: input.date,
        merchantId: slip.merchantId,
        slipId: slip.id,
        voucherNo,
        method: input.method,
        amount: input.amount,
        note: input.note ?? ''
      })
      .returning({ id: payments.id })
      .get()
    audit(tx, 'payment', 'payment', row.id, `${input.amount}`)
    // overpaying warns, never blocks
    return { id: row.id, overpaid: input.amount > remainingBefore }
  })
}

export function voidPayment(db: Db, paymentId: number): void {
  db.transaction((tx) => {
    const p = tx.select().from(payments).where(eq(payments.id, paymentId)).get()
    if (!p) throw new AppError('NOT_FOUND', 'payment')
    assertDayOpen(tx, p.date)
    tx.update(payments).set({ voided: true }).where(eq(payments.id, paymentId)).run()
    audit(tx, 'void_payment', 'payment', paymentId)
  })
}

function slipPayments(tx: Tx, slipId: number): number[] {
  return tx
    .select({ amount: payments.amount })
    .from(payments)
    .where(and(eq(payments.slipId, slipId), eq(payments.voided, false)))
    .all()
    .map((r) => r.amount)
}

export function getSlipPaymentState(
  db: Db,
  slipId: number
): { net: number; remaining: number; status: SlipStatus } {
  const net = getSlipTotals(db, slipId).net
  const paid = slipPayments(db, slipId)
  return { net, remaining: slipRemaining(net, paid), status: slipStatus(net, paid) }
}

export function getMerchantBalance(db: Db, merchantId: number): number {
  const merchantSlips = db.select().from(slips).where(eq(slips.merchantId, merchantId)).all()
  const slipRows = merchantSlips.map((s) => ({ net: getSlipTotals(db, s.id).net, voided: s.voided }))
  const paid = db
    .select({ amount: payments.amount })
    .from(payments)
    .where(and(eq(payments.merchantId, merchantId), eq(payments.voided, false)))
    .all()
    .map((r) => r.amount)
  return merchantBalance(slipRows, paid)
}
