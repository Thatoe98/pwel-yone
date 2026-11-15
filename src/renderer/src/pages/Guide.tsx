import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Go } from '../App'
import { kyat } from '../format'
import { my } from '../i18n/my'

const SEEN_KEY = 'guideSeen'

export function guideSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return true // storage blocked: never trap the user in the guide
  }
}

function markGuideSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    /* ignore */
  }
}

const g = my.guide
const m = g.mock
const digits = ['၀', '၁', '၂', '၃', '၄', '၅', '၆', '၇', '၈', '၉']
const mm = (n: number): string => String(n).replace(/\d/g, (d) => digits[Number(d)] ?? d)

/* ---------- little pieces used to draw the "screenshots" ---------- */

const Badge = ({ n }: { n: number }): React.JSX.Element => (
  <span className="absolute -right-3 -top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-red-600 text-lg font-bold text-white shadow">
    {mm(n)}
  </span>
)

/** red dashed frame + number around the part the note talks about */
const Mark = ({ n, children }: { n: number; children: React.ReactNode }): React.JSX.Element => (
  <div className="relative rounded-xl border-2 border-dashed border-red-600 p-1.5">
    <Badge n={n} />
    <div className="flex flex-col gap-1.5 pr-4">{children}</div>
  </div>
)

const Screen = ({ title, children }: { title: string; children: React.ReactNode }): React.JSX.Element => (
  <div className="w-full overflow-hidden rounded-xl border-2 border-black bg-white shadow-lg">
    <div className="flex items-center gap-2 bg-gray-800 px-3 py-1 text-base text-white">
      <span className="flex gap-1" aria-hidden>
        <i className="h-2.5 w-2.5 rounded-full bg-red-400" />
        <i className="h-2.5 w-2.5 rounded-full bg-yellow-400" />
        <i className="h-2.5 w-2.5 rounded-full bg-green-400" />
      </span>
      {title}
    </div>
    <div className="flex flex-col gap-1.5 p-2.5">{children}</div>
  </div>
)

const Field = ({
  label,
  value,
  grey,
  right
}: {
  label: string
  value: React.ReactNode
  grey?: boolean
  right?: boolean
}): React.JSX.Element => (
  <div className="min-w-0 flex-1">
    <div className="text-sm text-gray-600">{label}</div>
    <div
      className={`flex h-9 items-center rounded-lg border-2 px-3 text-lg ${right ? 'justify-end' : ''} ${
        grey ? 'border-gray-400 bg-gray-200 text-gray-600' : 'border-black bg-white'
      }`}
    >
      {value}
    </div>
  </div>
)

const Row = ({ children }: { children: React.ReactNode }): React.JSX.Element => (
  <div className="flex gap-2">{children}</div>
)

const Check = ({ label }: { label: string }): React.JSX.Element => (
  <span className="flex items-center gap-2 text-lg">
    <span className="flex h-6 w-6 items-center justify-center rounded border-2 border-black bg-black text-sm text-white">
      ✓
    </span>
    {label}
  </span>
)

/** big black save/print button with a red arrow pointing down at it */
const Btn = ({ label, n }: { label: string; n: number }): React.JSX.Element => (
  <div className="relative">
    <div className="flex animate-pulse items-center justify-center gap-2 text-base font-bold text-red-600">
      <span aria-hidden>⬇</span>
      {g.clickHere}
      <span aria-hidden>⬇</span>
    </div>
    <div className="relative flex h-11 items-center justify-center rounded-xl bg-black text-xl font-bold text-white">
      {label}
      <Badge n={n} />
    </div>
  </div>
)

const Tag = ({ text }: { text: string }): React.JSX.Element => (
  <span className="rounded-full bg-yellow-200 px-3 py-0.5 text-sm font-bold text-yellow-900">{text}</span>
)

const Arrow = (): React.JSX.Element => (
  <span className="flex items-center text-4xl font-bold text-red-600" aria-hidden>
    ➜
  </span>
)

/* ---------- one picture per slide ---------- */

function Welcome(): React.JSX.Element {
  return (
    <div className="flex w-full items-stretch gap-1">
      {m.flow.map((f, i) => (
        <div key={f.name} className="flex flex-1 items-stretch gap-1">
          <div className="flex flex-1 flex-col items-center gap-1 rounded-2xl border-2 border-black bg-white p-3 text-center">
            <span className="text-5xl" aria-hidden>
              {f.icon}
            </span>
            <span className="text-xl font-bold">{f.name}</span>
            <span className="text-base text-gray-700">{f.text}</span>
          </div>
          {i < m.flow.length - 1 && <Arrow />}
        </div>
      ))}
    </div>
  )
}

const homeGroups = [
  { title: my.home.groupDaily, accent: 'border-l-blue-700', tiles: [['🚚', my.home.dropoff], ['🧾', my.home.dailySales], ['📄', my.home.slips]] },
  { title: my.home.groupMoney, accent: 'border-l-green-700', tiles: [['💵', my.home.pay], ['📒', my.home.cashBook], ['📊', my.home.reports]] },
  { title: my.home.groupRecords, accent: 'border-l-amber-600', tiles: [['👥', my.home.merchants], ['📦', my.home.products], ['🔒', my.home.closeDay]] },
  { title: my.home.groupSystem, accent: 'border-l-gray-600', tiles: [['💾', my.home.backup], ['⚙️', my.home.settings]] }
]

function HomeMock(): React.JSX.Element {
  return (
    <Screen title={my.appName}>
      <div className="flex justify-end">
        <span className="rounded-lg border-2 border-black bg-yellow-100 px-2 text-sm font-bold">
          📖 {g.button}
        </span>
      </div>
      {homeGroups.map((grp, i) => (
        <Mark key={grp.title} n={i + 1}>
          <div className="text-sm font-bold text-gray-700">{grp.title}</div>
          <div className="grid grid-cols-3 gap-2">
            {grp.tiles.map(([icon, label]) => (
              <div
                key={label}
                className={`flex h-10 items-center justify-center gap-1 rounded-lg border-2 border-l-8 border-black text-sm font-bold ${grp.accent}`}
              >
                <span aria-hidden>{icon}</span>
                {label}
              </div>
            ))}
          </div>
        </Mark>
      ))}
    </Screen>
  )
}

const SettingsMock = (): React.JSX.Element => (
  <Screen title={my.settings.title}>
    <Mark n={1}>
      <Field label={my.settings.businessName} value={m.shopName} />
      <Field label={my.settings.address} value={m.shopAddress} />
      <Field label={my.settings.phone} value={m.shopPhone} />
    </Mark>
    <Btn label={my.save} n={2} />
  </Screen>
)

const ProductsMock = (): React.JSX.Element => (
  <Screen title={my.product.title}>
    <Mark n={1}>
      <Field label={my.product.name} value={m.productName} />
    </Mark>
    <Mark n={2}>
      <div className="text-sm text-gray-600">{my.product.measure}</div>
      <div className="flex gap-6">
        <Check label={my.product.tracksCount} />
        <Check label={my.product.tracksWeight} />
      </div>
      <Field label={my.product.countUnit} value={m.bag} />
    </Mark>
    <Btn label={my.save} n={3} />
  </Screen>
)

const MerchantsMock = (): React.JSX.Element => (
  <Screen title={my.merchant.title}>
    <Mark n={1}>
      <Field label={my.merchant.name} value={m.merchantName} />
      <Row>
        <Field label={my.merchant.town} value={m.merchantTown} />
        <Field label={my.merchant.phone} value={m.merchantPhone} />
      </Row>
    </Mark>
    <Mark n={2}>
      <Field label={my.merchant.commission} value={m.commission} />
    </Mark>
    <Btn label={my.save} n={3} />
  </Screen>
)

const DropoffMock = (): React.JSX.Element => (
  <Screen title={my.dropoff.title}>
    <Mark n={1}>
      <Row>
        <Field label={my.dropoff.merchant} value={m.merchantName} />
        <Field label={my.dropoff.vehicleNo} value={m.vehicle} />
      </Row>
      <Row>
        <Field label={my.dropoff.carFee} value={kyat(187500)} right />
        <Field label={my.dropoff.workerFee} value={kyat(7500)} right />
      </Row>
    </Mark>
    <Mark n={2}>
      <Row>
        <Field label={my.dropoff.product} value={m.productName} />
        <Field label={my.dropoff.count} value="150" right />
      </Row>
      <Row>
        <Field label={my.dropoff.viss} value="750" right />
        <Field label={my.dropoff.tical} value="0" right />
        <Field label={my.dropoff.price} value={kyat(6400)} right />
      </Row>
    </Mark>
    <Btn label={my.save} n={3} />
  </Screen>
)

const SalesMock = (): React.JSX.Element => (
  <Screen title={my.sales.title}>
    <div className="flex items-center justify-between text-lg font-bold">
      <span>
        {m.productName} — {m.merchantName}
      </span>
      <span className="text-gray-600">
        {my.sales.remaining} 150 {m.bag}
      </span>
    </div>
    <Mark n={1}>
      <Row>
        <Field label={my.sales.soldCount} value="50" right />
        <Field label={my.sales.soldWeight} value={`250 ${my.dropoff.viss}`} right />
      </Row>
    </Mark>
    <Mark n={2}>
      <Field label={my.sales.price} value={kyat(7000)} right />
    </Mark>
    <Mark n={3}>
      <Field label={`${my.sales.amount} (${g.autoTag})`} value={kyat(1750000)} grey right />
    </Mark>
    <Btn label={my.save} n={4} />
  </Screen>
)

const slipLine = (label: string, value: string, bold?: boolean): React.JSX.Element => (
  <div className={`flex justify-between text-lg ${bold ? 'font-bold' : ''}`}>
    <span>{label}</span>
    <span>{value}</span>
  </div>
)

const SlipMock = (): React.JSX.Element => (
  <Screen title={`${my.slip.title} ${my.slip.serial} ${m.slipNo}`}>
    <div className="flex justify-between text-base text-gray-700">
      <span>
        {my.slip.merchantName} - {m.merchantName}
      </span>
      <span>
        {my.slip.vehicleNo} - {m.vehicle}
      </span>
    </div>
    <Mark n={1}>
      <div className="flex items-center justify-between text-lg">
        <span>
          {m.productName} 150 {m.bag} · 750 {my.dropoff.viss}
        </span>
        <span className="rounded border-2 border-black px-2">{kyat(6400)}</span>
      </div>
    </Mark>
    <Mark n={2}>
      {slipLine(my.slip.goodsTotal, kyat(4800000))}
      {slipLine(my.slip.carFee, `− ${kyat(187500)}`)}
      {slipLine(my.slip.workerFee, `− ${kyat(7500)}`)}
      {slipLine(my.slip.commission, `− ${kyat(240000)}`)}
    </Mark>
    <Mark n={3}>{slipLine(my.slip.net, `${kyat(4365000)} ${my.slip.kyat}`, true)}</Mark>
    <Btn label={my.slip.issue} n={4} />
  </Screen>
)

const PayMock = (): React.JSX.Element => (
  <Screen title={my.pay.title}>
    <Mark n={1}>
      <Row>
        <Field label={my.pay.merchant} value={m.merchantName} />
        <Field label={`${my.pay.slip} ${m.slipNo}`} value={`${my.pay.remaining} ${kyat(4365000)}`} grey right />
      </Row>
    </Mark>
    <Mark n={2}>
      <Row>
        <Field label={my.pay.method} value={my.pay.cash} />
        <Field label={my.pay.amount} value={kyat(2000000)} right />
      </Row>
    </Mark>
    <Btn label={my.pay.save} n={3} />
    <div className="mt-1 flex items-center justify-between rounded-lg bg-gray-100 p-2 text-base">
      <span>
        {m.partly}
        <br />
        {my.pay.remaining} <b>{kyat(2365000)}</b>
      </span>
      <Arrow />
      <span>
        {m.paidAll}
        <br />
        {my.pay.remaining} <b>0</b>
      </span>
    </div>
  </Screen>
)

const th = 'border-b-2 border-black px-2 py-1 text-left text-base'
const td = 'px-2 py-1 text-lg'

const CashBookMock = (): React.JSX.Element => (
  <Screen title={`${my.cashBook.title} — ${m.merchantName}`}>
    <div className="grid grid-cols-2 gap-2">
      <div className="relative rounded-xl border-2 border-dashed border-red-600 p-1">
        <Badge n={1} />
        <div className="px-2 text-base font-bold">{my.cashBook.slipsSide}</div>
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>{my.cashBook.slipNo}</th>
              <th className={`${th} text-right`}>{my.slip.amount}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={td}>{m.slipNo}</td>
              <td className={`${td} text-right`}>{kyat(4365000)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="relative rounded-xl border-2 border-dashed border-red-600 p-1">
        <Badge n={2} />
        <div className="px-2 text-base font-bold">{my.cashBook.paymentsSide}</div>
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>{my.pay.method}</th>
              <th className={`${th} text-right`}>{my.pay.amount}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={td}>{my.pay.cash}</td>
              <td className={`${td} text-right`}>{kyat(2000000)}</td>
            </tr>
            <tr>
              <td className={td}>{my.pay.cash}</td>
              <td className={`${td} text-right`}>{kyat(2365000)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <Mark n={3}>{slipLine(my.pay.balance, `0 ${my.slip.kyat}`, true)}</Mark>
  </Screen>
)

const CloseDayMock = (): React.JSX.Element => (
  <Screen title={my.closeDay.title}>
    <Mark n={1}>
      <Field label={my.closeDay.date} value={m.dateText} />
      <div className="text-lg text-green-800">✓ {my.closeDay.isOpen}</div>
    </Mark>
    <Btn label={my.closeDay.close} n={2} />
  </Screen>
)

const BackupMock = (): React.JSX.Element => (
  <Screen title={my.backup.title}>
    <div className="flex items-center gap-3 text-lg">
      <span className="text-4xl" aria-hidden>
        💾
      </span>
      {my.backup.toFolderHint}
    </div>
    <Btn label={my.backup.toFolder} n={1} />
    <div className="text-lg text-green-800">✓ {my.backup.savedTo}</div>
  </Screen>
)

const DoneMock = (): React.JSX.Element => (
  <div className="flex w-full flex-col items-center gap-4 rounded-2xl border-2 border-black bg-green-50 p-6">
    <span className="text-6xl" aria-hidden>
      ✅
    </span>
    <span className="rounded-xl border-2 border-black bg-yellow-100 px-5 py-2 text-xl font-bold">
      📖 {g.button}
    </span>
  </div>
)

const pictures: Record<string, () => React.JSX.Element> = {
  welcome: Welcome,
  home: HomeMock,
  settings: SettingsMock,
  products: ProductsMock,
  merchants: MerchantsMock,
  dropoff: DropoffMock,
  sales: SalesMock,
  slip: SlipMock,
  pay: PayMock,
  cashbook: CashBookMock,
  closeDay: CloseDayMock,
  backup: BackupMock,
  done: DoneMock
}
const stacked = new Set(['welcome', 'done'])

/* ---------- the guide: one slide per screen, no scrolling ---------- */

export default function Guide({ go }: { go: Go }): React.JSX.Element {
  const [i, setI] = useState(0)
  const bodyRef = useRef<HTMLDivElement>(null)
  const picRef = useRef<HTMLDivElement>(null)
  const slides = g.slides
  const last = i === slides.length - 1
  const s = slides[i] ?? slides[0]!
  const Picture = pictures[s.id] ?? Welcome

  // opening it once is enough: the back button must not bring it up again next launch
  useEffect(markGuideSeen, [])

  // small laptop screens: shrink the picture until the slide fits without scrolling
  useLayoutEffect(() => {
    const fit = (): void => {
      const body = bodyRef.current
      const pic = picRef.current
      if (!body || !pic) return
      pic.style.zoom = '1'
      const over = body.scrollHeight - body.clientHeight
      if (over <= 0) return
      const h = pic.getBoundingClientRect().height
      pic.style.zoom = String(Math.max(0.55, (h - over - 4) / h))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [i])

  const next = (): void => (last ? go('home') : setI((x) => x + 1))
  const prev = (): void => setI((x) => Math.max(0, x - 1))
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowRight' || e.key === 'Enter') next()
      if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="page-enter mx-auto flex h-screen max-w-6xl flex-col p-4">
      <header className="flex items-center justify-between border-b-2 border-black pb-2">
        <h1 className="text-2xl font-bold">{s.title}</h1>
        <div className="flex items-center gap-4">
          <span className="text-lg text-gray-600">
            {mm(i + 1)} / {mm(slides.length)}
          </span>
          <button
            className="h-11 rounded-lg border-2 border-black bg-white px-4 text-lg font-bold hover:bg-gray-100"
            onClick={() => go('home')}
          >
            {g.skip}
          </button>
        </div>
      </header>

      <div ref={bodyRef} className="flex flex-1 flex-col justify-center gap-3 overflow-hidden py-3">
        <p className="text-xl font-bold leading-relaxed">{s.say}</p>
        {stacked.has(s.id) ? (
          <div className="flex flex-col items-center gap-4">
            <Picture />
            {s.notes.map((t) => (
              <p key={t} className="text-xl">
                {t}
              </p>
            ))}
          </div>
        ) : (
          <div className="grid min-h-0 grid-cols-[1.25fr_1fr] items-center gap-6">
            <div ref={picRef} className="flex flex-col items-center gap-2">
              <Tag text={g.exampleTag} />
              <Picture />
            </div>
            <ol className="flex flex-col gap-3">
              {s.notes.map((t, k) => (
                <li key={t} className="flex items-start gap-3 text-xl leading-relaxed">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-600 text-xl font-bold text-white">
                    {mm(k + 1)}
                  </span>
                  {t}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      <footer className="flex items-center justify-between gap-4 border-t-2 border-black pt-3">
        <button
          className="h-14 w-40 rounded-xl border-2 border-black bg-white text-xl font-bold hover:bg-gray-100 disabled:opacity-30"
          onClick={prev}
          disabled={i === 0}
        >
          {g.prev}
        </button>
        <div className="flex gap-2" aria-hidden>
          {slides.map((_, k) => (
            <button
              key={k}
              tabIndex={-1}
              onClick={() => setI(k)}
              className={`h-3 rounded-full ${k === i ? 'w-8 bg-black' : 'w-3 bg-gray-300'}`}
            />
          ))}
        </div>
        <button className="h-14 w-48 rounded-xl bg-black text-xl font-bold text-white" onClick={next}>
          {last ? g.start : g.next}
        </button>
      </footer>
    </div>
  )
}
