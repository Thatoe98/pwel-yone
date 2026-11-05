import { useEffect, useState } from 'react'
import type { WaitingDropoff } from '../../../preload'
import type { Go } from '../App'
import { my } from '../i18n/my'

export default function SlipsWaiting({ go }: { go: Go }): React.JSX.Element {
  const [list, setList] = useState<WaitingDropoff[]>([])
  useEffect(() => {
    void window.api.slips.waiting().then(setList)
  }, [])
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-bold">{my.slip.waitingTitle}</h1>
      <button
        onClick={() => go('slipsIssued')}
        className="h-14 rounded-xl border-2 border-black bg-black px-4 text-xl font-bold text-white"
      >
        {my.slip.issuedTitle}
      </button>
      {list.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-gray-400 p-6 text-center text-xl text-gray-600">
          {my.slip.waitingEmpty}
        </p>
      )}
      {list.map((d) => (
        <button
          key={d.id}
          onClick={() => go('slipForm', d.id)}
          className="flex min-h-16 items-center justify-between rounded-xl border-2 border-black bg-white px-4 text-left text-xl font-bold hover:bg-gray-100"
        >
          <span>
            {d.date} — {d.merchantName} {d.vehicleNo && `— ${d.vehicleNo}`}
          </span>
          <span aria-hidden>›</span>
        </button>
      ))}
    </div>
  )
}
