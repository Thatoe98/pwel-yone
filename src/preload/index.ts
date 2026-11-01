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

const api = {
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
