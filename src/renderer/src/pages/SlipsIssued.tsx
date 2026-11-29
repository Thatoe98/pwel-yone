import { useCallback, useEffect, useState } from 'react'
import type { Merchant, SlipListRow } from '../../../preload'
import type { Go } from '../App'
import { errorMessage } from '../components/form'
import { PaymentNotes } from '../components/PaymentNotes'
import { kyat, serialText } from '../format'
import { my } from '../i18n/my'

const field = 'h-12 w-full rounded-lg border-2 border-black px-3'

/** Issued slips: reprint, or void with a reason (voided slips stay visible, crossed out). */
export default function SlipsIssued({ go }: { go: Go }): React.JSX.Element {
  const [merchants, setMerchants] = useState<Merchant[]>([])
  const [merchantId, setMerchantId] = useState('')
  const [rows, setRows] = useState<SlipListRow[]>([])
  const [voidingId, setVoidingId] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setRows(await window.api.slips.list(merchantId ? Number(merchantId) : undefined))
  }, [merchantId])
  useEffect(() => {
    void window.api.merchants.list({ includeInactive: true }).then(setMerchants)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  async function confirmVoid(id: number): Promise<void> {
    if (!reason.trim()) {
      setError(my.slip.voidReasonRequired)
      return
    }
    try {
      await window.api.slips.void(id, reason.trim())
      setVoidingId(null)
      setReason('')
      setError('')
      await load()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-bold">{my.slip.issuedTitle}</h1>
      <select className={field} value={merchantId} onChange={(e) => setMerchantId(e.target.value)}>
        <option value="">{my.slip.allMerchants}</option>
        {merchants.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      {rows.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-gray-400 p-6 text-center text-xl text-gray-600">{my.slip.issuedEmpty}</p>
      )}
      {rows.map((r) => (
        <div key={r.id} className="flex flex-col gap-3 rounded-xl border-2 border-black bg-white p-4">
          <div className={`flex flex-wrap items-baseline justify-between gap-2 text-xl ${r.voided ? 'text-gray-500 line-through' : ''}`}>
            <span>
              <b>{serialText(r.serialNo)}</b> — {r.merchantName} ({my.slip.seq} {r.roundNo}) — {r.date}
              {r.vehicleNo && ` — ${r.vehicleNo}`}
            </span>
            <span>
              {my.slip.net}: <b>{kyat(r.net)}</b> {my.slip.kyat}
            </span>
          </div>
          {r.voided ? (
            <p className="font-bold text-red-700">
              {my.slip.voided} — {r.voidReason}
            </p>
          ) : (
            <p>
              <span
                className={`mr-2 rounded-full border-2 px-3 py-1 text-base font-bold ${r.status === 'paid' ? 'border-green-800 bg-green-50 text-green-800' : r.status === 'unpaid' ? 'border-orange-700 bg-orange-100 text-orange-800' : 'border-blue-800 bg-blue-50 text-blue-800'}`}
              >
                {my.cashBook[r.status]}
              </span>
              {my.slip.paidSoFar}: <b>{kyat(r.paid)}</b> {my.slip.kyat}
            </p>
          )}
          <PaymentNotes notes={r.paymentNotes} />
          {!r.voided && voidingId !== r.id && (
            <div className="flex gap-3">
              <button
                className="h-12 flex-1 rounded-lg border-2 border-black px-4 font-bold"
                onClick={() => go('slipPrint', r.id)}
              >
                {my.slip.reprint}
              </button>
              <button
                className="h-12 rounded-lg border-2 border-red-700 px-4 font-bold text-red-700"
                onClick={() => {
                  setVoidingId(r.id)
                  setReason('')
                  setError('')
                }}
              >
                {my.slip.voidBtn}
              </button>
            </div>
          )}
          {voidingId === r.id && (
            <div className="flex flex-col gap-3 rounded-lg border-2 border-red-700 p-3">
              <p className="font-bold">{my.slip.voidConfirm}</p>
              <label>
                {my.slip.voidReason}
                <input className={field} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
              </label>
              {error && <span className="font-bold text-red-700">{error}</span>}
              <div className="flex gap-3">
                <button
                  className="h-12 flex-1 rounded-lg bg-red-700 px-4 font-bold text-white"
                  onClick={() => void confirmVoid(r.id)}
                >
                  {my.slip.voidYes}
                </button>
                <button className="h-12 rounded-lg border-2 border-black px-4 font-bold" onClick={() => setVoidingId(null)}>
                  {my.slip.voidNo}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
