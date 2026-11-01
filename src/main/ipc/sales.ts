import { ipcMain } from 'electron'
import { z } from 'zod'
import type { Db } from '../db/connection'
import { getDaySales, saveDaySales } from '../services/sales'
import { wrap } from './util'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const int = z.number().int().nonnegative()

export function registerSalesIpc(db: Db): void {
  ipcMain.handle('sales:day', (_e, raw) => wrap(() => getDaySales(db, date.parse(raw))))
  ipcMain.handle('sales:save', (_e, raw) => {
    const { date: d, entries } = z
      .object({
        date,
        entries: z.array(
          z.object({
            lotId: z.number().int().positive(),
            soldCount: int,
            soldWeightTicals: int,
            sellingPrice: int,
            countedRemaining: int.nullable().optional()
          })
        )
      })
      .parse(raw)
    return wrap(() => saveDaySales(db, d, entries))
  })
}
