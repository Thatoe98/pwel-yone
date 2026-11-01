import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import {
  createMerchant,
  listMerchants,
  listProducts,
  seedProducts,
  setMerchantActive
} from './masterdata'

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
})
