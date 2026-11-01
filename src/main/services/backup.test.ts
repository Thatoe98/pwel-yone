import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb } from '../db/connection'
import {
  backupFileName,
  checkBackup,
  createBackup,
  exportForSupport,
  listBackups,
  pruneBackups,
  restoreBackup
} from './backup'
import { createMerchant, listMerchants } from './masterdata'
import { crc32, makeZip } from './zip'

const migrations = path.resolve(__dirname, '../db/migrations')
let dir: string

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'pwel-backup-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('backup', () => {
  it('names files by local time and lists them newest first', async () => {
    expect(backupFileName(new Date(2026, 10, 2, 9, 5, 7))).toBe('pwelyone-20261102-090507.db')
    const { sqlite } = openDb(path.join(dir, 'live.db'), migrations)
    await createBackup(sqlite, path.join(dir, 'b'), new Date(2026, 10, 1, 10, 0, 0))
    await createBackup(sqlite, path.join(dir, 'b'), new Date(2026, 10, 2, 10, 0, 0))
    // same second again must not overwrite
    await createBackup(sqlite, path.join(dir, 'b'), new Date(2026, 10, 2, 10, 0, 0))
    const list = listBackups(path.join(dir, 'b'))
    expect(list).toHaveLength(3)
    expect(list[0]!.createdAt >= list[2]!.createdAt).toBe(true)
    sqlite.close()
  })

  it('keeps only the newest 30', async () => {
    const { sqlite } = openDb(path.join(dir, 'live.db'), migrations)
    const b = path.join(dir, 'b')
    for (let i = 1; i <= 33; i++) await createBackup(sqlite, b, new Date(2026, 0, 1, 0, 0, i))
    expect(pruneBackups(b)).toBe(3)
    const list = listBackups(b)
    expect(list).toHaveLength(30)
    expect(list.at(-1)!.name).toBe('pwelyone-20260101-000004.db')
    sqlite.close()
  })

  it('checkBackup accepts a real backup and rejects junk', async () => {
    const { sqlite } = openDb(path.join(dir, 'live.db'), migrations)
    const good = await createBackup(sqlite, path.join(dir, 'b'))
    expect(checkBackup(good).ok).toBe(true)
    const junk = path.join(dir, 'junk.db')
    writeFileSync(junk, 'not a database')
    expect(checkBackup(junk).ok).toBe(false)
    expect(checkBackup(path.join(dir, 'missing.db')).ok).toBe(false)
    sqlite.close()
  })

  it('restore brings back the old data and keeps a safety copy of the current data', async () => {
    const dbFile = path.join(dir, 'live.db')
    let { db, sqlite } = openDb(dbFile, migrations)
    createMerchant(db, { name: 'ဦးမောင်' })
    const backup = await createBackup(sqlite, path.join(dir, 'b'))
    createMerchant(db, { name: 'ဒေါ်မြ' })
    expect(listMerchants(db)).toHaveLength(2)

    expect(await restoreBackup(sqlite, dbFile, backup, path.join(dir, 'b'))).toBe(true)
    ;({ db, sqlite } = openDb(dbFile, migrations))
    expect(listMerchants(db).map((m) => m.name)).toEqual(['ဦးမောင်'])
    // the safety copy still has both merchants
    const safety = listBackups(path.join(dir, 'b')).find((b) => b.name.includes('-before'))!
    const check = openDb(safety.path, migrations)
    expect(listMerchants(check.db)).toHaveLength(2)
    check.sqlite.close()
    sqlite.close()
  })

  it('restore refuses an invalid file and leaves the database untouched', async () => {
    const dbFile = path.join(dir, 'live.db')
    const { db, sqlite } = openDb(dbFile, migrations)
    createMerchant(db, { name: 'ဦးမောင်' })
    const junk = path.join(dir, 'junk.db')
    writeFileSync(junk, 'nope')
    expect(await restoreBackup(sqlite, dbFile, junk, path.join(dir, 'b'))).toBe(false)
    expect(listMerchants(db)).toHaveLength(1) // still open and intact
    sqlite.close()
  })
})

describe('zip and support export', () => {
  it('crc32 matches the known value', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926)
  })

  it('writes a readable archive with UTF-8 names', () => {
    const data = Buffer.from('မင်္ဂလာပါ '.repeat(50))
    const zip = makeZip([{ name: 'စာ.txt', data }])
    expect(zip.readUInt32LE(0)).toBe(0x04034b50)
    const nameLen = zip.readUInt16LE(26)
    const packedLen = zip.readUInt32LE(18)
    expect(zip.subarray(30, 30 + nameLen).toString('utf8')).toBe('စာ.txt')
    const packed = zip.subarray(30 + nameLen, 30 + nameLen + packedLen)
    expect(inflateRawSync(packed).equals(data)).toBe(true)
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50)
  })

  it('support export contains the database copy, info and logs, and leaves no temp copy', async () => {
    const { db, sqlite } = openDb(path.join(dir, 'live.db'), migrations)
    createMerchant(db, { name: 'ဦးမောင်' })
    const logs = path.join(dir, 'logs')
    const tmp = path.join(dir, 'tmp')
    mkdirSync(logs)
    writeFileSync(path.join(logs, 'main.log'), 'hello')
    const out = path.join(dir, 'support.zip')
    await exportForSupport(sqlite, tmp, out, { logsDir: logs, info: 'v1' })
    const text = readFileSync(out).toString('latin1')
    expect(text).toContain('pwelyone.db')
    expect(text).toContain('info.txt')
    expect(text).toContain('logs/main.log')
    expect(listBackups(tmp)).toHaveLength(0)
    expect(existsSync(out)).toBe(true)
    sqlite.close()
  })
})
