import { ipcMain } from 'electron'
import { z } from 'zod'
import type { Db } from '../db/connection'
import * as svc from '../services/masterdata'

const id = z.number().int().positive()
const merchantInput = z.object({
  name: z.string().trim().min(1),
  town: z.string().optional(),
  phone: z.string().optional(),
  commissionBp: z.number().int().min(0).max(10000).optional(),
  paymentNote: z.string().optional(),
  note: z.string().optional()
})
const productInput = z
  .object({
    name: z.string().trim().min(1),
    tracksCount: z.boolean().optional(),
    tracksWeight: z.boolean().optional(),
    countUnit: z.string().trim().min(1).max(20).optional()
  })
  // a product is measured by count OR by weight, never both
  .refine((p) => p.tracksCount === undefined || p.tracksWeight === undefined || p.tracksCount !== p.tracksWeight)

export function registerMasterdataIpc(db: Db): void {
  ipcMain.handle('merchants:list', (_e, raw) => {
    const { query, includeInactive } = z
      .object({ query: z.string().optional(), includeInactive: z.boolean().optional() })
      .parse(raw ?? {})
    return svc.listMerchants(db, query, includeInactive)
  })
  ipcMain.handle('merchants:create', (_e, raw) => svc.createMerchant(db, merchantInput.parse(raw)))
  ipcMain.handle('merchants:update', (_e, raw) => {
    const { id: mid, data } = z.object({ id, data: merchantInput.partial() }).parse(raw)
    svc.updateMerchant(db, mid, data)
  })
  ipcMain.handle('merchants:setActive', (_e, raw) => {
    const { id: mid, isActive } = z.object({ id, isActive: z.boolean() }).parse(raw)
    svc.setMerchantActive(db, mid, isActive)
  })

  ipcMain.handle('products:list', (_e, raw) => svc.listProducts(db, z.boolean().optional().parse(raw) ?? false))
  ipcMain.handle('products:create', (_e, raw) => svc.createProduct(db, productInput.parse(raw)))
  ipcMain.handle('products:update', (_e, raw) => {
    const { id: pid, data } = z.object({ id, data: productInput.partial() }).parse(raw)
    svc.updateProduct(db, pid, data)
  })
  ipcMain.handle('products:setActive', (_e, raw) => {
    const { id: pid, isActive } = z.object({ id, isActive: z.boolean() }).parse(raw)
    svc.setProductActive(db, pid, isActive)
  })
}
