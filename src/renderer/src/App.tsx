import { useState } from 'react'
import { my } from './i18n/my'
import Dropoff from './pages/Dropoff'
import Home from './pages/Home'
import Merchants from './pages/Merchants'
import Products from './pages/Products'

export type Page = 'home' | 'dropoff' | 'merchants' | 'products'

export default function App(): React.JSX.Element {
  const [page, setPage] = useState<Page>('home')
  if (page === 'home') return <Home go={setPage} />
  return (
    <div className="mx-auto flex min-h-screen max-w-4xl flex-col p-6">
      <button
        className="mb-4 h-12 w-40 self-start rounded-lg border-2 border-black px-4 font-bold"
        onClick={() => setPage('home')}
      >
        ← {my.back}
      </button>
      {page === 'dropoff' && <Dropoff />}
      {page === 'merchants' && <Merchants />}
      {page === 'products' && <Products />}
    </div>
  )
}
