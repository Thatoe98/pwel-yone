import { ipcMain } from 'electron'
import { z } from 'zod'
import type { Db } from '../db/connection'
import { findSlipBySerial, getSlipDraft,getSlipView, issueSlip, listDropoffsWaiting, listSlips, voidSlip } from '../services/slips'
import { wrap } from './util'

const int = z.number().int().min(0)
const item = z.object({
  lotId: z.number().int().positive(),
  commissionBp: int.max(10000),
  parts: z.array(z.object({ count: int, weightTicals: int, price: int, amountOverride: int.nullable().optional() })).min(1)
})
const issueInput = z.object({
  dropoffId: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  serialNo: z.number().int().positive().optional(),
  items: z.array(item).optional(),
  prices: z.record(z.string(), int),
  amounts: z.record(z.string(), int.nullable()).optional(),
  carFee: int.optional(),
  workerFee: int.optional(),
  miscFee: int.optional(),
  commissionBp: int.max(10000).optional()
})
const id = z.number().int().positive()

export function registerSlipIpc(db: Db): void {
  ipcMain.handle('slips:waiting', () => wrap(() => listDropoffsWaiting(db)))
  ipcMain.handle('slips:draft', (_e, raw) => wrap(() => getSlipDraft(db, id.parse(raw))))
  ipcMain.handle('slips:view', (_e, raw) => wrap(() => getSlipView(db, id.parse(raw))))
  ipcMain.handle('slips:issue', (_e, raw) =>
    wrap(() => {
      const { prices, amounts, ...rest } = issueInput.parse(raw)
      const byLot = <T>(r: Record<string, T>): Record<number, T> =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [Number(k), v]))
      return issueSlip(db, { ...rest, prices: byLot(prices), amounts: byLot(amounts ?? {}) })
    })
  )
  ipcMain.handle('slips:findBySerial', (_e, raw) => wrap(() => findSlipBySerial(db, id.parse(raw))))
  ipcMain.handle('slips:list',(_e, raw) =>
    wrap(() => listSlips(db, z.object({ merchantId: id.optional() }).parse(raw ?? {})))
  )
  ipcMain.handle('slips:void', (_e, raw) =>
    wrap(() => {
      const { slipId, reason } = z.object({ slipId: id, reason: z.string().trim().min(1) }).parse(raw)
      voidSlip(db, slipId, reason)
    })
  )
}
