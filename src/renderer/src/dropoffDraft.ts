import { fromTicals, multiplyWeight, TICALS_PER_VISS } from '../../core/units'
import type { DropoffRecord } from '../../preload'
import { toInt } from './components/form'
import { today } from './format'

export interface DropoffLine {
  /** set when editing an existing lot */
  lotId?: number
  productId: string
  count: string
  viss: string
  tical: string
  /** helper boxes (not stored): number of units x weight of one fills the total weight */
  unitCount: string
  unitViss: string
  unitTical: string
  /** the slip prices this lot in several parts, so the price cannot be changed here */
  split?: boolean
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

export const emptyLine = (): DropoffLine => ({ productId: '', count: '', viss: '', tical: '', unitCount: '', unitViss: '', unitTical: '', price: '', amount: null })

const noHelper = { unitCount: '', unitViss: '', unitTical: '' }

/** Both the number of units and the weight of one have been typed. */
const helperFilled = (l: DropoffLine): boolean => l.unitCount !== '' && (l.unitViss !== '' || l.unitTical !== '')

/** The total weight boxes for number of units x weight of one; both empty when it cannot be worked out. */
function totalFromUnit(l: DropoffLine): Pick<DropoffLine, 'viss' | 'tical'> {
  const [count, viss, tical] = [l.unitCount, l.unitViss, l.unitTical].map(toInt) as [number, number, number]
  const valid = [count, viss, tical].every(Number.isInteger) && tical < TICALS_PER_VISS
  const total = valid ? multiplyWeight(count, viss * TICALS_PER_VISS + tical) : 0
  if (total === 0) return { viss: '', tical: '' }
  const w = fromTicals(total)
  return { viss: String(w.viss), tical: String(w.ticals) }
}

/** Apply a change to a line. A typed total wins over the helper; otherwise the helper fills the total. */
export function patchLine(line: DropoffLine, p: Partial<DropoffLine>): DropoffLine {
  const next = { ...line, ...p }
  // a typed total replaces the helper; another product has its own weight of one
  if ('viss' in p || 'tical' in p || 'productId' in p) return { ...next, ...noHelper }
  if (!('unitCount' in p || 'unitViss' in p || 'unitTical' in p)) return next
  if (helperFilled(next)) return { ...next, ...totalFromUnit(next) }
  // the helper had filled the total and is now incomplete
  return helperFilled(line) ? { ...next, viss: '', tical: '' } : next
}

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
        unitCount: '',
        unitViss: '',
        unitTical: '',
        split: l.split,
        price: l.merchantPrice === null ? '' : String(l.merchantPrice),
        amount: l.amountOverride === null ? null : String(l.amountOverride)
      }
    })
  }
}

/** What the user is adding on behalf of the drop-off form (null = nothing). */
export type Creating = null | { kind: 'merchant' } | { kind: 'product'; line: number }
