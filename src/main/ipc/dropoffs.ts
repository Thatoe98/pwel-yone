import { ipcMain } from 'electron'
import { z } from 'zod'
import type { Db } from '../db/connection'
import {
  createDropoff,
  deleteDropoff,
  getDropoff,
  listDropoffs,
  listWaitingForSlip,
  nextRoundNo,
  updateDropoff
} from '../services/dropoffs'
import { wrap } from './util'

const int = z.number().int().min(0)
const input = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  merchantId: z.number().int().positive(),
  vehicleNo: z.string().optional(),
  roundNo: z.string().max(50).optional(),
  carFee: int.optional(),
  workerFee: int.optional(),
  miscFee: int.optional(),
  lines: z
    .array(
      z.object({
        id: z.number().int().positive().optional(),
        productId: z.number().int().positive(),
        count: int,
        weightTicals: int,
        merchantPrice: int.nullable().optional(),
        amountOverride: int.nullable().optional()
      })
    )
    .min(1)
})

const id = z.number().int().positive()
const search = z.object({ query: z.string().optional(), roundNo: z.string().optional() })

export function registerDropoffIpc(db: Db): void {
  ipcMain.handle('dropoffs:create', (_e, raw) => wrap(() => createDropoff(db, input.parse(raw))))
  ipcMain.handle('dropoffs:update', (_e, raw) =>
    wrap(() => {
      const p = z.object({ id, data: input }).parse(raw)
      return updateDropoff(db, p.id, p.data)
    })
  )
  ipcMain.handle('dropoffs:delete', (_e, raw) => wrap(() => deleteDropoff(db, id.parse(raw))))
  ipcMain.handle('dropoffs:get', (_e, raw) => wrap(() => getDropoff(db, id.parse(raw))))
  ipcMain.handle('dropoffs:list', (_e, raw) => wrap(() => listDropoffs(db, search.parse(raw ?? {}))))
  ipcMain.handle('dropoffs:nextRound', (_e, raw) => wrap(() => nextRoundNo(db, id.parse(raw))))
  ipcMain.handle('dropoffs:waitingForSlip', () => listWaitingForSlip(db))
}
