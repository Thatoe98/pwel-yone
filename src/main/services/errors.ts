/** Domain errors carry a code; the UI maps codes to plain Burmese messages. */
export type ErrorCode =
  | 'DAY_CLOSED'
  | 'NOT_FOUND'
  | 'SLIP_EXISTS'
  | 'SLIP_VOIDED'
  | 'PRICE_MISSING'
  | 'INVALID_AMOUNT'
  | 'DAY_NOT_CLOSED'

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message?: string
  ) {
    super(message ?? code)
    this.name = 'AppError'
  }
}
