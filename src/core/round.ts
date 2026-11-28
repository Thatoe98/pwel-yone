/** ပါတ်စဉ်: which delivery round of this merchant a drop-off is. Free text such as "No. 1". */

const BURMESE_ZERO = 0x1040

/**
 * Suggest the next round from the previous one by counting up its last number, keeping the
 * surrounding text, zero padding and digit script. "" (first delivery) suggests "1";
 * text with no number suggests nothing.
 */
export function nextRoundText(prev: string): string {
  const p = prev.trim()
  if (p === '') return '1'
  const m = /^(.*?)([0-9]+|[၀-၉]+)([^0-9၀-၉]*)$/.exec(p)
  if (!m) return ''
  const [, head = '', digits = '', tail = ''] = m
  const burmese = digits.charCodeAt(0) >= BURMESE_ZERO
  const latin = [...digits].map((c) => (burmese ? c.charCodeAt(0) - BURMESE_ZERO : Number(c))).join('')
  const next = String(Number(latin) + 1).padStart(latin.length, '0')
  const out = burmese ? [...next].map((c) => String.fromCharCode(BURMESE_ZERO + Number(c))).join('') : next
  return head + out + tail
}
