import { useEffect, useState } from 'react'
import type { BusinessSettings } from '../../../preload'
import { enterAsTab, fieldClass } from '../components/form'
import { my } from '../i18n/my'

export default function Settings(): React.JSX.Element {
  const [s, setS] = useState<BusinessSettings>({ businessName: '', businessAddress: '', businessPhone: '' })
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    void window.api.settings.get().then(setS)
  }, [])
  const set = (patch: Partial<BusinessSettings>): void => {
    setSaved(false)
    setS((x) => ({ ...x, ...patch }))
  }
  return (
    <form
      onKeyDown={enterAsTab}
      onSubmit={(e) => {
        e.preventDefault()
        void window.api.settings.save(s).then(() => setSaved(true))
      }}
      className="flex flex-col gap-4"
    >
      <h1 className="text-3xl font-bold">{my.settings.title}</h1>
      <label>
        {my.settings.businessName}
        <input className={fieldClass} value={s.businessName} onChange={(e) => set({ businessName: e.target.value })} />
      </label>
      <label>
        {my.settings.address}
        <input className={fieldClass} value={s.businessAddress} onChange={(e) => set({ businessAddress: e.target.value })} />
      </label>
      <label>
        {my.settings.phone}
        <input className={fieldClass} value={s.businessPhone} onChange={(e) => set({ businessPhone: e.target.value })} />
      </label>
      {saved && <p className="rounded-lg border-2 border-green-700 bg-green-50 p-3 text-lg font-bold text-green-800">{my.settings.saved}</p>}
      <button type="submit" className="h-14 rounded-xl bg-black text-xl font-bold text-white">
        {my.save}
      </button>
    </form>
  )
}
