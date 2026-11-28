import { app, BrowserWindow } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openDb } from './db/connection'
import { autoBackup, registerBackupIpc, state as backupState } from './ipc/backup'
import { registerDropoffIpc } from './ipc/dropoffs'
import { registerLedgerIpc } from './ipc/ledger'
import { registerReportsIpc } from './ipc/reports'
import { registerSalesIpc } from './ipc/sales'
import { registerSlipIpc } from './ipc/slips'
import { registerStockIpc } from './ipc/stock'
import { registerMasterdataIpc } from './ipc/masterdata'
import { seedDemo } from './seed'
import { seedProducts } from './services/masterdata'

function migrationsFolder(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'migrations')
    : join(app.getAppPath(), 'src/main/db/migrations')
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

void app.whenReady().then(() => {
  const dataDir = join(app.getPath('userData'), 'data')
  mkdirSync(dataDir, { recursive: true })
  const dbFile = join(dataDir, 'pwelyone.db')
  const { db, sqlite } = openDb(dbFile, migrationsFolder())
  const paths = { sqlite, dbFile, backupDir: join(app.getPath('userData'), 'backups') }
  seedProducts(db)
  if (process.env['PWEL_SEED'] === '1') seedDemo(db)
  registerBackupIpc(paths)

  // automatic backup when the app exits (day close is handled by the closing IPC)
  let quitBackupDone = false
  app.on('before-quit', (e) => {
    if (quitBackupDone || backupState.restoring) return
    e.preventDefault()
    quitBackupDone = true
    void autoBackup(paths).finally(() => app.quit())
  })
  registerMasterdataIpc(db)
  registerDropoffIpc(db)
  registerSlipIpc(db)
  registerStockIpc(db)
  registerLedgerIpc(db)
  registerSalesIpc(db)
  registerReportsIpc(db, () => autoBackup(paths))
  createWindow()
})

app.on('window-all-closed', () => app.quit())
