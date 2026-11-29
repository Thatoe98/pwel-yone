import { useEffect, useState } from 'react'
import type { CashBook as Book } from '../../../preload'
import { fieldClass, toInt } from '../components/form'
import { kyat, methodText, serialText } from '../format'
import { my } from '../i18n/my'

const cell = 'border border-black p-1.5'

export default function CashBook(): React.JSX.Element {
  const [merchants, setMerchants] = useState<{ merchantId: number; name: string }[]>([])
  const [merchantId, setMerchantId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [book, setBook] = useState<Book | null>(null)

  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ slipId: number } | null>(null)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    void window.api.cashBook.balances().then(setMerchants)
  }, [])
  useEffect(() => {
    if (found) document.getElementById(`slip-${found.slipId}`)?.scrollIntoView({ block: 'center' })
  }, [book, found])
  useEffect(() => {
    if (!merchantId) return setBook(null)
    void window.api.cashBook
      .get(Number(merchantId), { from: from || undefined, to: to || undefined })
      .then(setBook)
  }, [merchantId, from, to])

  async function search(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    const serialNo = toInt(query)
    const hit = serialNo > 0 ? await window.api.slips.findBySerial(serialNo) : null
    setNotFound(!hit)
    setFound(hit)
    if (!hit) return
    setFrom('')
    setTo('')
    setMerchantId(String(hit.merchantId))
  }
  // screen only: the highlight must not appear on paper
  const mark = (slipId: number): string => (found?.slipId === slipId ? 'bg-yellow-200 print:bg-transparent' : '')

  return (
    <div className="flex flex-col gap-4">
      <div className="no-print flex flex-col gap-4">
        <h1 className="text-3xl font-bold">{my.cashBook.title}</h1>
        <form onSubmit={(e) => void search(e)} className="flex gap-3">
          <input className={`${fieldClass} min-w-0`} inputMode="numeric" aria-label={my.cashBook.search} placeholder={my.cashBook.search} value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="submit" className="h-12 shrink-0 rounded-lg border-2 border-black px-6 font-bold">
            {my.search}
          </button>
        </form>
        {notFound && <p className="font-bold text-red-700">{my.cashBook.notFound}</p>}
        <select
          className={fieldClass}
          value={merchantId}
          onChange={(e) => {
            setMerchantId(e.target.value)
            setFound(null)
            setNotFound(false)
          }}
        >
          <option value="">{my.pay.chooseMerchant}</option>
          {/* a searched slip may belong to a merchant who is no longer in the list */}
          {merchantId && !merchants.some((m) => String(m.merchantId) === merchantId) && (
            <option value={merchantId}>{book?.merchantName}</option>
          )}
          {merchants.map((m) => (
            <option key={m.merchantId} value={m.merchantId}>
              {m.name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-3">
          <input type="date" className={fieldClass} value={from} onChange={(e) => setFrom(e.target.value)} />
          {my.cashBook.from}
          <input type="date" className={fieldClass} value={to} onChange={(e) => setTo(e.target.value)} />
          {my.cashBook.to}
        </div>
        {!book && (
          <p className="rounded-xl border-2 border-dashed border-gray-400 p-6 text-center text-xl text-gray-600">
            {my.pay.chooseMerchant}
          </p>
        )}
        {book && (
          <div
            className={`rounded-xl border-2 border-black p-4 text-2xl font-bold ${book.balance > 0 ? 'bg-black text-white' : 'bg-green-50 text-green-900'}`}
          >
            {my.cashBook.balance}: {kyat(book.balance)} {my.slip.kyat}
          </div>
        )}
        {book && (
          <button className="h-14 rounded-xl bg-black text-xl font-bold text-white" onClick={() => window.print()}>
            {my.slip.print}
          </button>
        )}
      </div>

      {book && (
        <section className="cashbook-sheet">
          <header className="mb-3 text-center">
            <div className="text-xl font-bold">{book.header.businessName}</div>
            <div>
              {book.header.businessAddress} {book.header.businessPhone}
            </div>
            <div className="text-lg font-bold">
              {my.cashBook.title} — {book.merchantName} {book.merchantTown && `(${book.merchantTown})`}
            </div>
            {(from || to) && (
              <div>
                {from} {my.cashBook.from} {to} {my.cashBook.to}
              </div>
            )}
          </header>
          <div className="grid grid-cols-2 gap-4">
            <table className="w-full border-collapse self-start">
              <caption className="mb-1 text-left font-bold">{my.cashBook.slipsSide}</caption>
              <thead>
                <tr>
                  {[my.pay.date, my.cashBook.slipNo, my.slip.vehicleNo, my.pay.amount].map((h) => (
                    <th key={h} className={`${cell} bg-gray-200`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {book.slips.map((s) => (
                  <tr key={s.slipId} id={`slip-${s.slipId}`} className={`${mark(s.slipId)} ${s.voided ? 'text-gray-500 line-through' : ''}`}>
                    <td className={cell}>{s.date}</td>
                    <td className={cell}>{serialText(s.serialNo)}</td>
                    <td className={cell}>{s.vehicleNo}</td>
                    <td className={`${cell} text-right`}>
                      {kyat(s.net)}
                      {!s.voided && <div className="no-line-through text-xs">{my.cashBook[s.status]}</div>}
                      {s.voided && <div className="text-xs">{my.cashBook.voided}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold">
                  <td className={cell} colSpan={3}>
                    {my.cashBook.total}
                  </td>
                  <td className={`${cell} text-right`}>{kyat(book.slipsTotal)}</td>
                </tr>
              </tfoot>
            </table>

            <table className="w-full border-collapse self-start">
              <caption className="mb-1 text-left font-bold">{my.cashBook.paymentsSide}</caption>
              <thead>
                <tr>
                  {[my.pay.date, my.cashBook.voucherNo, my.cashBook.form, my.pay.note, my.pay.amount].map((h) => (
                    <th key={h} className={`${cell} bg-gray-200`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {book.payments.map((p) => (
                  <tr key={p.paymentId} className={`${mark(p.slipId)} ${p.voided ? 'text-gray-500 line-through' : ''}`}>
                    <td className={cell}>{p.date}</td>
                    <td className={cell}>{p.voucherNo}</td>
                    <td className={cell}>{methodText(p.method)}</td>
                    <td className={`${cell} break-words`}>{p.note}</td>
                    <td className={`${cell} text-right`}>{kyat(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold">
                  <td className={cell} colSpan={4}>
                    {my.cashBook.total}
                  </td>
                  <td className={`${cell} text-right`}>{kyat(book.paymentsTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-4 text-right text-xl font-bold">
            {my.cashBook.balance}: {kyat(book.balance)} {my.slip.kyat}
          </p>
          <p className="mt-2 text-right text-sm">
            {my.cashBook.printedAt}: {new Date().toLocaleString('en-GB')}
          </p>
        </section>
      )}
    </div>
  )
}
