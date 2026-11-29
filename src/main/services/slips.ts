import { and, desc, eq, max } from 'drizzle-orm'
import { paymentNotes, slipStatus, type PaymentNote, type SlipStatus } from '../../core/ledger'
import { roundLabel } from '../../core/round'
import { computeSlip, leftToSplit, type SlipTotals } from '../../core/slip'
import type { Db } from '../db/connection'
import { dropoffs, lots, merchants, payments, products, slipLines, slips } from '../db/schema'
import { assertDayOpen, audit, getSetting, setSetting, type Tx } from './common'
import { AppError } from './errors'

export interface SlipPartInput {
  /** the priced quantity: weight for weight goods, count for count-only goods */
  count: number
  weightTicals: number
  price: number
  /** flat amount typed by hand; null = calculate */
  amountOverride?: number | null
}

/** One product (lot) as typed on the slip screen: its commission and its price parts. */
export interface SlipItemInput {
  lotId: number
  commissionBp: number
  parts: SlipPartInput[]
}

export interface IssueSlipInput {
  dropoffId: number
  date: string
  /** ရှင်း No. typed by hand; missing = the next number */
  serialNo?: number
  /** lots at several prices or with their own commission; other lots take the values below */
  items?: SlipItemInput[]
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

const nextSerial = (tx: Tx): number => Number(getSetting(tx, SERIAL_KEY, SERIAL_DEFAULT))

const isNonNegInt = (n: number): boolean => Number.isInteger(n) && n >= 0

type Lot = typeof lots.$inferSelect

/** The slip_lines rows (without the slip id) for one lot; the parts must cover the whole lot. */
function lineRows(lot: Lot, byWeight: boolean, item: SlipItemInput) {
  const { parts, commissionBp } = item
  if (parts.length === 0 || !isNonNegInt(commissionBp) || commissionBp > 10_000) {
    throw new AppError('INVALID_INPUT', `lot ${lot.id}`)
  }
  for (const p of parts) {
    if (!isNonNegInt(p.price)) throw new AppError('PRICE_MISSING', `lot ${lot.id}`)
    const quantity = byWeight ? p.weightTicals : p.count
    if (!isNonNegInt(quantity) || (parts.length > 1 && quantity === 0)) {
      throw new AppError('INVALID_INPUT', `lot ${lot.id}`)
    }
    if (p.amountOverride != null && !isNonNegInt(p.amountOverride)) {
      throw new AppError('INVALID_AMOUNT', `lot ${lot.id}`)
    }
  }
  const left = leftToSplit(byWeight ? 'weight' : 'count', parts, lot)
  if (left !== 0) throw new AppError('SPLIT_MISMATCH', `lot ${lot.id}`)
  // the quantity that is not priced (e.g. bags of rice sold by weight) is written once, on the first part
  return parts.map((p, i) => ({
    lotId: lot.id,
    count: byWeight ? (i === 0 ? lot.count : 0) : p.count,
    weightTicals: byWeight ? p.weightTicals : i === 0 ? lot.weightTicals : 0,
    price: p.price,
    amountOverride: p.amountOverride ?? null,
    commissionBp
  }))
}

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

    const dropLots = tx
      .select({ lot: lots, byWeight: products.tracksWeight })
      .from(lots)
      .innerJoin(products, eq(products.id, lots.productId))
      .where(eq(lots.dropoffId, dropoff.id))
      .orderBy(lots.id)
      .all()
    const items = new Map((input.items ?? []).map((i) => [i.lotId, i]))
    const unknown = [...items.keys()].some((id) => !dropLots.some((d) => d.lot.id === id))
    if (unknown || items.size !== (input.items?.length ?? 0)) throw new AppError('INVALID_INPUT', 'items')

    const commissionBp = input.commissionBp ?? merchant.commissionBp
    const rows = dropLots.flatMap(({ lot, byWeight }) => {
      const typed = input.amounts?.[lot.id]
      // a lot not listed in items is one part: the full quantity at one price
      const item = items.get(lot.id) ?? {
        lotId: lot.id,
        commissionBp,
        parts: [
          {
            count: lot.count,
            weightTicals: lot.weightTicals,
            price: input.prices[lot.id] ?? lot.merchantPrice ?? NaN,
            amountOverride: typed === undefined ? lot.amountOverride : typed
          }
        ]
      }
      return lineRows(lot, byWeight, item)
    })

    const suggested = nextSerial(tx)
    const serialNo = input.serialNo ?? suggested
    if (!Number.isInteger(serialNo) || serialNo <= 0) throw new AppError('INVALID_INPUT', 'serial')
    // voided slips keep their numbers
    if (findSlipBySerial(tx, serialNo)) throw new AppError('SLIP_NO_TAKEN')
    setSetting(tx, SERIAL_KEY, String(Math.max(suggested, serialNo + 1)))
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
        commissionBp
      })
      .returning({ id: slips.id })
      .get()

    for (const row of rows) tx.insert(slipLines).values({ slipId: slip.id, ...row }).run()
    audit(tx, 'issue_slip', 'slip', slip.id, `serial ${serialNo}`)
    return slip.id
  })
}

/** The slip with this ရှင်း No. (voided ones included), for the cash book search. */
export function findSlipBySerial(tx: Tx, serialNo: number): { slipId: number; merchantId: number } | null {
  const found = tx
    .select({ slipId: slips.id, merchantId: slips.merchantId })
    .from(slips)
    .where(eq(slips.serialNo, serialNo))
    .get()
  return found ?? null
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

/** A slip's stored lines grouped into items (one per lot), in the order they were written. */
function slipItems(tx: Tx, slipId: number) {
  const rows = tx
    .select({
      line: slipLines,
      productName: products.name,
      countUnit: products.countUnit,
      tracksWeight: products.tracksWeight
    })
    .from(slipLines)
    .innerJoin(lots, eq(lots.id, slipLines.lotId))
    .innerJoin(products, eq(products.id, lots.productId))
    .where(eq(slipLines.slipId, slipId))
    .orderBy(slipLines.id)
    .all()
  const byLot = new Map<number, typeof rows>()
  for (const r of rows) byLot.set(r.line.lotId, [...(byLot.get(r.line.lotId) ?? []), r])
  return [...byLot.values()]
}

function totalsOf(slip: typeof slips.$inferSelect, items: ReturnType<typeof slipItems>): SlipTotals {
  return computeSlip({
    items: items.map((rows) => ({
      commissionBp: rows[0]!.line.commissionBp,
      parts: rows.map(({ line, tracksWeight }) => ({
        pricingBasis: tracksWeight ? ('weight' as const) : ('count' as const),
        count: line.count,
        weightTicals: line.weightTicals,
        price: line.price,
        amountOverride: line.amountOverride
      }))
    })),
    carFee: slip.carFee,
    workerFee: slip.workerFee,
    miscFee: slip.miscFee
  })
}

/** Totals are always derived from the stored lines, never stored. */
export function getSlipTotals(tx: Tx, slipId: number): SlipTotals {
  const slip = tx.select().from(slips).where(eq(slips.id, slipId)).get()
  if (!slip) throw new AppError('NOT_FOUND', 'slip')
  return totalsOf(slip, slipItems(tx, slipId))
}

/** One printed row: a price part of a lot. */
export interface SlipLineView {
  id: number
  lotId: number
  productName: string
  countUnit: string
  count: number
  weightTicals: number
  price: number
  amount: number
  commissionBp: number
  /** commission of the whole item this part belongs to */
  itemCommission: number
}

/** Notes of the slip's live payments, oldest first. */
export function slipPaymentNotes(db: Db, slipId: number): PaymentNote[] {
  return paymentNotes(db.select().from(payments).where(eq(payments.slipId, slipId)).orderBy(payments.date, payments.id).all())
}

/** Everything a slip screen or printout needs. Never includes selling prices or markup. */
export function getSlipView(db: Db, slipId: number) {
  const slip = db.select().from(slips).where(eq(slips.id, slipId)).get()
  if (!slip) throw new AppError('NOT_FOUND', 'slip')
  const merchant = db.select().from(merchants).where(eq(merchants.id, slip.merchantId)).get()
  const dropoff = db.select().from(dropoffs).where(eq(dropoffs.id, slip.dropoffId)).get()
  const items = slipItems(db, slipId)
  const totals = totalsOf(slip, items)
  const lines: SlipLineView[] = items.flatMap((rows, i) =>
    rows.map(({ line, productName, countUnit }, j) => ({
      id: line.id,
      lotId: line.lotId,
      productName,
      countUnit,
      count: line.count,
      weightTicals: line.weightTicals,
      price: line.price,
      amount: totals.partAmounts[i]?.[j] ?? 0,
      commissionBp: line.commissionBp,
      itemCommission: totals.itemCommissions[i] ?? 0
    }))
  )
  const rates = new Set(lines.map((l) => l.commissionBp))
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
    /** the one commission rate of every item, or null when they differ */
    uniformCommissionBp: rates.size === 1 ? lines[0]!.commissionBp : null,
    totals,
    paymentNotes: slipPaymentNotes(db, slipId),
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
    .orderBy(lots.id)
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
    nextSerial: nextSerial(db),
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
  paymentNotes: PaymentNote[]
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
      status: slipStatus(net, pays),
      paymentNotes: slipPaymentNotes(db, r.id)
    }
  })
}
