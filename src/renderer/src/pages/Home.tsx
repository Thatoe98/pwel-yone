import type { Page } from '../App'
import { longDateText } from '../format'
import { my } from '../i18n/my'

interface Tile {
  label: string
  icon: string
  page: Page
}

interface Group {
  title: string
  accent: string
  tiles: Tile[]
}

// daily work first, money second, records and system last
const groups: Group[] = [
  {
    title: my.home.groupDaily,
    accent: 'border-l-blue-700',
    tiles: [
      { label: my.home.dropoff, icon: '🚚', page: 'dropoff' },
      { label: my.home.dailySales, icon: '🧾', page: 'sales' },
      { label: my.home.slips, icon: '📄', page: 'slips' }
    ]
  },
  {
    title: my.home.groupMoney,
    accent: 'border-l-green-700',
    tiles: [
      { label: my.home.pay, icon: '💵', page: 'pay' },
      { label: my.home.cashBook, icon: '📒', page: 'cashBook' },
      { label: my.home.reports, icon: '📊', page: 'reports' }
    ]
  },
  {
    title: my.home.groupRecords,
    accent: 'border-l-amber-600',
    tiles: [
      { label: my.home.merchants, icon: '👥', page: 'merchants' },
      { label: my.home.products, icon: '📦', page: 'products' },
      { label: my.home.closeDay, icon: '🔒', page: 'closeDay' }
    ]
  },
  {
    title: my.home.groupSystem,
    accent: 'border-l-gray-600',
    tiles: [
      { label: my.home.backup, icon: '💾', page: 'backup' },
      { label: my.home.settings, icon: '⚙️', page: 'settings' }
    ]
  }
]

export default function Home({ go }: { go: (p: Page) => void }): React.JSX.Element {
  const date = longDateText()
  return (
    <div className="page-enter mx-auto max-w-5xl p-4">
      <header className="mb-3 flex items-center justify-between border-b-2 border-black pb-3">
        <h1 className="text-3xl font-bold">{my.appName}</h1>
        <button
          onClick={() => go('guide')}
          className="h-12 rounded-xl border-2 border-black bg-yellow-100 px-5 text-xl font-bold hover:bg-yellow-200"
        >
          📖 {my.guide.button}
        </button>
        <p className="text-xl">
          {my.today} — {date}
        </p>
      </header>
      <div className="flex flex-col gap-3">
        {groups.map((g) => (
          <section key={g.title}>
            <h2 className="mb-1 text-base font-bold text-gray-700">{g.title}</h2>
            <div className="grid grid-cols-3 gap-3">
              {g.tiles.map((t) => (
                <button
                  key={t.label}
                  onClick={() => go(t.page)}
                  className={`flex h-24 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-l-8 border-black bg-white text-xl font-bold hover:bg-gray-100 ${g.accent}`}
                >
                  <span className="text-4xl" aria-hidden>
                    {t.icon}
                  </span>
                  {t.label}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
