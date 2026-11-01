import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import { sales } from '../db/schema'
import { closeDay } from './closing'
import { createDropoff, getDropoff, listWaitingForSlip, updateDropoff } from './dropoffs'
import { AppError } from './errors'
import { createMerchant, createProduct } from './masterdata'
import { issueSlip } from './slips'

const DAY = '2026-11-02'
let db: Db
let merchantId: number
let rice: number
let sqliteHandle: ReturnType<typeof openDb>['sqlite']

function code(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (e) {
    return e instanceof AppError ? e.code : String(e)
  }
  return undefined
}

beforeEach(() => {
  const opened = openDb(':memory:', path.resolve(__dirname, '../db/migrations'))
  db = opened.db
  sqliteHandle = opened.sqlite
  merchantId = createMerchant(db, { name: 'ဦးမောင်' })
  rice = createProduct(db, { name: 'ဆန်' })
})

const line = { productId: 0, count: 150, weightTicals: 75000, merchantPrice: 6400 }

describe('dropoffs', () => {
  it('creates a drop-off with one lot per product line', () => {
    const id = createDropoff(db, { date: DAY, merchantId, vehicleNo: '1A/2345', carFee: 187500, lines: [{ ...line, productId: rice }] })
    const d = getDropoff(db, id)
    expect(d.lots).toHaveLength(1)
    expect(d.lots[0]).toMatchObject({ count: 150, weightTicals: 75000, merchantPrice: 6400 })
    expect(d.hasSlip).toBe(false)
    expect(listWaitingForSlip(db).map((x) => x.id)).toEqual([id])
  })

  it('rejects bad input and writes nothing', () => {
    expect(code(() => createDropoff(db, { date: DAY, merchantId, lines: [] }))).toBe('INVALID_INPUT')
    expect(code(() => createDropoff(db, { date: DAY, merchantId, carFee: 1.5, lines: [{ ...line, productId: rice }] }))).toBe('INVALID_INPUT')
    expect(code(() => createDropoff(db, { date: DAY, merchantId: 99, lines: [{ ...line, productId: rice }] }))).toBe('NOT_FOUND')
    expect(sqliteHandle.prepare('select count(*) c from dropoffs').get()).toEqual({ c: 0 })
  })

  it('rolls back the whole drop-off if a later line is invalid', () => {
    expect(code(() => createDropoff(db, { date: DAY, merchantId, lines: [{ ...line, productId: rice }, { ...line, productId: 999 }] }))).toBe('NOT_FOUND')
    expect(sqliteHandle.prepare('select count(*) c from lots').get()).toEqual({ c: 0 })
  })

  it('locks the day', () => {
    closeDay(db, DAY)
    expect(code(() => createDropoff(db, { date: DAY, merchantId, lines: [{ ...line, productId: rice }] }))).toBe('DAY_CLOSED')
  })

  it('edits lots until a slip is issued, then locks', () => {
    const id = createDropoff(db, { date: DAY, merchantId, lines: [{ ...line, productId: rice }] })
    const lot = getDropoff(db, id).lots[0]!
    updateDropoff(db, id, { date: DAY, merchantId, carFee: 100, lines: [{ ...line, id: lot.id, productId: rice, count: 140 }] })
    expect(getDropoff(db, id).lots[0]?.count).toBe(140)
    issueSlip(db, { dropoffId: id, date: DAY, prices: {} })
    expect(code(() => updateDropoff(db, id, { date: DAY, merchantId, lines: [{ ...line, id: lot.id, productId: rice }] }))).toBe('DROPOFF_LOCKED')
    expect(listWaitingForSlip(db)).toHaveLength(0)
  })

  it('refuses to remove a lot that has sales', () => {
    const id = createDropoff(db, { date: DAY, merchantId, lines: [{ ...line, productId: rice }] })
    const lot = getDropoff(db, id).lots[0]!
    db.insert(sales).values({ lotId: lot.id, date: DAY, soldCount: 10, soldWeightTicals: 5000, sellingPrice: 7000 }).run()
    expect(code(() => updateDropoff(db, id, { date: DAY, merchantId, lines: [{ ...line, productId: rice }] }))).toBe('LOT_HAS_SALES')
    expect(getDropoff(db, id).lots).toHaveLength(1)
  })
})
