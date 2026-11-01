import { useState } from 'react'
import { my } from './i18n/my'
import CashBook from './pages/CashBook'
import Dropoff from './pages/Dropoff'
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
import SlipsWaiting from './pages/SlipsWaiting'

export type Page =
  | 'home'
  | 'dropoff'
  | 'merchants'
  | 'products'
  | 'slips'
  | 'slipForm'
  | 'slipPrint'
  | 'pay'
  | 'cashBook'
  | 'settings'
  | 'sales'
  | 'reports'
  | 'closeDay'
  | 'backup'
export type Go = (p: Page, id?: number) => void

export default function App(): React.JSX.Element {
  const [route, setRoute] = useState<{ page: Page; id?: number }>({ page: 'home' })
  const go: Go = (page, id) => setRoute({ page, id })
  const { page, id } = route
  if (page === 'home') return <Home go={go} />
  return (
    <div className="mx-auto flex min-h-screen max-w-4xl flex-col p-6">
      <button
        className="no-print mb-4 h-12 w-40 self-start rounded-lg border-2 border-black px-4 font-bold"
        onClick={() => go(page === 'slipForm' || page === 'slipPrint' ? 'slips' : 'home')}
      >
        ← {my.back}
      </button>
      {page === 'dropoff' && <Dropoff />}
      {page === 'merchants' && <Merchants />}
      {page === 'products' && <Products />}
      {page === 'slips' && <SlipsWaiting go={go} />}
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
