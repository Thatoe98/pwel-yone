import type Database from 'better-sqlite3'
import { app, BrowserWindow, dialog, ipcMain, type OpenDialogOptions } from 'electron'
import { basename, join } from 'node:path'
import { z } from 'zod'
import {
  checkBackup,
  createBackup,
  exportForSupport,
  listBackups,
  pruneBackups,
  restoreBackup
} from '../services/backup'

export interface BackupPaths {
  sqlite: Database.Database
  dbFile: string
  backupDir: string
}

/** Set while a restore is in progress so the exit backup does not touch the closed database. */
export const state = { restoring: false }

const win = (): BrowserWindow | undefined => BrowserWindow.getFocusedWindow() ?? undefined
const openDialog = (o: OpenDialogOptions) => {
  const w = win()
  return w ? dialog.showOpenDialog(w, o) : dialog.showOpenDialog(o)
}

/** Automatic backup into the app's own folder, keeping the newest 30. Returns false on failure. */
export async function autoBackup({ sqlite, backupDir }: BackupPaths): Promise<boolean> {
  try {
    await createBackup(sqlite, backupDir)
    pruneBackups(backupDir)
    return true
  } catch {
    return false
  }
}

export function registerBackupIpc(paths: BackupPaths): void {
  const { sqlite, dbFile, backupDir } = paths
  /** Only a file the user picked (or one of our own listed backups) may be restored. */
  let pending: string | null = null

  ipcMain.handle('backup:list', () => listBackups(backupDir))

  ipcMain.handle('backup:toFolder', async () => {
    const r = await openDialog({ properties: ['openDirectory', 'createDirectory'] })
    const dir = r.filePaths[0]
    if (r.canceled || !dir) return null
    return { path: await createBackup(sqlite, dir) }
  })

  ipcMain.handle('backup:inspect', async (_e, raw) => {
    const { name } = z.object({ name: z.string().optional() }).parse(raw ?? {})
    let file: string | undefined
    if (name) {
      file = listBackups(backupDir).find((b) => b.name === basename(name))?.path
    } else {
      const r = await openDialog({ properties: ['openFile'], filters: [{ name: 'Database', extensions: ['db'] }] })
      file = r.canceled ? undefined : r.filePaths[0]
    }
    if (!file) {
      pending = null
      return null
    }
    const check = checkBackup(file)
    pending = check.ok ? file : null
    return { fileName: basename(file), valid: check.ok, createdAt: check.createdAt }
  })

  ipcMain.handle('backup:restore', async () => {
    if (!pending) return false
    state.restoring = true
    const ok = await restoreBackup(sqlite, dbFile, pending, backupDir)
    if (!ok) {
      state.restoring = false
      return false
    }
    app.relaunch()
    app.exit(0)
    return true
  })

  ipcMain.handle('backup:support', async () => {
    const stamp = new Date().toISOString().slice(0, 10)
    const w = win()
    const opts = { defaultPath: `pwelyone-support-${stamp}.zip`, filters: [{ name: 'Zip', extensions: ['zip'] }] }
    const r = await (w ? dialog.showSaveDialog(w, opts) : dialog.showSaveDialog(opts))
    if (r.canceled || !r.filePath) return null
    await exportForSupport(sqlite, join(app.getPath('temp'), 'pwelyone-support'), r.filePath, {
      logsDir: app.getPath('logs'),
      info: `app ${app.getVersion()}\nelectron ${process.versions.electron}\nexported ${new Date().toISOString()}\n`
    })
    return { path: r.filePath }
  })
}
