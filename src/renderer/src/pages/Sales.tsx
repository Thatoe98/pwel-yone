import { useEffect, useState } from 'react'
import { saleAmount } from '../../../core/stock'
import { fromTicals, toTicals } from '../../../core/units'
import type { DayLotRow, DaySaleInput } from '../../../preload'
import { enterAsTab, errorMessage, fieldClass, toInt, WeightInput } from '../components/form'
import { kyat, today, weightText } from '../format'
import { my } from '../i18n/my'

interface Draft {
  count: string
  viss: string
  tical: string
  price: string
  counted: string
}

const blank = (n: number): string => (n === 0 ? '' : String(n))

function toDraft(r: DayLotRow): Draft {
  const w = fromTicals(r.soldWeightTicals)
  return {
    count: blank(r.soldCount),
    viss: blank(w.viss),
    tical: blank(w.ticals),
    price: blank(r.sellingPrice),
    counted: r.countedRemaining === null ? '' : String(r.countedRemaining)
  }
}

/** Parse a draft; null when any box holds something that is not a valid number. */
function parse(d: Draft): { count: number; ticals: number; price: number; counted: number | null } | null {
  const count = toInt(d.count)
  const viss = toInt(d.viss)
  const tical = toInt(d.tical)
  const price = toInt(d.price)
  const counted = d.counted.trim() === '' ? null : toInt(d.counted)
  if (![count, viss, tical, price].every(Number.isFinite) || (counted !== null && !Number.isFinite(counted))) return null
  if (tical >= 100) return null
  return { count, ticals: toTicals(viss, tical), price, counted }
}

export default function Sales(): React.JSX.Element {
  const [date, setDate] = useState(today())
  const [rows, setRows] = useState<DayLotRow[]>([])
  const [drafts, setDrafts] = useState<Record<number, Draft>>({})
  const [helper, setHelper] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  const load = (d: string): Promise<void> =>
    window.api.sales.day(d).then((day) => {
      setRows(day.rows)
      setDrafts(Object.fromEntries(day.rows.map((r) => [r.lotId, toDraft(r)])))
      setHelper({})
    })
  useEffect(() => {
    setSaved(false)
    setError('')
    void load(date)
  }, [date])

  const patch = (lotId: number, p: Partial<Draft>): void => {
    setSaved(false)
    setDrafts((s) => ({ ...s, [lotId]: { ...(s[lotId] as Draft), ...p } }))
  }

  function fillPrice(productId: number): void {
    const price = helper[productId] ?? ''
    setSaved(false)
    setDrafts((s) => {
      const next = { ...s }
      for (const r of rows) if (r.productId === productId) next[r.lotId] = { ...(next[r.lotId] as Draft), price }
      return next
    })
  }

  const products = [...new Map(rows.map((r) => [r.productId, r.productName])).entries()]

  const lineAmount = (r: DayLotRow): number => {
    const p = parse(drafts[r.lotId] ?? toDraft(r))
    return p ? saleAmount(r.pricingBasis, p.count, p.ticals, p.price) : 0
  }
  const total = rows.reduce((a, r) => a + lineAmount(r), 0)

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setSaved(false)
    const entries: DaySaleInput[] = []
    for (const r of rows) {
      const p = parse(drafts[r.lotId] ?? toDraft(r))
      if (!p) return setError(my.sales.bad)
      entries.push({
        lotId: r.lotId,
        soldCount: p.count,
        soldWeightTicals: p.ticals,
        sellingPrice: p.price,
        countedRemaining: p.counted
      })
    }
    try {
      await window.api.sales.save(date, entries)
      setError('')
      await load(date)
      setSaved(true)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <form onKeyDown={enterAsTab} onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold">{my.sales.title}</h1>
      <label className="w-64">
        {my.sales.date}
        <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>

      {rows.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-gray-400 p-6 text-center text-xl text-gray-600">{my.sales.none}</p>
      )}

      {products.length > 0 && (
        <div className="rounded-lg border-2 border-black p-3">
          <p className="mb-2 font-bold">{my.sales.priceHelper}</p>
          <div className="flex flex-col gap-2">
            {products.map(([pid, name]) => (
              <div key={pid} className="flex items-center gap-3">
                <span className="w-40">{name}</span>
                <input
                  className={fieldClass}
                  inputMode="numeric"
                  value={helper[pid] ?? ''}
                  onChange={(e) => setHelper((h) => ({ ...h, [pid]: e.target.value }))}
                />
                <button type="button" className="h-12 shrink-0 rounded-lg border-2 border-black px-4 font-bold" onClick={() => fillPrice(pid)}>
                  {my.sales.fill}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {rows.map((r) => {
        const d = drafts[r.lotId] ?? toDraft(r)
        const p = parse(d)
        const calcCount = p ? r.openingCount - p.count : r.openingCount
        const calcWeight = p ? r.openingWeightTicals - p.ticals : r.openingWeightTicals
        const counted = d.counted.trim() === '' ? null : toInt(d.counted)
        const diff = counted !== null && Number.isFinite(counted) ? counted - calcCount : 0
        const over = calcCount < 0 || calcWeight < 0
        return (
          <div key={r.lotId} className="flex flex-col gap-3 rounded-xl border-2 border-l-8 border-black bg-white p-4">
            <p className="text-xl font-bold">
              {r.merchantName} — {r.vehicleNo} — {r.productName}{' '}
              <span
                className={`ml-2 rounded-full border-2 px-3 py-1 text-base ${r.slipIssued ? 'border-green-800 text-green-800' : 'border-orange-700 bg-orange-100 text-orange-800'}`}
              >
                {r.slipIssued ? my.sales.slipIssued : my.sales.slipNotIssued}
              </span>
            </p>
            <p>
              {my.sales.remaining}: {r.tracksCount && `${r.openingCount} ${r.countUnit}`}{' '}
              {r.tracksWeight && weightText(Math.max(r.openingWeightTicals, 0))}
            </p>
            <div className="grid grid-cols-2 gap-4">
              {r.tracksCount && (
                <label>
                  {my.sales.soldCount} ({r.countUnit})
                  <input className={fieldClass} inputMode="numeric" value={d.count} onChange={(e) => patch(r.lotId, { count: e.target.value })} />
                </label>
              )}
              {r.tracksWeight && (
                <div>
                  {my.sales.soldWeight}
                  <WeightInput viss={d.viss} tical={d.tical} onViss={(v) => patch(r.lotId, { viss: v })} onTical={(v) => patch(r.lotId, { tical: v })} />
                </div>
              )}
              <label>
                {my.sales.price} ({r.pricingBasis === 'weight' ? my.dropoff.viss : r.countUnit}{my.dropoff.per})
                <input className={fieldClass} inputMode="numeric" value={d.price} onChange={(e) => patch(r.lotId, { price: e.target.value })} />
              </label>
              <label>
                {my.sales.amount}
                <input className={`${fieldClass} bg-gray-200`} readOnly tabIndex={-1} value={kyat(lineAmount(r))} />
              </label>
              {r.tracksCount && (
                <label>
                  {my.sales.counted.replace('ဦးရေ', r.countUnit)}
                  <input className={fieldClass} inputMode="numeric" value={d.counted} onChange={(e) => patch(r.lotId, { counted: e.target.value })} />
                </label>
              )}
              {r.tracksCount && (
                <p className={diff !== 0 ? 'self-end rounded-lg bg-yellow-200 p-2 font-bold' : 'self-end p-2'}>
                  {my.sales.calculated}: {calcCount}
                  {diff !== 0 && ` — ${my.sales.difference}: ${diff > 0 ? '+' : ''}${diff}`}
                </p>
              )}
            </div>
            {over && <p className="font-bold text-orange-700">{my.sales.overSold}</p>}
          </div>
        )
      })}

      {error && <p className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg font-bold text-red-700">{error}</p>}
      {saved && <p className="rounded-lg border-2 border-green-700 bg-green-50 p-3 text-lg font-bold text-green-800">{my.sales.saved}</p>}
      {rows.length > 0 && (
        <div className="sticky bottom-0 -mx-2 flex items-center gap-4 border-t-2 border-black bg-stone-50 p-3">
          <p className="flex-1 text-2xl font-bold">
            {my.sales.dayTotal}: {kyat(total)}
          </p>
          <button type="submit" className="h-14 w-56 rounded-xl bg-black text-xl font-bold text-white">
            {my.save}
          </button>
        </div>
      )}
    </form>
  )
}
