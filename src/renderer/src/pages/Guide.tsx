import { useEffect } from 'react'
import type { Go, Page } from '../App'
import { my } from '../i18n/my'

const SEEN_KEY = 'guideSeen'

export function guideSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return true // storage blocked: never trap the user in the guide
  }
}

export function markGuideSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    /* ignore */
  }
}

const whenStyle: Record<string, string> = {
  once: 'bg-blue-100 text-blue-900',
  everyDay: 'bg-green-100 text-green-900',
  whenNeeded: 'bg-amber-100 text-amber-900'
}

export default function Guide({ go }: { go: Go }): React.JSX.Element {
  const g = my.guide
  const whenLabel: Record<string, string> = { once: g.once, everyDay: g.everyDay, whenNeeded: g.whenNeeded }
  // opening it once is enough: the back button must not bring it up again next launch
  useEffect(markGuideSeen, [])
  const finish = (): void => go('home')
  return (
    <div className="flex flex-col gap-8 pb-28">
      <h1 className="text-3xl font-bold">{g.title}</h1>
      <p className="text-xl leading-relaxed">{g.intro}</p>

      <section className="rounded-2xl border-2 border-black bg-gray-50 p-5">
        <h2 className="mb-3 text-2xl font-bold">{g.howItWorksTitle}</h2>
        <ol className="flex flex-col gap-2 text-xl leading-relaxed">
          {g.howItWorks.map((t, i) => (
            <li key={i}>
              <span className="font-bold">{i + 1}။</span> {t}
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2 className="mb-1 text-2xl font-bold">{g.stepsTitle}</h2>
        <p className="mb-4 text-lg text-gray-700">{g.firstTimeNote}</p>
        <div className="flex flex-col gap-4">
          {g.steps.map((s, i) => (
            <article key={s.page} className="rounded-2xl border-2 border-black bg-white p-5">
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black text-2xl font-bold text-white">
                  {i + 1}
                </span>
                <h3 className="text-2xl font-bold">{s.title}</h3>
                <span className={`rounded-full px-3 py-1 text-base font-bold ${whenStyle[s.when]}`}>
                  {whenLabel[s.when]}
                </span>
              </div>
              <p className="mb-2 text-xl font-bold">{s.what}</p>
              <p className="mb-2 text-xl leading-relaxed text-gray-800">{s.why}</p>
              <p className="mb-4 rounded-lg bg-gray-100 p-3 text-xl leading-relaxed">{s.how}</p>
              <button
                className="h-12 rounded-lg border-2 border-black bg-white px-5 text-lg font-bold hover:bg-gray-100"
                onClick={() => go(s.page as Page)}
              >
                {g.go} →
              </button>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold">{g.tilesTitle}</h2>
        <div className="flex flex-col gap-5">
          {g.tilesGroups.map((grp) => (
            <div key={grp.title}>
              <h3 className="mb-2 text-xl font-bold text-gray-700">{grp.title}</h3>
              <dl className="flex flex-col gap-2">
                {grp.items.map((it) => (
                  <div key={it.name} className="rounded-xl border-2 border-gray-300 bg-white p-4">
                    <dt className="text-xl font-bold">{it.name}</dt>
                    <dd className="text-xl leading-relaxed">{it.text}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border-2 border-amber-600 bg-amber-50 p-5">
        <h2 className="mb-2 text-2xl font-bold">{g.tip}</h2>
        <ul className="flex list-disc flex-col gap-2 pl-6 text-xl leading-relaxed">
          {g.tips.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      </section>

      <div className="no-print sticky bottom-0 -mx-6 border-t-2 border-black bg-white p-4">
        <button className="h-14 w-full rounded-xl bg-black text-xl font-bold text-white" onClick={finish}>
          {g.close}
        </button>
      </div>
    </div>
  )
}
