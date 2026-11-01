import { and, eq, max } from 'drizzle-orm'
import { computeSlip, type SlipTotals } from '../../core/slip'
import type { Db } from '../db/connection'
import { dropoffs, lots, merchants, products, slipLines, slips } from '../db/schema'
import { assertDayOpen, audit, getSetting, setSetting, type Tx } from './common'
import { AppError } from './errors'

export interface IssueSlipInput {
  dropoffId: number
  date: string
  /** price per lot (per viss for weight goods, per unit for count-only goods) */
  prices: Record<number, number>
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
      tx.insert(slipLines).values({ slipId: slip.id, lotId: lot.id, price }).run()
    }
    audit(tx, 'issue_slip', 'slip', slip.id, `serial ${serialNo}`)
    return slip.id
  })
}

export function voidSlip(db: Db, slipId: number, reason: string): void {
  db.transaction((tx) => {
    const slip = tx.select().from(slips).where(eq(slips.id, slipId)).get()
    if (!slip) throw new AppError('NOT_FOUND', 'slip')
    assertDayOpen(tx, slip.date)
    tx.update(slips).set({ voided: true, voidReason: reason }).where(eq(slips.id, slipId)).run()
    audit(tx, 'void_slip', 'slip', slipId, reason)
  })
}

/** Totals are always derived from the stored lines, never stored. */
export function getSlipTotals(tx: Tx, slipId: number): SlipTotals {
  const slip = tx.select().from(slips).where(eq(slips.id, slipId)).get()
  if (!slip) throw new AppError('NOT_FOUND', 'slip')
  const rows = tx
    .select({ price: slipLines.price, count: lots.count, weightTicals: lots.weightTicals, tracksWeight: products.tracksWeight })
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
      price: r.price
    })),
    carFee: slip.carFee,
    workerFee: slip.workerFee,
    miscFee: slip.miscFee,
    commissionBp: slip.commissionBp
  })
}
