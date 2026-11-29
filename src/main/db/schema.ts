import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

const id = () => integer('id').primaryKey({ autoIncrement: true })
/** ISO date YYYY-MM-DD */
const date = (name: string) => text(name).notNull()

export const merchants = sqliteTable('merchants', {
  id: id(),
  name: text('name').notNull(),
  town: text('town').notNull().default(''),
  phone: text('phone').notNull().default(''),
  commissionBp: integer('commission_bp').notNull().default(500),
  paymentNote: text('payment_note').notNull().default(''),
  note: text('note').notNull().default(''),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true)
})

export const products = sqliteTable('products', {
  id: id(),
  name: text('name').notNull(),
  tracksCount: integer('tracks_count', { mode: 'boolean' }).notNull().default(true),
  tracksWeight: integer('tracks_weight', { mode: 'boolean' }).notNull().default(true),
  /** name of the counting unit shown next to quantities (bag, tin, piece...) */
  countUnit: text('count_unit').notNull().default('အိတ်'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true)
})

export const dropoffs = sqliteTable(
  'dropoffs',
  {
    id: id(),
    date: date('date'),
    merchantId: integer('merchant_id').notNull().references(() => merchants.id),
    vehicleNo: text('vehicle_no').notNull().default(''),
    /** ပါတ်စဉ်: the merchant's delivery round, free text such as "No. 1" */
    roundNo: text('round_no').notNull().default(''),
    carFee: integer('car_fee').notNull().default(0),
    workerFee: integer('worker_fee').notNull().default(0),
    miscFee: integer('misc_fee').notNull().default(0)
  },
  (t) => [index('dropoffs_merchant_idx').on(t.merchantId)]
)

export const lots = sqliteTable(
  'lots',
  {
    id: id(),
    dropoffId: integer('dropoff_id').notNull().references(() => dropoffs.id),
    productId: integer('product_id').notNull().references(() => products.id),
    count: integer('count').notNull().default(0),
    weightTicals: integer('weight_ticals').notNull().default(0),
    /** merchant price per viss (weight goods) or per unit (count-only); null until known */
    merchantPrice: integer('merchant_price'),
    /** flat line amount replacing price x quantity; null = calculated */
    amountOverride: integer('amount_override'),
    /** hidden from daily sales and stock lists */
    hidden: integer('hidden', { mode: 'boolean' }).notNull().default(false)
  },
  (t) => [index('lots_dropoff_idx').on(t.dropoffId)]
)

export const sales = sqliteTable(
  'sales',
  {
    id: id(),
    lotId: integer('lot_id').notNull().references(() => lots.id),
    date: date('date'),
    soldCount: integer('sold_count').notNull().default(0),
    soldWeightTicals: integer('sold_weight_ticals').notNull().default(0),
    sellingPrice: integer('selling_price').notNull().default(0),
    countedRemaining: integer('counted_remaining')
  },
  (t) => [index('sales_lot_idx').on(t.lotId), index('sales_date_idx').on(t.date)]
)

/** Stock that changed without a sale. Remaining stock stays derived from records. */
export const stockAdjustments = sqliteTable(
  'stock_adjustments',
  {
    id: id(),
    lotId: integer('lot_id').notNull().references(() => lots.id),
    date: date('date'),
    countDelta: integer('count_delta').notNull().default(0),
    weightDeltaTicals: integer('weight_delta_ticals').notNull().default(0),
    note: text('note').notNull().default('')
  },
  (t) => [index('stock_adjustments_lot_idx').on(t.lotId)]
)

export const slips = sqliteTable(
  'slips',
  {
    id: id(),
    serialNo: integer('serial_no').notNull().unique(),
    merchantSeq: integer('merchant_seq').notNull(),
    date: date('date'),
    merchantId: integer('merchant_id').notNull().references(() => merchants.id),
    dropoffId: integer('dropoff_id').notNull().references(() => dropoffs.id),
    carFee: integer('car_fee').notNull().default(0),
    workerFee: integer('worker_fee').notNull().default(0),
    miscFee: integer('misc_fee').notNull().default(0),
    /** default the slip started with; totals use each line's own percentage */
    commissionBp: integer('commission_bp').notNull(),
    voided: integer('voided', { mode: 'boolean' }).notNull().default(false),
    voidReason: text('void_reason')
  },
  (t) => [
    // exactly one non-voided slip per drop-off
    uniqueIndex('slips_one_active_per_dropoff').on(t.dropoffId).where(sql`${t.voided} = 0`),
    index('slips_merchant_idx').on(t.merchantId)
  ]
)

/** One price part. A lot sold at several prices has several lines; their quantities add up to the lot. */
export const slipLines = sqliteTable(
  'slip_lines',
  {
    id: id(),
    slipId: integer('slip_id').notNull().references(() => slips.id),
    lotId: integer('lot_id').notNull().references(() => lots.id),
    count: integer('count').notNull().default(0),
    weightTicals: integer('weight_ticals').notNull().default(0),
    /** commission of the item (lot); the same on all of a lot's lines */
    commissionBp: integer('commission_bp').notNull().default(0),
    price: integer('price').notNull(),
    amountOverride: integer('amount_override')
  },
  (t) => [index('slip_lines_slip_idx').on(t.slipId)]
)

export const payments = sqliteTable(
  'payments',
  {
    id: id(),
    date: date('date'),
    merchantId: integer('merchant_id').notNull().references(() => merchants.id),
    slipId: integer('slip_id').notNull().references(() => slips.id),
    voucherNo: text('voucher_no').notNull(),
    /** 'cash' or a bank name */
    method: text('method').notNull(),
    amount: integer('amount').notNull(),
    note: text('note').notNull().default(''),
    voided: integer('voided', { mode: 'boolean' }).notNull().default(false)
  },
  (t) => [index('payments_slip_idx').on(t.slipId), index('payments_merchant_idx').on(t.merchantId)]
)

export const dayClosings = sqliteTable('day_closings', {
  date: text('date').primaryKey(),
  closedAt: text('closed_at').notNull(),
  /** null = currently closed; set when reopened */
  reopenedAt: text('reopened_at')
})

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull()
})

export const auditLog = sqliteTable('audit_log', {
  id: id(),
  at: text('at').notNull(),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: integer('entity_id'),
  detail: text('detail').notNull().default('')
})
