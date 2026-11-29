import { and, eq } from 'drizzle-orm'
import { divRoundHalfUp } from '../../core/money'
import type { PaymentNote } from '../../core/ledger'
import { markup, remaining, saleAmount } from '../../core/stock'
import { TICALS_PER_VISS } from '../../core/units'
import type { Db } from '../db/connection'
import { dropoffs, lots, merchants, payments, products, sales, slips, stockAdjustments } from '../db/schema'
import { businessHeader, listBalances } from './cashbook'
import { getSlipTotals, slipPaymentNotes } from './slips'
import { adjustmentQuantity, soldQuantity } from './stock'

export interface ReportSaleRow {
  date: string
  merchantName: string
  vehicleNo: string
  productName: string
  countUnit: string
  soldCount: number
  soldWeightTicals: number
  price: number
  amount: number
}
export interface ReportSlipRow {
  serialNo: number
  date: string
  merchantName: string
  goodsTotal: number
  commission: number
  fees: number
  net: number
  paymentNotes: PaymentNote[]
}
export interface ReportPaymentRow {
  date: string
  merchantName: string
  voucherNo: string
  method: string
  amount: number
  note: string
}
export interface ProductSummary {
  productName: string
  countUnit: string
  receivedCount: number
  receivedWeightTicals: number
  soldCount: number
  soldWeightTicals: number
  soldAmount: number
  /** per viss for weight goods, per unit for count goods; 0 when nothing sold */
  averagePrice: number
}
export interface MerchantSummary {
  merchantName: string
  slipsNet: number
  paid: number
  /** current balance owed (all time), not just this range */
  balance: number
}
export interface DropoffProfit {
  dropoffId: number
  serialNo: number
  merchantName: string
  vehicleNo: string
  salesTotal: number
  goodsTotal: number
  markup: number
  commission: number
  profit: number
  soldOut: boolean
  paymentNotes: PaymentNote[]
}
export interface RangeReport {
  header: { businessName: string; businessAddress: string; businessPhone: string }
  from: string
  to: string
  dropoffs: { id: number; date: string; merchantName: string; vehicleNo: string }[]
  sales: ReportSaleRow[]
  salesTotal: number
  slips: ReportSlipRow[]
  commissionTotal: number
  feesTotal: number
  payments: ReportPaymentRow[]
  paymentsTotal: number
  perProduct: ProductSummary[]
  perMerchant: MerchantSummary[]
  profits: DropoffProfit[]
  markupTotal: number
}

/** Daily report is the range report with from = to. */
export function getRangeReport(db: Db, from: string, to: string): RangeReport {
  const inRange = (d: string): boolean => d >= from && d <= to

  const dropoffRows = db
    .select({ id: dropoffs.id, date: dropoffs.date, vehicleNo: dropoffs.vehicleNo, merchantName: merchants.name })
    .from(dropoffs)
    .innerJoin(merchants, eq(merchants.id, dropoffs.merchantId))
    .all()
    .filter((d) => inRange(d.date))
    .map((d) => ({ id: d.id, date: d.date, merchantName: d.merchantName, vehicleNo: d.vehicleNo }))

  const saleJoin = db
    .select({ sale: sales, lot: lots, dropoff: dropoffs, merchantName: merchants.name, product: products })
    .from(sales)
    .innerJoin(lots, eq(sales.lotId, lots.id))
    .innerJoin(dropoffs, eq(lots.dropoffId, dropoffs.id))
    .innerJoin(merchants, eq(dropoffs.merchantId, merchants.id))
    .innerJoin(products, eq(lots.productId, products.id))
    .all()
  const basisOf = (p: { tracksWeight: boolean }): 'weight' | 'count' => (p.tracksWeight ? 'weight' : 'count')

  const saleRows: ReportSaleRow[] = saleJoin
    .filter((r) => inRange(r.sale.date))
    .map((r) => ({
      date: r.sale.date,
      merchantName: r.merchantName,
      vehicleNo: r.dropoff.vehicleNo,
      productName: r.product.name,
      countUnit: r.product.countUnit,
      soldCount: r.sale.soldCount,
      soldWeightTicals: r.sale.soldWeightTicals,
      price: r.sale.sellingPrice,
      amount: saleAmount(basisOf(r.product), r.sale.soldCount, r.sale.soldWeightTicals, r.sale.sellingPrice)
    }))
    .sort((a, b) => a.date.localeCompare(b.date))

  const slipRows = db
    .select({ slip: slips, merchantName: merchants.name })
    .from(slips)
    .innerJoin(merchants, eq(merchants.id, slips.merchantId))
    .where(eq(slips.voided, false))
    .all()
  const reportSlips: ReportSlipRow[] = slipRows
    .filter((r) => inRange(r.slip.date))
    .map((r) => {
      const t = getSlipTotals(db, r.slip.id)
      return {
        serialNo: r.slip.serialNo,
        date: r.slip.date,
        merchantName: r.merchantName,
        goodsTotal: t.goodsTotal,
        commission: t.commission,
        fees: r.slip.carFee + r.slip.workerFee + r.slip.miscFee,
        net: t.net,
        paymentNotes: slipPaymentNotes(db, r.slip.id)
      }
    })
    .sort((a, b) => a.serialNo - b.serialNo)

  const paymentRows = db
    .select({ p: payments, merchantName: merchants.name })
    .from(payments)
    .innerJoin(merchants, eq(merchants.id, payments.merchantId))
    .where(eq(payments.voided, false))
    .all()
  const reportPayments: ReportPaymentRow[] = paymentRows
    .filter((r) => inRange(r.p.date))
    .map((r) => ({
      date: r.p.date,
      merchantName: r.merchantName,
      voucherNo: r.p.voucherNo,
      method: r.p.method,
      amount: r.p.amount,
      note: r.p.note
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.voucherNo.localeCompare(b.voucherNo))

  // per product: received (lots dropped off in range) and sold (sales in range)
  const byProduct = new Map<string, ProductSummary & { basis: 'weight' | 'count' }>()
  const entry = (name: string, basis: 'weight' | 'count', countUnit: string) => {
    let e = byProduct.get(name)
    if (!e) {
      e = { productName: name, countUnit, basis, receivedCount: 0, receivedWeightTicals: 0, soldCount: 0, soldWeightTicals: 0, soldAmount: 0, averagePrice: 0 }
      byProduct.set(name, e)
    }
    return e
  }
  const lotRows = db
    .select({ lot: lots, dropoff: dropoffs, product: products })
    .from(lots)
    .innerJoin(dropoffs, eq(lots.dropoffId, dropoffs.id))
    .innerJoin(products, eq(lots.productId, products.id))
    .all()
  for (const r of lotRows) {
    if (!inRange(r.dropoff.date)) continue
    const e = entry(r.product.name, basisOf(r.product), r.product.countUnit)
    e.receivedCount += r.lot.count
    e.receivedWeightTicals += r.lot.weightTicals
  }
  for (const r of saleJoin) {
    if (!inRange(r.sale.date)) continue
    const e = entry(r.product.name, basisOf(r.product), r.product.countUnit)
    e.soldCount += r.sale.soldCount
    e.soldWeightTicals += r.sale.soldWeightTicals
    e.soldAmount += saleAmount(e.basis, r.sale.soldCount, r.sale.soldWeightTicals, r.sale.sellingPrice)
  }
  const perProduct: ProductSummary[] = [...byProduct.values()].map(({ basis, ...e }) => {
    const averagePrice =
      basis === 'weight'
        ? e.soldWeightTicals > 0
          ? divRoundHalfUp(e.soldAmount * TICALS_PER_VISS, e.soldWeightTicals)
          : 0
        : e.soldCount > 0
          ? divRoundHalfUp(e.soldAmount, e.soldCount)
          : 0
    return { ...e, averagePrice }
  })

  // per merchant: net of slips and payments in range, plus current overall balance
  const balances = new Map(listBalances(db).map((b) => [b.name, b.balance]))
  const byMerchant = new Map<string, MerchantSummary>()
  const m = (name: string): MerchantSummary => {
    let e = byMerchant.get(name)
    if (!e) {
      e = { merchantName: name, slipsNet: 0, paid: 0, balance: balances.get(name) ?? 0 }
      byMerchant.set(name, e)
    }
    return e
  }
  for (const s of reportSlips) m(s.merchantName).slipsNet += s.net
  for (const p of reportPayments) m(p.merchantName).paid += p.amount

  // profit per drop-off: slips issued in range; sales counted up to the end of the range
  const profits: DropoffProfit[] = []
  const adjustments = db.select().from(stockAdjustments).all()
  for (const r of slipRows) {
    if (!inRange(r.slip.date)) continue
    const lotIds = db.select({ id: lots.id }).from(lots).where(eq(lots.dropoffId, r.slip.dropoffId)).all()
    const ids = new Set(lotIds.map((l) => l.id))
    const mine = saleJoin.filter((s) => ids.has(s.lot.id) && s.sale.date <= to)
    const amounts = mine.map((s) =>
      saleAmount(basisOf(s.product), s.sale.soldCount, s.sale.soldWeightTicals, s.sale.sellingPrice)
    )
    const t = getSlipTotals(db, r.slip.id)
    const dropLots = lotRows.filter((l) => l.lot.dropoffId === r.slip.dropoffId)
    const soldOut = dropLots.every((l) => {
      const left = remaining(
        l.lot,
        mine.filter((s) => s.lot.id === l.lot.id).map((s) => soldQuantity(s.sale)),
        adjustments.filter((a) => a.lotId === l.lot.id && a.date <= to).map(adjustmentQuantity)
      )
      return left.count <= 0 && left.weightTicals <= 0
    })
    const mk = markup(amounts, t.goodsTotal)
    profits.push({
      dropoffId: r.slip.dropoffId,
      serialNo: r.slip.serialNo,
      merchantName: r.merchantName,
      vehicleNo: dropLots[0]?.dropoff.vehicleNo ?? '',
      salesTotal: amounts.reduce((a, b) => a + b, 0),
      goodsTotal: t.goodsTotal,
      markup: mk,
      commission: t.commission,
      profit: mk + t.commission,
      soldOut,
      paymentNotes: slipPaymentNotes(db, r.slip.id)
    })
  }
  profits.sort((a, b) => a.serialNo - b.serialNo)

  return {
    header: businessHeader(db),
    from,
    to,
    dropoffs: dropoffRows,
    sales: saleRows,
    salesTotal: saleRows.reduce((a, r) => a + r.amount, 0),
    slips: reportSlips,
    commissionTotal: reportSlips.reduce((a, r) => a + r.commission, 0),
    feesTotal: reportSlips.reduce((a, r) => a + r.fees, 0),
    payments: reportPayments,
    paymentsTotal: reportPayments.reduce((a, r) => a + r.amount, 0),
    perProduct,
    perMerchant: [...byMerchant.values()],
    profits,
    markupTotal: profits.filter((p) => p.soldOut).reduce((a, p) => a + p.markup, 0)
  }
}

export interface StockRow {
  productId: number
  countUnit: string
  merchantName: string
  vehicleNo: string
  productName: string
  remainingCount: number
  remainingWeightTicals: number
  daysSinceDropoff: number
}
export interface WaitingRow {
  dropoffId: number
  merchantName: string
  vehicleNo: string
  date: string
  daysSinceDropoff: number
  /** percent of the dropped weight (or count when no weight) already sold, 0..100 */
  percentSold: number
}
export interface OutstandingRow {
  merchantName: string
  balance: number
  oldestUnpaidDate: string | null
}
export interface Overview {
  header: { businessName: string; businessAddress: string; businessPhone: string }
  asOf: string
  stock: StockRow[]
  waiting: WaitingRow[]
  outstanding: OutstandingRow[]
}

const dayNumber = (d: string): number => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000)

/** Stock on hand, drop-offs waiting for a slip, and outstanding balances as of a date. */
export function getOverview(db: Db, asOf: string): Overview {
  const lotRows = db
    .select({ lot: lots, dropoff: dropoffs, merchantName: merchants.name, product: products })
    .from(lots)
    .innerJoin(dropoffs, eq(lots.dropoffId, dropoffs.id))
    .innerJoin(merchants, eq(dropoffs.merchantId, merchants.id))
    .innerJoin(products, eq(lots.productId, products.id))
    .all()
    .filter((r) => r.dropoff.date <= asOf)
  const allSales = db.select().from(sales).all().filter((s) => s.date <= asOf)

  const adjustments = db.select().from(stockAdjustments).all().filter((a) => a.date <= asOf)

  const remainOf = (lotId: number, count: number, ticals: number) => {
    const left = remaining(
      { count, weightTicals: ticals },
      allSales.filter((x) => x.lotId === lotId).map(soldQuantity),
      adjustments.filter((x) => x.lotId === lotId).map(adjustmentQuantity)
    )
    return { count: left.count, ticals: left.weightTicals }
  }

  const stock: StockRow[] = []
  for (const r of lotRows) {
    if (r.lot.hidden || !r.product.isActive) continue
    const rem = remainOf(r.lot.id, r.lot.count, r.lot.weightTicals)
    if (rem.count <= 0 && rem.ticals <= 0) continue
    stock.push({
      productId: r.product.id,
      countUnit: r.product.countUnit,
      merchantName: r.merchantName,
      vehicleNo: r.dropoff.vehicleNo,
      productName: r.product.name,
      remainingCount: Math.max(rem.count, 0),
      remainingWeightTicals: Math.max(rem.ticals, 0),
      daysSinceDropoff: dayNumber(asOf) - dayNumber(r.dropoff.date)
    })
  }
  stock.sort((a, b) => b.daysSinceDropoff - a.daysSinceDropoff)

  const activeSlipDropoffs = new Set(
    db.select({ d: slips.dropoffId }).from(slips).where(eq(slips.voided, false)).all().map((s) => s.d)
  )
  const waiting: WaitingRow[] = []
  const byDropoff = new Map<number, typeof lotRows>()
  for (const r of lotRows) byDropoff.set(r.dropoff.id, [...(byDropoff.get(r.dropoff.id) ?? []), r])
  for (const [dropoffId, rows] of byDropoff) {
    if (activeSlipDropoffs.has(dropoffId)) continue
    const first = rows[0]
    if (!first) continue
    const droppedW = rows.reduce((a, r) => a + r.lot.weightTicals, 0)
    const droppedC = rows.reduce((a, r) => a + r.lot.count, 0)
    const rem = rows.reduce(
      (a, r) => {
        const x = remainOf(r.lot.id, r.lot.count, r.lot.weightTicals)
        return { count: a.count + Math.max(x.count, 0), ticals: a.ticals + Math.max(x.ticals, 0) }
      },
      { count: 0, ticals: 0 }
    )
    const [total, left] = droppedW > 0 ? [droppedW, rem.ticals] : [droppedC, rem.count]
    waiting.push({
      dropoffId,
      merchantName: first.merchantName,
      vehicleNo: first.dropoff.vehicleNo,
      date: first.dropoff.date,
      daysSinceDropoff: dayNumber(asOf) - dayNumber(first.dropoff.date),
      percentSold: total > 0 ? Math.min(100, Math.max(0, divRoundHalfUp((total - left) * 100, total))) : 0
    })
  }
  waiting.sort((a, b) => b.daysSinceDropoff - a.daysSinceDropoff)

  // oldest unpaid slip date per merchant
  const oldest = new Map<string, string>()
  const slipRows = db
    .select({ slip: slips, merchantName: merchants.name })
    .from(slips)
    .innerJoin(merchants, eq(merchants.id, slips.merchantId))
    .where(and(eq(slips.voided, false)))
    .all()
  const paidBySlip = new Map<number, number>()
  for (const p of db.select().from(payments).where(eq(payments.voided, false)).all()) {
    paidBySlip.set(p.slipId, (paidBySlip.get(p.slipId) ?? 0) + p.amount)
  }
  for (const r of slipRows) {
    if (getSlipTotals(db, r.slip.id).net - (paidBySlip.get(r.slip.id) ?? 0) <= 0) continue
    const cur = oldest.get(r.merchantName)
    if (!cur || r.slip.date < cur) oldest.set(r.merchantName, r.slip.date)
  }
  const outstanding: OutstandingRow[] = listBalances(db)
    .filter((b) => b.balance > 0)
    .map((b) => ({ merchantName: b.name, balance: b.balance, oldestUnpaidDate: oldest.get(b.name) ?? null }))

  return { header: businessHeader(db), asOf, stock, waiting, outstanding }
}
