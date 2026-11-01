import { and, eq, isNull } from 'drizzle-orm'
import type { Db } from '../db/connection'
import { auditLog, dayClosings, settings } from '../db/schema'
import { AppError } from './errors'

/** A transaction handle or the db itself; services accept either. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0] | Db

export function isDayClosed(tx: Tx, date: string): boolean {
  const row = tx
    .select()
    .from(dayClosings)
    .where(and(eq(dayClosings.date, date), isNull(dayClosings.reopenedAt)))
    .get()
  return row !== undefined
}

export function assertDayOpen(tx: Tx, date: string): void {
  if (isDayClosed(tx, date)) throw new AppError('DAY_CLOSED', `Day ${date} is closed`)
}

export function audit(tx: Tx, action: string, entity: string, entityId: number | null, detail = ''): void {
  tx.insert(auditLog)
    .values({ at: new Date().toISOString(), action, entity, entityId, detail })
    .run()
}

export function getSetting(tx: Tx, key: string, fallback: string): string {
  return tx.select().from(settings).where(eq(settings.key, key)).get()?.value ?? fallback
}

export function setSetting(tx: Tx, key: string, value: string): void {
  tx.insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run()
}
