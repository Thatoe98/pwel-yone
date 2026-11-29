import type { Db } from './db/connection'
import { merchants } from './db/schema'
import { createDropoff, getDropoff } from './services/dropoffs'
import { createMerchant, listProducts } from './services/masterdata'
import { recordPayment } from './services/payments'
import { saveDaySales } from './services/sales'
import { issueSlip } from './services/slips'
import { adjustRemaining } from './services/stock'

/** Local YYYY-MM-DD, `back` days before today. */
function day(back: number): string {
  const d = new Date()
  d.setDate(d.getDate() - back)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * Demo data for manual testing: rice in bags, oil in viss, several merchants, drop-offs sold
 * over several days, one slip each, some partly paid. Does nothing if merchants already exist.
 * Run with: npm run seed
 */
export function seedDemo(db: Db): boolean {
  if (db.select().from(merchants).limit(1).get()) return false
  const prod = (name: string): number => {
    const p = listProducts(db).find((x) => x.name === name)
    if (!p) throw new Error(`missing product ${name}`)
    return p.id
  }
  const rice = prod('ဆန်')
  const oil = prod('ဆီ')
  const onion = prod('ကြက်သွန်နီ')

  const maung = createMerchant(db, { name: 'ဦးမောင်မောင်', town: 'ပြည်', phone: '09 111 222 333', commissionBp: 500 })
  const thida = createMerchant(db, { name: 'ဒေါ်သီတာ', town: 'ဟင်္သာတ', phone: '09 444 555 666', commissionBp: 500, paymentNote: 'KBZ ဖြင့် ပေးရန်' })
  const kyaw = createMerchant(db, { name: 'ကိုကျော်ဇော', town: 'မန္တလေး', commissionBp: 400 })

  // 1) Rice counted in bags: 150 bags @ 32,000 = 4,800,000 (same totals as paper slip 0486) — fully sold, partly paid
  const d1 = createDropoff(db, {
    date: day(6), merchantId: maung, vehicleNo: '5A/1234', roundNo: 'No. 1', carFee: 187500, workerFee: 7500,
    lines: [{ productId: rice, count: 150, weightTicals: 0, merchantPrice: 32000 }]
  })
  const lot1 = getDropoff(db, d1).lots[0]!.id
  saveDaySales(db, day(5), [{ lotId: lot1, soldCount: 60, soldWeightTicals: 0, sellingPrice: 33500 }])
  saveDaySales(db, day(4), [{ lotId: lot1, soldCount: 50, soldWeightTicals: 0, sellingPrice: 33750 }])
  saveDaySales(db, day(3), [{ lotId: lot1, soldCount: 40, soldWeightTicals: 0, sellingPrice: 34000 }])
  const s1 = issueSlip(db, { dropoffId: d1, date: day(3), prices: {} })
  recordPayment(db, { date: day(3), slipId: s1, method: 'cash', amount: 2000000 })

  // 2) Cooking oil in viss — partly sold, slip issued, unpaid
  const d2 = createDropoff(db, {
    date: day(4), merchantId: thida, vehicleNo: '8B/7788', roundNo: 'No. 1', carFee: 90000, workerFee: 4000,
    lines: [{ productId: oil, count: 0, weightTicals: 40000, merchantPrice: 5200, amountOverride: 2050000 }] // flat discount
  })
  const lot2 = getDropoff(db, d2).lots[0]!.id
  saveDaySales(db, day(3), [{ lotId: lot2, soldCount: 0, soldWeightTicals: 15000, sellingPrice: 5400 }])
  saveDaySales(db, day(2), [{ lotId: lot2, soldCount: 0, soldWeightTicals: 10000, sellingPrice: 5450 }])
  issueSlip(db, { dropoffId: d2, date: day(2), prices: {} })
  // counted today: one viss less than calculated
  adjustRemaining(db, { lotId: lot2, date: day(0), count: 0, weightTicals: 14900, note: 'ပြန်ရေတွက်ချက်' })

  // 3) Mixed drop-off: rice + onion — one slip, fully paid by two payments
  const d3 = createDropoff(db, {
    date: day(3), merchantId: kyaw, vehicleNo: '2C/9090', roundNo: 'No. 1', carFee: 120000, miscFee: 5000,
    lines: [
      { productId: rice, count: 80, weightTicals: 0, merchantPrice: 31500 },
      { productId: onion, count: 0, weightTicals: 30000, merchantPrice: 2100 }
    ]
  })
  const lots3 = getDropoff(db, d3).lots
  saveDaySales(db, day(2), lots3.map((l, i) => ({
    lotId: l.id, soldCount: l.count, soldWeightTicals: l.weightTicals, sellingPrice: i === 0 ? 33000 : 2300
  })))
  const s3 = issueSlip(db, { dropoffId: d3, date: day(1), prices: {} })
  recordPayment(db, { date: day(1), slipId: s3, method: 'cash', amount: 1500000 })
  recordPayment(db, { date: day(0), slipId: s3, method: 'KBZ', amount: 3000000, note: 'ဦးအောင် မှ ဒေါ်သီတာ အကောင့်သို့ လွှဲ' })

  // 5) Onion priced in three parts, rice at 3% commission, voucher left blank
  const d5 = createDropoff(db, {
    date: day(2), merchantId: thida, vehicleNo: '8B/1212', roundNo: 'No. 2', carFee: 80000,
    lines: [
      { productId: onion, count: 0, weightTicals: 100000 },
      { productId: rice, count: 20, weightTicals: 0 }
    ]
  })
  const [onionLot, riceLot] = getDropoff(db, d5).lots
  const part = (weightTicals: number, price: number) => ({ count: 0, weightTicals, price })
  const s5 = issueSlip(db, {
    dropoffId: d5, date: day(1), prices: {},
    items: [
      { lotId: onionLot!.id, commissionBp: 500, parts: [part(50000, 2200), part(20000, 2100), part(30000, 2000)] },
      { lotId: riceLot!.id, commissionBp: 300, parts: [{ count: 20, weightTicals: 0, price: 31000 }] }
    ]
  })
  recordPayment(db, { date: day(0), slipId: s5, method: 'cash', amount: 1000000, note: 'ဒေါ်သီတာ၏ သား လာယူ' })

  // 4) Arrived today: nothing sold, no slip yet
  createDropoff(db, {
    date: day(0), merchantId: maung, vehicleNo: '5A/4321', roundNo: 'No. 2', carFee: 60000,
    lines: [{ productId: rice, count: 40, weightTicals: 0, merchantPrice: 32500 }]
  })
  return true
}
