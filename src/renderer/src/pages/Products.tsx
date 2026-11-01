import { useCallback, useEffect, useState } from 'react'
import { my } from '../i18n/my'
import type { Product } from '../../../preload'

const field = 'h-12 w-full rounded-lg border-2 border-black px-3'

export default function Products({ onCreated }: { onCreated?: (id: number) => void }): React.JSX.Element {
  const [list, setList] = useState<Product[]>([])
  const [name, setName] = useState('')
  const [tracksCount, setTracksCount] = useState(true)
  const [tracksWeight, setTracksWeight] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => setList(await window.api.products.list()), [])
  useEffect(() => {
    void load()
  }, [load])

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!name.trim()) {
      setError(my.product.nameRequired)
      return
    }
    setError('')
    const id = await window.api.products.create({ name: name.trim(), tracksCount, tracksWeight })
    setName('')
    if (onCreated) return onCreated(id)
    await load()
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">{my.product.title}</h1>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 rounded-xl border-2 border-black p-4">
        <label>
          {my.product.name}
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          {error && <span className="font-bold text-red-700">{error}</span>}
        </label>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="h-6 w-6" checked={tracksCount} onChange={(e) => setTracksCount(e.target.checked)} />
          {my.product.tracksCount}
        </label>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="h-6 w-6" checked={tracksWeight} onChange={(e) => setTracksWeight(e.target.checked)} />
          {my.product.tracksWeight}
        </label>
        <button type="submit" className="h-14 rounded-xl bg-black text-xl font-bold text-white">
          {my.save}
        </button>
      </form>
      <ul className="flex flex-col gap-2">
        {list.map((p) => (
          <li key={p.id} className="rounded-lg border-2 border-gray-400 p-3 font-bold">
            {p.name}
          </li>
        ))}
      </ul>
    </div>
  )
}
