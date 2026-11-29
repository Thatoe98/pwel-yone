import type Database from 'better-sqlite3'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import { dropoffs, lots, merchants, products } from '../db/schema'
import { closeDay, reopenDay } from './closing'
import { AppError } from './errors'
import { getMerchantBalance, getSlipPaymentState, recordPayment, voidPayment } from './payments'
import { getSlipTotals, issueSlip, listSlips, voidSlip } from './slips'

const migrations = path.resolve(__dirname, '../db/migrations')
const DAY = '2026-11-01'

let db: Db
let sqlite: Database.Database
let dropoffId: number
let merchantId: number
let lotId: number

function code(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (e) {
    return e instanceof AppError ? e.code : String(e)
  }
  return undefined
}

beforeEach(() => {
  ;({ db, sqlite } = openDb(":memory:", migrations))
  merchantId = db.insert(merchants).values({ name: 'ဦးမောင်', commissionBp: 500 }).returning({ id: merchants.id }).get().id
  const productId = db.insert(products).values({ name: 'ဆန်' }).returning({ id: products.id }).get().id
  dropoffId = db
    .insert(dropoffs)
    .values({ date: DAY, merchantId, vehicleNo: '1A/2345', carFee: 187500, workerFee: 7500 })
    .returning({ id: dropoffs.id })
    .get().id
  lotId = db
    .insert(lots)
    .values({ dropoffId, productId, count: 150, weightTicals: 75000 })
    .returning({ id: lots.id })
    .get().id
})

describe('slips', () => {
  it('issues slip 0486-style totals and derives them from records', () => {
    const slipId = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    expect(getSlipTotals(db, slipId)).toMatchObject({ goodsTotal: 4_800_000, deductions: 435_000, net: 4_365_000 })
  })

  it('blocks a second slip for the same drop-off unless voided', () => {
    const first = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    expect(code(() => issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } }))).toBe('SLIP_EXISTS')
    voidSlip(db, first, 'wrong price')
    const second = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6500 } })
    expect(second).not.toBe(first)
  })

  it('requires a price for every lot', () => {
    expect(code(() => issueSlip(db, { dropoffId, date: DAY, prices: {} }))).toBe('PRICE_MISSING')
  })

  it('numbers serials globally and per merchant', () => {
    const a = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    voidSlip(db, a, 'x')
    issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    const rows = sqlite.prepare('select serial_no, merchant_seq from slips order by id').all()
    expect(rows).toEqual([
      { serial_no: 487, merchant_seq: 1 },
      { serial_no: 488, merchant_seq: 2 }
    ])
  })
})

describe('payments', () => {
  it('payment test: 2,000,000 then 2,365,000 on slip 0486', () => {
    const slipId = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    expect(getSlipPaymentState(db, slipId).status).toBe('unpaid')
    recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 2_000_000 })
    expect(getSlipPaymentState(db, slipId)).toMatchObject({ status: 'partly_paid', remaining: 2_365_000 })
    recordPayment(db, { date: DAY, slipId, method: 'MAB', amount: 2_365_000 })
    expect(getSlipPaymentState(db, slipId)).toMatchObject({ status: 'paid', remaining: 0 })
    expect(getMerchantBalance(db, merchantId)).toBe(0)
  })

  it('warns on overpayment but does not block; a typed voucher number is kept, an empty one stays empty', () => {
    const slipId = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    const r = recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 5_000_000 })
    expect(r.overpaid).toBe(true)
    recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 1, voucherNo: 'V-7' })
    const v = sqlite.prepare('select voucher_no from payments order by id').all()
    expect(v).toEqual([{ voucher_no: '' }, { voucher_no: 'V-7' }])
  })

  it('rejects non-positive or fractional amounts and voided slips', () => {
    const slipId = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    expect(code(() => recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 0 }))).toBe('INVALID_AMOUNT')
    expect(code(() => recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 1.5 }))).toBe('INVALID_AMOUNT')
    voidSlip(db, slipId, 'x')
    expect(code(() => recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 10 }))).toBe('SLIP_VOIDED')
  })
})

describe('issued slip list and void', () => {
  it('lists slips newest first with status, and keeps voided ones with their reason', () => {
    const a = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    recordPayment(db, { date: DAY, slipId: a, method: 'cash', amount: 2_000_000 })
    let rows = listSlips(db)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: a, serialNo: 487, net: 4_365_000, paid: 2_000_000, status: 'partly_paid', voided: false })
    expect(listSlips(db, { merchantId: merchantId + 99 })).toHaveLength(0)
    expect(listSlips(db, { merchantId })).toHaveLength(1)
    // a slip that already has payments cannot be voided until those payments are voided
    expect(code(() => voidSlip(db, a, 'wrong'))).toBe('SLIP_HAS_PAYMENTS')
    const pay = sqlite.prepare('select id from payments').get() as { id: number }
    voidPayment(db, pay.id)
    voidSlip(db, a, 'wrong price')
    rows = listSlips(db)
    expect(rows[0]).toMatchObject({ voided: true, voidReason: 'wrong price' })
  })
})

describe('closed days', () => {
  it('rejects writes on a closed day until reopened, and audits reopen', () => {
    const slipId = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    closeDay(db, DAY)
    expect(code(() => recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 10 }))).toBe('DAY_CLOSED')
    expect(code(() => voidSlip(db, slipId, 'x'))).toBe('DAY_CLOSED')
    reopenDay(db, DAY)
    expect(code(() => recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 10 }))).toBeUndefined()
    const actions = sqlite.prepare("select action from audit_log where action like '%_day'").all()
    expect(actions).toEqual([{ action: 'close_day' }, { action: 'reopen_day' }])
  })
})

describe('atomicity', () => {
  it('a failed issueSlip leaves nothing behind', () => {
    expect(code(() => issueSlip(db, { dropoffId, date: DAY, prices: {} }))).toBe('PRICE_MISSING')
    expect(sqlite.prepare('select count(*) c from slips').get()).toEqual({ c: 0 })
    expect(sqlite.prepare("select count(*) c from settings").get()).toEqual({ c: 0 })
  })
})

describe('slip view', () => {
  it('returns lines, totals and header for printing, and lists waiting drop-offs', async () => {
    const { getSlipView, listDropoffsWaiting } = await import('./slips')
    expect(listDropoffsWaiting(db)).toHaveLength(1)
    const slipId = issueSlip(db, { dropoffId, date: DAY, prices: { [lotId]: 6400 } })
    const v = getSlipView(db, slipId)
    expect(v.merchantName).toBe('ဦးမောင်')
    expect(v.vehicleNo).toBe('1A/2345')
    expect(v.lines).toMatchObject([{ productName: 'ဆန်', count: 150, weightTicals: 75000, price: 6400, amount: 4_800_000 }])
    expect(v.totals.net).toBe(4_365_000)
    expect(JSON.stringify(v)).not.toMatch(/selling/i)
    expect(listDropoffsWaiting(db)).toHaveLength(0)
  })
})
