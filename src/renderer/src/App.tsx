import { useState } from 'react'
import { emptyDraft, type Creating, type DropoffDraft } from './dropoffDraft'
import { my } from './i18n/my'
import CashBook from './pages/CashBook'
import Dropoff from './pages/Dropoff'
import Guide, { guideSeen } from './pages/Guide'
import Home from './pages/Home'
import Merchants from './pages/Merchants'
import Pay from './pages/Pay'
import Products from './pages/Products'
import Backup from './pages/Backup'
import CloseDay from './pages/CloseDay'
import Reports from './pages/Reports'
import Sales from './pages/Sales'
import Settings from './pages/Settings'
import SlipForm from './pages/SlipForm'
import SlipPrint from './pages/SlipPrint'
import SlipsIssued from './pages/SlipsIssued'
import SlipsWaiting from './pages/SlipsWaiting'

export type Page =
  | 'home'
  | 'dropoff'
  | 'merchants'
  | 'products'
  | 'slips'
  | 'slipForm'
  | 'slipPrint'
  | 'slipsIssued'
  | 'pay'
  | 'cashBook'
  | 'settings'
  | 'sales'
  | 'reports'
  | 'closeDay'
  | 'backup'
  | 'guide'
export type Go = (p: Page, id?: number) => void

export default function App(): React.JSX.Element {
  const [route, setRoute] = useState<{ page: Page; id?: number }>({ page: guideSeen() ? 'home' : 'guide' })
  const [draft, setDraft] = useState<DropoffDraft>(emptyDraft)
  const [creating, setCreating] = useState<Creating>(null)
  const go: Go = (page, id) => {
    // leaving an unsaved edit drops it, so the next visit starts a new drop-off
    if (page === 'home' && draft.id !== undefined) setDraft(emptyDraft())
    setRoute({ page, id })
  }

  // the drop-off form sent the user here to add a merchant/product: fill the field and go back
  const created = (kind: 'merchant' | 'product') => (newId: number): void => {
    if (creating?.kind !== kind) return
    setDraft((d) =>
      creating.kind === 'merchant'
        ? { ...d, merchantId: String(newId) }
        : { ...d, lines: d.lines.map((l, j) => (j === creating.line ? { ...l, productId: String(newId) } : l)) }
    )
    setCreating(null)
    go('dropoff')
  }
  const { page, id } = route
  if (page === 'home') return <Home go={go} />
  if (page === 'guide') return <Guide go={go} />
  return (
    <div className="page-enter mx-auto flex min-h-screen max-w-4xl flex-col p-6">
      <button
        className="no-print mb-4 h-12 w-40 self-start rounded-lg border-2 border-black bg-white px-4 font-bold"
        onClick={() => {
          if (creating) {
            setCreating(null)
            go('dropoff')
          } else go(page === 'slipForm' || page === 'slipsIssued' ? 'slips' : page === 'slipPrint' ? 'slipsIssued' : 'home')
        }}
      >
        ← {my.back}
      </button>
      {page === 'dropoff' && (
        <Dropoff
          go={go}
          draft={draft}
          setDraft={setDraft}
          onCreate={(c) => {
            setCreating(c)
            go(c.kind === 'merchant' ? 'merchants' : 'products')
          }}
        />
      )}
      {page === 'merchants' && <Merchants onCreated={creating ? created('merchant') : undefined} />}
      {page === 'products' && <Products onCreated={creating ? created('product') : undefined} />}
      {page === 'slips' && <SlipsWaiting go={go} />}
      {page === 'slipsIssued' && <SlipsIssued go={go} />}
      {page === 'slipForm' && id !== undefined && <SlipForm dropoffId={id} go={go} />}
      {page === 'slipPrint' && id !== undefined && <SlipPrint slipId={id} />}
      {page === 'pay' && <Pay />}
      {page === 'cashBook' && <CashBook />}
      {page === 'settings' && <Settings />}
      {page === 'sales' && <Sales />}
      {page === 'reports' && <Reports />}
      {page === 'closeDay' && <CloseDay />}
      {page === 'backup' && <Backup />}
    </div>
  )
}
