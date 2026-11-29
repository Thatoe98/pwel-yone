import type { PaymentNote } from '../../../preload'
import { kyat, methodText } from '../format'
import { my } from '../i18n/my'

/** Who paid whom and the like: the notes of a slip's payments. Shows nothing when there are none. */
export function PaymentNotes({ notes }: { notes: PaymentNote[] }): React.JSX.Element | null {
  if (notes.length === 0) return null
  return (
    <span className="mt-1 block break-words">
      {notes.map((n, i) => (
        <span key={i} className="block">
          {my.pay.note}: <b>{n.note}</b> ({n.date} — {methodText(n.method)} — {kyat(n.amount)} {my.slip.kyat})
        </span>
      ))}
    </span>
  )
}
