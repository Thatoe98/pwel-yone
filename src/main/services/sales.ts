import { and, eq } from 'drizzle-orm'
import { remaining, saleAmount } from '../../core/stock'
import type { Db } from '../db/connection'
import { dropoffs, lots, merchants, products, sales, slips, stockAdjustments } from '../db/schema'
import { assertDayOpen, audit } from './common'
import { AppError } from './errors'
import { adjustmentQuantity, soldQuantity } from './stock'

export interface DaySaleInput {
  lotId: number
  soldCount: number
  soldWeightTicals: number
  sellingPrice: number
  countedRemaining?: number | null
}

export interface DayLotRow {
  lotId: number
  dropoffId: number
  merchantName: string
  vehicleNo: string
  productName: string
  countUnit: string
  /** the drop-off already has a non-voided slip */
  slipIssued: boolean
  pricingBasis: 'weight' | 'count'
  tracksCount: boolean
  tracksWeight: boolean
  productId: number
  droppedCount: number
  droppedWeightTicals: number
  /** remaining before this day's entry: earlier sales, and stock changes up to this day */
  openingCount: number
  openingWeightTicals: number
  soldCount: number
  soldWeightTicals: number
  sellingPrice: number
  countedRemaining: number | null
  amount: number
}

export interface DaySales {
  date: string
  rows: DayLotRow[]
  total: number
}

const isNonNegInt = (n: number): boolean => Number.isInteger(n) && n >= 0

/**
 * Lots to show for a day: every lot dropped off on or before that date that still has stock
 * (by count or weight) before this day's entry, plus any lot that already has a sale on this day.
 * Hidden lots and hidden products only appear on days that already have a sale.
 * Sales on later days are ignored so an old day can still be viewed correctly.
 */
export function getDaySales(db: Db, date: string): DaySales {
  const lotRows = db
    .select({
      lot: lots,
      dropoff: dropoffs,
      merchantName: merchants.name,
      product: products
    })
    .from(lots)
    .innerJoin(dropoffs, eq(lots.dropoffId, dropoffs.id))
    .innerJoin(merchants, eq(dropoffs.merchantId, merchants.id))
    .innerJoin(products, eq(lots.productId, products.id))
    .all()
    .filter((r) => r.dropoff.date <= date)

  const allSales = db.select().from(sales).all()
  const allAdjustments = db.select().from(stockAdjustments).all()
  const slipped = new Set(
    db.select({ d: slips.dropoffId }).from(slips).where(eq(slips.voided, false)).all().map((s) => s.d)
  )
  const rows: DayLotRow[] = []
  for (const r of lotRows) {
    const mine = allSales.filter((s) => s.lotId === r.lot.id)
    const today = mine.find((s) => s.date === date)
    const before = mine.filter((s) => s.date < date)
    const changes = allAdjustments.filter((a) => a.lotId === r.lot.id && a.date <= date)
    const opening = remaining(r.lot, before.map(soldQuantity), changes.map(adjustmentQuantity))
    const { count: openingCount, weightTicals: openingWeightTicals } = opening
    const hasStock = openingCount > 0 || openingWeightTicals > 0
    const visible = hasStock && !r.lot.hidden && r.product.isActive
    if (!visible && !today) continue
    const basis = r.product.tracksWeight ? 'weight' : 'count'
    const soldCount = today?.soldCount ?? 0
    const soldWeightTicals = today?.soldWeightTicals ?? 0
    const sellingPrice = today?.sellingPrice ?? 0
    rows.push({
      lotId: r.lot.id,
      dropoffId: r.dropoff.id,
      merchantName: r.merchantName,
      vehicleNo: r.dropoff.vehicleNo,
      productName: r.product.name,
      countUnit: r.product.countUnit,
      slipIssued: slipped.has(r.dropoff.id),
      productId: r.product.id,
      pricingBasis: basis,
      tracksCount: r.product.tracksCount,
      tracksWeight: r.product.tracksWeight,
      droppedCount: r.lot.count,
      droppedWeightTicals: r.lot.weightTicals,
      openingCount,
      openingWeightTicals,
      soldCount,
      soldWeightTicals,
      sellingPrice,
      countedRemaining: today?.countedRemaining ?? null,
      amount: saleAmount(basis, soldCount, soldWeightTicals, sellingPrice)
    })
  }
  rows.sort((a, b) => a.dropoffId - b.dropoffId || a.lotId - b.lotId)
  return { date, rows, total: rows.reduce((a, r) => a + r.amount, 0) }
}

/**
 * Save the whole day's sales in one transaction. One sales row per lot per day:
 * an entry replaces that lot's row for the day; an empty entry (nothing sold, no count) removes it.
 * Selling more than the remaining stock is allowed (the screen highlights it) because scale
 * differences are normal and loss accounting is out of scope.
 */
export function saveDaySales(db: Db, date: string, entries: DaySaleInput[]): void {
  db.transaction((tx) => {
    assertDayOpen(tx, date)
    for (const e of entries) {
      if (!isNonNegInt(e.soldCount) || !isNonNegInt(e.soldWeightTicals) || !isNonNegInt(e.sellingPrice)) {
        throw new AppError('INVALID_INPUT', 'sale quantity or price')
      }
      if (e.countedRemaining != null && !isNonNegInt(e.countedRemaining)) {
        throw new AppError('INVALID_INPUT', 'counted remaining')
      }
      const lot = tx.select().from(lots).where(eq(lots.id, e.lotId)).get()
      if (!lot) throw new AppError('NOT_FOUND', 'lot')
      const dropoff = tx.select().from(dropoffs).where(eq(dropoffs.id, lot.dropoffId)).get()
      if (!dropoff) throw new AppError('NOT_FOUND', 'dropoff')
      if (date < dropoff.date) throw new AppError('SALE_BEFORE_DROPOFF')

      const sold = e.soldCount > 0 || e.soldWeightTicals > 0
      if (sold && e.sellingPrice === 0) throw new AppError('PRICE_MISSING')

      const existing = tx.select().from(sales).where(and(eq(sales.lotId, e.lotId), eq(sales.date, date))).get()
      const empty = !sold && e.countedRemaining == null
      if (empty) {
        if (existing) {
          tx.delete(sales).where(eq(sales.id, existing.id)).run()
          audit(tx, 'delete_sale', 'sale', existing.id, `lot ${e.lotId} ${date}`)
        }
        continue
      }
      const values = {
        soldCount: e.soldCount,
        soldWeightTicals: e.soldWeightTicals,
        sellingPrice: e.sellingPrice,
        countedRemaining: e.countedRemaining ?? null
      }
      if (existing) {
        tx.update(sales).set(values).where(eq(sales.id, existing.id)).run()
        audit(tx, 'update_sale', 'sale', existing.id, `lot ${e.lotId} ${date}`)
      } else {
        const row = tx.insert(sales).values({ lotId: e.lotId, date, ...values }).returning({ id: sales.id }).get()
        audit(tx, 'create_sale', 'sale', row.id, `lot ${e.lotId} ${date}`)
      }
    }
  })
}
