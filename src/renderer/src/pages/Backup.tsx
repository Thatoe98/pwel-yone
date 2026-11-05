import { useEffect, useState } from 'react'
import { errorMessage } from '../components/form'
import { my } from '../i18n/my'

interface Item {
  name: string
  createdAt: string
  size: number
}
interface Picked {
  fileName: string
  valid: boolean
  createdAt: string | null
}

const when = (iso: string | null): string => (iso ? new Date(iso).toLocaleString('en-GB') : '')
const mb = (n: number): string => `${(n / 1_048_576).toFixed(1)} MB`
const btn = 'h-14 rounded-xl border-2 border-black px-4 text-xl font-bold'

export default function Backup(): React.JSX.Element {
  const [items, setItems] = useState<Item[]>([])
  const [picked, setPicked] = useState<Picked | null>(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const load = (): void => void window.api.backup.list().then(setItems)
  useEffect(load, [])

  async function run(fn: () => Promise<void>): Promise<void> {
    setMsg('')
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const toFolder = (): Promise<void> =>
    run(async () => {
      const r = await window.api.backup.toFolder()
      if (r) setMsg(`${my.backup.savedTo}: ${r.path}`)
    })

  const support = (): Promise<void> =>
    run(async () => {
      const r = await window.api.backup.support()
      if (r) setMsg(`${my.backup.savedTo}: ${r.path}`)
    })

  const inspect = (name?: string): Promise<void> =>
    run(async () => {
      const r = await window.api.backup.inspect(name)
      setPicked(r)
      if (r && !r.valid) setError(my.backup.invalid)
    })

  const restore = (): Promise<void> =>
    run(async () => {
      const ok = await window.api.backup.restore()
      if (!ok) setError(my.backup.failed)
    })

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold">{my.backup.title}</h1>

      <button className="h-14 rounded-xl bg-black text-xl font-bold text-white" onClick={() => void toFolder()}>
        {my.backup.toFolder}
      </button>
      <p className="-mt-3">{my.backup.toFolderHint}</p>

      <button className={btn} onClick={() => void support()}>
        {my.backup.support}
      </button>
      <p className="-mt-3">{my.backup.supportHint}</p>

      {msg && <p className="rounded-lg border-2 border-green-700 bg-green-50 p-3 text-lg font-bold text-green-800">{msg}</p>}
      {error && <p className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg font-bold text-red-700">{error}</p>}

      <h2 className="mt-4 text-2xl font-bold">{my.backup.restoreTitle}</h2>

      {picked?.valid ? (
        <div className="flex flex-col gap-3 rounded-xl border-4 border-red-700 bg-red-50 p-4">
          <p className="text-lg font-bold">{my.backup.confirm}</p>
          <p>
            {my.backup.backupDate}: <b>{when(picked.createdAt)}</b> ({picked.fileName})
          </p>
          <div className="flex gap-4">
            <button className="h-14 flex-1 rounded-xl bg-black text-xl font-bold text-white" onClick={() => void restore()}>
              {my.backup.yes}
            </button>
            <button className="h-14 flex-1 rounded-xl border-2 border-black text-xl font-bold" onClick={() => setPicked(null)}>
              {my.backup.no}
            </button>
          </div>
        </div>
      ) : (
        <>
          <button className={btn} onClick={() => void inspect(undefined)}>
            {my.backup.pick}
          </button>
          <h3 className="text-xl font-bold">{my.backup.autoList}</h3>
          {items.length === 0 && (
            <p className="rounded-xl border-2 border-dashed border-gray-400 p-6 text-center text-xl text-gray-600">{my.backup.none}</p>
          )}
          <ul className="flex flex-col gap-2">
            {items.map((b) => (
              <li key={b.name} className="flex items-center justify-between gap-3 rounded-xl border-2 border-gray-400 bg-white p-3">
                <span>
                  {when(b.createdAt)} — {mb(b.size)}
                </span>
                <button className="h-12 rounded-lg border-2 border-black px-4 font-bold" onClick={() => void inspect(b.name)}>
                  {my.backup.use}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
