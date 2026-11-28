import { fromTicals } from '../../core/units'
import type { DropoffRecord } from '../../preload'
import { today } from './format'

export interface DropoffLine {
  /** set when editing an existing lot */
  lotId?: number
  productId: string
  count: string
  viss: string
  tical: string
  price: string
  /** flat line amount typed by hand; null = price x quantity */
  amount: string | null
}

/** The drop-off form's state; lives in App so it survives a trip to add a merchant or product. */
export interface DropoffDraft {
  /** set when editing a saved drop-off */
  id?: number
  /** the drop-off being edited already has a slip, which saving will update */
  hasSlip?: boolean
  date: string
  merchantId: string
  roundNo: string
  vehicleNo: string
  lines: DropoffLine[]
  carFee: string
  workerFee: string
  miscFee: string
}

export const emptyLine = (): DropoffLine => ({ productId: '', count: '', viss: '', tical: '', price: '', amount: null })

export const emptyDraft = (): DropoffDraft => ({
  date: today(),
  merchantId: '',
  roundNo: '',
  vehicleNo: '',
  lines: [emptyLine()],
  carFee: '',
  workerFee: '',
  miscFee: ''
})

const blank = (n: number | null): string => (n ? String(n) : '')

export function draftFromRecord(d: DropoffRecord): DropoffDraft {
  return {
    id: d.id,
    hasSlip: d.hasSlip,
    date: d.date,
    merchantId: String(d.merchantId),
    roundNo: d.roundNo,
    vehicleNo: d.vehicleNo,
    carFee: blank(d.carFee),
    workerFee: blank(d.workerFee),
    miscFee: blank(d.miscFee),
    lines: d.lots.map((l) => {
      const w = fromTicals(l.weightTicals)
      return {
        lotId: l.id,
        productId: String(l.productId),
        count: blank(l.count),
        viss: blank(w.viss),
        tical: blank(w.ticals),
        price: l.merchantPrice === null ? '' : String(l.merchantPrice),
        amount: l.amountOverride === null ? null : String(l.amountOverride)
      }
    })
  }
}

/** What the user is adding on behalf of the drop-off form (null = nothing). */
export type Creating = null | { kind: 'merchant' } | { kind: 'product'; line: number }
