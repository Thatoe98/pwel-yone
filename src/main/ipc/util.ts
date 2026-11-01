import { AppError } from '../services/errors'

/** Domain errors cross IPC as their code so the UI can show plain Burmese. */
export function wrap<T>(fn: () => T): T {
  try {
    return fn()
  } catch (e) {
    if (e instanceof AppError) throw new Error(`APP_ERROR:${e.code}`)
    throw e
  }
}
