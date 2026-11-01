import { fromTicals } from '../../core/units'
import { my } from './i18n/my'

export const kyat = (n: number): string => n.toLocaleString('en-US')

export function weightText(ticals: number): string {
  const { viss, ticals: t } = fromTicals(ticals)
  return t === 0 ? `${viss} ${my.dropoff.viss}` : `${viss} ${my.dropoff.viss} ${t} ${my.dropoff.tical}`
}

export const serialText = (n: number): string => String(n).padStart(4, '0')
