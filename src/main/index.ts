import { app, BrowserWindow } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openDb } from './db/connection'
import { registerDropoffIpc } from './ipc/dropoffs'
import { registerLedgerIpc } from './ipc/ledger'
import { registerReportsIpc } from './ipc/reports'
import { registerSalesIpc } from './ipc/sales'
import { registerSlipIpc } from './ipc/slips'
import { registerMasterdataIpc } from './ipc/masterdata'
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
  const { db } = openDb(join(dataDir, 'pwelyone.db'), migrationsFolder())
  seedProducts(db)
  registerMasterdataIpc(db)
  registerDropoffIpc(db)
  registerSlipIpc(db)
  registerLedgerIpc(db)
  registerSalesIpc(db)
  registerReportsIpc(db)
  createWindow()
})

app.on('window-all-closed', () => app.quit())
