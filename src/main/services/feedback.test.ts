import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import { auditLog } from '../db/schema'
import { getCashBook } from './cashbook'
import { closeDay } from './closing'
import { createDropoff, deleteDropoff, getDropoff, listDropoffs, nextRoundNo, updateDropoff, type DropoffInput } from './dropoffs'
import { AppError } from './errors'
import { createMerchant, createProduct, setProductActive } from './masterdata'
import { recordPayment } from './payments'
import { getOverview, getRangeReport } from './reports'
import { getDaySales, saveDaySales } from './sales'
import { getSlipTotals, getSlipView, issueSlip, listSlips, voidSlip } from './slips'
import { adjustRemaining, deleteLot, setLotHidden } from './stock'

const DAY = '2026-11-02'
const NEXT = '2026-11-03'
let db: Db
let merchantId: number
let rice: number

function code(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (e) {
    return e instanceof AppError ? e.code : String(e)
  }
  return undefined
}

beforeEach(() => {
  db = openDb(':memory:', path.resolve(__dirname, '../db/migrations')).db
  merchantId = createMerchant(db, { name: 'ဦးမောင်' })
  rice = createProduct(db, { name: 'ဆန်' })
})

const riceLine = () => ({ productId: rice, count: 150, weightTicals: 75000, merchantPrice: 6400 })
const input = (over: Partial<DropoffInput> = {}): DropoffInput => ({
  date: DAY,
  merchantId,
  carFee: 187500,
  workerFee: 7500,
  lines: [riceLine()],
  ...over
})
const make = (over: Partial<DropoffInput> = {}) => {
  const id = createDropoff(db, input(over))
  return { id, lotId: getDropoff(db, id).lots[0]!.id }
}
const issue = (dropoffId: number) => issueSlip(db, { dropoffId, date: DAY, prices: {} })

describe('round number', () => {
  it('is stored as typed and shown on the slip and lists', () => {
    const { id } = make({ roundNo: ' No. 1 ' })
    expect(getDropoff(db, id).roundNo).toBe('No. 1')
    const slip = issue(id)
    expect(getSlipView(db, slip).slip.roundNo).toBe('No. 1')
    expect(listSlips(db)[0]?.roundNo).toBe('No. 1')
    expect(getCashBook(db, merchantId).slips[0]?.roundNo).toBe('No. 1')
  })
  it('falls back to the automatic per-merchant number when left empty', () => {
    const { id } = make()
    expect(getSlipView(db, issue(id)).slip.roundNo).toBe('1')
  })
  it('suggests the next one per merchant', () => {
    expect(nextRoundNo(db, merchantId)).toBe('1')
    make({ roundNo: 'No. 4' })
    make()
    expect(nextRoundNo(db, merchantId)).toBe('No. 5')
    expect(nextRoundNo(db, createMerchant(db, { name: 'ဒေါ်လှ' }))).toBe('1')
  })
})

describe('drop-off list', () => {
  it('finds by merchant name and round number, with status and remaining stock', () => {
    const a = make({ roundNo: 'No. 1' })
    const other = createMerchant(db, { name: 'ဒေါ်လှ' })
    make({ merchantId: other, roundNo: 'No. 2' })
    saveDaySales(db, DAY, [{ lotId: a.lotId, soldCount: 50, soldWeightTicals: 25000, sellingPrice: 7000 }])
    expect(listDropoffs(db)).toHaveLength(2)
    const [row, ...rest] = listDropoffs(db, { query: 'မောင်', roundNo: 'no. 1' })
    expect(rest).toHaveLength(0)
    expect(row).toMatchObject({ id: a.id, merchantName: 'ဦးမောင်', roundNo: 'No. 1', status: 'waiting' })
    expect(row?.lots[0]).toMatchObject({ count: 150, remainingCount: 100, remainingWeightTicals: 50000, hidden: false })
    issue(a.id)
    expect(listDropoffs(db, { query: 'မောင်' })[0]?.status).toBe('unpaid')
  })
})

describe('flat amount', () => {
  it('flows from the drop-off to the slip', () => {
    const { id } = make({ lines: [{ ...riceLine(), amountOverride: 4_700_000 }] })
    const slip = issue(id)
    expect(getSlipTotals(db, slip)).toMatchObject({ goodsTotal: 4_700_000, commission: 235_000 })
    expect(getSlipView(db, slip).lines[0]?.amount).toBe(4_700_000)
  })
  it('can be set or cleared on the slip screen', () => {
    const a = make()
    const s1 = issueSlip(db, { dropoffId: a.id, date: DAY, prices: {}, amounts: { [a.lotId]: 4_000_000 } })
    expect(getSlipTotals(db, s1).goodsTotal).toBe(4_000_000)
    const b = make({ lines: [{ ...riceLine(), amountOverride: 1 }] })
    const s2 = issueSlip(db, { dropoffId: b.id, date: DAY, prices: {}, amounts: { [b.lotId]: null } })
    expect(getSlipTotals(db, s2).goodsTotal).toBe(4_800_000)
  })
})

describe('editing a drop-off after its slip', () => {
  it('updates the same slip, the cash book and the audit log', () => {
    const { id, lotId } = make()
    const slip = issue(id)
    const serial = getSlipView(db, slip).slip.serialNo
    const res = updateDropoff(db, id, input({ roundNo: 'No. 9', workerFee: 0, lines: [{ ...riceLine(), id: lotId, weightTicals: 70000 }] }))
    expect(res).toEqual({ slipId: slip, overpaid: false })
    expect(getSlipView(db, slip).slip).toMatchObject({ serialNo: serial, roundNo: 'No. 9' })
    // 700 viss x 6400 = 4,480,000; commission 224,000; car 187,500
    expect(getSlipTotals(db, slip).net).toBe(4_068_500)
    expect(getCashBook(db, merchantId).balance).toBe(4_068_500)
    expect(db.select().from(auditLog).all().some((a) => a.action === 'update_dropoff_after_slip')).toBe(true)
  })
  it('adds and removes slip lines with the lots', () => {
    const { id, lotId } = make()
    const slip = issue(id)
    updateDropoff(db, id, input({ lines: [{ ...riceLine(), count: 10, weightTicals: 1000, amountOverride: 50_000 }] }))
    expect(getDropoff(db, id).lots.map((l) => l.id)).not.toContain(lotId)
    expect(getSlipTotals(db, slip).goodsTotal).toBe(50_000)
  })
  it('shows what the slip says when reopened for editing', () => {
    const a = make()
    issueSlip(db, { dropoffId: a.id, date: DAY, prices: { [a.lotId]: 6000 }, carFee: 1000 })
    const d = getDropoff(db, a.id)
    expect(d.carFee).toBe(1000)
    expect(d.lots[0]?.merchantPrice).toBe(6000)
  })
  it('warns when payments are now more than the net', () => {
    const { id, lotId } = make()
    const slip = issue(id)
    recordPayment(db, { date: DAY, slipId: slip, method: 'cash', amount: 4_365_000 })
    const res = updateDropoff(db, id, input({ lines: [{ ...riceLine(), id: lotId, amountOverride: 1_000_000 }] }))
    expect(res.overpaid).toBe(true)
  })
  it('needs a price on every line, an open slip day and the same merchant', () => {
    const { id, lotId } = make()
    issueSlip(db, { dropoffId: id, date: NEXT, prices: {} })
    expect(code(() => updateDropoff(db, id, input({ lines: [{ ...riceLine(), id: lotId, merchantPrice: null }] })))).toBe('PRICE_MISSING')
    const other = createMerchant(db, { name: 'ဒေါ်လှ' })
    expect(code(() => updateDropoff(db, id, input({ merchantId: other, lines: [{ ...riceLine(), id: lotId }] })))).toBe('SLIP_MERCHANT_LOCKED')
    closeDay(db, NEXT)
    expect(code(() => updateDropoff(db, id, input({ lines: [{ ...riceLine(), id: lotId }] })))).toBe('DAY_CLOSED')
  })
})

describe('deleting', () => {
  it('removes a drop-off without history', () => {
    const { id, lotId } = make()
    adjustRemaining(db, { lotId, date: DAY, count: 1, weightTicals: 100 })
    deleteDropoff(db, id)
    expect(listDropoffs(db)).toHaveLength(0)
  })
  it('keeps a drop-off that has sales or a slip, even a voided one', () => {
    const a = make()
    saveDaySales(db, DAY, [{ lotId: a.lotId, soldCount: 1, soldWeightTicals: 100, sellingPrice: 7000 }])
    expect(code(() => deleteDropoff(db, a.id))).toBe('DROPOFF_HAS_HISTORY')
    const b = make()
    voidSlip(db, issue(b.id), 'x')
    expect(code(() => deleteDropoff(db, b.id))).toBe('DROPOFF_HAS_HISTORY')
    expect(code(() => updateDropoff(db, b.id, input()))).toBe('LOT_HAS_HISTORY')
  })
  it('is rejected on a closed day', () => {
    const { id } = make()
    closeDay(db, DAY)
    expect(code(() => deleteDropoff(db, id))).toBe('DAY_CLOSED')
  })
  it('removes one unused lot but never the last one or one with history', () => {
    const id = createDropoff(db, input({ lines: [riceLine(), riceLine()] }))
    const [x, y] = getDropoff(db, id).lots.map((l) => l.id) as [number, number]
    deleteLot(db, x)
    expect(getDropoff(db, id).lots).toHaveLength(1)
    expect(code(() => deleteLot(db, y))).toBe('LAST_LOT')
    const two = createDropoff(db, input({ lines: [riceLine(), riceLine()] }))
    issue(two)
    expect(code(() => deleteLot(db, getDropoff(db, two).lots[0]!.id))).toBe('LOT_HAS_HISTORY')
  })
})

describe('stock changes without sales', () => {
  it('changes the stock but not what the merchant is owed', () => {
    const { id, lotId } = make()
    const slip = issue(id)
    saveDaySales(db, DAY, [{ lotId, soldCount: 50, soldWeightTicals: 25000, sellingPrice: 7000 }])
    adjustRemaining(db, { lotId, date: DAY, count: 80, weightTicals: 40000, note: 'ပြန်ရေ' })
    expect(listDropoffs(db)[0]?.lots[0]).toMatchObject({ remainingCount: 80, remainingWeightTicals: 40000 })
    const today = getDaySales(db, DAY).rows[0]!
    expect(today.openingCount - today.soldCount).toBe(80)
    expect(getDaySales(db, NEXT).rows[0]).toMatchObject({ openingCount: 80, openingWeightTicals: 40000 })
    expect(getOverview(db, NEXT).stock[0]).toMatchObject({ remainingCount: 80, remainingWeightTicals: 40000 })
    expect(getSlipTotals(db, slip).net).toBe(4_365_000)
  })
  it('can empty a lot, which counts as sold out', () => {
    const { id, lotId } = make()
    issue(id)
    adjustRemaining(db, { lotId, date: DAY, count: 0, weightTicals: 0 })
    expect(getDaySales(db, NEXT).rows).toHaveLength(0)
    expect(getRangeReport(db, DAY, NEXT).profits[0]?.soldOut).toBe(true)
  })
  it('rejects a closed day and negative stock', () => {
    const { lotId } = make()
    expect(code(() => adjustRemaining(db, { lotId, date: DAY, count: -1, weightTicals: 0 }))).toBe('INVALID_INPUT')
    closeDay(db, DAY)
    expect(code(() => adjustRemaining(db, { lotId, date: DAY, count: 1, weightTicals: 0 }))).toBe('DAY_CLOSED')
  })
})

describe('hidden goods', () => {
  it('leaves daily sales and stock when the product is hidden', () => {
    make()
    setProductActive(db, rice, false)
    expect(getDaySales(db, DAY).rows).toHaveLength(0)
    expect(getOverview(db, DAY).stock).toHaveLength(0)
  })
  it('leaves them when one lot is hidden, and comes back', () => {
    const { lotId } = make()
    setLotHidden(db, lotId, true)
    expect(getDaySales(db, DAY).rows).toHaveLength(0)
    expect(getOverview(db, DAY).stock).toHaveLength(0)
    setLotHidden(db, lotId, false)
    expect(getDaySales(db, DAY).rows).toHaveLength(1)
  })
  it('keeps a day that already has a sale visible', () => {
    const { lotId } = make()
    saveDaySales(db, DAY, [{ lotId, soldCount: 1, soldWeightTicals: 100, sellingPrice: 7000 }])
    setLotHidden(db, lotId, true)
    expect(getDaySales(db, DAY).rows).toHaveLength(1)
    expect(getDaySales(db, NEXT).rows).toHaveLength(0)
  })
})
