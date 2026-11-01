import { ipcMain } from 'electron'
import { z } from 'zod'
import type { Db } from '../db/connection'
import { createDropoff, listWaitingForSlip } from '../services/dropoffs'
import { AppError } from '../services/errors'

const int = z.number().int().min(0)
const input = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  merchantId: z.number().int().positive(),
  vehicleNo: z.string().optional(),
  carFee: int.optional(),
  workerFee: int.optional(),
  miscFee: int.optional(),
  lines: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        count: int,
        weightTicals: int,
        merchantPrice: int.nullable().optional()
      })
    )
    .min(1)
})

/** Domain errors cross IPC as their code so the UI can show plain Burmese. */
function wrap<T>(fn: () => T): T {
  try {
    return fn()
  } catch (e) {
    if (e instanceof AppError) throw new Error(`APP_ERROR:${e.code}`)
    throw e
  }
}

export function registerDropoffIpc(db: Db): void {
  ipcMain.handle('dropoffs:create', (_e, raw) => wrap(() => createDropoff(db, input.parse(raw))))
  ipcMain.handle('dropoffs:waitingForSlip', () => listWaitingForSlip(db))
}
