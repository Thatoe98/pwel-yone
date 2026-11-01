import { eq } from 'drizzle-orm'
import type { Db } from '../db/connection'
import { lots, merchants, products } from '../db/schema'
import { AppError } from './errors'

export type Merchant = typeof merchants.$inferSelect
export type Product = typeof products.$inferSelect

export interface MerchantInput {
  name: string
  town?: string
  phone?: string
  commissionBp?: number
  paymentNote?: string
  note?: string
}

export interface ProductInput {
  name: string
  tracksCount?: boolean
  tracksWeight?: boolean
  countUnit?: string
}

/** Normalise Myanmar text so searches match regardless of codepoint order/form. */
export function normalizeText(s: string): string {
  return s.normalize('NFC').replace(/​/g, '').trim().toLowerCase()
}

export function listMerchants(db: Db, query = '', includeInactive = false): Merchant[] {
  const q = normalizeText(query)
  return db
    .select()
    .from(merchants)
    .all()
    .filter((m) => (includeInactive || m.isActive) && (q === '' || normalizeText(`${m.name} ${m.town}`).includes(q)))
}

export function createMerchant(db: Db, input: MerchantInput): number {
  return db.insert(merchants).values(input).returning({ id: merchants.id }).get().id
}

export function updateMerchant(db: Db, id: number, input: Partial<MerchantInput>): void {
  const res = db.update(merchants).set(input).where(eq(merchants.id, id)).run()
  if (res.changes === 0) throw new AppError('NOT_FOUND', 'merchant')
}

/** Never hard-delete: merchants with history are only deactivated. */
export function setMerchantActive(db: Db, id: number, isActive: boolean): void {
  const res = db.update(merchants).set({ isActive }).where(eq(merchants.id, id)).run()
  if (res.changes === 0) throw new AppError('NOT_FOUND', 'merchant')
}

export function listProducts(db: Db, includeInactive = false): Product[] {
  return db
    .select()
    .from(products)
    .all()
    .filter((p) => includeInactive || p.isActive)
}

export function createProduct(db: Db, input: ProductInput): number {
  return db.insert(products).values(input).returning({ id: products.id }).get().id
}

export function updateProduct(db: Db, id: number, input: Partial<ProductInput>): void {
  const current = db.select().from(products).where(eq(products.id, id)).get()
  if (!current) throw new AppError('NOT_FOUND', 'product')
  // changing what a product is measured by would change the amounts of lots already received
  const changesMeasure =
    (input.tracksCount !== undefined && input.tracksCount !== current.tracksCount) ||
    (input.tracksWeight !== undefined && input.tracksWeight !== current.tracksWeight)
  if (changesMeasure && db.select().from(lots).where(eq(lots.productId, id)).limit(1).get()) {
    throw new AppError('PRODUCT_IN_USE', 'measure')
  }
  const res = db.update(products).set(input).where(eq(products.id, id)).run()
  if (res.changes === 0) throw new AppError('NOT_FOUND', 'product')
}

export function setProductActive(db: Db, id: number, isActive: boolean): void {
  const res = db.update(products).set({ isActive }).where(eq(products.id, id)).run()
  if (res.changes === 0) throw new AppError('NOT_FOUND', 'product')
}

/** Seed the starter products once (ဆန်, ဆီ, အာလူး, ကြက်သွန်နီ, ကြက်သွန်ဖြူ, ပဲ). */
export function seedProducts(db: Db): void {
  db.transaction((tx) => {
    if (tx.select().from(products).limit(1).get()) return
    // rice is counted in bags; the rest are weighed (price per viss). The user can edit any of them.
    tx.insert(products).values({ name: 'ဆန်', tracksCount: true, tracksWeight: false, countUnit: 'အိတ်' }).run()
    for (const name of ['ဆီ', 'အာလူး', 'ကြက်သွန်နီ', 'ကြက်သွန်ဖြူ', 'ပဲ']) {
      tx.insert(products).values({ name, tracksCount: false, tracksWeight: true }).run()
    }
  })
}
