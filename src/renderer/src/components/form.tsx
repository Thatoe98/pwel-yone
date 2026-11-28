import { kyat } from '../format'
import { my } from '../i18n/my'

export const fieldClass = 'h-12 w-full rounded-lg border-2 border-black px-3'

/** Enter moves to the next field in the form; the last field submits. */
export function enterAsTab(e: React.KeyboardEvent<HTMLFormElement>): void {
  const t = e.target as HTMLElement
  if (e.key !== 'Enter' || t.tagName === 'BUTTON' || t.tagName === 'TEXTAREA') return
  const items = Array.from(
    e.currentTarget.querySelectorAll<HTMLElement>('input:not([disabled]), select:not([disabled])')
  )
  const i = items.indexOf(t)
  const next = items[i + 1]
  if (next) {
    e.preventDefault()
    next.focus()
  }
}

/** Parse a whole-number box; empty means 0, anything else invalid is NaN. */
export function toInt(s: string): number {
  const t = s.replace(/,/g, '').trim()
  return t === '' ? 0 : /^\d+$/.test(t) ? Number(t) : NaN
}

/** Map an IPC error ("APP_ERROR:CODE") to a plain Burmese message. */
export function errorMessage(e: unknown): string {
  const m = e instanceof Error ? /APP_ERROR:(\w+)/.exec(e.message) : null
  const table = my.errors as Record<string, string>
  return (m?.[1] && table[m[1]]) || my.errors.unknown
}

/** Weight entered as two boxes: ပိဿာ + ကျပ်သား. */
export function WeightInput(props: {
  viss: string
  tical: string
  onViss: (v: string) => void
  onTical: (v: string) => void
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-2">
      <input className={`${fieldClass} min-w-0`} inputMode="numeric" aria-label={my.dropoff.viss} value={props.viss} onChange={(e) => props.onViss(e.target.value)} />
      <span className="shrink-0 whitespace-nowrap">{my.dropoff.viss}</span>
      <input className={`${fieldClass} min-w-0`} inputMode="numeric" aria-label={my.dropoff.tical} value={props.tical} onChange={(e) => props.onTical(e.target.value)} />
      <span className="shrink-0 whitespace-nowrap">{my.dropoff.tical}</span>
    </div>
  )
}

/**
 * သင့်ငွေ box: shows price x quantity (grey) until a different amount is typed, which then
 * stays as a flat amount (white) until ပြန်တွက်မည် is pressed. value null = calculated.
 */
export function AmountInput(props: {
  calculated: number
  value: string | null
  onChange: (v: string | null) => void
}): React.JSX.Element {
  const { calculated, value, onChange } = props
  return (
    <div className="flex items-center gap-2">
      <input
        className={`${fieldClass} min-w-0 text-right font-bold ${value === null ? 'bg-gray-200' : 'bg-white'}`}
        inputMode="numeric"
        aria-label={my.slip.amount}
        value={value ?? kyat(calculated)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (value !== null && (value.trim() === '' || toInt(value) === calculated)) onChange(null)
        }}
      />
      {value !== null && (
        <button type="button" className="h-12 shrink-0 whitespace-nowrap rounded-lg border-2 border-black px-3 font-bold" onClick={() => onChange(null)}>
          {my.slip.recalc}
        </button>
      )}
    </div>
  )
}

/** The stored override for an amount box: null when calculated, NaN when not a number. */
export const amountValue = (v: string | null): number | null => (v === null || v.trim() === '' ? null : toInt(v))
