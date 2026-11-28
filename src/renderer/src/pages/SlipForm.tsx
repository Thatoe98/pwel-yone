import { useEffect, useState } from 'react'
import { computeSlip, lineAmount } from '../../../core/slip'
import type { SlipDraft } from '../../../preload'
import type { Go } from '../App'
import { AmountInput, amountValue, enterAsTab, errorMessage, fieldClass, toInt } from '../components/form'
import { kyat, weightText } from '../format'
import { my } from '../i18n/my'

const calc = 'h-12 w-48 rounded-lg bg-gray-200 px-3 py-3 text-right font-bold'

export default function SlipForm({ dropoffId, go }: { dropoffId: number; go: Go }): React.JSX.Element {
  const [draft, setDraft] = useState<SlipDraft | null>(null)
  const [prices, setPrices] = useState<string[]>([])
  const [amounts, setAmounts] = useState<(string | null)[]>([])
  const [car, setCar] = useState('0')
  const [worker, setWorker] = useState('0')
  const [misc, setMisc] = useState('0')
  const [error, setError] = useState('')

  useEffect(() => {
    void window.api.slips.draft(dropoffId).then((d) => {
      setDraft(d)
      setPrices(d.lots.map((l) => (l.merchantPrice != null ? String(l.merchantPrice) : '')))
      setAmounts(d.lots.map((l) => (l.amountOverride != null ? String(l.amountOverride) : null)))
      setCar(String(d.carFee))
      setWorker(String(d.workerFee))
      setMisc(String(d.miscFee))
    })
  }, [dropoffId])

  if (!draft) return <></>
  const num = (s: string): number => {
    const n = toInt(s)
    return Number.isNaN(n) ? 0 : n
  }
  const lines = draft.lots.map((l, i) => ({
    pricingBasis: l.tracksWeight ? ('weight' as const) : ('count' as const),
    count: l.count,
    weightTicals: l.weightTicals,
    price: num(prices[i] ?? '')
  }))
  const totals = computeSlip({
    lines: lines.map((l, i) => {
      const flat = amountValue(amounts[i] ?? null)
      return { ...l, amountOverride: flat === null || Number.isNaN(flat) ? null : flat }
    }),
    carFee: num(car),
    workerFee: num(worker),
    miscFee: num(misc),
    commissionBp: draft.commissionBp
  })

  async function issue(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!draft) return
    const values = prices.map(toInt)
    if (values.some((v) => Number.isNaN(v) || v <= 0)) return setError(my.slip.priceRequired)
    const fees = [toInt(car), toInt(worker), toInt(misc)]
    const flats = draft.lots.map((_, i) => amountValue(amounts[i] ?? null))
    if ([...fees, ...flats.map((a) => a ?? 0)].some(Number.isNaN)) return setError(my.errors.INVALID_INPUT)
    setError('')
    const map: Record<number, number> = {}
    const flatMap: Record<number, number | null> = {}
    draft.lots.forEach((l, i) => {
      map[l.lotId] = values[i] as number
      flatMap[l.lotId] = flats[i] ?? null
    })
    try {
      const slipId = await window.api.slips.issue({
        dropoffId,
        date: draft.date,
        prices: map,
        amounts: flatMap,
        carFee: fees[0] as number,
        workerFee: fees[1] as number,
        miscFee: fees[2] as number,
        commissionBp: draft.commissionBp
      })
      go('slipPrint', slipId)
    } catch (err) {
      setError(errorMessage(err))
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
      </div>

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-black text-left">
            <th className="p-2">{my.slip.product}</th>
            <th className="p-2">{my.slip.count}</th>
            <th className="p-2">{my.slip.weight}</th>
            <th className="p-2">{my.slip.price}</th>
            <th className="p-2 text-right">{my.slip.amount}</th>
          </tr>
        </thead>
        <tbody>
          {draft.lots.map((l, i) => (
            <tr key={l.lotId} className="border-b border-gray-400">
              <td className="p-2">{l.productName}</td>
              <td className="p-2">{l.count > 0 ? `${l.count} ${l.countUnit}` : ''}</td>
              <td className="p-2">{l.weightTicals > 0 ? weightText(l.weightTicals) : ''}</td>
              <td className="p-2">
                <input
                  className={fieldClass}
                  inputMode="numeric"
                  value={prices[i] ?? ''}
                  onChange={(e) => setPrices((ps) => ps.map((p, j) => (j === i ? e.target.value : p)))}
                />
              </td>
              <td className="w-72 p-2">
                <AmountInput
                  calculated={lineAmount(lines[i] as (typeof lines)[number])}
                  value={amounts[i] ?? null}
                  onChange={(v) => setAmounts((as) => as.map((a, j) => (j === i ? v : a)))}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grid grid-cols-2 gap-8">
        <div className="flex flex-col gap-3 rounded-xl border-2 border-black bg-white p-4">
          {feeInput(my.slip.carFee, car, setCar)}
          {feeInput(my.slip.workerFee, worker, setWorker)}
          {feeInput(my.slip.miscFee, misc, setMisc)}
          {row(`${my.slip.commission} ${draft.commissionBp / 100}%`, totals.commission)}
        </div>
        <div className="flex flex-col gap-3 rounded-xl border-2 border-black bg-white p-4">
          {row(my.slip.goodsTotal, totals.goodsTotal)}
          {row(my.slip.deductions, totals.deductions)}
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
