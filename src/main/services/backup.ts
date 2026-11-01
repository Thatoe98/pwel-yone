import Database from 'better-sqlite3'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { makeZip, type ZipEntry } from './zip'

export const KEEP_BACKUPS = 30
const PREFIX = 'pwelyone-'
const FILE_RE = /^pwelyone-(\d{8}-\d{6})(-[a-z0-9]+)?\.db$/

const p2 = (n: number): string => String(n).padStart(2, '0')

export function backupFileName(now: Date, tag = ''): string {
  const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`
  return `${PREFIX}${stamp}${tag ? `-${tag}` : ''}.db`
}

function dateFromName(name: string): Date | null {
  const m = FILE_RE.exec(name)
  if (!m?.[1]) return null
  const s = m[1]
  return new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(9, 11), +s.slice(11, 13), +s.slice(13, 15))
}

/** Online backup through SQLite's backup API (safe while the database is open, WAL included). */
export async function createBackup(sqlite: Database.Database, dir: string, now = new Date(), tag = ''): Promise<string> {
  mkdirSync(dir, { recursive: true })
  let dest = join(dir, backupFileName(now, tag))
  // two backups in the same second must not overwrite each other
  for (let i = 2; existsSync(dest); i++) dest = join(dir, backupFileName(now, `${tag || 'n'}${i}`))
  await sqlite.backup(dest)
  return dest
}

export interface BackupInfo {
  name: string
  path: string
  createdAt: string
  size: number
}

/** Backups in a folder, newest first. */
export function listBackups(dir: string): BackupInfo[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => FILE_RE.test(f))
    .map((f) => {
      const path = join(dir, f)
      const st = statSync(path)
      return { name: f, path, createdAt: (dateFromName(f) ?? st.mtime).toISOString(), size: st.size }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name))
}

/** Keep only the newest `keep` backups. Returns how many were removed. */
export function pruneBackups(dir: string, keep = KEEP_BACKUPS): number {
  const old = listBackups(dir).slice(keep)
  for (const b of old) unlinkSync(b.path)
  return old.length
}

export interface BackupCheck {
  ok: boolean
  /** newest audit entry or file time, for the restore confirmation */
  createdAt: string | null
}

const REQUIRED_TABLES = ['merchants', 'products', 'dropoffs', 'lots', 'sales', 'slips', 'slip_lines', 'payments', 'settings', 'audit_log']

/** A file is a usable backup only if it is a healthy SQLite database with our tables. */
export function checkBackup(file: string): BackupCheck {
  try {
    const db = new Database(file, { readonly: true, fileMustExist: true })
    try {
      if (db.pragma('quick_check', { simple: true }) !== 'ok') return { ok: false, createdAt: null }
      const names = new Set(
        (db.prepare("select name from sqlite_master where type = 'table'").all() as { name: string }[]).map((r) => r.name)
      )
      if (!REQUIRED_TABLES.every((t) => names.has(t))) return { ok: false, createdAt: null }
      return { ok: true, createdAt: (dateFromName(basename(file)) ?? statSync(file).mtime).toISOString() }
    } finally {
      db.close()
    }
  } catch {
    return { ok: false, createdAt: null }
  }
}

/**
 * Replace the live database file with a backup. The caller must restart the app afterwards.
 * Order matters: validate first, take a safety backup of the current data, then close and copy.
 * Returns false (and changes nothing) when the file is not a valid backup.
 */
export async function restoreBackup(
  sqlite: Database.Database,
  dbFile: string,
  source: string,
  backupDir: string
): Promise<boolean> {
  if (!checkBackup(source).ok) return false
  await createBackup(sqlite, backupDir, new Date(), 'before')
  sqlite.close()
  for (const ext of ['-wal', '-shm']) if (existsSync(dbFile + ext)) unlinkSync(dbFile + ext)
  copyFileSync(source, dbFile)
  return true
}

/** Zip with a fresh copy of the database, optional log files and a small info file, for support. */
export async function exportForSupport(
  sqlite: Database.Database,
  tmpDir: string,
  destZip: string,
  opts: { logsDir?: string; info: string; now?: Date }
): Promise<void> {
  const now = opts.now ?? new Date()
  const copy = await createBackup(sqlite, tmpDir, now, 'support')
  try {
    const entries: ZipEntry[] = [
      { name: 'pwelyone.db', data: readFileSync(copy) },
      { name: 'info.txt', data: Buffer.from(opts.info, 'utf8') }
    ]
    if (opts.logsDir && existsSync(opts.logsDir)) {
      for (const f of readdirSync(opts.logsDir).filter((n) => n.endsWith('.log'))) {
        entries.push({ name: `logs/${f}`, data: readFileSync(join(opts.logsDir, f)) })
      }
    }
    writeFileSync(destZip, makeZip(entries))
  } finally {
    unlinkSync(copy)
  }
}
