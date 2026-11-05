import { useCallback, useEffect, useState } from 'react'
import { my } from '../i18n/my'
import type { Merchant } from '../../../preload'

const field = 'h-12 w-full rounded-lg border-2 border-black px-3'

export default function Merchants({ onCreated }: { onCreated?: (id: number) => void }): React.JSX.Element {
  const [list, setList] = useState<Merchant[]>([])
  const [query, setQuery] = useState('')
  const [name, setName] = useState('')
  const [town, setTown] = useState('')
  const [phone, setPhone] = useState('')
  const [commission, setCommission] = useState('5')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setList(await window.api.merchants.list({ query, includeInactive: true }))
  }, [query])
  useEffect(() => {
    void load()
  }, [load])

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!name.trim()) {
      setError(my.merchant.nameRequired)
      return
    }
    setError('')
    const pct = Number(commission)
    const id = await window.api.merchants.create({
      name: name.trim(),
      town,
      phone,
      commissionBp: Number.isFinite(pct) ? Math.round(pct * 100) : 500
    })
    setName('')
    setTown('')
    setPhone('')
    if (onCreated) return onCreated(id)
    await load()
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">{my.merchant.title}</h1>
      <form onSubmit={(e) => void submit(e)} className="grid grid-cols-2 gap-4 rounded-xl border-2 border-black bg-white p-4">
        <label>
          {my.merchant.name}
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          {error && <span className="mt-1 block font-bold text-red-700">{error}</span>}
        </label>
        <label>
          {my.merchant.town}
          <input className={field} value={town} onChange={(e) => setTown(e.target.value)} />
        </label>
        <label>
          {my.merchant.phone}
          <input className={field} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label>
          {my.merchant.commission}
          <input
            className={field}
            inputMode="decimal"
            value={commission}
            onChange={(e) => setCommission(e.target.value)}
          />
        </label>
        <button type="submit" className="col-span-2 h-14 rounded-xl bg-black text-xl font-bold text-white">
          {my.save}
        </button>
      </form>

      <input
        className={field}
        placeholder={my.search}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {list.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-gray-400 p-6 text-center text-xl text-gray-600">{my.merchant.empty}</p>
      )}
      <ul className="flex flex-col gap-2">
        {list.map((m) => (
          <li key={m.id} className="flex items-center justify-between rounded-xl border-2 border-gray-400 bg-white p-3">
            <span className={m.isActive ? '' : 'text-gray-500'}>
              <b>{m.name}</b> {m.town && `— ${m.town}`} {m.phone && `— ${m.phone}`}
              {!m.isActive && ` (${my.merchant.inactive})`}
            </span>
            <button
              className="h-12 rounded-lg border-2 border-black px-4"
              onClick={() => void window.api.merchants.setActive(m.id, !m.isActive).then(load)}
            >
              {m.isActive ? my.merchant.deactivate : my.merchant.activate}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
