import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import {
  createMerchant,
  listMerchants,
  createProduct,
  listProducts,
  seedProducts,
  setMerchantActive,
  updateProduct
} from './masterdata'
import { createDropoff } from './dropoffs'

let db: Db
beforeEach(() => {
  db = openDb(':memory:', path.resolve(__dirname, '../db/migrations')).db
})

describe('merchants', () => {
  it('searches Burmese text and normalises Unicode', () => {
    createMerchant(db, { name: 'ဦးမောင်', town: 'မန္တလေး' })
    createMerchant(db, { name: 'ဒေါ်မြ', town: 'ရန်ကုန်' })
    expect(listMerchants(db, 'မန္တလေး').map((m) => m.name)).toEqual(['ဦးမောင်'])
    expect(listMerchants(db, '  ဒေါ်မြ ').length).toBe(1)
    expect(listMerchants(db, '').length).toBe(2)
  })

  it('deactivates instead of deleting, and hides inactive by default', () => {
    const id = createMerchant(db, { name: 'ဦးမောင်' })
    setMerchantActive(db, id, false)
    expect(listMerchants(db).length).toBe(0)
    expect(listMerchants(db, '', true).length).toBe(1)
  })

  it('defaults commission to 5%', () => {
    createMerchant(db, { name: 'က' })
    expect(listMerchants(db)[0]?.commissionBp).toBe(500)
  })
})

describe('products', () => {
  it('seeds the six starter products once', () => {
    seedProducts(db)
    seedProducts(db)
    expect(listProducts(db).map((p) => p.name)).toEqual(['ဆန်', 'ဆီ', 'အာလူး', 'ကြက်သွန်နီ', 'ကြက်သွန်ဖြူ', 'ပဲ'])
  })

  it('can be renamed and re-united, but not re-measured once goods have arrived', () => {
    const m = createMerchant(db, { name: 'က' })
    const id = createProduct(db, { name: 'ဆီ', tracksCount: false, tracksWeight: true })
    updateProduct(db, id, { tracksCount: true, tracksWeight: false }) // no lots yet: allowed
    createDropoff(db, { date: '2026-11-02', merchantId: m, lines: [{ productId: id, count: 5, weightTicals: 0 }] })
    updateProduct(db, id, { name: 'ဆီအသစ်', countUnit: 'ပုံး' }) // label changes are fine
    expect(() => updateProduct(db, id, { tracksCount: false, tracksWeight: true })).toThrow(
      expect.objectContaining({ code: 'PRODUCT_IN_USE' })
    )
    expect(listProducts(db).find((p) => p.id === id)).toMatchObject({ name: 'ဆီအသစ်', countUnit: 'ပုံး', tracksCount: true })
  })
})
