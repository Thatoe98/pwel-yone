import { useEffect, useState } from 'react'
import type { SlipView } from '../../../preload'
import { PaymentNotes } from '../components/PaymentNotes'
import { kyat, serialText, weightText } from '../format'
import { my } from '../i18n/my'

/** One slip sheet: A5, no selling price or markup anywhere. */
function Sheet({ v, copy }: { v: SlipView; copy: string }): React.JSX.Element {
  const { slip, totals } = v
  // different percentages per item get their own column; one shared percentage stays in the deductions box
  const perItem = v.uniformCommissionBp === null
  const headers = [my.slip.product, my.slip.count, my.slip.weight, my.slip.price, my.slip.amount]
  if (perItem) headers.push(my.slip.commission)
  const costs: [string, number][] = [
    [my.slip.carFee, slip.carFee],
    [my.slip.workerFee, slip.workerFee],
    [my.slip.miscFee, slip.miscFee],
    [perItem ? my.slip.commission : `${my.slip.commission} ${(v.uniformCommissionBp as number) / 100}%`, totals.commission]
  ]
  return (
    <section className="slip-sheet border-2 border-black p-4 text-base">
      <header className="mb-2 text-center">
        <div className="text-xl font-bold">{v.header.businessName}</div>
        <div>
          {v.header.businessAddress} {v.header.businessPhone}
        </div>
        <div className="mt-1 text-lg font-bold">
          {my.slip.title} <span className="text-sm">({copy})</span>
        </div>
      </header>
      <div className="mb-2 grid grid-cols-2 gap-1">
        <span>{my.slip.serial}: <b>{serialText(slip.serialNo)}</b></span>
        <span>{my.slip.seq}: <b>{slip.roundNo}</b></span>
        <span>{my.slip.merchantName}: <b>{v.merchantName}</b></span>
        <span>{my.slip.town}: <b>{v.merchantTown}</b></span>
        <span>{my.slip.date}: <b>{slip.date}</b></span>
        <span>{my.slip.vehicleNo}: <b>{v.vehicleNo}</b></span>
      </div>
      <table className="w-full border-collapse border border-black">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} className="border border-black p-1">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {v.lines.map((l, i) => {
            const first = v.lines[i - 1]?.lotId !== l.lotId
            return (
              <tr key={l.id}>
                <td className="border border-black p-1">{first ? l.productName : ''}</td>
                <td className="border border-black p-1 text-right">{l.count > 0 ? `${l.count} ${l.countUnit}` : ''}</td>
                <td className="border border-black p-1 text-right">{l.weightTicals > 0 ? weightText(l.weightTicals) : ''}</td>
                <td className="border border-black p-1 text-right">{kyat(l.price)}</td>
                <td className="border border-black p-1 text-right">{kyat(l.amount)}</td>
                {perItem && (
                  <td className="border border-black p-1 text-right">{first ? `${l.commissionBp / 100}% — ${kyat(l.itemCommission)}` : ''}</td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="mt-2 grid grid-cols-2 gap-4">
        <div className="border border-black p-2">
          {costs.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-2">
              <span>{label}</span>
              <b>{kyat(value)}</b>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-2 border-t border-black pt-1 font-bold">
            <span>{my.slip.deductions}</span>
            <span>{kyat(totals.deductions)}</span>
          </div>
        </div>
        <div className="self-end border border-black p-2">
          <div>{my.slip.goodsTotal}: <b>{kyat(totals.goodsTotal)}</b></div>
          <div className="text-lg">{my.slip.net}: <b>{kyat(totals.net)}</b> {my.slip.kyat}</div>
        </div>
      </div>
      <PaymentNotes notes={v.paymentNotes} />
      <div className="mt-6">{my.slip.signature} ____________</div>
    </section>
  )
}

export default function SlipPrint({ slipId }: { slipId: number }): React.JSX.Element {
  const [view, setView] = useState<SlipView | null>(null)
  useEffect(() => {
    void window.api.slips.view(slipId).then(setView)
  }, [slipId])
  if (!view) return <></>
  return (
    <div className="flex flex-col gap-4">
      <p className="no-print text-lg font-bold text-green-800">{my.slip.issued}</p>
      <button className="no-print h-14 rounded-xl bg-black text-xl font-bold text-white" onClick={() => window.print()}>
        {my.slip.print}
      </button>
      <Sheet v={view} copy={my.slip.merchantCopy} />
      <Sheet v={view} copy={my.slip.shopCopy} />
    </div>
  )
}
