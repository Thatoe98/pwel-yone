import { contextBridge, ipcRenderer } from 'electron'

const call = <T>(channel: string, arg?: unknown): Promise<T> => ipcRenderer.invoke(channel, arg) as Promise<T>

export interface Merchant {
  id: number
  name: string
  town: string
  phone: string
  commissionBp: number
  paymentNote: string
  note: string
  isActive: boolean
}
export interface Product {
  id: number
  name: string
  tracksCount: boolean
  tracksWeight: boolean
  countUnit: string
  isActive: boolean
}
export type MerchantInput = Partial<Omit<Merchant, 'id' | 'isActive'>> & { name: string }
export type ProductInput = Partial<Omit<Product, 'id' | 'isActive'>> & { name: string }

export interface DropoffInput {
  date: string
  merchantId: number
  vehicleNo?: string
  roundNo?: string
  carFee?: number
  workerFee?: number
  miscFee?: number
  lines: {
    id?: number
    productId: number
    count: number
    weightTicals: number
    merchantPrice?: number | null
    amountOverride?: number | null
  }[]
}
export type { DropoffListLot, DropoffListRow, UpdateDropoffResult } from '../main/services/dropoffs'
import type { DropoffListRow, UpdateDropoffResult } from '../main/services/dropoffs'

export interface DropoffRecord {
  id: number
  date: string
  merchantId: number
  vehicleNo: string
  roundNo: string
  carFee: number
  workerFee: number
  miscFee: number
  hasSlip: boolean
  lots: {
    id: number
    productId: number
    count: number
    weightTicals: number
    merchantPrice: number | null
    amountOverride: number | null
    /** the slip prices this lot in several parts */
    split: boolean
  }[]
}

export type { IssueSlipInput, SlipItemInput, SlipLineView } from '../main/services/slips'
import type { IssueSlipInput, SlipLineView } from '../main/services/slips'

export type { PaymentNote } from '../core/ledger'
import type { PaymentNote } from '../core/ledger'

export interface SlipDraft {
  dropoffId: number
  date: string
  merchantName: string
  merchantTown: string
  vehicleNo: string
  roundNo: string
  carFee: number
  workerFee: number
  miscFee: number
  commissionBp: number
  nextSerial: number
  lots: {
    lotId: number
    productName: string
    countUnit: string
    tracksWeight: boolean
    count: number
    weightTicals: number
    merchantPrice: number | null
    amountOverride: number | null
  }[]
}
export interface SlipView {
  slip: { id: number; serialNo: number; merchantSeq: number; roundNo: string; date: string; carFee: number; workerFee: number; miscFee: number; voided: boolean; voidReason: string | null }
  merchantName: string
  merchantTown: string
  vehicleNo: string
  lines: SlipLineView[]
  uniformCommissionBp: number | null
  totals: { goodsTotal: number; commission: number; deductions: number; net: number }
  paymentNotes: PaymentNote[]
  header: { businessName: string; businessAddress: string; businessPhone: string }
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
export interface WaitingDropoff {
  id: number
  date: string
  vehicleNo: string
  merchantName: string
}

export type SlipStatus = 'unpaid' | 'partly_paid' | 'paid'
export interface CashBookSlip {
  slipId: number
  date: string
  serialNo: number
  merchantSeq: number
  roundNo: string
  vehicleNo: string
  net: number
  paid: number
  remaining: number
  status: SlipStatus
  voided: boolean
  paymentNotes: PaymentNote[]
}
export interface CashBookPayment {
  paymentId: number
  date: string
  voucherNo: string
  method: string
  amount: number
  note: string
  slipId: number
  slipSerialNo: number
  voided: boolean
}
export interface CashBook {
  merchantName: string
  merchantTown: string
  slips: CashBookSlip[]
  payments: CashBookPayment[]
  slipsTotal: number
  paymentsTotal: number
  balance: number
  header: { businessName: string; businessAddress: string; businessPhone: string }
}
export interface BusinessSettings {
  businessName: string
  businessAddress: string
  businessPhone: string
}

export interface DayLotRow {
  lotId: number
  dropoffId: number
  merchantName: string
  vehicleNo: string
  productName: string
  countUnit: string
  slipIssued: boolean
  productId: number
  pricingBasis: 'weight' | 'count'
  tracksCount: boolean
  tracksWeight: boolean
  droppedCount: number
  droppedWeightTicals: number
  openingCount: number
  openingWeightTicals: number
  soldCount: number
  soldWeightTicals: number
  sellingPrice: number
  countedRemaining: number | null
  amount: number
}
export interface DaySales {
  date: string
  rows: DayLotRow[]
  total: number
}
export interface DaySaleInput {
  lotId: number
  soldCount: number
  soldWeightTicals: number
  sellingPrice: number
  countedRemaining?: number | null
}

export type { RangeReport, Overview } from '../main/services/reports'
import type { Overview, RangeReport } from '../main/services/reports'

const api = {
  reports: {
    range: (from: string, to: string) => call<RangeReport>('reports:range', { from, to }),
    overview: (asOf: string) => call<Overview>('reports:overview', asOf)
  },
  backup: {
    list: () => call<{ name: string; path: string; createdAt: string; size: number }[]>('backup:list'),
    toFolder: () => call<{ path: string } | null>('backup:toFolder'),
    /** pick a file (no name) or one of the listed backups; the main process remembers the choice */
    inspect: (name?: string) =>
      call<{ fileName: string; valid: boolean; createdAt: string | null } | null>('backup:inspect', { name }),
    restore: () => call<boolean>('backup:restore'),
    support: () => call<{ path: string } | null>('backup:support')
  },
  closing: {
    list: () => call<string[]>('closing:list'),
    close: (date: string) => call<{ backedUp: boolean }>('closing:close', date),
    reopen: (date: string) => call<void>('closing:reopen', date)
  },
  sales: {
    day: (date: string) => call<DaySales>('sales:day', date),
    save: (date: string, entries: DaySaleInput[]) => call<void>('sales:save', { date, entries })
  },
  payments: {
    record: (data: { date: string; slipId: number; method: string; amount: number; voucherNo?: string; note?: string }) =>
      call<{ id: number; overpaid: boolean }>('payments:record', data),
    void: (paymentId: number) => call<void>('payments:void', paymentId),
    payable: (merchantId: number) => call<CashBookSlip[]>('payments:payable', merchantId)
  },
  cashBook: {
    get: (merchantId: number, range?: { from?: string; to?: string }) =>
      call<CashBook>('cashbook:get', { merchantId, ...range }),
    balances: () => call<{ merchantId: number; name: string; balance: number }[]>('balances:list')
  },
  settings: {
    get: () => call<BusinessSettings>('settings:get'),
    save: (s: BusinessSettings) => call<void>('settings:save', s)
  },
  slips: {
    waiting: () => call<WaitingDropoff[]>('slips:waiting'),
    list: (merchantId?: number) => call<SlipListRow[]>('slips:list', merchantId === undefined ? {} : { merchantId }),
    draft: (dropoffId: number) => call<SlipDraft>('slips:draft', dropoffId),
    view: (slipId: number) => call<SlipView>('slips:view', slipId),
    issue: (data: IssueSlipInput) => call<number>('slips:issue', data),
    findBySerial: (serialNo: number) => call<{ slipId: number; merchantId: number } | null>('slips:findBySerial', serialNo),
    void: (slipId: number, reason: string) => call<void>('slips:void', { slipId, reason })
  },
  dropoffs: {
    create: (data: DropoffInput) => call<number>('dropoffs:create', data),
    update: (id: number, data: DropoffInput) => call<UpdateDropoffResult>('dropoffs:update', { id, data }),
    delete: (id: number) => call<void>('dropoffs:delete', id),
    get: (id: number) => call<DropoffRecord>('dropoffs:get', id),
    list: (opts?: { query?: string; roundNo?: string }) => call<DropoffListRow[]>('dropoffs:list', opts),
    nextRound: (merchantId: number) => call<string>('dropoffs:nextRound', merchantId),
    waitingForSlip: () => call<{ id: number }[]>('dropoffs:waitingForSlip')
  },
  stock: {
    adjust: (data: { lotId: number; date: string; count: number; weightTicals: number; note?: string }) =>
      call<void>('stock:adjust', data),
    setHidden: (lotId: number, hidden: boolean) => call<void>('stock:setHidden', { lotId, hidden }),
    deleteLot: (lotId: number) => call<void>('stock:deleteLot', lotId)
  },
  merchants: {
    list: (opts?: { query?: string; includeInactive?: boolean }) => call<Merchant[]>('merchants:list', opts),
    create: (data: MerchantInput) => call<number>('merchants:create', data),
    update: (id: number, data: Partial<MerchantInput>) => call<void>('merchants:update', { id, data }),
    setActive: (id: number, isActive: boolean) => call<void>('merchants:setActive', { id, isActive })
  },
  products: {
    list: (includeInactive?: boolean) => call<Product[]>('products:list', includeInactive),
    create: (data: ProductInput) => call<number>('products:create', data),
    update: (id: number, data: Partial<ProductInput>) => call<void>('products:update', { id, data }),
    setActive: (id: number, isActive: boolean) => call<void>('products:setActive', { id, isActive })
  }
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
