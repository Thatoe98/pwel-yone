import { ipcMain } from 'electron'
import { z } from 'zod'
import type { Db } from '../db/connection'
import {
  getBusinessSettings,
  getCashBook,
  getPayableSlips,
  listBalances,
  saveBusinessSettings
} from '../services/cashbook'
import { recordPayment, voidPayment } from '../services/payments'
import { wrap } from './util'

const id = z.number().int().positive()
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export function registerLedgerIpc(db: Db): void {
  ipcMain.handle('payments:record', (_e, raw) =>
    wrap(() =>
      recordPayment(
        db,
        z
          .object({
            date,
            slipId: id,
            method: z.string().trim().min(1),
            amount: z.number().int().positive(),
            voucherNo: z.string().trim().min(1).optional(),
            note: z.string().optional()
          })
          .parse(raw)
      )
    )
  )
  ipcMain.handle('payments:void', (_e, raw) => wrap(() => voidPayment(db, id.parse(raw))))
  ipcMain.handle('payments:payable', (_e, raw) => wrap(() => getPayableSlips(db, id.parse(raw))))
  ipcMain.handle('cashbook:get', (_e, raw) => {
    const { merchantId, from, to } = z
      .object({ merchantId: id, from: date.optional(), to: date.optional() })
      .parse(raw)
    return wrap(() => getCashBook(db, merchantId, { from, to }))
  })
  ipcMain.handle('balances:list', () => listBalances(db))
  ipcMain.handle('settings:get', () => getBusinessSettings(db))
  ipcMain.handle('settings:save', (_e, raw) =>
    saveBusinessSettings(
      db,
      z
        .object({ businessName: z.string(), businessAddress: z.string(), businessPhone: z.string() })
        .parse(raw)
    )
  )
}
