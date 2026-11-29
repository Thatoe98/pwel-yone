import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import { getCashBook } from './cashbook'
import { createDropoff, getDropoff, updateDropoff, type DropoffInput } from './dropoffs'
import { AppError } from './errors'
import { createMerchant, createProduct } from './masterdata'
import { recordPayment } from './payments'
import { findSlipBySerial, getSlipDraft, getSlipTotals, getSlipView, issueSlip, voidSlip, type SlipItemInput } from './slips'

const migrations = path.resolve(__dirname, '../db/migrations')
const DAY = '2026-11-02'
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
  db = openDb(':memory:', migrations).db
  merchantId = createMerchant(db, { name: 'ဦးမောင်', commissionBp: 500 })
  rice = createProduct(db, { name: 'ဆန်' })
})

const riceLine = () => ({ productId: rice, count: 150, weightTicals: 100_000, merchantPrice: 6400 })
const input = (over: Partial<DropoffInput> = {}): DropoffInput => ({ date: DAY, merchantId, lines: [riceLine()], ...over })
const make = (over: Partial<DropoffInput> = {}) => {
  const id = createDropoff(db, input(over))
  const ids = getDropoff(db, id).lots.map((l) => l.id)
  return { id, lotId: ids[0]!, ids }
}
const part = (viss: number, price: number) => ({ count: 0, weightTicals: viss * 100, price, amountOverride: null })
const threePrices = (lotId: number, commissionBp = 500): SlipItemInput => ({
  lotId,
  commissionBp,
  parts: [part(500, 6400), part(200, 6000), part(300, 5500)]
})
const issueSplit = (a: { id: number; lotId: number }): number =>
  issueSlip(db, { dropoffId: a.id, date: DAY, prices: {}, items: [threePrices(a.lotId)] })

describe('a lot at several prices', () => {
  it('is saved as parts that add up on the slip', () => {
    const slip = issueSplit(make())
    expect(getSlipTotals(db, slip)).toMatchObject({ goodsTotal: 6_050_000, commission: 302_500, net: 5_747_500 })
    const v = getSlipView(db, slip)
    // the bag count is shown once, on the first part
    expect(v.lines.map((l) => [l.count, l.weightTicals, l.price, l.amount])).toEqual([
      [150, 50_000, 6400, 3_200_000],
      [0, 20_000, 6000, 1_200_000],
      [0, 30_000, 5500, 1_650_000]
    ])
    expect(v.uniformCommissionBp).toBe(500)
  })
  it('must cover the whole lot', () => {
    const a = make()
    const short = { lotId: a.lotId, commissionBp: 500, parts: [part(500, 6400), part(400, 6000)] }
    expect(code(() => issueSlip(db, { dropoffId: a.id, date: DAY, prices: {}, items: [short] }))).toBe('SPLIT_MISMATCH')
    expect(getCashBook(db, merchantId).slips).toHaveLength(0)
  })
  it('needs a price on every part and only lots of this drop-off, once', () => {
    const a = make()
    const b = make()
    const bad = (items: SlipItemInput[]) => code(() => issueSlip(db, { dropoffId: a.id, date: DAY, prices: {}, items }))
    expect(bad([{ lotId: a.lotId, commissionBp: 500, parts: [part(1000, -1)] }])).toBe('PRICE_MISSING')
    expect(bad([{ lotId: a.lotId, commissionBp: 500, parts: [] }])).toBe('INVALID_INPUT')
    expect(bad([threePrices(b.lotId)])).toBe('INVALID_INPUT')
    expect(bad([threePrices(a.lotId), threePrices(a.lotId)])).toBe('INVALID_INPUT')
    expect(bad([threePrices(a.lotId, 10_001)])).toBe('INVALID_INPUT')
  })
})

describe('commission per item', () => {
  it('can differ from item to item and starts at the merchant percentage', () => {
    const a = make({ lines: [riceLine(), riceLine()] })
    expect(getSlipDraft(db, a.id).commissionBp).toBe(500)
    const slip = issueSlip(db, {
      dropoffId: a.id,
      date: DAY,
      prices: {},
      items: [{ lotId: a.ids[1]!, commissionBp: 300, parts: [part(1000, 6400)] }]
    })
    expect(getSlipTotals(db, slip).itemCommissions).toEqual([320_000, 192_000])
    expect(getSlipTotals(db, slip).commission).toBe(512_000)
    const v = getSlipView(db, slip)
    expect(v.uniformCommissionBp).toBeNull()
    expect(v.lines.map((l) => [l.commissionBp, l.itemCommission])).toEqual([[500, 320_000], [300, 192_000]])
  })
})

describe('slip number typed by hand', () => {
  const issueNo = (serialNo?: number) => {
    const a = make()
    return issueSlip(db, { dropoffId: a.id, date: DAY, prices: {}, serialNo })
  }
  it('is stored, and the suggestion moves past it', () => {
    expect(getSlipDraft(db, make().id).nextSerial).toBe(487)
    expect(getSlipView(db, issueNo(900)).slip.serialNo).toBe(900)
    expect(getSlipDraft(db, make().id).nextSerial).toBe(901)
    // a smaller number does not move the suggestion back
    issueNo(12)
    expect(getSlipDraft(db, make().id).nextSerial).toBe(901)
    expect(getSlipView(db, issueNo()).slip.serialNo).toBe(901)
  })
  it('cannot be used twice, even after the slip is voided', () => {
    const first = issueNo(700)
    expect(code(() => issueNo(700))).toBe('SLIP_NO_TAKEN')
    voidSlip(db, first, 'x')
    expect(code(() => issueNo(700))).toBe('SLIP_NO_TAKEN')
    expect(code(() => issueNo(0))).toBe('INVALID_INPUT')
  })
  it('skips numbers already typed when suggesting', () => {
    issueNo(488)
    issueNo(487)
    expect(getSlipDraft(db, make().id).nextSerial).toBe(489)
  })
  it('finds the merchant and slip for the cash book', () => {
    const slip = issueNo(555)
    expect(findSlipBySerial(db, 555)).toEqual({ slipId: slip, merchantId })
    expect(findSlipBySerial(db, 556)).toBeNull()
  })
})

describe('payments without a voucher number', () => {
  it('stay blank and still point at their slip', () => {
    const slip = issueSplit(make())
    recordPayment(db, { date: DAY, slipId: slip, method: 'cash', amount: 1000 })
    expect(getCashBook(db, merchantId).payments[0]).toMatchObject({ voucherNo: '', slipId: slip })
  })
})

describe('editing a drop-off whose slip splits a lot', () => {
  const setup = () => {
    const a = make()
    return { ...a, slip: issueSplit(a) }
  }
  it('is marked as split and keeps its parts when only fees change', () => {
    const a = setup()
    const record = getDropoff(db, a.id)
    expect(record.lots[0]).toMatchObject({ split: true, merchantPrice: 6400, amountOverride: null })
    updateDropoff(db, a.id, input({ carFee: 50_000, lines: [{ ...riceLine(), id: a.lotId, merchantPrice: 1 }] }))
    expect(getSlipTotals(db, a.slip)).toMatchObject({ goodsTotal: 6_050_000, net: 5_697_500 })
  })
  it('does not need a price for the split lot', () => {
    const a = setup()
    expect(code(() => updateDropoff(db, a.id, input({ lines: [{ ...riceLine(), id: a.lotId, merchantPrice: null }] })))).toBeUndefined()
  })
  it('refuses to change its quantity or goods', () => {
    const a = setup()
    const change = (over: object) => code(() => updateDropoff(db, a.id, input({ lines: [{ ...riceLine(), id: a.lotId, ...over }] })))
    expect(change({ weightTicals: 90_000 })).toBe('SPLIT_LOT_CHANGED')
    expect(change({ count: 149 })).toBe('SPLIT_LOT_CHANGED')
    expect(change({ productId: createProduct(db, { name: 'ဆီ' }) })).toBe('SPLIT_LOT_CHANGED')
    expect(getSlipTotals(db, a.slip).goodsTotal).toBe(6_050_000)
  })
  it('keeps the item commission of a one-price lot when its quantity changes', () => {
    const a = make()
    const slip = issueSlip(db, {
      dropoffId: a.id,
      date: DAY,
      prices: {},
      items: [{ lotId: a.lotId, commissionBp: 200, parts: [part(1000, 6400)] }]
    })
    updateDropoff(db, a.id, input({ lines: [{ ...riceLine(), id: a.lotId, weightTicals: 50_000 }] }))
    expect(getSlipTotals(db, slip)).toMatchObject({ goodsTotal: 3_200_000, commission: 64_000 })
  })
})

describe('slips issued before this version', () => {
  it('keep their quantities, commission and totals after the upgrade', () => {
    const old = fs.mkdtempSync(path.join(os.tmpdir(), 'pwel-mig-'))
    try {
      fs.cpSync(migrations, old, { recursive: true })
      const journalFile = path.join(old, 'meta/_journal.json')
      const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8')) as { entries: unknown[] }
      fs.writeFileSync(journalFile, JSON.stringify({ ...journal, entries: journal.entries.slice(0, 3) }))
      const { db: before, sqlite } = openDb(':memory:', old)
      sqlite.exec(`
        insert into merchants (id, name) values (1, 'ဦးမောင်');
        insert into products (id, name) values (1, 'ဆန်');
        insert into dropoffs (id, date, merchant_id) values (1, '${DAY}', 1);
        insert into lots (id, dropoff_id, product_id, count, weight_ticals) values (1, 1, 1, 150, 75000);
        insert into slips (id, serial_no, merchant_seq, date, merchant_id, dropoff_id, car_fee, worker_fee, commission_bp)
          values (1, 486, 1, '${DAY}', 1, 1, 187500, 7500, 500);
        insert into slip_lines (slip_id, lot_id, price) values (1, 1, 6400);
      `)
      migrate(before, { migrationsFolder: migrations })
      expect(getSlipTotals(before, 1)).toMatchObject({ goodsTotal: 4_800_000, commission: 240_000, net: 4_365_000 })
      expect(getSlipView(before, 1).lines[0]).toMatchObject({ count: 150, weightTicals: 75000, commissionBp: 500 })
    } finally {
      fs.rmSync(old, { recursive: true, force: true })
    }
  })
})
