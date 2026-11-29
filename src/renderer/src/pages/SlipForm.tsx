import { useEffect, useState } from 'react'
import { computeSlip, leftToSplit, lineAmount, type SlipItem, type SlipPart } from '../../../core/slip'
import { percentToBp } from '../../../core/money'
import { TICALS_PER_VISS, toTicals } from '../../../core/units'
import type { SlipDraft } from '../../../preload'
import type { Go } from '../App'
import { AmountInput, amountValue, enterAsTab, errorMessage, fieldClass, toInt, WeightInput } from '../components/form'
import { kyat, qtyText, weightText } from '../format'
import { my } from '../i18n/my'

const calc = 'h-12 w-48 rounded-lg bg-gray-200 px-3 py-3 text-right font-bold'

type Lot = SlipDraft['lots'][number]

/** One price part as typed. Quantity boxes are only used once a lot is split. */
interface Part {
  count: string
  viss: string
  tical: string
  price: string
  amount: string | null
}
interface Item {
  percent: string
  parts: Part[]
}

const newPart = (): Part => ({ count: '', viss: '', tical: '', price: '', amount: null })

const num = (s: string): number => {
  const n = toInt(s)
  return Number.isNaN(n) ? 0 : n
}

/** What the boxes currently say, with anything unreadable counted as 0. A single part is the whole lot. */
function toSlipItem(lot: Lot, item: Item): SlipItem {
  const split = item.parts.length > 1
  return {
    commissionBp: percentToBp(item.percent) || 0,
    parts: item.parts.map((p) => {
      const flat = amountValue(p.amount)
      return {
        pricingBasis: lot.tracksWeight ? 'weight' : 'count',
        count: split ? num(p.count) : lot.count,
        weightTicals: split ? toTicals(num(p.viss), Math.min(num(p.tical), TICALS_PER_VISS - 1)) : lot.weightTicals,
        price: num(p.price),
        amountOverride: flat === null || Number.isNaN(flat) ? null : flat
      }
    })
  }
}

export default function SlipForm({ dropoffId, go }: { dropoffId: number; go: Go }): React.JSX.Element {
  const [draft, setDraft] = useState<SlipDraft | null>(null)
  const [serial, setSerial] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [car, setCar] = useState('0')
  const [worker, setWorker] = useState('0')
  const [misc, setMisc] = useState('0')
  const [error, setError] = useState('')
  const [serialError, setSerialError] = useState('')

  useEffect(() => {
    void window.api.slips.draft(dropoffId).then((d) => {
      setDraft(d)
      setSerial(String(d.nextSerial))
      setItems(
        d.lots.map((l) => ({
          percent: String(d.commissionBp / 100),
          parts: [
            {
              ...newPart(),
              price: l.merchantPrice != null ? String(l.merchantPrice) : '',
              amount: l.amountOverride != null ? String(l.amountOverride) : null
            }
          ]
        }))
      )
      setCar(String(d.carFee))
      setWorker(String(d.workerFee))
      setMisc(String(d.miscFee))
    })
  }, [dropoffId])

  if (!draft || items.length !== draft.lots.length) return <></>
  const slipItems = draft.lots.map((l, i) => toSlipItem(l, items[i] as Item))
  const totals = computeSlip({ items: slipItems, carFee: num(car), workerFee: num(worker), miscFee: num(misc) })
  const rates = new Set(slipItems.map((i) => i.commissionBp))
  const left = (i: number): number => {
    const lot = draft.lots[i] as Lot
    return leftToSplit(lot.tracksWeight ? 'weight' : 'count', (slipItems[i] as SlipItem).parts, lot)
  }

  const setItem = (i: number, f: (item: Item) => Item): void => setItems((xs) => xs.map((x, j) => (j === i ? f(x) : x)))
  const setPart = (i: number, k: number, p: Partial<Part>): void =>
    setItem(i, (item) => ({ ...item, parts: item.parts.map((x, j) => (j === k ? { ...x, ...p } : x)) }))

  function addPart(i: number): void {
    const lot = (draft as SlipDraft).lots[i] as Lot
    setItem(i, (item) => {
      if (item.parts.length > 1) return { ...item, parts: [...item.parts, newPart()] }
      // splitting: the first part starts with the whole lot, and a flat amount for the whole lot no longer applies
      const w = { viss: String(Math.floor(lot.weightTicals / TICALS_PER_VISS)), tical: String(lot.weightTicals % TICALS_PER_VISS) }
      const first = { ...(item.parts[0] as Part), ...w, count: String(lot.count), amount: null }
      return { ...item, parts: [first, newPart()] }
    })
  }

  /** The Burmese message for the first thing that stops the slip being saved, or '' when it can be. */
  function problem(lots: Lot[]): string {
    for (const [i, lot] of lots.entries()) {
      const item = items[i] as Item
      if (Number.isNaN(percentToBp(item.percent))) return my.slip.commissionInvalid
      for (const p of item.parts) {
        const price = toInt(p.price)
        if (Number.isNaN(price) || price <= 0) return my.slip.priceRequired
        if (Number.isNaN(amountValue(p.amount) ?? 0)) return my.errors.INVALID_INPUT
        if (item.parts.length === 1) continue
        const qty = lot.tracksWeight ? [toInt(p.viss), toInt(p.tical)] : [toInt(p.count)]
        if (qty.some(Number.isNaN) || (lot.tracksWeight && (qty[1] as number) >= TICALS_PER_VISS)) return my.errors.INVALID_INPUT
        if (qty.every((n) => n === 0)) return my.dropoff.quantityRequired
      }
      if (left(i) !== 0) return my.errors.SPLIT_MISMATCH
    }
    return ''
  }

  async function issue(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!draft) return
    setError('')
    setSerialError('')
    const serialNo = toInt(serial)
    if (Number.isNaN(serialNo) || serialNo <= 0) return setSerialError(my.slip.slipNoRequired)
    const bad = problem(draft.lots)
    if (bad) return setError(bad)
    const fees = [toInt(car), toInt(worker), toInt(misc)]
    if (fees.some(Number.isNaN)) return setError(my.errors.INVALID_INPUT)
    try {
      const slipId = await window.api.slips.issue({
        dropoffId,
        date: draft.date,
        serialNo,
        items: draft.lots.map((l, i) => {
          const item = slipItems[i] as SlipItem
          return {
            lotId: l.lotId,
            commissionBp: item.commissionBp,
            parts: item.parts.map(({ count, weightTicals, price, amountOverride }) => ({ count, weightTicals, price, amountOverride }))
          }
        }),
        prices: {},
        carFee: fees[0] as number,
        workerFee: fees[1] as number,
        miscFee: fees[2] as number,
        commissionBp: draft.commissionBp
      })
      go('slipPrint', slipId)
    } catch (err) {
      const message = errorMessage(err)
      if (message === my.errors.SLIP_NO_TAKEN) setSerialError(message)
      else setError(message)
    }
  }

  const feeInput = (label: string, v: string, set: (s: string) => void): React.JSX.Element => (
    <label className="flex items-center justify-between gap-4">
      <span>{label}</span>
      <input className={`${fieldClass} w-48 text-right`} inputMode="numeric" value={v} onChange={(e) => set(e.target.value)} />
    </label>
  )
  const row = (label: string, v: number, bold = false): React.JSX.Element => (
    <div className={`flex items-center justify-between gap-4 ${bold ? 'text-xl font-bold' : ''}`}>
      <span>{label}</span>
      <span className={calc}>{kyat(v)}</span>
    </div>
  )

  return (
    <form onKeyDown={enterAsTab} onSubmit={(e) => void issue(e)} className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold">{my.slip.title}</h1>
      <div className="grid grid-cols-2 gap-2 rounded-xl border-2 border-black bg-white p-4">
        <span>{my.slip.merchantName}: <b>{draft.merchantName}</b></span>
        <span>{my.slip.town}: <b>{draft.merchantTown}</b></span>
        <span>{my.slip.date}: <b>{draft.date}</b></span>
        <span>{my.slip.vehicleNo}: <b>{draft.vehicleNo}</b></span>
        {draft.roundNo && <span>{my.slip.seq}: <b>{draft.roundNo}</b></span>}
        <div className="col-span-2 flex items-center gap-3">
          <label className="flex items-center gap-3">
            <span className="font-bold">{my.slip.slipNo}</span>
            <input className={`${fieldClass} w-40`} inputMode="numeric" value={serial} onChange={(e) => setSerial(e.target.value)} />
          </label>
          {serialError && <span className="font-bold text-red-700">{serialError}</span>}
        </div>
      </div>

      {draft.lots.map((l, i) => {
        const item = items[i] as Item
        const split = item.parts.length > 1
        const remaining = left(i)
        return (
          <div key={l.lotId} className="flex flex-col gap-3 rounded-xl border-2 border-l-8 border-black bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xl font-bold">
                {l.productName} — {qtyText(l.count, l.weightTicals, l.countUnit)}
              </span>
              <label className="flex items-center gap-3">
                {my.slip.commissionPct}
                <input className={`${fieldClass} w-24 text-right`} inputMode="decimal" value={item.percent} onChange={(e) => setItem(i, (x) => ({ ...x, percent: e.target.value }))} />
                <span className="w-32 rounded-lg bg-gray-200 p-2 text-right font-bold">{kyat(totals.itemCommissions[i] as number)}</span>
              </label>
            </div>

            {item.parts.map((p, k) => (
              <div key={k} className="grid grid-cols-2 gap-3 border-t border-gray-400 pt-3">
                {split && (
                  <div className="col-span-2">
                    {l.tracksWeight ? `${my.dropoff.viss} / ${my.dropoff.tical}` : `${my.slip.count} (${l.countUnit})`}
                    {l.tracksWeight ? (
                      <div className="w-1/2">
                        <WeightInput viss={p.viss} tical={p.tical} onViss={(v) => setPart(i, k, { viss: v })} onTical={(v) => setPart(i, k, { tical: v })} />
                      </div>
                    ) : (
                      <input className={`${fieldClass} block !w-1/2`} inputMode="numeric" aria-label={my.slip.count} value={p.count} onChange={(e) => setPart(i, k, { count: e.target.value })} />
                    )}
                  </div>
                )}
                <label>
                  {my.slip.price}
                  <input className={fieldClass} inputMode="numeric" value={p.price} onChange={(e) => setPart(i, k, { price: e.target.value })} />
                </label>
                <div>
                  {my.slip.amount}
                  <AmountInput calculated={lineAmount({ ...(slipItems[i]!.parts[k] as SlipPart), amountOverride: null })} value={p.amount} onChange={(v) => setPart(i, k, { amount: v })} />
                </div>
                {split && (
                  <button type="button" className="col-span-2 h-12 rounded-lg border-2 border-black font-bold" onClick={() => setItem(i, (x) => ({ ...x, parts: x.parts.filter((_, j) => j !== k) }))}>
                    {my.slip.removePart}
                  </button>
                )}
              </div>
            ))}

            {split && remaining !== 0 && (
              <p className="rounded-lg border-2 border-red-700 bg-red-50 p-3 font-bold text-red-700">
                {remaining > 0 ? my.slip.left : my.slip.over}:{' '}
                {l.tracksWeight ? weightText(Math.abs(remaining)) : `${Math.abs(remaining)} ${l.countUnit}`}
              </p>
            )}
            <button type="button" className="h-12 rounded-lg border-2 border-black font-bold" onClick={() => addPart(i)}>
              {my.slip.addPart}
            </button>
          </div>
        )
      })}

      <div className="grid grid-cols-2 gap-8">
        <div className="flex flex-col gap-3 rounded-xl border-2 border-black bg-white p-4">
          {feeInput(my.slip.carFee, car, setCar)}
          {feeInput(my.slip.workerFee, worker, setWorker)}
          {feeInput(my.slip.miscFee, misc, setMisc)}
          {row(rates.size === 1 ? `${my.slip.commission} ${[...rates][0]! / 100}%` : my.slip.commission, totals.commission)}
          <div className="border-t-2 border-black pt-3">{row(my.slip.deductions, totals.deductions, true)}</div>
        </div>
        <div className="flex flex-col gap-3 self-end rounded-xl border-2 border-black bg-white p-4">
          {row(my.slip.goodsTotal, totals.goodsTotal)}
          {row(my.slip.net, totals.net, true)}
        </div>
      </div>

      {error && <p className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg font-bold text-red-700">{error}</p>}
      <button type="submit" className="h-14 rounded-xl bg-black text-xl font-bold text-white">
        {my.slip.issue}
      </button>
    </form>
  )
}
