import { fromTicals } from '../../core/units'
import { my } from './i18n/my'

export const kyat = (n: number): string => n.toLocaleString('en-US')

export function weightText(ticals: number): string {
  const { viss, ticals: t } = fromTicals(ticals)
  return t === 0 ? `${viss} ${my.dropoff.viss}` : `${viss} ${my.dropoff.viss} ${t} ${my.dropoff.tical}`
}

/** Quantity text showing only the parts that exist: "150 အိတ်", "750 ပိဿာ", or both. */
export function qtyText(count: number, ticals: number, countUnit: string): string {
  return [count > 0 && `${count} ${countUnit}`, ticals > 0 && weightText(ticals)].filter(Boolean).join(' / ')
}

export function today(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** 'cash' is stored as-is; show it in Burmese. Bank names are shown as written. */
export const methodText = (m: string): string => (m === 'cash' ? my.pay.cash : m)

export const serialText = (n: number): string => String(n).padStart(4, '0')

const WEEKDAYS = ['တနင်္ဂနွေ', 'တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓဟူး', 'ကြာသပတေး', 'သောကြာ', 'စနေ']
const MONTHS = [
  'ဇန်နဝါရီ',
  'ဖေဖော်ဝါရီ',
  'မတ်',
  'ဧပြီ',
  'မေ',
  'ဇွန်',
  'ဇူလိုင်',
  'ဩဂုတ်',
  'စက်တင်ဘာ',
  'အောက်တိုဘာ',
  'နိုဝင်ဘာ',
  'ဒီဇင်ဘာ'
]

/** Long date in Burmese, e.g. "ကြာသပတေးနေ့ 5 နိုဝင်ဘာ 2026" (the runtime has no Burmese locale data). */
export function longDateText(d: Date = new Date()): string {
  return `${WEEKDAYS[d.getDay()]}နေ့ ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}
