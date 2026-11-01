import { eq } from 'drizzle-orm'
import type { Db } from '../db/connection'
import { dayClosings } from '../db/schema'
import { audit, isDayClosed } from './common'
import { AppError } from './errors'

export function closeDay(db: Db, date: string): void {
  db.transaction((tx) => {
    if (isDayClosed(tx, date)) return
    const closedAt = new Date().toISOString()
    tx.insert(dayClosings)
      .values({ date, closedAt, reopenedAt: null })
      .onConflictDoUpdate({ target: dayClosings.date, set: { closedAt, reopenedAt: null } })
      .run()
    audit(tx, 'close_day', 'day', null, date)
  })
}

/** Dates that are currently closed, newest first. */
export function listClosedDays(db: Db): string[] {
  return db
    .select()
    .from(dayClosings)
    .all()
    .filter((r) => r.reopenedAt === null)
    .map((r) => r.date)
    .sort()
    .reverse()
}

export function reopenDay(db: Db, date: string): void {
  db.transaction((tx) => {
    if (!isDayClosed(tx, date)) throw new AppError('DAY_NOT_CLOSED')
    tx.update(dayClosings)
      .set({ reopenedAt: new Date().toISOString() })
      .where(eq(dayClosings.date, date))
      .run()
    audit(tx, 'reopen_day', 'day', null, date)
  })
}
