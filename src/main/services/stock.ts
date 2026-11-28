import { eq } from 'drizzle-orm'
import { remaining, type Quantity } from '../../core/stock'
import type { Db } from '../db/connection'
import { dropoffs, lots, sales, slipLines, stockAdjustments } from '../db/schema'
import { assertDayOpen, audit, type Tx } from './common'
import { AppError } from './errors'

export const soldQuantity = (s: { soldCount: number; soldWeightTicals: number }): Quantity => ({
  count: s.soldCount,
  weightTicals: s.soldWeightTicals
})
export const adjustmentQuantity = (a: { countDelta: number; weightDeltaTicals: number }): Quantity => ({
  count: a.countDelta,
  weightTicals: a.weightDeltaTicals
})

type Lot = typeof lots.$inferSelect

/** What is left of a lot after every recorded sale and stock change. */
export function lotRemaining(tx: Tx, lot: Lot): Quantity {
  return remaining(
    lot,
    tx.select().from(sales).where(eq(sales.lotId, lot.id)).all().map(soldQuantity),
    tx.select().from(stockAdjustments).where(eq(stockAdjustments.lotId, lot.id)).all().map(adjustmentQuantity)
  )
}

function findLot(tx: Tx, lotId: number) {
  const lot = tx.select().from(lots).where(eq(lots.id, lotId)).get()
  if (!lot) throw new AppError('NOT_FOUND', 'lot')
  const dropoff = tx.select().from(dropoffs).where(eq(dropoffs.id, lot.dropoffId)).get()
  if (!dropoff) throw new AppError('NOT_FOUND', 'dropoff')
  return { lot, dropoff }
}

export interface AdjustInput {
  lotId: number
  date: string
  /** what is really there now; the difference from the records is stored */
  count: number
  weightTicals: number
  note?: string
}

/** Stock changed without a sale. Never touches what the merchant is owed. */
export function adjustRemaining(db: Db, input: AdjustInput): void {
  db.transaction((tx) => {
    assertDayOpen(tx, input.date)
    const { lot, dropoff } = findLot(tx, input.lotId)
    const valid = (n: number): boolean => Number.isInteger(n) && n >= 0
    if (!valid(input.count) || !valid(input.weightTicals) || input.date < dropoff.date) {
      throw new AppError('INVALID_INPUT', 'stock')
    }
    const now = lotRemaining(tx, lot)
    const countDelta = input.count - now.count
    const weightDeltaTicals = input.weightTicals - now.weightTicals
    if (countDelta === 0 && weightDeltaTicals === 0) return
    tx.insert(stockAdjustments)
      .values({ lotId: lot.id, date: input.date, countDelta, weightDeltaTicals, note: input.note?.trim() ?? '' })
      .run()
    audit(tx, 'adjust_stock', 'lot', lot.id, `count ${countDelta}, ticals ${weightDeltaTicals}`)
  })
}

export function setLotHidden(db: Db, lotId: number, hidden: boolean): void {
  db.transaction((tx) => {
    findLot(tx, lotId)
    tx.update(lots).set({ hidden }).where(eq(lots.id, lotId)).run()
    audit(tx, hidden ? 'hide_lot' : 'show_lot', 'lot', lotId)
  })
}

/** Only a lot nothing depends on can be removed; otherwise it can be hidden. */
export function deleteLot(db: Db, lotId: number): void {
  db.transaction((tx) => {
    const { lot, dropoff } = findLot(tx, lotId)
    assertDayOpen(tx, dropoff.date)
    const used =
      tx.select({ id: sales.id }).from(sales).where(eq(sales.lotId, lotId)).get() ??
      tx.select({ id: slipLines.id }).from(slipLines).where(eq(slipLines.lotId, lotId)).get()
    if (used) throw new AppError('LOT_HAS_HISTORY')
    if (tx.select({ id: lots.id }).from(lots).where(eq(lots.dropoffId, dropoff.id)).all().length === 1) {
      throw new AppError('LAST_LOT')
    }
    tx.delete(stockAdjustments).where(eq(stockAdjustments.lotId, lotId)).run()
    tx.delete(lots).where(eq(lots.id, lotId)).run()
    audit(tx, 'delete_lot', 'lot', lotId, JSON.stringify(lot))
  })
}
