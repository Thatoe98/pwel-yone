import { eq } from 'drizzle-orm'
import { merchantBalance, paymentNotes, slipRemaining, slipStatus, type PaymentNote, type SlipStatus } from '../../core/ledger'
import { roundLabel } from '../../core/round'
import type { Db } from '../db/connection'
import { dropoffs, merchants, payments, slips } from '../db/schema'
import { getSetting, setSetting } from './common'
import { getSlipTotals } from './slips'

export interface CashBookSlip {
  slipId: number
  date: string
  serialNo: number
  merchantSeq: number
  roundNo: string
  vehicleNo: string
  net: number
  paid: number
  remaining: number
  status: SlipStatus
  voided: boolean
  paymentNotes: PaymentNote[]
}

export interface CashBookPayment {
  paymentId: number
  date: string
  voucherNo: string
  method: string
  amount: number
  note: string
  slipId: number
  slipSerialNo: number
  voided: boolean
}

export interface CashBook {
  merchantName: string
  merchantTown: string
  slips: CashBookSlip[]
  payments: CashBookPayment[]
  slipsTotal: number
  paymentsTotal: number
  /** owed to the merchant: all non-voided slips minus all non-voided payments (never filtered by date) */
  balance: number
  header: { businessName: string; businessAddress: string; businessPhone: string }
}

export function businessHeader(db: Db) {
  return {
    businessName: getSetting(db, 'business_name', ''),
    businessAddress: getSetting(db, 'business_address', ''),
    businessPhone: getSetting(db, 'business_phone', '')
  }
}

/** The date range only filters which rows are listed; totals shown are for the listed rows, the balance is overall. */
export function getCashBook(db: Db, merchantId: number, range: { from?: string; to?: string } = {}): CashBook {
  const merchant = db.select().from(merchants).where(eq(merchants.id, merchantId)).get()
  const inRange = (d: string): boolean => (!range.from || d >= range.from) && (!range.to || d <= range.to)

  const slipRows = db
    .select({ slip: slips, vehicleNo: dropoffs.vehicleNo, roundNo: dropoffs.roundNo })
    .from(slips)
    .innerJoin(dropoffs, eq(dropoffs.id, slips.dropoffId))
    .where(eq(slips.merchantId, merchantId))
    .orderBy(slips.date, slips.id)
    .all()
  const payRows = db
    .select({ p: payments, serialNo: slips.serialNo })
    .from(payments)
    .innerJoin(slips, eq(slips.id, payments.slipId))
    .where(eq(payments.merchantId, merchantId))
    .orderBy(payments.date, payments.id)
    .all()

  const paidBySlip = new Map<number, number[]>()
  for (const { p } of payRows) {
    if (p.voided) continue
    paidBySlip.set(p.slipId, [...(paidBySlip.get(p.slipId) ?? []), p.amount])
  }

  const allSlips: CashBookSlip[] = slipRows.map(({ slip, vehicleNo, roundNo }) => {
    const net = getSlipTotals(db, slip.id).net
    const paidList = paidBySlip.get(slip.id) ?? []
    return {
      slipId: slip.id,
      date: slip.date,
      serialNo: slip.serialNo,
      merchantSeq: slip.merchantSeq,
      roundNo: roundLabel(roundNo, slip.merchantSeq),
      vehicleNo,
      net,
      paid: paidList.reduce((a, b) => a + b, 0),
      remaining: slipRemaining(net, paidList),
      status: slipStatus(net, paidList),
      voided: slip.voided,
      paymentNotes: paymentNotes(payRows.map((r) => r.p).filter((p) => p.slipId === slip.id))
    }
  })
  const allPayments: CashBookPayment[] = payRows.map(({ p, serialNo }) => ({
    paymentId: p.id,
    date: p.date,
    voucherNo: p.voucherNo,
    method: p.method,
    amount: p.amount,
    note: p.note,
    slipId: p.slipId,
    slipSerialNo: serialNo,
    voided: p.voided
  }))

  const shownSlips = allSlips.filter((s) => inRange(s.date))
  const shownPayments = allPayments.filter((p) => inRange(p.date))
  const sum = (xs: { amount: number }[]): number => xs.reduce((a, b) => a + b.amount, 0)

  return {
    merchantName: merchant?.name ?? '',
    merchantTown: merchant?.town ?? '',
    slips: shownSlips,
    payments: shownPayments,
    slipsTotal: sum(shownSlips.filter((s) => !s.voided).map((s) => ({ amount: s.net }))),
    paymentsTotal: sum(shownPayments.filter((p) => !p.voided)),
    balance: merchantBalance(
      allSlips.map((s) => ({ net: s.net, voided: s.voided })),
      allPayments.filter((p) => !p.voided).map((p) => p.amount)
    ),
    header: businessHeader(db)
  }
}

/** Slips of a merchant that still have money to pay (oldest first) — the pay screen's list. */
export function getPayableSlips(db: Db, merchantId: number): CashBookSlip[] {
  return getCashBook(db, merchantId).slips.filter((s) => !s.voided && s.remaining > 0)
}

/** Every active merchant with what we owe them; largest first. */
export function listBalances(db: Db): { merchantId: number; name: string; balance: number }[] {
  return db
    .select()
    .from(merchants)
    .where(eq(merchants.isActive, true))
    .all()
    .map((m) => ({ merchantId: m.id, name: m.name, balance: getCashBook(db, m.id).balance }))
    .sort((a, b) => b.balance - a.balance)
}

export interface BusinessSettings {
  businessName: string
  businessAddress: string
  businessPhone: string
}

export function getBusinessSettings(db: Db): BusinessSettings {
  return businessHeader(db)
}

export function saveBusinessSettings(db: Db, s: BusinessSettings): void {
  db.transaction((tx) => {
    setSetting(tx, 'business_name', s.businessName)
    setSetting(tx, 'business_address', s.businessAddress)
    setSetting(tx, 'business_phone', s.businessPhone)
  })
}
