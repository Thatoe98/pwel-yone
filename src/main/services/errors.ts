/** Domain errors carry a code; the UI maps codes to plain Burmese messages. */
export type ErrorCode =
  | 'DAY_CLOSED'
  | 'NOT_FOUND'
  | 'SLIP_EXISTS'
  | 'SLIP_VOIDED'
  | 'PRICE_MISSING'
  | 'INVALID_AMOUNT'
  | 'DAY_NOT_CLOSED'
  | 'INVALID_INPUT'
  | 'DROPOFF_HAS_HISTORY'
  | 'LOT_HAS_HISTORY'
  | 'LAST_LOT'
  | 'SLIP_MERCHANT_LOCKED'
  | 'LOT_HAS_SALES'
  | 'SALE_BEFORE_DROPOFF'
  | 'PRODUCT_IN_USE'
  | 'SLIP_HAS_PAYMENTS'
  | 'SLIP_NO_TAKEN'
  | 'SPLIT_MISMATCH'
  | 'SPLIT_LOT_CHANGED'

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message?: string
  ) {
    super(message ?? code)
    this.name = 'AppError'
  }
}
