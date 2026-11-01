import { ipcMain } from 'electron'
import { z } from 'zod'
import type { Db } from '../db/connection'
import { closeDay, listClosedDays, reopenDay } from '../services/closing'
import { getOverview, getRangeReport } from '../services/reports'
import { wrap } from './util'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

/** `afterClose` runs the automatic backup; its failure never undoes the close. */
export function registerReportsIpc(db: Db, afterClose?: () => Promise<boolean>): void {
  ipcMain.handle('reports:range', (_e, raw) => {
    const { from, to } = z.object({ from: date, to: date }).parse(raw)
    return wrap(() => getRangeReport(db, from, to))
  })
  ipcMain.handle('reports:overview', (_e, raw) => wrap(() => getOverview(db, date.parse(raw))))
  ipcMain.handle('closing:list', () => wrap(() => listClosedDays(db)))
  ipcMain.handle('closing:close', async (_e, raw) => {
    const d = date.parse(raw)
    wrap(() => closeDay(db, d))
    const backedUp = afterClose ? await afterClose().catch(() => false) : false
    return { backedUp }
  })
  ipcMain.handle('closing:reopen', (_e, raw) => wrap(() => reopenDay(db, date.parse(raw))))
}
