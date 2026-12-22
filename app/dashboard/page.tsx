"use client";

import { useText } from "../mobile/language";
import { useEffect, useState } from "react";
import StaffGate from "@/app/intake/StaffGate";
import { loadReport } from "./load";
import { cairoDay, csv, groupBy, money, payments, preset, shift, timestamp } from "./report";

type Report = Awaited<ReturnType<typeof loadReport>>;
const action = "rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-stone-100 disabled:opacity-50";
const panel = "min-w-0 rounded-2xl border border-stone-200 bg-white p-5";
const ranges = ["Today", "7 days", "30 days", "Custom"];

export default function DashboardPage() {
  return <StaffGate><Dashboard /></StaffGate>;
}

function Dashboard() {
  const t = useText();
  const [period, setPeriod] = useState("7 days");
  const [custom, setCustom] = useState(() => preset(7));
  const [refresh, setRefresh] = useState(0);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const today = cairoDay();
  const { from, to } = period === "Custom" ? custom : preset(period === "Today" ? 1 : parseInt(period), today);
  const valid = from && to && from <= to && to <= today && from >= shift(to, -365);
  const key = [from, to, refresh].join("/");
  const [loaded, setLoaded] = useState("");
  const current = loaded === key ? report : undefined;

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    setError("");
    setReport(undefined);
    loadReport({ from, to }, controller.signal).then(data => {
      if (!controller.signal.aborted) setReport(data);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load sales.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoaded(key);
    });
    return () => controller.abort();
  }, [from, to, key, valid]);

  function download() {
    if (!current) return;
    if (navigator.userAgent.includes("WekalaAndroid/")) {
      window.prompt("wekala-csv", csv(current.rows));
      return;
    }
    const url = URL.createObjectURL(new Blob([csv(current.rows)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `wekala-sales-${from}-${to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-5 bg-stone-50 p-3 text-stone-900 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-widest text-teal-800">{t("WEKALA / ALL REGISTERS")}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{t("Sales dashboard")}</h1>
        </div>
        <div className="flex gap-2">
          <button className={action} onClick={() => setRefresh(n => n + 1)}>{t("Refresh")}</button>
          <button disabled={!current?.rows.length} onClick={download}
            className="rounded-lg bg-teal-900 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50">{t("Export CSV")}</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl border bg-white p-1">
          {ranges.map(value => <button key={value} aria-pressed={value === period}
            className="rounded-lg px-2 py-2 text-sm font-semibold aria-pressed:bg-teal-950 aria-pressed:text-white sm:px-4"
            onClick={() => { setPeriod(value); setSearch(""); }}>{t(value)}</button>)}
        </div>
        <p className="text-sm text-stone-600">{from} – {to} {t("· Cairo time")}</p>
      </div>
      {period === "Custom" && <div className="flex flex-wrap gap-4">
        {(["from","to"] as const).map(field => <label key={field} className="text-sm font-semibold capitalize">
          {t(field)} <input type="date" max={today} className="rounded-lg border p-2" value={custom[field]}
            onChange={event => setCustom({ ...custom, [field]: event.target.value })} />
        </label>)}
      </div>}
      {!valid ? <p role="alert">{t("Select up to 366 days ending on or before today.")}</p>
        : loaded !== key ? <p role="status" className={panel}>{t("Loading sales…")}</p>
        : error ? <p className="rounded-xl bg-amber-50 p-5 text-amber-950" role="alert">{t(error)}</p>
        : current && <>
          <div className="grid gap-4 tabular-nums md:grid-cols-3">
            {[
              ["Revenue", money(current.summary.revenue)],
              ["Items sold", current.summary.count],
              ["Average sale", money(current.summary.average)],
            ].map(([label, value], i) => <div key={label} className={i === 0 ? "rounded-2xl bg-teal-950 p-5 text-white" : panel}>
              <p className="text-sm font-medium">{t(String(label))}</p>
              <p className={`mt-3 break-words text-2xl font-bold tracking-tight ${i === 0 ? "text-lime-300" : ""}`}>{t(String(value))}</p>
            </div>)}
          </div>
          {!current.rows.length ? <div className={panel}>
            <h2 className="font-bold">{t("No sales recorded for this period")}</h2>
            <p className="mt-1 text-stone-600">{t("Sales made before the ledger was installed are excluded.")}</p>
          </div> : <>
            <div className="grid gap-4 lg:grid-cols-2">
              <Breakdown title={t("Daily revenue")} rows={current.days.map(d => ({
                id: d.day, label: d.day, revenue: d.revenue, count: d.items_sold,
              }))} />
              <Breakdown title={t("By seller")} rows={current.sellers.map(s => ({
                id: s.seller_id, label: s.seller_name, revenue: s.revenue, count: s.items_sold,
              }))} />
              <Breakdown title={t("By cashier")} rows={groupBy(current.rows, "sold_by")} />
              <Breakdown title={t("By payment")} rows={groupBy(current.rows, "payment_method")} />
            </div>
            <div className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold">{t("Recent transactions")}</h2>
                <input type="search" aria-label={t("Search by SKU")} placeholder={t("Search by SKU")} value={search}
                  onChange={event => setSearch(event.target.value)} className="w-full rounded-lg border p-2 sm:w-60" />
              </div>
              <p className="my-3 text-sm text-stone-600">{t("Latest 50 matches. CSV includes all")} {current.rows.length} {t("sales in this period.")}</p>
              <Transactions report={current} search={search} />
            </div>
          </>}
        </>}
    </div>
  );
}

function Breakdown({ title, rows }: { title: string; rows: ReturnType<typeof groupBy> }) {
  const t = useText();
  const max = Math.max(1, ...rows.map(row => row.revenue));
  return <section className={panel}>
    <h2 className="mb-4 text-lg font-bold">{title}</h2>
    <ul className="max-h-64 space-y-4 overflow-auto text-sm tabular-nums">
      {rows.map(row => <li key={row.id}>
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <span className="break-all">{title === t("By payment") ? t(row.label) : row.label} <span className="text-stone-500">· {row.count} {t("sold")}</span></span>
          <strong>{t(money(row.revenue))}</strong>
        </div>
        <div className="mt-2 h-2 rounded-full bg-stone-100">
          <div className="h-full rounded-full bg-teal-700" style={{ width: (row.revenue / max * 100) + "%" }} />
        </div>
      </li>)}
    </ul>
  </section>;
}

function Transactions({ report, search }: { report: Report; search: string }) {
  const t = useText();
  const rows = report.rows.filter(row => row.sku.includes(search.trim().toUpperCase())).slice(0, 50);
  if (!rows.length) return <p>{t("No matching SKU.")}</p>;
  return <div className="overflow-auto">
    <table className="w-full whitespace-nowrap text-start text-sm">
      <thead className="bg-stone-100 text-stone-600">
        <tr>{["Time (Cairo)", "SKU", "Item", "Seller", "Price", "Payment", "Cashier"].map(h =>
          <th className="p-3" key={h}>{t(h)}</th>)}</tr>
      </thead>
      <tbody>{rows.map(row => <tr key={row.id} className="border-b [&>td]:p-3">
        <td>{timestamp(row.sold_at)}</td><td className="font-mono">{row.sku}</td>
        <td>{row.item_name}</td><td>{row.sellers?.name ?? row.seller_id}</td>
        <td className="font-semibold tabular-nums">{t(money(row.sale_price))}</td>
        <td>{t(payments[row.payment_method])}</td><td>{row.sold_by_email || row.sold_by}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
