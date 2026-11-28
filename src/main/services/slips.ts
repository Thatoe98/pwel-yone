import { and, desc, eq, max } from 'drizzle-orm'
import { slipStatus, type SlipStatus } from '../../core/ledger'
import { roundLabel } from '../../core/round'
import { computeSlip, type SlipTotals } from '../../core/slip'
import type { Db } from '../db/connection'
import { dropoffs, lots, merchants, payments, products, slipLines, slips } from '../db/schema'
import { assertDayOpen, audit, getSetting, setSetting, type Tx } from './common'
import { AppError } from './errors'

export interface IssueSlipInput {
  dropoffId: number
  date: string
  /** price per lot (per viss for weight goods, per unit for count-only goods) */
  prices: Record<number, number>
  /** flat line amount per lot; null = calculate; missing = the drop-off's value */
  amounts?: Record<number, number | null>
  /** default to the drop-off's / merchant's values */
  carFee?: number
  workerFee?: number
  miscFee?: number
  commissionBp?: number
}

/** The shop-wide serial continues after the paper book (0486 is the last paper slip). */
const SERIAL_KEY = 'next_slip_serial'
const SERIAL_DEFAULT = '487'

export function issueSlip(db: Db, input: IssueSlipInput): number {
  return db.transaction((tx) => {
    assertDayOpen(tx, input.date)
    const dropoff = tx.select().from(dropoffs).where(eq(dropoffs.id, input.dropoffId)).get()
    if (!dropoff) throw new AppError('NOT_FOUND', 'drop-off')
    const merchant = tx.select().from(merchants).where(eq(merchants.id, dropoff.merchantId)).get()
    if (!merchant) throw new AppError('NOT_FOUND', 'merchant')

    const existing = tx
      .select({ id: slips.id })
      .from(slips)
      .where(and(eq(slips.dropoffId, dropoff.id), eq(slips.voided, false)))
      .get()
    if (existing) throw new AppError('SLIP_EXISTS')

    const dropLots = tx.select().from(lots).where(eq(lots.dropoffId, dropoff.id)).all()
    for (const lot of dropLots) {
      const price = input.prices[lot.id] ?? lot.merchantPrice
      if (price === undefined || price === null || !Number.isInteger(price) || price < 0) {
        throw new AppError('PRICE_MISSING', `lot ${lot.id}`)
      }
    }

    const serialNo = Number(getSetting(tx, SERIAL_KEY, SERIAL_DEFAULT))
    setSetting(tx, SERIAL_KEY, String(serialNo + 1))
    const lastSeq =
      tx.select({ m: max(slips.merchantSeq) }).from(slips).where(eq(slips.merchantId, merchant.id)).get()?.m ?? 0

    const slip = tx
      .insert(slips)
      .values({
        serialNo,
        merchantSeq: lastSeq + 1,
        date: input.date,
        merchantId: merchant.id,
        dropoffId: dropoff.id,
        carFee: input.carFee ?? dropoff.carFee,
        workerFee: input.workerFee ?? dropoff.workerFee,
        miscFee: input.miscFee ?? dropoff.miscFee,
        commissionBp: input.commissionBp ?? merchant.commissionBp
      })
      .returning({ id: slips.id })
      .get()

    for (const lot of dropLots) {
      const price = (input.prices[lot.id] ?? lot.merchantPrice) as number
      const typed = input.amounts?.[lot.id]
      const amountOverride = typed === undefined ? lot.amountOverride : typed
      if (amountOverride !== null && (!Number.isInteger(amountOverride) || amountOverride < 0)) {
        throw new AppError('INVALID_AMOUNT', `lot ${lot.id}`)
      }
      tx.insert(slipLines).values({ slipId: slip.id, lotId: lot.id, price, amountOverride }).run()
    }
    audit(tx, 'issue_slip', 'slip', slip.id, `serial ${serialNo}`)
    return slip.id
  })
}

export function voidSlip(db: Db, slipId: number, reason: string): void {
  db.transaction((tx) => {
    const slip = tx.select().from(slips).where(eq(slips.id, slipId)).get()
    if (!slip) throw new AppError('NOT_FOUND', 'slip')
    if (slip.voided) return
    assertDayOpen(tx, slip.date)
    // payments belong to the slip: void them first so the cash book never holds money for a cancelled slip
    const paid = tx
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.slipId, slipId), eq(payments.voided, false)))
      .get()
    if (paid) throw new AppError('SLIP_HAS_PAYMENTS')
    tx.update(slips).set({ voided: true, voidReason: reason }).where(eq(slips.id, slipId)).run()
    audit(tx, 'void_slip', 'slip', slipId, reason)
  })
}

/** Totals are always derived from the stored lines, never stored. */
export function getSlipTotals(tx: Tx, slipId: number): SlipTotals {
  const slip = tx.select().from(slips).where(eq(slips.id, slipId)).get()
  if (!slip) throw new AppError('NOT_FOUND', 'slip')
  const rows = tx
    .select({ price: slipLines.price, amountOverride: slipLines.amountOverride, count: lots.count, weightTicals: lots.weightTicals, tracksWeight: products.tracksWeight })
    .from(slipLines)
    .innerJoin(lots, eq(lots.id, slipLines.lotId))
    .innerJoin(products, eq(products.id, lots.productId))
    .where(eq(slipLines.slipId, slipId))
    .all()
  return computeSlip({
    lines: rows.map((r) => ({
      pricingBasis: r.tracksWeight ? 'weight' : 'count',
      count: r.count,
      weightTicals: r.weightTicals,
      price: r.price,
      amountOverride: r.amountOverride
    })),
    carFee: slip.carFee,
    workerFee: slip.workerFee,
    miscFee: slip.miscFee,
    commissionBp: slip.commissionBp
  })
}

export interface SlipLineView {
  lotId: number
  productName: string
  countUnit: string
  count: number
  weightTicals: number
  price: number
  amount: number
}

/** Everything a slip screen or printout needs. Never includes selling prices or markup. */
export function getSlipView(db: Db, slipId: number) {
  const slip = db.select().from(slips).where(eq(slips.id, slipId)).get()
  if (!slip) throw new AppError('NOT_FOUND', 'slip')
  const merchant = db.select().from(merchants).where(eq(merchants.id, slip.merchantId)).get()
  const dropoff = db.select().from(dropoffs).where(eq(dropoffs.id, slip.dropoffId)).get()
  const totals = getSlipTotals(db, slipId)
  const rows = db
    .select({
      lotId: slipLines.lotId,
      productName: products.name,
      countUnit: products.countUnit,
      count: lots.count,
      weightTicals: lots.weightTicals,
      price: slipLines.price
    })
    .from(slipLines)
    .innerJoin(lots, eq(lots.id, slipLines.lotId))
    .innerJoin(products, eq(products.id, lots.productId))
    .where(eq(slipLines.slipId, slipId))
    .orderBy(slipLines.id)
    .all()
  const lines: SlipLineView[] = rows.map((r, i) => ({ ...r, amount: totals.lineAmounts[i] ?? 0 }))
  const header = {
    businessName: getSetting(db, 'business_name', ''),
    businessAddress: getSetting(db, 'business_address', ''),
    businessPhone: getSetting(db, 'business_phone', '')
  }
  return {
    slip: { ...slip, roundNo: roundLabel(dropoff?.roundNo ?? '', slip.merchantSeq) },
    merchantName: merchant?.name ?? '',
    merchantTown: merchant?.town ?? '',
    vehicleNo: dropoff?.vehicleNo ?? '',
    lines,
    totals,
    header
  }
}

/** Pre-fill data for the slip screen: drop-off, lots (full quantities) and default fees/commission. */
export function getSlipDraft(db: Db, dropoffId: number) {
  const dropoff = db.select().from(dropoffs).where(eq(dropoffs.id, dropoffId)).get()
  if (!dropoff) throw new AppError('NOT_FOUND', 'dropoff')
  const merchant = db.select().from(merchants).where(eq(merchants.id, dropoff.merchantId)).get()
  const draftLots = db
    .select({
      lotId: lots.id,
      productName: products.name,
      countUnit: products.countUnit,
      tracksWeight: products.tracksWeight,
      count: lots.count,
      weightTicals: lots.weightTicals,
      merchantPrice: lots.merchantPrice,
      amountOverride: lots.amountOverride
    })
    .from(lots)
    .innerJoin(products, eq(products.id, lots.productId))
    .where(eq(lots.dropoffId, dropoffId))
    .all()
  return {
    dropoffId,
    date: dropoff.date,
    merchantName: merchant?.name ?? '',
    merchantTown: merchant?.town ?? '',
    vehicleNo: dropoff.vehicleNo,
    roundNo: dropoff.roundNo,
    carFee: dropoff.carFee,
    workerFee: dropoff.workerFee,
    miscFee: dropoff.miscFee,
    commissionBp: merchant?.commissionBp ?? 500,
    lots: draftLots
  }
}

/** Drop-offs without a non-voided slip, with the names the list screen shows. */
export function listDropoffsWaiting(db: Db) {
  const all = db
    .select({ id: dropoffs.id, date: dropoffs.date, vehicleNo: dropoffs.vehicleNo, merchantName: merchants.name })
    .from(dropoffs)
    .innerJoin(merchants, eq(merchants.id, dropoffs.merchantId))
    .orderBy(dropoffs.date, dropoffs.id)
    .all()
  return all.filter(
    (d) => !db.select({ id: slips.id }).from(slips).where(and(eq(slips.dropoffId, d.id), eq(slips.voided, false))).get()
  )
}

export interface SlipListRow {
  id: number
  serialNo: number
  merchantSeq: number
  roundNo: string
  date: string
  merchantId: number
  merchantName: string
  vehicleNo: string
  net: number
  paid: number
  status: SlipStatus
  voided: boolean
  voidReason: string | null
}

/** Every slip (voided ones too, flagged), newest first, optionally for one merchant. */
export function listSlips(db: Db, opts: { merchantId?: number } = {}): SlipListRow[] {
  const rows = db
    .select({
      id: slips.id,
      serialNo: slips.serialNo,
      merchantSeq: slips.merchantSeq,
      date: slips.date,
      merchantId: slips.merchantId,
      merchantName: merchants.name,
      vehicleNo: dropoffs.vehicleNo,
      roundNo: dropoffs.roundNo,
      voided: slips.voided,
      voidReason: slips.voidReason
    })
    .from(slips)
    .innerJoin(merchants, eq(merchants.id, slips.merchantId))
    .innerJoin(dropoffs, eq(dropoffs.id, slips.dropoffId))
    .where(opts.merchantId === undefined ? undefined : eq(slips.merchantId, opts.merchantId))
    .orderBy(desc(slips.serialNo))
    .all()
  return rows.map((r) => {
    const net = getSlipTotals(db, r.id).net
    const pays = db
      .select({ amount: payments.amount })
      .from(payments)
      .where(and(eq(payments.slipId, r.id), eq(payments.voided, false)))
      .all()
      .map((p) => p.amount)
    return {
      ...r,
      roundNo: roundLabel(r.roundNo, r.merchantSeq),
      net,
      paid: pays.reduce((a, b) => a + b, 0),
      status: slipStatus(net, pays)
    }
  })
}
