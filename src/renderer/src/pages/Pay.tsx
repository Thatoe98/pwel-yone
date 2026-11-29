import { useEffect, useState } from 'react'
import type { CashBookSlip } from '../../../preload'
import { enterAsTab, errorMessage, fieldClass, toInt } from '../components/form'
import { PaymentNotes } from '../components/PaymentNotes'
import { kyat, methodText, serialText, today } from '../format'
import { my } from '../i18n/my'

const METHODS = ['cash', 'MAB', 'KBZ', 'AYA', 'CB']

export default function Pay(): React.JSX.Element {
  const [merchants, setMerchants] = useState<{ merchantId: number; name: string; balance: number }[]>([])
  const [merchantId, setMerchantId] = useState('')
  const [slips, setSlips] = useState<CashBookSlip[]>([])
  const [slipId, setSlipId] = useState('')
  const [date, setDate] = useState(today())
  const [voucher, setVoucher] = useState('')
  const [method, setMethod] = useState('cash')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const loadBalances = (): void => void window.api.cashBook.balances().then(setMerchants)
  useEffect(loadBalances, [])

  async function pickMerchant(id: string): Promise<void> {
    setMerchantId(id)
    setDone(false)
    setSlipId('')
    if (!id) return setSlips([])
    const list = await window.api.payments.payable(Number(id))
    setSlips(list)
    setSlipId(list[0] ? String(list[0].slipId) : '') // default: oldest unpaid
  }

  const slip = slips.find((s) => String(s.slipId) === slipId)
  const amt = toInt(amount)
  const overpaid = slip !== undefined && Number.isFinite(amt) && amt > slip.remaining

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setDone(false)
    if (!slip) return setError(my.pay.slipRequired)
    if (!Number.isFinite(amt) || amt <= 0) return setError(my.pay.amountRequired)
    setError('')
    try {
      await window.api.payments.record({
        date,
        slipId: slip.slipId,
        method,
        amount: amt,
        voucherNo: voucher.trim() || undefined,
        note
      })
      setDone(true)
      setAmount('')
      setNote('')
      setVoucher('')
      loadBalances()
      await pickMerchant(merchantId)
      setDone(true)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const balance = merchants.find((m) => String(m.merchantId) === merchantId)?.balance

  return (
    <form onKeyDown={enterAsTab} onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold">{my.pay.title}</h1>
      <label>
        {my.pay.merchant}
        <select className={fieldClass} value={merchantId} onChange={(e) => void pickMerchant(e.target.value)}>
          <option value="">{my.pay.chooseMerchant}</option>
          {merchants.map((m) => (
            <option key={m.merchantId} value={m.merchantId}>
              {m.name}
            </option>
          ))}
        </select>
      </label>

      {merchantId && (
        <>
          <p className="rounded-xl border-2 border-black bg-black p-4 text-2xl text-white">
            {my.pay.balance}: <b>{kyat(balance ?? 0)}</b>
          </p>
          <h2 className="text-xl font-bold">{my.pay.slipsToPay}</h2>
          {slips.length === 0 && (
            <p className="rounded-xl border-2 border-dashed border-gray-400 p-6 text-center text-xl text-gray-600">{my.pay.none}</p>
          )}
          {slips.map((s) => (
            <label key={s.slipId} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 border-black p-3 ${String(s.slipId) === slipId ? 'bg-blue-50 ring-4 ring-blue-700' : 'bg-white'}`}>
              <input type="radio" className="h-6 w-6" name="slip" checked={String(s.slipId) === slipId} onChange={() => setSlipId(String(s.slipId))} />
              <span>
                {my.cashBook.slipNo} <b>{serialText(s.serialNo)}</b> — {my.slip.seq} <b>{s.roundNo}</b> — {s.date} {s.vehicleNo && `— ${s.vehicleNo}`} — {my.pay.remaining}:{' '}
                <b>{kyat(s.remaining)}</b> ({my.cashBook[s.status]})
                <PaymentNotes notes={s.paymentNotes} />
              </span>
            </label>
          ))}
        </>
      )}

      {slips.length > 0 && (
        <div className="grid grid-cols-2 gap-4">
          <label>
            {my.pay.date}
            <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            {my.pay.voucher}
            <input className={fieldClass} placeholder={my.pay.voucherOptional} value={voucher} onChange={(e) => setVoucher(e.target.value)} />
          </label>
          <label>
            {my.pay.method}
            <select className={fieldClass} value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {methodText(m)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {my.pay.amount}
            <input className={fieldClass} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="col-span-2">
            {my.pay.note}
            <input className={fieldClass} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
      )}

      {overpaid && <p className="rounded-lg border-2 border-orange-700 bg-orange-50 p-3 text-lg font-bold text-orange-700">{my.pay.overpaid}</p>}
      {error && <p className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg font-bold text-red-700">{error}</p>}
      {done && <p className="rounded-lg border-2 border-green-700 bg-green-50 p-3 text-lg font-bold text-green-800">{my.pay.saved}</p>}
      {slips.length > 0 && (
        <div className="sticky bottom-0 -mx-2 border-t-2 border-black bg-stone-50 p-3">
          <button type="submit" className="h-14 w-full rounded-xl bg-black text-xl font-bold text-white">
            {my.pay.save}
          </button>
        </div>
      )}
    </form>
  )
}
