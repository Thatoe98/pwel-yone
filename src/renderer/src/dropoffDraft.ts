export interface DropoffLine {
  productId: string
  count: string
  viss: string
  tical: string
  price: string
}

/** The drop-off form's state; lives in App so it survives a trip to add a merchant or product. */
export interface DropoffDraft {
  date: string
  merchantId: string
  vehicleNo: string
  lines: DropoffLine[]
  carFee: string
  workerFee: string
  miscFee: string
}

export const emptyLine = (): DropoffLine => ({ productId: '', count: '', viss: '', tical: '', price: '' })

const today = (): string => {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export const emptyDraft = (): DropoffDraft => ({
  date: today(),
  merchantId: '',
  vehicleNo: '',
  lines: [emptyLine()],
  carFee: '',
  workerFee: '',
  miscFee: ''
})

/** What the user is adding on behalf of the drop-off form (null = nothing). */
export type Creating = null | { kind: 'merchant' } | { kind: 'product'; line: number }
