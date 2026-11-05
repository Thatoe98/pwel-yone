import { useCallback, useEffect, useState } from 'react'
import { errorMessage } from '../components/form'
import { my } from '../i18n/my'
import { weightText, today } from '../format'
import type { Product } from '../../../preload'

const field = 'h-12 w-full rounded-lg border-2 border-black px-3'
const COMMON_UNITS = ['အိတ်', 'ပုံး', 'ဗူး', 'ခု', 'ထုပ်']

interface Remaining {
  count: number
  ticals: number
}
type Measure = 'count' | 'weight'

export default function Products({ onCreated }: { onCreated?: (id: number) => void }): React.JSX.Element {
  const [list, setList] = useState<Product[]>([])
  const [remaining, setRemaining] = useState<Map<number, Remaining>>(new Map())
  const [editingId, setEditingId] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [measure, setMeasure] = useState<Measure>('count')
  const [countUnit, setCountUnit] = useState(COMMON_UNITS[0]!)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setList(await window.api.products.list(true))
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

  function reset(): void {
    setEditingId(null)
    setName('')
    setMeasure('count')
    setCountUnit(COMMON_UNITS[0]!)
    setError('')
  }

  function startEdit(p: Product): void {
    setEditingId(p.id)
    setName(p.name)
    setMeasure(p.tracksWeight && !p.tracksCount ? 'weight' : 'count')
    setCountUnit(p.countUnit)
    setError('')
    window.scrollTo({ top: 0 })
  }

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!name.trim()) {
      setError(my.product.nameRequired)
      return
    }
    const data = {
      name: name.trim(),
      tracksCount: measure === 'count',
      tracksWeight: measure === 'weight',
      countUnit: countUnit.trim() || COMMON_UNITS[0]!
    }
    try {
      if (editingId !== null) {
        const old = list.find((p) => p.id === editingId)
        // an old product that tracked both keeps its flags unless the user picks weight
        const keepFlags = old && old.tracksCount && old.tracksWeight && measure === 'count'
        await window.api.products.update(editingId, keepFlags ? { name: data.name, countUnit: data.countUnit } : data)
        reset()
      } else {
        const id = await window.api.products.create(data)
        reset()
        if (onCreated) return onCreated(id)
      }
      await load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const stockText = (p: Product): string => {
    const r = remaining.get(p.id)
    if (!r) return my.product.noStock
    return [r.count > 0 && `${r.count} ${p.countUnit}`, r.ticals > 0 && weightText(r.ticals)].filter(Boolean).join(' / ') || my.product.noStock
  }
  const measureText = (p: Product): string =>
    p.tracksCount && p.tracksWeight ? `${p.countUnit} + ${my.dropoff.viss}` : p.tracksWeight ? my.dropoff.viss : p.countUnit

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">{my.product.title}</h1>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 rounded-xl border-2 border-black bg-white p-4">
        <label>
          {my.product.name}
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="font-bold">{my.product.measure}</legend>
          <label className="flex items-center gap-3">
            <input type="radio" name="measure" className="h-6 w-6" checked={measure === 'count'} onChange={() => setMeasure('count')} />
            {my.product.tracksCount}
          </label>
          <label className="flex items-center gap-3">
            <input type="radio" name="measure" className="h-6 w-6" checked={measure === 'weight'} onChange={() => setMeasure('weight')} />
            {my.product.tracksWeight}
          </label>
        </fieldset>
        {measure === 'count' && (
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
        {error && <span className="font-bold text-red-700">{error}</span>}
        <div className="flex gap-4">
          <button type="submit" className="h-14 flex-1 rounded-xl bg-black text-xl font-bold text-white">
            {my.save}
          </button>
          {editingId !== null && (
            <button type="button" className="h-14 rounded-xl border-2 border-black px-6 text-xl font-bold" onClick={reset}>
              {my.product.cancel}
            </button>
          )}
        </div>
      </form>
      <ul className="flex flex-col gap-2">
        {list.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl border-2 border-gray-400 bg-white p-3">
            <span className={p.isActive ? '' : 'text-gray-500'}>
              <b>{p.name}</b> ({measureText(p)})
              <br />
              {my.product.remaining}: <b>{stockText(p)}</b>
            </span>
            <span className="flex gap-2">
              <button className="h-12 rounded-lg border-2 border-black px-4 font-bold" onClick={() => startEdit(p)}>
                {my.product.edit}
              </button>
              <button
                className="h-12 rounded-lg border-2 border-black px-4"
                onClick={() => void window.api.products.setActive(p.id, !p.isActive).then(load)}
              >
                {p.isActive ? my.product.hide : my.product.show}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
