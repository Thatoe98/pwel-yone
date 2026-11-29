import { createContext, useContext, useEffect, useState } from "react";
import type { Overview, RangeReport } from "../../../preload";
import { fieldClass } from "../components/form";
import { PaymentNotes } from "../components/PaymentNotes";
import {
  kyat,
  methodText,
  qtyText,
  serialText,
  today,
  weightText,
} from "../format";
import { my } from "../i18n/my";

type Kind = "summary" | "profit" | "stock" | "waiting" | "owed";

const cell = "border border-black p-1.5 align-top";
const num = `${cell} text-right`;

// while printing, every collapsed section is expanded so the paper report is complete
const PrintingContext = createContext(false);

function Table({
  title,
  head,
  children,
  rows,
  collapsed,
}: {
  title: string;
  head: string[];
  children: React.ReactNode;
  rows?: number;
  collapsed?: boolean;
}): React.JSX.Element {
  const printing = useContext(PrintingContext);
  const [open, setOpen] = useState(!collapsed);
  const show = open || printing;
  return (
    <section className="mb-5 break-inside-avoid">
      {collapsed ? (
        <>
          <button
            className="no-print flex min-h-12 w-full items-center justify-between rounded-lg border-2 border-black px-3 text-lg font-bold"
            onClick={() => setOpen(!open)}
          >
            <span>
              {title} ({rows ?? 0} {my.reports.rows})
            </span>
            <span>{open ? "▲" : "▼"}</span>
          </button>
          <h2 className="print-only mb-1 text-lg font-bold">{title}</h2>
        </>
      ) : (
        <h2 className="mb-1 text-lg font-bold">{title}</h2>
      )}
      {show && (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={`${h}${i}`} className={`${cell} bg-gray-200`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      )}
    </section>
  );
}

function Card({
  label,
  value,
  strong,
}: {
  label: string;
  value: number;
  strong?: boolean;
}): React.JSX.Element {
  return (
    <div
      className={`rounded-xl border-2 border-black p-3 ${strong ? "bg-black text-white" : ""}`}
    >
      <div className="text-base">{label}</div>
      <div className="text-2xl font-bold">{kyat(value)}</div>
    </div>
  );
}

function Empty({ cols }: { cols: number }): React.JSX.Element {
  return (
    <tr>
      <td className={cell} colSpan={cols}>
        {my.reports.none}
      </td>
    </tr>
  );
}

const iso = (d: Date): string => {
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function presetRange(p: "today" | "week" | "month"): [string, string] {
  const now = new Date();
  if (p === "today") return [iso(now), iso(now)];
  if (p === "month")
    return [iso(new Date(now.getFullYear(), now.getMonth(), 1)), iso(now)];
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return [iso(monday), iso(now)];
}

export default function Reports(): React.JSX.Element {
  const [kind, setKind] = useState<Kind>("summary");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [range, setRange] = useState<RangeReport | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [printing, setPrinting] = useState(false);
  const [preset, setPreset] = useState<"today" | "week" | "month" | null>(
    "today",
  );

  useEffect(() => {
    const on = (): void => setPrinting(true);
    const off = (): void => setPrinting(false);
    window.addEventListener("beforeprint", on);
    window.addEventListener("afterprint", off);
    return () => {
      window.removeEventListener("beforeprint", on);
      window.removeEventListener("afterprint", off);
    };
  }, []);

  useEffect(() => {
    if (kind === "summary" || kind === "profit") {
      void window.api.reports.range(from, to).then(setRange);
    } else {
      void window.api.reports.overview(to).then(setOverview);
    }
  }, [kind, from, to]);

  const titles: Record<Kind, string> = {
    summary: my.reports.kindSummary,
    profit: my.reports.kindProfit,
    stock: my.reports.kindStock,
    waiting: my.reports.kindWaiting,
    owed: my.reports.kindOwed,
  };
  const header = (kind === "summary" || kind === "profit"
    ? range?.header
    : overview?.header) ?? {
    businessName: "",
    businessAddress: "",
    businessPhone: "",
  };
  const r = my.reports;

  return (
    <div className="flex flex-col gap-4">
      <div className="no-print flex flex-col gap-4">
        <h1 className="text-3xl font-bold">{r.title}</h1>
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(titles) as Kind[]).map((k) => (
            <button
              key={k}
              className={`min-h-12 rounded-lg border-2 border-black px-3 font-bold ${kind === k ? "bg-black text-white" : ""}`}
              onClick={() => setKind(k)}
            >
              {titles[k]}
            </button>
          ))}
        </div>
        <div className="flex gap-3">
          {(["today", "week", "month"] as const).map((p) => (
            <button
              key={p}
              className={`h-12 flex-1 rounded-lg border-2 border-black font-bold ${preset === p ? "bg-black text-white" : ""}`}
              onClick={() => {
                const [a, b] = presetRange(p);
                setPreset(p);
                setFrom(a);
                setTo(b);
              }}
            >
              {p === "today"
                ? r.today
                : p === "week"
                  ? r.thisWeek
                  : r.thisMonth}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          {(kind === "summary" || kind === "profit") && (
            <>
              <input
                type="date"
                className={fieldClass}
                value={from}
                onChange={(e) => {
                  setPreset(null);
                  setFrom(e.target.value);
                }}
              />
              {r.from}
            </>
          )}
          <input
            type="date"
            className={fieldClass}
            value={to}
            onChange={(e) => {
              setPreset(null);
              setTo(e.target.value);
            }}
          />
          {r.to}
        </div>
        <button
          className="h-14 rounded-xl bg-black text-xl font-bold text-white"
          onClick={() => window.print()}
        >
          {r.print}
        </button>
      </div>

      <PrintingContext.Provider value={printing}>
        <section className="report-sheet">
          <header className="mb-4 text-center">
            <div className="text-xl font-bold">{header.businessName}</div>
            <div>
              {header.businessAddress} {header.businessPhone}
            </div>
            <div className="text-lg font-bold">{titles[kind]}</div>
            <div>
              {kind === "summary" || kind === "profit"
                ? `${from} ${r.from} ${to} ${r.to}`
                : to}
            </div>
          </header>

          {kind === "summary" && range && (
            <>
              <div className="mb-5 grid grid-cols-2 gap-3">
                <Card strong label={r.salesTotal} value={range.salesTotal} />
                <Card label={r.paymentsTotal} value={range.paymentsTotal} />
                <Card label={r.commissionTotal} value={range.commissionTotal} />
                <Card label={r.feesTotal} value={range.feesTotal} />
                <Card label={r.markupTotal} value={range.markupTotal} />
              </div>
              <Table
                title={r.perMerchant}
                head={[r.merchant, r.slipsNet, r.paid, r.balance]}
              >
                {range.perMerchant.length === 0 && <Empty cols={4} />}
                {range.perMerchant.map((m) => (
                  <tr key={m.merchantName}>
                    <td className={cell}>{m.merchantName}</td>
                    <td className={num}>{kyat(m.slipsNet)}</td>
                    <td className={num}>{kyat(m.paid)}</td>
                    <td className={num}>{kyat(m.balance)}</td>
                  </tr>
                ))}
              </Table>
              <Table
                title={r.dropoffs}
                collapsed
                rows={range.dropoffs.length}
                head={[r.date, r.merchant, r.vehicle]}
              >
                {range.dropoffs.length === 0 && <Empty cols={3} />}
                {range.dropoffs.map((d) => (
                  <tr key={d.id}>
                    <td className={cell}>{d.date}</td>
                    <td className={cell}>{d.merchantName}</td>
                    <td className={cell}>{d.vehicleNo}</td>
                  </tr>
                ))}
              </Table>
              <Table
                title={r.sales}
                collapsed
                rows={range.sales.length}
                head={[
                  r.date,
                  r.merchant,
                  r.product,
                  r.count,
                  r.weight,
                  r.price,
                  r.amount,
                ]}
              >
                {range.sales.length === 0 && <Empty cols={7} />}
                {range.sales.map((s, i) => (
                  <tr key={i}>
                    <td className={cell}>{s.date}</td>
                    <td className={cell}>
                      {s.merchantName} {s.vehicleNo}
                    </td>
                    <td className={cell}>{s.productName}</td>
                    <td className={num}>
                      {s.soldCount > 0 ? `${s.soldCount} ${s.countUnit}` : ""}
                    </td>
                    <td className={num}>
                      {s.soldWeightTicals > 0
                        ? weightText(s.soldWeightTicals)
                        : ""}
                    </td>
                    <td className={num}>{kyat(s.price)}</td>
                    <td className={num}>{kyat(s.amount)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className={cell} colSpan={6}>
                    {r.salesTotal}
                  </td>
                  <td className={num}>{kyat(range.salesTotal)}</td>
                </tr>
              </Table>
              <Table
                title={r.slips}
                collapsed
                rows={range.slips.length}
                head={[
                  r.serial,
                  r.date,
                  r.merchant,
                  r.goods,
                  r.commission,
                  r.fees,
                  r.net,
                  my.pay.note,
                ]}
              >
                {range.slips.length === 0 && <Empty cols={8} />}
                {range.slips.map((s) => (
                  <tr key={s.serialNo}>
                    <td className={cell}>{serialText(s.serialNo)}</td>
                    <td className={cell}>{s.date}</td>
                    <td className={cell}>{s.merchantName}</td>
                    <td className={num}>{kyat(s.goodsTotal)}</td>
                    <td className={num}>{kyat(s.commission)}</td>
                    <td className={num}>{kyat(s.fees)}</td>
                    <td className={num}>{kyat(s.net)}</td>
                    <td className={cell}>
                      <PaymentNotes notes={s.paymentNotes} />
                    </td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className={cell} colSpan={4}>
                    {r.commissionTotal}
                  </td>
                  <td className={num}>{kyat(range.commissionTotal)}</td>
                  <td className={num}>{kyat(range.feesTotal)}</td>
                  <td className={cell} colSpan={2} />
                </tr>
              </Table>
              <Table
                title={r.payments}
                collapsed
                rows={range.payments.length}
                head={[r.date, r.merchant, r.voucher, r.method, my.pay.note, r.amount]}
              >
                {range.payments.length === 0 && <Empty cols={6} />}
                {range.payments.map((p, i) => (
                  <tr key={i}>
                    <td className={cell}>{p.date}</td>
                    <td className={cell}>{p.merchantName}</td>
                    <td className={cell}>{p.voucherNo}</td>
                    <td className={cell}>{methodText(p.method)}</td>
                    <td className={`${cell} break-words`}>{p.note}</td>
                    <td className={num}>{kyat(p.amount)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className={cell} colSpan={5}>
                    {r.paymentsTotal}
                  </td>
                  <td className={num}>{kyat(range.paymentsTotal)}</td>
                </tr>
              </Table>
              <Table
                title={r.perProduct}
                head={[r.product, r.received, r.sold, r.amount, r.avgPrice]}
              >
                {range.perProduct.length === 0 && <Empty cols={5} />}
                {range.perProduct.map((p) => (
                  <tr key={p.productName}>
                    <td className={cell}>{p.productName}</td>
                    <td className={num}>
                      {qtyText(
                        p.receivedCount,
                        p.receivedWeightTicals,
                        p.countUnit,
                      )}
                    </td>
                    <td className={num}>
                      {qtyText(p.soldCount, p.soldWeightTicals, p.countUnit)}
                    </td>
                    <td className={num}>{kyat(p.soldAmount)}</td>
                    <td className={num}>{kyat(p.averagePrice)}</td>
                  </tr>
                ))}
              </Table>
            </>
          )}

          {kind === "profit" && range && (
            <>
              <div className="mb-5">
                <Card strong label={r.markupTotal} value={range.markupTotal} />
              </div>
              <Table
                title={r.kindProfit}
                head={[
                  r.serial,
                  r.merchant,
                  r.sales,
                  r.goods,
                  r.markup,
                  r.commission,
                  r.profit,
                  "",
                  my.pay.note,
                ]}
              >
                {range.profits.length === 0 && <Empty cols={9} />}
                {range.profits.map((p) => (
                  <tr key={p.dropoffId}>
                    <td className={cell}>{serialText(p.serialNo)}</td>
                    <td className={cell}>
                      {p.merchantName} {p.vehicleNo}
                    </td>
                    <td className={num}>{kyat(p.salesTotal)}</td>
                    <td className={num}>{kyat(p.goodsTotal)}</td>
                    <td className={num}>{kyat(p.markup)}</td>
                    <td className={num}>{kyat(p.commission)}</td>
                    <td className={num}>{kyat(p.profit)}</td>
                    <td className={cell}>
                      {p.soldOut ? r.soldOutYes : r.soldOutNo}
                    </td>
                    <td className={cell}>
                      <PaymentNotes notes={p.paymentNotes} />
                    </td>
                  </tr>
                ))}
              </Table>
            </>
          )}

          {kind === "stock" && overview && (
            <Table
              title={r.kindStock}
              head={[r.merchant, r.product, r.remaining, r.daysSince]}
            >
              {overview.stock.length === 0 && <Empty cols={4} />}
              {overview.stock.map((s, i) => (
                <tr key={i}>
                  <td className={cell}>
                    {s.merchantName} {s.vehicleNo}
                  </td>
                  <td className={cell}>{s.productName}</td>
                  <td className={num}>
                    {qtyText(
                      s.remainingCount,
                      s.remainingWeightTicals,
                      s.countUnit,
                    )}
                  </td>
                  <td className={num}>{s.daysSinceDropoff}</td>
                </tr>
              ))}
            </Table>
          )}

          {kind === "waiting" && overview && (
            <Table
              title={r.kindWaiting}
              head={[r.date, r.merchant, r.vehicle, r.daysSince, r.percentSold]}
            >
              {overview.waiting.length === 0 && <Empty cols={5} />}
              {overview.waiting.map((w) => (
                <tr key={w.dropoffId}>
                  <td className={cell}>{w.date}</td>
                  <td className={cell}>{w.merchantName}</td>
                  <td className={cell}>{w.vehicleNo}</td>
                  <td className={num}>{w.daysSinceDropoff}</td>
                  <td className={num}>{w.percentSold}</td>
                </tr>
              ))}
            </Table>
          )}

          {kind === "owed" && overview && (
            <>
              <div className="mb-5">
                <Card
                  strong
                  label={r.kindOwed}
                  value={overview.outstanding.reduce(
                    (a, o) => a + o.balance,
                    0,
                  )}
                />
              </div>
              <Table
                title={r.kindOwed}
                head={[r.merchant, r.balance, r.oldestUnpaid]}
              >
                {overview.outstanding.length === 0 && <Empty cols={3} />}
                {overview.outstanding.map((o) => (
                  <tr key={o.merchantName}>
                    <td className={cell}>{o.merchantName}</td>
                    <td className={num}>{kyat(o.balance)}</td>
                    <td className={cell}>{o.oldestUnpaidDate ?? ""}</td>
                  </tr>
                ))}
              </Table>
            </>
          )}

          <p className="mt-2 text-right text-sm">
            {r.printedAt}: {new Date().toLocaleString("en-GB")}
          </p>
        </section>
      </PrintingContext.Provider>
    </div>
  );
}
