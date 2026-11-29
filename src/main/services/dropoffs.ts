import { and, desc, eq, inArray } from 'drizzle-orm'
import { slipStatus, type SlipStatus } from '../../core/ledger'
import { nextRoundText, roundLabel } from '../../core/round'
import type { Quantity } from '../../core/stock'
import type { Db } from '../db/connection'
import { dropoffs, lots, merchants, payments, products, sales, slipLines, slips, stockAdjustments } from '../db/schema'
import { assertDayOpen, audit, type Tx } from './common'
import { AppError } from './errors'
import { normalizeText } from './masterdata'
import { getSlipTotals } from './slips'
import { lotRemaining } from './stock'

export interface LotInput {
  /** present when editing an existing lot */
  id?: number
  productId: number
  count: number
  weightTicals: number
  merchantPrice?: number | null
  /** flat line amount (e.g. after a discount); null = price x quantity */
  amountOverride?: number | null
}

export interface DropoffInput {
  date: string
  merchantId: number
  vehicleNo?: string
  /** ပါတ်စဉ်, free text */
  roundNo?: string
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
    if (l.amountOverride != null && !isNonNegInt(l.amountOverride)) throw new AppError('INVALID_INPUT', 'amount')
    if (product.tracksCount && l.count === 0 && !(product.tracksWeight && l.weightTicals > 0)) {
      throw new AppError('INVALID_INPUT', 'count required')
    }
    if (product.tracksWeight && !product.tracksCount && l.weightTicals === 0) {
      throw new AppError('INVALID_INPUT', 'weight required')
    }
  }
}

const headerValues = (input: DropoffInput) => ({
  date: input.date,
  merchantId: input.merchantId,
  vehicleNo: input.vehicleNo ?? '',
  roundNo: input.roundNo?.trim() ?? '',
  carFee: input.carFee ?? 0,
  workerFee: input.workerFee ?? 0,
  miscFee: input.miscFee ?? 0
})

const lotValues = (l: LotInput) => ({
  productId: l.productId,
  count: l.count,
  weightTicals: l.weightTicals,
  merchantPrice: l.merchantPrice ?? null,
  amountOverride: l.amountOverride ?? null
})

export function createDropoff(db: Db, input: DropoffInput): number {
  return db.transaction((tx) => {
    assertDayOpen(tx, input.date)
    validate(tx, input)
    const d = tx.insert(dropoffs).values(headerValues(input)).returning({ id: dropoffs.id }).get()
    for (const l of input.lines) tx.insert(lots).values({ dropoffId: d.id, ...lotValues(l) }).run()
    audit(tx, 'create_dropoff', 'dropoff', d.id)
    return d.id
  })
}

function activeSlip(tx: Tx, dropoffId: number) {
  return tx
    .select()
    .from(slips)
    .where(and(eq(slips.dropoffId, dropoffId), eq(slips.voided, false)))
    .get()
}

const paidAmounts = (tx: Tx, slipId: number): number[] =>
  tx
    .select({ amount: payments.amount })
    .from(payments)
    .where(and(eq(payments.slipId, slipId), eq(payments.voided, false)))
    .all()
    .map((p) => p.amount)

/** Lots the slip prices in several parts. */
function splitLotIds(tx: Tx, slipId: number): Set<number> {
  const seen = new Set<number>()
  const split = new Set<number>()
  const lines = tx.select({ lotId: slipLines.lotId }).from(slipLines).where(eq(slipLines.slipId, slipId)).all()
  for (const { lotId } of lines) {
    if (seen.has(lotId)) split.add(lotId)
    seen.add(lotId)
  }
  return split
}

export interface UpdateDropoffResult {
  /** the slip that was changed along with the drop-off, if one is issued */
  slipId: number | null
  /** payments are now more than the slip's net */
  overpaid: boolean
}

/**
 * Edit a drop-off. When its slip is already issued the same slip (same serial) follows the change,
 * in the same transaction, so the cash book stays right. Closed days stay locked.
 */
export function updateDropoff(db: Db, dropoffId: number, input: DropoffInput): UpdateDropoffResult {
  return db.transaction((tx) => {
    const existing = tx.select().from(dropoffs).where(eq(dropoffs.id, dropoffId)).get()
    if (!existing) throw new AppError('NOT_FOUND', 'dropoff')
    assertDayOpen(tx, existing.date)
    assertDayOpen(tx, input.date)
    validate(tx, input)
    const slip = activeSlip(tx, dropoffId)
    const split = slip ? splitLotIds(tx, slip.id) : new Set<number>()
    const isSplit = (l: LotInput): boolean => l.id !== undefined && split.has(l.id)
    if (slip) {
      assertDayOpen(tx, slip.date)
      if (input.merchantId !== slip.merchantId) throw new AppError('SLIP_MERCHANT_LOCKED')
      if (input.lines.some((l) => !isSplit(l) && l.merchantPrice == null)) throw new AppError('PRICE_MISSING')
    }
    const netBefore = slip ? getSlipTotals(tx, slip.id).net : 0

    const current = tx.select().from(lots).where(eq(lots.dropoffId, dropoffId)).all()
    const currentIds = current.map((r) => r.id)
    const keptIds = input.lines.flatMap((l) => (l.id !== undefined ? [l.id] : []))
    if (keptIds.some((k) => !currentIds.includes(k))) throw new AppError('NOT_FOUND', 'lot')
    if (currentIds.length > 0) {
      const early = tx
        .select({ date: sales.date })
        .from(sales)
        .where(inArray(sales.lotId, currentIds))
        .all()
        .some((s) => s.date < input.date)
      if (early) throw new AppError('SALE_BEFORE_DROPOFF')
    }

    tx.update(dropoffs).set(headerValues(input)).where(eq(dropoffs.id, dropoffId)).run()

    const removed = currentIds.filter((c) => !keptIds.includes(c))
    if (removed.length > 0) {
      if (tx.select({ id: sales.id }).from(sales).where(inArray(sales.lotId, removed)).get()) {
        throw new AppError('LOT_HAS_SALES')
      }
      if (slip) {
        tx.delete(slipLines).where(and(eq(slipLines.slipId, slip.id), inArray(slipLines.lotId, removed))).run()
      }
      // lines left over belong to voided slips: that lot is history
      if (tx.select({ id: slipLines.id }).from(slipLines).where(inArray(slipLines.lotId, removed)).get()) {
        throw new AppError('LOT_HAS_HISTORY')
      }
      tx.delete(stockAdjustments).where(inArray(stockAdjustments.lotId, removed)).run()
      tx.delete(lots).where(inArray(lots.id, removed)).run()
    }

    for (const l of input.lines) {
      let values = lotValues(l)
      if (isSplit(l)) {
        // the slip's price parts add up to this quantity: only a voided and reissued slip may change it
        const old = current.find((c) => c.id === l.id)!
        if (old.productId !== l.productId || old.count !== l.count || old.weightTicals !== l.weightTicals) {
          throw new AppError('SPLIT_LOT_CHANGED', `lot ${old.id}`)
        }
        values = { ...values, merchantPrice: old.merchantPrice, amountOverride: old.amountOverride }
      }
      let lotId = l.id
      if (lotId !== undefined) tx.update(lots).set(values).where(eq(lots.id, lotId)).run()
      else lotId = tx.insert(lots).values({ dropoffId, ...values }).returning({ id: lots.id }).get().id
      if (!slip || isSplit(l)) continue
      const line = {
        price: l.merchantPrice as number,
        amountOverride: values.amountOverride,
        count: values.count,
        weightTicals: values.weightTicals
      }
      const where = and(eq(slipLines.slipId, slip.id), eq(slipLines.lotId, lotId))
      if (tx.select({ id: slipLines.id }).from(slipLines).where(where).get()) {
        tx.update(slipLines).set(line).where(where).run()
      } else {
        tx.insert(slipLines).values({ slipId: slip.id, lotId, commissionBp: slip.commissionBp, ...line }).run()
      }
    }

    if (!slip) {
      audit(tx, 'update_dropoff', 'dropoff', dropoffId)
      return { slipId: null, overpaid: false }
    }
    const { carFee, workerFee, miscFee } = headerValues(input)
    tx.update(slips).set({ carFee, workerFee, miscFee }).where(eq(slips.id, slip.id)).run()
    const net = getSlipTotals(tx, slip.id).net
    audit(tx, 'update_dropoff_after_slip', 'slip', slip.id, `serial ${slip.serialNo}: net ${netBefore} -> ${net}`)
    return { slipId: slip.id, overpaid: paidAmounts(tx, slip.id).reduce((a, b) => a + b, 0) > net }
  })
}

/** Only a drop-off nothing depends on can be removed (voided slips are history too). */
export function deleteDropoff(db: Db, dropoffId: number): void {
  db.transaction((tx) => {
    const existing = tx.select().from(dropoffs).where(eq(dropoffs.id, dropoffId)).get()
    if (!existing) throw new AppError('NOT_FOUND', 'dropoff')
    assertDayOpen(tx, existing.date)
    const dropLots = tx.select().from(lots).where(eq(lots.dropoffId, dropoffId)).all()
    const ids = dropLots.map((l) => l.id)
    const used =
      tx.select({ id: slips.id }).from(slips).where(eq(slips.dropoffId, dropoffId)).get() ??
      tx.select({ id: sales.id }).from(sales).where(inArray(sales.lotId, ids)).get()
    if (used) throw new AppError('DROPOFF_HAS_HISTORY')
    tx.delete(stockAdjustments).where(inArray(stockAdjustments.lotId, ids)).run()
    tx.delete(lots).where(eq(lots.dropoffId, dropoffId)).run()
    tx.delete(dropoffs).where(eq(dropoffs.id, dropoffId)).run()
    audit(tx, 'delete_dropoff', 'dropoff', dropoffId, JSON.stringify({ ...existing, lots: dropLots }))
  })
}

/** One drop-off for editing. With an issued slip, fees and prices are the slip's (what is really owed). */
export function getDropoff(db: Db, dropoffId: number) {
  const dropoff = db.select().from(dropoffs).where(eq(dropoffs.id, dropoffId)).get()
  if (!dropoff) throw new AppError('NOT_FOUND', 'dropoff')
  const dropLots = db.select().from(lots).where(eq(lots.dropoffId, dropoffId)).orderBy(lots.id).all()
  const slip = activeSlip(db, dropoffId)
  if (!slip) return { ...dropoff, lots: dropLots.map((l) => ({ ...l, split: false })), hasSlip: false }
  const lines = db.select().from(slipLines).where(eq(slipLines.slipId, slip.id)).orderBy(slipLines.id).all()
  const split = splitLotIds(db, slip.id)
  return {
    ...dropoff,
    carFee: slip.carFee,
    workerFee: slip.workerFee,
    miscFee: slip.miscFee,
    lots: dropLots.map((l) => {
      const line = lines.find((x) => x.lotId === l.id)
      if (!line) return { ...l, split: false }
      // a split lot has no single amount; its price shown is the first part's
      const isSplit = split.has(l.id)
      const amountOverride = isSplit ? null : line.amountOverride
      return { ...l, merchantPrice: line.price, amountOverride, split: isSplit }
    }),
    hasSlip: true
  }
}

/** ပါတ်စဉ် suggestion: one more than the merchant's last typed number. */
export function nextRoundNo(db: Db, merchantId: number): string {
  const last = db
    .select({ roundNo: dropoffs.roundNo })
    .from(dropoffs)
    .where(eq(dropoffs.merchantId, merchantId))
    .orderBy(desc(dropoffs.id))
    .all()
    .find((d) => d.roundNo !== '')
  return nextRoundText(last?.roundNo ?? '')
}

export interface DropoffListLot {
  lotId: number
  productName: string
  countUnit: string
  tracksCount: boolean
  tracksWeight: boolean
  count: number
  weightTicals: number
  remainingCount: number
  remainingWeightTicals: number
  hidden: boolean
}

export interface DropoffListRow {
  id: number
  date: string
  merchantName: string
  vehicleNo: string
  roundNo: string
  /** waiting = no slip yet */
  status: 'waiting' | SlipStatus
  slipId: number | null
  lots: DropoffListLot[]
}

/** Every drop-off, newest first, searchable by merchant name/town and ပါတ်စဉ်. */
export function listDropoffs(db: Db, opts: { query?: string; roundNo?: string } = {}): DropoffListRow[] {
  const query = normalizeText(opts.query ?? '')
  const round = normalizeText(opts.roundNo ?? '')
  const rows = db
    .select({ dropoff: dropoffs, merchantName: merchants.name, town: merchants.town })
    .from(dropoffs)
    .innerJoin(merchants, eq(merchants.id, dropoffs.merchantId))
    .orderBy(desc(dropoffs.date), desc(dropoffs.id))
    .all()
  return rows.flatMap(({ dropoff, merchantName, town }) => {
    if (query && !normalizeText(`${merchantName} ${town}`).includes(query)) return []
    const slip = activeSlip(db, dropoff.id)
    const roundNo = roundLabel(dropoff.roundNo, slip?.merchantSeq)
    if (round && !normalizeText(roundNo).includes(round)) return []
    const dropLots = db
      .select({ lot: lots, product: products })
      .from(lots)
      .innerJoin(products, eq(products.id, lots.productId))
      .where(eq(lots.dropoffId, dropoff.id))
      .orderBy(lots.id)
      .all()
      .map(({ lot, product }) => {
        const left: Quantity = lotRemaining(db, lot)
        return {
          lotId: lot.id,
          productName: product.name,
          countUnit: product.countUnit,
          tracksCount: product.tracksCount,
          tracksWeight: product.tracksWeight,
          count: lot.count,
          weightTicals: lot.weightTicals,
          remainingCount: left.count,
          remainingWeightTicals: left.weightTicals,
          hidden: lot.hidden
        }
      })
    return [
      {
        id: dropoff.id,
        date: dropoff.date,
        merchantName,
        vehicleNo: dropoff.vehicleNo,
        roundNo,
        status: slip ? slipStatus(getSlipTotals(db, slip.id).net, paidAmounts(db, slip.id)) : ('waiting' as const),
        slipId: slip?.id ?? null,
        lots: dropLots
      }
    ]
  })
}

/** Drop-offs that still need a slip (home tile badge and list). */
export function listWaitingForSlip(db: Db) {
  return db
    .select()
    .from(dropoffs)
    .all()
    .filter((d) => !activeSlip(db, d.id))
}
