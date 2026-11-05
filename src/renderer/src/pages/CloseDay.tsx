import { useEffect, useState } from 'react'
import { errorMessage, fieldClass } from '../components/form'
import { today } from '../format'
import { my } from '../i18n/my'

type Pending = { kind: 'close' | 'reopen'; date: string } | null

export default function CloseDay(): React.JSX.Element {
  const [date, setDate] = useState(today())
  const [closed, setClosed] = useState<string[]>([])
  const [pending, setPending] = useState<Pending>(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const load = (): void => void window.api.closing.list().then(setClosed)
  useEffect(load, [])

  async function confirm(): Promise<void> {
    if (!pending) return
    try {
      if (pending.kind === 'close') {
        const r = await window.api.closing.close(pending.date)
        setError('')
        setMsg(r.backedUp ? `${my.closeDay.done} — ${my.closeDay.backedUp}` : my.closeDay.done)
        if (!r.backedUp) setError(my.closeDay.notBackedUp)
      } else {
        await window.api.closing.reopen(pending.date)
        setError('')
        setMsg(my.closeDay.done)
      }
    } catch (e) {
      setError(errorMessage(e))
      setMsg('')
    }
    setPending(null)
    load()
  }

  const isClosed = closed.includes(date)

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold">{my.closeDay.title}</h1>
      <label className="w-64">
        {my.closeDay.date}
        <input type="date" className={fieldClass} value={date} onChange={(e) => { setDate(e.target.value); setMsg('') }} />
      </label>
      <p
        className={`rounded-xl border-2 p-4 text-xl font-bold ${isClosed ? 'border-gray-700 bg-gray-200' : 'border-green-700 bg-green-50 text-green-900'}`}
      >
        {isClosed ? '🔒 ' : '🔓 '}
        {isClosed ? my.closeDay.isClosed : my.closeDay.isOpen}
      </p>

      {pending ? (
        <div className="flex flex-col gap-3 rounded-lg border-2 border-black p-4">
          <p className="text-xl font-bold">{pending.kind === 'close' ? my.closeDay.closeConfirm : my.closeDay.reopenConfirm}</p>
          <p>{pending.date}</p>
          <div className="flex gap-4">
            <button className="h-14 flex-1 rounded-xl bg-black text-xl font-bold text-white" onClick={() => void confirm()}>
              {my.closeDay.yes}
            </button>
            <button className="h-14 flex-1 rounded-xl border-2 border-black text-xl font-bold" onClick={() => setPending(null)}>
              {my.closeDay.no}
            </button>
          </div>
        </div>
      ) : isClosed ? (
        <button className="h-14 rounded-xl border-2 border-black text-xl font-bold" onClick={() => setPending({ kind: 'reopen', date })}>
          {my.closeDay.reopen}
        </button>
      ) : (
        <button className="h-14 rounded-xl bg-black text-xl font-bold text-white" onClick={() => setPending({ kind: 'close', date })}>
          {my.closeDay.close}
        </button>
      )}

      {error && <p className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg font-bold text-red-700">{error}</p>}
      {msg && <p className="rounded-lg border-2 border-green-700 bg-green-50 p-3 text-lg font-bold text-green-800">{msg}</p>}

      <h2 className="text-xl font-bold">{my.closeDay.closedDays}</h2>
      {closed.length === 0 && <p>{my.closeDay.none}</p>}
      <ul className="flex flex-wrap gap-2">
        {closed.map((d) => (
          <li key={d} className="rounded-lg border-2 border-gray-400 bg-white px-3 py-1">
            {d}
          </li>
        ))}
      </ul>
    </div>
  )
}
