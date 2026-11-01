import { and, eq, inArray, notInArray } from 'drizzle-orm'
import type { Db } from '../db/connection'
import { dropoffs, lots, merchants, products, sales, slips } from '../db/schema'
import { assertDayOpen, audit, type Tx } from './common'
import { AppError } from './errors'

export interface LotInput {
  /** present when editing an existing lot */
  id?: number
  productId: number
  count: number
  weightTicals: number
  merchantPrice?: number | null
}

export interface DropoffInput {
  date: string
  merchantId: number
  vehicleNo?: string
  carFee?: number
  workerFee?: number
  miscFee?: number
  lines: LotInput[]
}

const isNonNegInt = (n: number): boolean => Number.isInteger(n) && n >= 0

function validate(tx: Tx, input: DropoffInput): void {
  const merchant = tx.select().from(merchants).where(eq(merchants.id, input.merchantId)).get()
  if (!merchant) throw new AppError('NOT_FOUND', 'merchant')
  if (input.lines.length === 0) throw new AppError('INVALID_INPUT', 'no lines')
  for (const fee of [input.carFee ?? 0, input.workerFee ?? 0, input.miscFee ?? 0]) {
    if (!isNonNegInt(fee)) throw new AppError('INVALID_INPUT', 'fee')
  }
  for (const l of input.lines) {
    const product = tx.select().from(products).where(eq(products.id, l.productId)).get()
    if (!product) throw new AppError('NOT_FOUND', 'product')
    if (!isNonNegInt(l.count) || !isNonNegInt(l.weightTicals)) throw new AppError('INVALID_INPUT', 'quantity')
    if (l.merchantPrice != null && !isNonNegInt(l.merchantPrice)) throw new AppError('INVALID_INPUT', 'price')
    if (product.tracksCount && l.count === 0 && !(product.tracksWeight && l.weightTicals > 0)) {
      throw new AppError('INVALID_INPUT', 'count required')
    }
    if (product.tracksWeight && !product.tracksCount && l.weightTicals === 0) {
      throw new AppError('INVALID_INPUT', 'weight required')
    }
  }
}

export function createDropoff(db: Db, input: DropoffInput): number {
  return db.transaction((tx) => {
    assertDayOpen(tx, input.date)
    validate(tx, input)
    const d = tx
      .insert(dropoffs)
      .values({
        date: input.date,
        merchantId: input.merchantId,
        vehicleNo: input.vehicleNo ?? '',
        carFee: input.carFee ?? 0,
        workerFee: input.workerFee ?? 0,
        miscFee: input.miscFee ?? 0
      })
      .returning({ id: dropoffs.id })
      .get()
    for (const l of input.lines) {
      tx.insert(lots)
        .values({
          dropoffId: d.id,
          productId: l.productId,
          count: l.count,
          weightTicals: l.weightTicals,
          merchantPrice: l.merchantPrice ?? null
        })
        .run()
    }
    audit(tx, 'create_dropoff', 'dropoff', d.id)
    return d.id
  })
}

function hasActiveSlip(tx: Tx, dropoffId: number): boolean {
  return (
    tx
      .select({ id: slips.id })
      .from(slips)
      .where(and(eq(slips.dropoffId, dropoffId), eq(slips.voided, false)))
      .get() !== undefined
  )
}

/** Editable until the slip is issued or the day is closed. */
export function updateDropoff(db: Db, dropoffId: number, input: DropoffInput): void {
  db.transaction((tx) => {
    const existing = tx.select().from(dropoffs).where(eq(dropoffs.id, dropoffId)).get()
    if (!existing) throw new AppError('NOT_FOUND', 'dropoff')
    assertDayOpen(tx, existing.date)
    assertDayOpen(tx, input.date)
    if (hasActiveSlip(tx, dropoffId)) throw new AppError('DROPOFF_LOCKED')
    validate(tx, input)

    tx.update(dropoffs)
      .set({
        date: input.date,
        merchantId: input.merchantId,
        vehicleNo: input.vehicleNo ?? '',
        carFee: input.carFee ?? 0,
        workerFee: input.workerFee ?? 0,
        miscFee: input.miscFee ?? 0
      })
      .where(eq(dropoffs.id, dropoffId))
      .run()

    const currentIds = tx.select({ id: lots.id }).from(lots).where(eq(lots.dropoffId, dropoffId)).all().map((r) => r.id)
    const keptIds = input.lines.flatMap((l) => (l.id !== undefined ? [l.id] : []))
    if (keptIds.some((k) => !currentIds.includes(k))) throw new AppError('NOT_FOUND', 'lot')

    const removed = currentIds.filter((c) => !keptIds.includes(c))
    if (removed.length > 0) {
      if (tx.select({ id: sales.id }).from(sales).where(inArray(sales.lotId, removed)).get()) {
        throw new AppError('LOT_HAS_SALES')
      }
      tx.delete(lots).where(and(eq(lots.dropoffId, dropoffId), notInArray(lots.id, keptIds.length ? keptIds : [-1]))).run()
    }
    for (const l of input.lines) {
      const values = {
        productId: l.productId,
        count: l.count,
        weightTicals: l.weightTicals,
        merchantPrice: l.merchantPrice ?? null
      }
      if (l.id !== undefined) tx.update(lots).set(values).where(eq(lots.id, l.id)).run()
      else tx.insert(lots).values({ dropoffId, ...values }).run()
    }
    audit(tx, 'update_dropoff', 'dropoff', dropoffId)
  })
}

export function getDropoff(db: Db, dropoffId: number) {
  const dropoff = db.select().from(dropoffs).where(eq(dropoffs.id, dropoffId)).get()
  if (!dropoff) throw new AppError('NOT_FOUND', 'dropoff')
  const dropLots = db.select().from(lots).where(eq(lots.dropoffId, dropoffId)).all()
  return { ...dropoff, lots: dropLots, hasSlip: hasActiveSlip(db, dropoffId) }
}

/** Drop-offs that still need a slip (home tile badge and list). */
export function listWaitingForSlip(db: Db) {
  return db
    .select()
    .from(dropoffs)
    .all()
    .filter((d) => !hasActiveSlip(db, d.id))
}
