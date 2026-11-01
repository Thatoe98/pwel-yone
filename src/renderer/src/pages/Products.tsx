import { useCallback, useEffect, useState } from 'react'
import { my } from '../i18n/my'
import { weightText, today } from '../format'
import type { Product } from '../../../preload'

const field = 'h-12 w-full rounded-lg border-2 border-black px-3'
const COMMON_UNITS = ['အိတ်', 'ပုံး', 'ဗူး', 'ခု', 'ထုပ်']

interface Remaining {
  count: number
  ticals: number
}

export default function Products({ onCreated }: { onCreated?: (id: number) => void }): React.JSX.Element {
  const [list, setList] = useState<Product[]>([])
  const [remaining, setRemaining] = useState<Map<number, Remaining>>(new Map())
  const [name, setName] = useState('')
  const [tracksCount, setTracksCount] = useState(true)
  const [tracksWeight, setTracksWeight] = useState(true)
  const [countUnit, setCountUnit] = useState(COMMON_UNITS[0]!)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setList(await window.api.products.list())
    const ov = await window.api.reports.overview(today())
    const m = new Map<number, Remaining>()
    for (const s of ov.stock) {
      const r = m.get(s.productId) ?? { count: 0, ticals: 0 }
      m.set(s.productId, { count: r.count + s.remainingCount, ticals: r.ticals + s.remainingWeightTicals })
    }
    setRemaining(m)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!name.trim()) {
      setError(my.product.nameRequired)
      return
    }
    if (!tracksCount && !tracksWeight) {
      setError(my.product.measureRequired)
      return
    }
    setError('')
    const id = await window.api.products.create({
      name: name.trim(),
      tracksCount,
      tracksWeight,
      countUnit: countUnit.trim() || COMMON_UNITS[0]!
    })
    setName('')
    if (onCreated) return onCreated(id)
    await load()
  }

  const stockText = (p: Product): string => {
    const r = remaining.get(p.id)
    if (!r) return my.product.noStock
    return [r.count > 0 && `${r.count} ${p.countUnit}`, r.ticals > 0 && weightText(r.ticals)].filter(Boolean).join(' / ') || my.product.noStock
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">{my.product.title}</h1>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 rounded-xl border-2 border-black p-4">
        <label>
          {my.product.name}
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="h-6 w-6" checked={tracksCount} onChange={(e) => setTracksCount(e.target.checked)} />
          {my.product.tracksCount}
        </label>
        {tracksCount && (
          <label>
            {my.product.countUnit}
            <input className={field} list="count-units" value={countUnit} onChange={(e) => setCountUnit(e.target.value)} />
            <datalist id="count-units">
              {COMMON_UNITS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </label>
        )}
        <label className="flex items-center gap-3">
          <input type="checkbox" className="h-6 w-6" checked={tracksWeight} onChange={(e) => setTracksWeight(e.target.checked)} />
          {my.product.tracksWeight}
        </label>
        {error && <span className="font-bold text-red-700">{error}</span>}
        <button type="submit" className="h-14 rounded-xl bg-black text-xl font-bold text-white">
          {my.save}
        </button>
      </form>
      <ul className="flex flex-col gap-2">
        {list.map((p) => (
          <li key={p.id} className="flex items-center justify-between rounded-lg border-2 border-gray-400 p-3">
            <span className="font-bold">{p.name}</span>
            <span>
              {my.product.remaining}: <b>{stockText(p)}</b>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
