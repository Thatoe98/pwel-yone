import { ipcMain } from 'electron'
import { z } from 'zod'
import type { Db } from '../db/connection'
import { adjustRemaining, deleteLot, setLotHidden } from '../services/stock'
import { wrap } from './util'

const id = z.number().int().positive()
const int = z.number().int().min(0)
const adjust = z.object({
  lotId: id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  count: int,
  weightTicals: int,
  note: z.string().max(200).optional()
})

export function registerStockIpc(db: Db): void {
  ipcMain.handle('stock:adjust', (_e, raw) => wrap(() => adjustRemaining(db, adjust.parse(raw))))
  ipcMain.handle('stock:setHidden', (_e, raw) =>
    wrap(() => {
      const p = z.object({ lotId: id, hidden: z.boolean() }).parse(raw)
      setLotHidden(db, p.lotId, p.hidden)
    })
  )
  ipcMain.handle('stock:deleteLot', (_e, raw) => wrap(() => deleteLot(db, id.parse(raw))))
}
