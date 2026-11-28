import { useCallback, useEffect, useState } from 'react'
import { fromTicals, toTicals } from '../../../core/units'
import type { DropoffListLot, DropoffListRow } from '../../../preload'
import { errorMessage, fieldClass, toInt, WeightInput } from '../components/form'
import { qtyText, today } from '../format'
import { my } from '../i18n/my'

const button = 'h-12 rounded-lg border-2 border-black bg-white px-4 font-bold'

type Confirm = { kind: 'dropoff' | 'lot'; id: number } | null
interface Adjust {
  lotId: number
  count: string
  viss: string
  tical: string
  note: string
}

/** Past drop-offs: find by merchant + ပါတ်စဉ်, then edit, delete or correct the stock. */
export default function DropoffList({ onEdit }: { onEdit: (id: number) => void }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [round, setRound] = useState('')
  const [rows, setRows] = useState<DropoffListRow[] | null>(null)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [adjust, setAdjust] = useState<Adjust | null>(null)
  const [error, setError] = useState<{ id: number; text: string } | null>(null)

  const load = useCallback(
    () => window.api.dropoffs.list({ query, roundNo: round }).then(setRows),
    [query, round]
  )
  useEffect(() => {
    void load()
  }, [load])

  /** run an action on a drop-off card, showing its error on that card */
  async function act(dropoffId: number, action: () => Promise<unknown>): Promise<void> {
    setError(null)
    try {
      await action()
      setConfirm(null)
      setAdjust(null)
      await load()
    } catch (err) {
      setConfirm(null)
      setError({ id: dropoffId, text: errorMessage(err) })
    }
  }

  function startAdjust(l: DropoffListLot): void {
    const w = fromTicals(Math.max(l.remainingWeightTicals, 0))
    setConfirm(null)
    setError(null)
    setAdjust({
      lotId: l.lotId,
      count: String(Math.max(l.remainingCount, 0)),
      viss: String(w.viss),
      tical: String(w.ticals),
      note: ''
    })
  }

  function saveAdjust(dropoffId: number, l: DropoffListLot, a: Adjust): void {
    const count = l.tracksCount ? toInt(a.count) : Math.max(l.remainingCount, 0)
    const viss = toInt(a.viss)
    const tical = toInt(a.tical)
    if ([count, viss, tical].some(Number.isNaN) || tical >= 100) {
      return setError({ id: dropoffId, text: my.errors.INVALID_INPUT })
    }
    const weightTicals = l.tracksWeight ? toTicals(viss, tical) : Math.max(l.remainingWeightTicals, 0)
    void act(dropoffId, () =>
      window.api.stock.adjust({ lotId: l.lotId, date: today(), count, weightTicals, note: a.note })
    )
  }

  const confirmBox = (text: string, dropoffId: number, yes: () => Promise<unknown>): React.JSX.Element => (
    <div className="flex flex-col gap-3 rounded-lg border-2 border-red-700 bg-red-50 p-3">
      <p className="font-bold">{text}</p>
      <div className="flex gap-4">
        <button type="button" className="h-12 rounded-lg bg-red-700 px-6 font-bold text-white" onClick={() => void act(dropoffId, yes)}>
          {my.dropoffList.yesDelete}
        </button>
        <button type="button" className={button} onClick={() => setConfirm(null)}>
          {my.dropoffList.no}
        </button>
      </div>
    </div>
  )

  const statusText = (s: DropoffListRow['status']): string =>
    s === 'waiting' ? my.sales.slipNotIssued : `${my.sales.slipIssued} — ${my.cashBook[s]}`

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-4">
        <label className="col-span-2">
          {my.dropoffList.searchMerchant}
          <input className={fieldClass} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        </label>
        <label>
          {my.slip.seq}
          <input className={fieldClass} value={round} onChange={(e) => setRound(e.target.value)} />
        </label>
      </div>

      {rows?.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-gray-400 p-6 text-center text-xl text-gray-600">{my.dropoffList.empty}</p>
      )}

      {rows?.map((d) => (
        <div key={d.id} className="flex flex-col gap-3 rounded-xl border-2 border-l-8 border-black bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xl">
              <b>{d.merchantName}</b>
              {d.roundNo && (
                <>
                  {' '}— {my.slip.seq} <b>{d.roundNo}</b>
                </>
              )}
              <br />
              <span className="text-lg">
                {d.date}
                {d.vehicleNo && ` — ${d.vehicleNo}`}
              </span>
            </p>
            <span
              className={`rounded-full border-2 px-3 py-1 ${d.status === 'waiting' ? 'border-orange-700 bg-orange-100 text-orange-800' : 'border-green-800 text-green-800'}`}
            >
              {statusText(d.status)}
            </span>
          </div>
          <div className="flex gap-3">
            <button type="button" className={button} onClick={() => onEdit(d.id)}>
              {my.product.edit}
            </button>
            <button type="button" className={button} onClick={() => setConfirm({ kind: 'dropoff', id: d.id })}>
              {my.dropoffList.delete}
            </button>
          </div>
          {confirm?.kind === 'dropoff' &&
            confirm.id === d.id &&
            confirmBox(my.dropoffList.deleteConfirm, d.id, () => window.api.dropoffs.delete(d.id))}

          <ul className="flex flex-col gap-3">
            {d.lots.map((l) => (
              <li key={l.lotId} className="flex flex-col gap-2 border-t-2 border-gray-300 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className={l.hidden ? 'text-gray-500' : ''}>
                    <b>{l.productName}</b>
                    {l.hidden && ` (${my.dropoffList.hidden})`}
                    <br />
                    {my.reports.received}: {qtyText(l.count, l.weightTicals, l.countUnit)}
                    <br />
                    {my.product.remaining}:{' '}
                    <b>{qtyText(l.remainingCount, l.remainingWeightTicals, l.countUnit) || my.product.noStock}</b>
                  </p>
                  <span className="flex gap-2">
                    <button type="button" className={button} onClick={() => startAdjust(l)}>
                      {my.dropoffList.adjust}
                    </button>
                    <button type="button" className={button} onClick={() => void act(d.id, () => window.api.stock.setHidden(l.lotId, !l.hidden))}>
                      {l.hidden ? my.product.show : my.product.hide}
                    </button>
                    <button type="button" className={button} onClick={() => setConfirm({ kind: 'lot', id: l.lotId })}>
                      {my.dropoffList.delete}
                    </button>
                  </span>
                </div>
                {confirm?.kind === 'lot' &&
                  confirm.id === l.lotId &&
                  confirmBox(my.dropoffList.deleteLotConfirm, d.id, () => window.api.stock.deleteLot(l.lotId))}
                {adjust?.lotId === l.lotId && (
                  <form
                    className="flex flex-col gap-3 rounded-lg border-2 border-black bg-stone-50 p-3"
                    onSubmit={(e) => {
                      e.preventDefault()
                      saveAdjust(d.id, l, adjust)
                    }}
                  >
                    <p className="font-bold">{my.dropoffList.adjustTitle}</p>
                    <p>{my.dropoffList.adjustHint}</p>
                    {l.tracksCount && (
                      <label>
                        {my.dropoff.count} ({l.countUnit})
                        <input className={fieldClass} inputMode="numeric" autoFocus value={adjust.count} onChange={(e) => setAdjust({ ...adjust, count: e.target.value })} />
                      </label>
                    )}
                    {l.tracksWeight && (
                      <WeightInput
                        viss={adjust.viss}
                        tical={adjust.tical}
                        onViss={(v) => setAdjust({ ...adjust, viss: v })}
                        onTical={(v) => setAdjust({ ...adjust, tical: v })}
                      />
                    )}
                    <label>
                      {my.pay.note}
                      <input className={fieldClass} value={adjust.note} onChange={(e) => setAdjust({ ...adjust, note: e.target.value })} />
                    </label>
                    <div className="flex gap-4">
                      <button type="submit" className="h-12 flex-1 rounded-lg bg-black font-bold text-white">
                        {my.save}
                      </button>
                      <button type="button" className={button} onClick={() => setAdjust(null)}>
                        {my.product.cancel}
                      </button>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
          {error?.id === d.id && <p className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg font-bold text-red-700">{error.text}</p>}
        </div>
      ))}
    </div>
  )
}
