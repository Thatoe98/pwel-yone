import type { Page } from '../App'
import { my } from '../i18n/my'

interface Tile {
  label: string
  icon: string
  page?: Page
}

const tiles: Tile[] = [
  { label: my.home.dropoff, icon: '🚚', page: 'dropoff' },
  { label: my.home.dailySales, icon: '🧾', page: 'sales' },
  { label: my.home.slips, icon: '📄', page: 'slips' },
  { label: my.home.pay, icon: '💵', page: 'pay' },
  { label: my.home.cashBook, icon: '📒', page: 'cashBook' },
  { label: my.home.reports, icon: '📊', page: 'reports' },
  { label: my.home.closeDay, icon: '🔒', page: 'closeDay' },
  { label: my.home.backup, icon: '💾', page: 'backup' },
  { label: my.home.merchants, icon: '👥', page: 'merchants' },
  { label: my.home.products, icon: '📦', page: 'products' },
  { label: my.home.settings, icon: '⚙️', page: 'settings' }
]

export default function Home({ go }: { go: (p: Page) => void }): React.JSX.Element {
  const date = new Date().toLocaleDateString('my-MM', { dateStyle: 'full' })
  return (
    <div className="mx-auto max-w-5xl p-6">
      <header className="mb-6 flex items-baseline justify-between">
        <h1 className="text-3xl font-bold">{my.appName}</h1>
        <p className="text-xl">
          {my.today} — {date}
        </p>
      </header>
      <div className="grid grid-cols-3 gap-6">
        {tiles.map((t) => (
          <button
            key={t.label}
            disabled={!t.page}
            title={t.page ? undefined : my.comingSoon}
            onClick={() => t.page && go(t.page)}
            className="flex h-40 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-black bg-white text-xl font-bold enabled:hover:bg-gray-100 disabled:border-gray-400 disabled:text-gray-500"
          >
            <span className="text-5xl" aria-hidden>
              {t.icon}
            </span>
            {t.label}
          </button>
        ))}
      </div>
    </div>
  )
}
