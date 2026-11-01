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
  isActive: boolean
}
export type MerchantInput = Partial<Omit<Merchant, 'id' | 'isActive'>> & { name: string }
export type ProductInput = Partial<Omit<Product, 'id' | 'isActive'>> & { name: string }

export interface DropoffInput {
  date: string
  merchantId: number
  vehicleNo?: string
  carFee?: number
  workerFee?: number
  miscFee?: number
  lines: { productId: number; count: number; weightTicals: number; merchantPrice?: number | null }[]
}

export interface SlipDraft {
  dropoffId: number
  date: string
  merchantName: string
  merchantTown: string
  vehicleNo: string
  carFee: number
  workerFee: number
  miscFee: number
  commissionBp: number
  lots: {
    lotId: number
    productName: string
    tracksWeight: boolean
    count: number
    weightTicals: number
    merchantPrice: number | null
  }[]
}
export interface SlipView {
  slip: { id: number; serialNo: number; merchantSeq: number; date: string; voided: boolean; voidReason: string | null }
  merchantName: string
  merchantTown: string
  vehicleNo: string
  lines: { lotId: number; productName: string; count: number; weightTicals: number; price: number; amount: number }[]
  totals: { goodsTotal: number; commission: number; deductions: number; net: number }
  header: { businessName: string; businessAddress: string; businessPhone: string }
}
export interface WaitingDropoff {
  id: number
  date: string
  vehicleNo: string
  merchantName: string
}

const api = {
  slips: {
    waiting: () => call<WaitingDropoff[]>('slips:waiting'),
    draft: (dropoffId: number) => call<SlipDraft>('slips:draft', dropoffId),
    view: (slipId: number) => call<SlipView>('slips:view', slipId),
    issue: (data: {
      dropoffId: number
      date: string
      prices: Record<number, number>
      carFee: number
      workerFee: number
      miscFee: number
      commissionBp: number
    }) => call<number>('slips:issue', data),
    void: (slipId: number, reason: string) => call<void>('slips:void', { slipId, reason })
  },
  dropoffs: {
    create: (data: DropoffInput) => call<number>('dropoffs:create', data),
    waitingForSlip: () => call<{ id: number }[]>('dropoffs:waitingForSlip')
  },
  merchants: {
    list: (opts?: { query?: string; includeInactive?: boolean }) => call<Merchant[]>('merchants:list', opts),
    create: (data: MerchantInput) => call<number>('merchants:create', data),
    update: (id: number, data: Partial<MerchantInput>) => call<void>('merchants:update', { id, data }),
    setActive: (id: number, isActive: boolean) => call<void>('merchants:setActive', { id, isActive })
  },
  products: {
    list: () => call<Product[]>('products:list'),
    create: (data: ProductInput) => call<number>('products:create', data),
    update: (id: number, data: Partial<ProductInput>) => call<void>('products:update', { id, data }),
    setActive: (id: number, isActive: boolean) => call<void>('products:setActive', { id, isActive })
  }
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
