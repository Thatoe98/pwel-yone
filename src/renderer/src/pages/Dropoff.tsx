import { useEffect, useState } from 'react'
import { lineAmount } from '../../../core/slip'
import { toTicals } from '../../../core/units'
import type { Merchant, Product, UpdateDropoffResult } from '../../../preload'
import type { Go } from '../App'
import { AmountInput, amountValue, enterAsTab, errorMessage, fieldClass, toInt, WeightInput } from '../components/form'
import { draftFromRecord, emptyDraft, emptyLine, patchLine, type Creating, type DropoffDraft, type DropoffLine } from '../dropoffDraft'
import { my } from '../i18n/my'
import DropoffList from './DropoffList'

const NEW = '__new__'

interface Props {
  draft: DropoffDraft
  setDraft: React.Dispatch<React.SetStateAction<DropoffDraft>>
  onCreate: (c: NonNullable<Creating>) => void
  go: Go
}

export default function Dropoff({ draft, setDraft, onCreate, go }: Props): React.JSX.Element {
  const [merchants, setMerchants] = useState<Merchant[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [tab, setTab] = useState<'form' | 'list'>('form')
  const [updated, setUpdated] = useState<UpdateDropoffResult | null>(null)
  const { id: editingId, date, merchantId, roundNo, vehicleNo, lines, carFee, workerFee, miscFee } = draft
  const unitOf = (id: string): Product | undefined => products.find((p) => String(p.id) === id)
  const patch = (p: Partial<DropoffDraft>): void => setDraft((d) => ({ ...d, ...p }))

  useEffect(() => {
    // hidden ones too: an old drop-off being edited may still use them
    void window.api.merchants.list({ includeInactive: true }).then(setMerchants)
    void window.api.products.list(true).then(setProducts)
  }, [])

  // suggest the next ပါတ်စဉ် for a new drop-off; the user can type over it
  useEffect(() => {
    if (!merchantId || editingId !== undefined) return
    void window.api.dropoffs.nextRound(Number(merchantId)).then((next) =>
      setDraft((d) => (d.merchantId === merchantId && d.roundNo === '' ? { ...d, roundNo: next } : d))
    )
  }, [merchantId, editingId, setDraft])

  const calculated = (l: DropoffLine): number => {
    const n = (s: string): number => toInt(s) || 0
    return lineAmount({
      pricingBasis: unitOf(l.productId)?.tracksWeight ? 'weight' : 'count',
      count: n(l.count),
      weightTicals: toTicals(n(l.viss), Math.min(n(l.tical), 99)),
      price: n(l.price)
    })
  }

  async function edit(id: number): Promise<void> {
    const record = await window.api.dropoffs.get(id)
    setDraft(draftFromRecord(record))
    setError('')
    setDone(false)
    setUpdated(null)
    setTab('form')
    window.scrollTo({ top: 0 })
  }

  function newForm(): void {
    if (editingId !== undefined) setDraft(emptyDraft())
    setError('')
    setUpdated(null)
    setTab('form')
  }

  const setLine = (i: number, p: Partial<DropoffLine>): void =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? patchLine(l, p) : l)) }))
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
      price: toInt(l.price),
      hasPrice: l.price.trim() !== '',
      lotId: l.lotId,
      amount: amountValue(l.amount)
    }))
    for (const l of parsed) {
      if (!l.productId) return setError(my.dropoff.productRequired)
      if (l.count === 0 && l.viss === 0 && l.tical === 0) return setError(my.dropoff.quantityRequired)
    }
    const nums = [...fees, ...parsed.flatMap((l) => [l.count, l.viss, l.tical, l.price, l.amount ?? 0])]
    if (nums.some(Number.isNaN) || parsed.some((l) => l.tical >= 100)) return setError(my.errors.INVALID_INPUT)
    setError('')
    const data = {
      date,
      merchantId: Number(merchantId),
      roundNo,
      vehicleNo,
      carFee: fees[0],
      workerFee: fees[1],
      miscFee: fees[2],
      lines: parsed.map((l) => ({
        id: l.lotId,
        productId: l.productId,
        count: l.count,
        weightTicals: toTicals(l.viss, l.tical),
        merchantPrice: l.hasPrice ? l.price : null,
        amountOverride: l.amount
      }))
    }
    try {
      if (editingId === undefined) {
        await window.api.dropoffs.create(data)
        setDone(true)
        setDraft({ ...emptyDraft(), date })
      } else {
        const result = await window.api.dropoffs.update(editingId, data)
        setDraft(emptyDraft())
        setUpdated(result)
        setTab('list')
        window.scrollTo({ top: 0 })
      }
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const tabClass = (on: boolean): string =>
    `h-14 flex-1 rounded-xl border-2 border-black text-xl font-bold ${on ? 'bg-black text-white' : 'bg-white'}`
  const header = (
    <>
      <h1 className="text-3xl font-bold">{my.dropoff.title}</h1>
      <div className="flex gap-3">
        <button type="button" className={tabClass(tab === 'form')} onClick={() => tab !== 'form' && newForm()}>
          {editingId !== undefined && tab === 'form' ? my.dropoff.tabEdit : my.dropoff.tabNew}
        </button>
        <button type="button" className={tabClass(tab === 'list')} onClick={() => setTab('list')}>
          {my.dropoff.tabList}
        </button>
      </div>
    </>
  )

  if (tab === 'list') {
    return (
      <div className="flex flex-col gap-5">
        {header}
        {updated && (
          <div className="flex flex-col gap-3 rounded-lg border-2 border-green-700 bg-green-50 p-3">
            <p className="text-lg font-bold text-green-800">
              {updated.slipId === null ? my.dropoff.updated : my.dropoff.slipUpdated}
            </p>
            {updated.overpaid && <p className="rounded-lg bg-orange-100 p-2 font-bold text-orange-800">{my.dropoff.overpaid}</p>}
            {updated.slipId !== null && (
              <button type="button" className="h-14 rounded-xl bg-black text-xl font-bold text-white" onClick={() => go('slipPrint', updated.slipId as number)}>
                {my.slip.reprint}
              </button>
            )}
          </div>
        )}
        <DropoffList onEdit={(id) => void edit(id)} />
      </div>
    )
  }

  return (
    <form onKeyDown={enterAsTab} onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
      {header}
      {editingId !== undefined && draft.hasSlip && (
        <p className="rounded-lg border-2 border-orange-700 bg-orange-100 p-3 font-bold text-orange-800">{my.dropoff.editingSlip}</p>
      )}
      <div className="grid grid-cols-2 gap-4">
        <label>
          {my.dropoff.date}
          <input type="date" className={fieldClass} value={date} onChange={(e) => patch({ date: e.target.value })} />
        </label>
        <label>
          {my.dropoff.vehicleNo}
          <input className={fieldClass} value={vehicleNo} onChange={(e) => patch({ vehicleNo: e.target.value })} />
        </label>
        <label>
          {my.dropoff.merchant}
          <select className={fieldClass} value={merchantId} onChange={(e) => (e.target.value === NEW ? onCreate({ kind: 'merchant' }) : patch(editingId === undefined ? { merchantId: e.target.value, roundNo: '' } : { merchantId: e.target.value }))}>
            <option value="">{my.dropoff.chooseMerchant}</option>
            {merchants.filter((m) => m.isActive || String(m.id) === merchantId).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} {m.town && `— ${m.town}`}
              </option>
            ))}
            <option value={NEW}>+ {my.dropoff.newMerchant}</option>
          </select>
        </label>
        <label>
          {my.slip.seq}
          <input className={fieldClass} value={roundNo} onChange={(e) => patch({ roundNo: e.target.value })} />
        </label>
      </div>

      {lines.map((l, i) => (
        <div key={l.lotId ?? `new-${i}`} className="grid grid-cols-2 gap-4 rounded-xl border-2 border-l-8 border-black bg-white p-4">
          <label className="col-span-2">
            {my.dropoff.product}
            <select className={fieldClass} value={l.productId} onChange={(e) => (e.target.value === NEW ? onCreate({ kind: 'product', line: i }) : setLine(i, { productId: e.target.value }))}>
              <option value="">{my.dropoff.chooseProduct}</option>
              {products.filter((p) => p.isActive || String(p.id) === l.productId).map((p) => (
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
          {unitOf(l.productId)?.tracksWeight && (
            <div className="col-span-2 rounded-lg border-2 border-dashed border-gray-500 p-3">
              <p className="mb-2 font-bold">{my.dropoff.helperTitle}</p>
              <div className="grid grid-cols-2 gap-4">
                <label>
                  {my.dropoff.helperCount}
                  <input className={fieldClass} inputMode="numeric" value={l.unitCount} onChange={(e) => setLine(i, { unitCount: e.target.value })} />
                </label>
                <div>
                  {my.dropoff.unitWeight}
                  <WeightInput viss={l.unitViss} tical={l.unitTical} onViss={(v) => setLine(i, { unitViss: v })} onTical={(v) => setLine(i, { unitTical: v })} />
                </div>
              </div>
              {l.unitCount && (l.unitViss || l.unitTical) && (l.viss || l.tical) && (
                <p className="mt-2 rounded-lg bg-gray-200 p-3 font-bold">
                  {l.unitCount} × {l.unitViss || 0} {my.dropoff.viss} {l.unitTical || 0} {my.dropoff.tical} = {l.viss || 0} {my.dropoff.viss} {l.tical || 0} {my.dropoff.tical}
                </p>
              )}
            </div>
          )}
          <label className="col-span-2">
            {unitOf(l.productId) && !unitOf(l.productId)?.tracksWeight
              ? `${my.dropoff.pricePer} (${unitOf(l.productId)?.countUnit}${my.dropoff.per})`
              : my.dropoff.price}
            <input className={`${fieldClass} disabled:bg-gray-200`} inputMode="numeric" disabled={l.split} value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} />
          </label>
          {l.split ? (
            <p className="col-span-2 rounded-lg bg-orange-100 p-3 font-bold text-orange-800">{my.dropoff.splitNote}</p>
          ) : (
            <div className="col-span-2">
              {my.slip.amount}
              <AmountInput calculated={calculated(l)} value={l.amount} onChange={(v) => setLine(i, { amount: v })} />
            </div>
          )}
          {lines.length > 1 && (
            <button type="button" className="col-span-2 h-12 rounded-lg border-2 border-black font-bold" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
              {my.dropoff.removeLine}
            </button>
          )}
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
      <div className="sticky bottom-0 -mx-2 flex gap-3 border-t-2 border-black bg-stone-50 p-3">
        {editingId !== undefined && (
          <button
            type="button"
            className="h-14 rounded-xl border-2 border-black px-6 text-xl font-bold"
            onClick={() => {
              setDraft(emptyDraft())
              setError('')
              setTab('list')
            }}
          >
            {my.product.cancel}
          </button>
        )}
        <button type="submit" className="h-14 flex-1 rounded-xl bg-black text-xl font-bold text-white">
          {my.save}
        </button>
      </div>
    </form>
  )
}
