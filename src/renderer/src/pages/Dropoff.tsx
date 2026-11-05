import { useEffect, useState } from 'react'
import type { Merchant, Product } from '../../../preload'
import { enterAsTab, errorMessage, fieldClass, toInt, WeightInput } from '../components/form'
import { emptyDraft, emptyLine, type Creating, type DropoffDraft, type DropoffLine } from '../dropoffDraft'
import { my } from '../i18n/my'

const NEW = '__new__'

interface Props {
  draft: DropoffDraft
  setDraft: React.Dispatch<React.SetStateAction<DropoffDraft>>
  onCreate: (c: NonNullable<Creating>) => void
}

export default function Dropoff({ draft, setDraft, onCreate }: Props): React.JSX.Element {
  const [merchants, setMerchants] = useState<Merchant[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const { date, merchantId, vehicleNo, lines, carFee, workerFee, miscFee } = draft
  const unitOf = (id: string): Product | undefined => products.find((p) => String(p.id) === id)
  const patch = (p: Partial<DropoffDraft>): void => setDraft((d) => ({ ...d, ...p }))

  useEffect(() => {
    void window.api.merchants.list().then(setMerchants)
    void window.api.products.list().then(setProducts)
  }, [])

  const setLine = (i: number, p: Partial<DropoffLine>): void =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) }))
  const setLines = (f: (ls: DropoffLine[]) => DropoffLine[]): void => setDraft((d) => ({ ...d, lines: f(d.lines) }))

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setDone(false)
    if (!merchantId) return setError(my.dropoff.merchantRequired)
    const fees = [toInt(carFee), toInt(workerFee), toInt(miscFee)]
    const parsed = lines.map((l) => ({
      productId: Number(l.productId),
      // ignore boxes the chosen product does not use
      count: unitOf(l.productId)?.tracksCount === false ? 0 : toInt(l.count),
      viss: unitOf(l.productId)?.tracksWeight === false ? 0 : toInt(l.viss),
      tical: unitOf(l.productId)?.tracksWeight === false ? 0 : toInt(l.tical),
      price: toInt(l.price)
    }))
    for (const l of parsed) {
      if (!l.productId) return setError(my.dropoff.productRequired)
      if (l.count === 0 && l.viss === 0 && l.tical === 0) return setError(my.dropoff.quantityRequired)
    }
    const nums = [...fees, ...parsed.flatMap((l) => [l.count, l.viss, l.tical, l.price])]
    if (nums.some(Number.isNaN) || parsed.some((l) => l.tical >= 100)) return setError(my.errors.INVALID_INPUT)
    setError('')
    try {
      await window.api.dropoffs.create({
        date,
        merchantId: Number(merchantId),
        vehicleNo,
        carFee: fees[0],
        workerFee: fees[1],
        miscFee: fees[2],
        lines: parsed.map((l) => ({
          productId: l.productId,
          count: l.count,
          weightTicals: l.viss * 100 + l.tical,
          merchantPrice: l.price > 0 ? l.price : null
        }))
      })
      setDone(true)
      setDraft({ ...emptyDraft(), date })
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <form onKeyDown={enterAsTab} onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold">{my.dropoff.title}</h1>
      <div className="grid grid-cols-2 gap-4">
        <label>
          {my.dropoff.date}
          <input type="date" className={fieldClass} value={date} onChange={(e) => patch({ date: e.target.value })} />
        </label>
        <label>
          {my.dropoff.vehicleNo}
          <input className={fieldClass} value={vehicleNo} onChange={(e) => patch({ vehicleNo: e.target.value })} />
        </label>
        <label className="col-span-2">
          {my.dropoff.merchant}
          <select className={fieldClass} value={merchantId} onChange={(e) => (e.target.value === NEW ? onCreate({ kind: 'merchant' }) : patch({ merchantId: e.target.value }))}>
            <option value="">{my.dropoff.chooseMerchant}</option>
            {merchants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} {m.town && `— ${m.town}`}
              </option>
            ))}
            <option value={NEW}>+ {my.dropoff.newMerchant}</option>
          </select>
        </label>
      </div>

      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-2 gap-4 rounded-xl border-2 border-l-8 border-black bg-white p-4">
          <label className="col-span-2">
            {my.dropoff.product}
            <select className={fieldClass} value={l.productId} onChange={(e) => (e.target.value === NEW ? onCreate({ kind: 'product', line: i }) : setLine(i, { productId: e.target.value }))}>
              <option value="">{my.dropoff.chooseProduct}</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value={NEW}>+ {my.dropoff.newProduct}</option>
            </select>
          </label>
          {unitOf(l.productId)?.tracksCount && (
            <label>
              {my.dropoff.count} ({unitOf(l.productId)?.countUnit ?? my.dropoff.count})
              <input className={fieldClass} inputMode="numeric" value={l.count} onChange={(e) => setLine(i, { count: e.target.value })} />
            </label>
          )}
          {unitOf(l.productId)?.tracksWeight && (
            <div>
              {my.dropoff.viss} / {my.dropoff.tical}
              <WeightInput viss={l.viss} tical={l.tical} onViss={(v) => setLine(i, { viss: v })} onTical={(v) => setLine(i, { tical: v })} />
            </div>
          )}
          <label className="col-span-2">
            {unitOf(l.productId) && !unitOf(l.productId)?.tracksWeight
              ? `${my.dropoff.pricePer} (${unitOf(l.productId)?.countUnit}${my.dropoff.per})`
              : my.dropoff.price}
            <input className={fieldClass} inputMode="numeric" value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} />
          </label>
        </div>
      ))}
      <button type="button" className="h-12 rounded-lg border-2 border-black font-bold" onClick={() => setLines((ls) => [...ls, emptyLine()])}>
        + {my.dropoff.addLine}
      </button>

      <div className="grid grid-cols-3 gap-4">
        <label>
          {my.dropoff.carFee}
          <input className={fieldClass} inputMode="numeric" value={carFee} onChange={(e) => patch({ carFee: e.target.value })} />
        </label>
        <label>
          {my.dropoff.workerFee}
          <input className={fieldClass} inputMode="numeric" value={workerFee} onChange={(e) => patch({ workerFee: e.target.value })} />
        </label>
        <label>
          {my.dropoff.miscFee}
          <input className={fieldClass} inputMode="numeric" value={miscFee} onChange={(e) => patch({ miscFee: e.target.value })} />
        </label>
      </div>

      {error && <p className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg font-bold text-red-700">{error}</p>}
      {done && <p className="rounded-lg border-2 border-green-700 bg-green-50 p-3 text-lg font-bold text-green-800">{my.dropoff.saved}</p>}
      <div className="sticky bottom-0 -mx-2 border-t-2 border-black bg-stone-50 p-3">
        <button type="submit" className="h-14 w-full rounded-xl bg-black text-xl font-bold text-white">
          {my.save}
        </button>
      </div>
    </form>
  )
}
