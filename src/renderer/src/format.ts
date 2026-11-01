import { fromTicals } from '../../core/units'
import { my } from './i18n/my'

export const kyat = (n: number): string => n.toLocaleString('en-US')

export function weightText(ticals: number): string {
  const { viss, ticals: t } = fromTicals(ticals)
  return t === 0 ? `${viss} ${my.dropoff.viss}` : `${viss} ${my.dropoff.viss} ${t} ${my.dropoff.tical}`
}

export function today(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** 'cash' is stored as-is; show it in Burmese. Bank names are shown as written. */
export const methodText = (m: string): string => (m === 'cash' ? my.pay.cash : m)

export const serialText = (n: number): string => String(n).padStart(4, '0')
