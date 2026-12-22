"use client";

import { useText, useLanguage } from "../mobile/language";
import Link from "next/link";
import { useEffect, useState } from "react";
import Install from "./Install";
import AutoUpdate from "./AutoUpdate";
import StaffGate, { useShop } from "@/app/intake/StaffGate";
import { cairoDay, money, totals, type Day } from "@/app/dashboard/report";
import { supabase } from "@/lib/supabase";
import { Icon } from "./Navigation";

export default function Mobile() {
  return <><Install /><StaffGate><Home /></StaffGate></>;
}

function Home() {
  const t=useText();
  const shop=useShop();
  if(!shop) return <StaffHome/>;
  return <div className="mx-auto max-w-xl space-y-4 px-4 py-6 text-teal-950">
    <AutoUpdate/>
    <h1 className="text-3xl font-bold">{t("My shop")}</h1>
    <Link className="flex gap-4 rounded-2xl bg-lime-300 p-6 font-bold" href="/intake"><Icon name="Add"/>{t("Add an item")}</Link>
    <Link className="flex gap-4 rounded-2xl bg-teal-100 p-6 font-bold" href="/inventory"><Icon name="Stock"/>{t("Inventory")}</Link>
  </div>;
}

function StaffHome() {
  const t = useText();
  const lang = useLanguage();
  const [summary, setSummary] = useState<{ revenue: number; count: number; stock: number }>();
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const today = cairoDay();
  useEffect(() => {
    const abort = new AbortController();
    const reload = () => setRefresh(n => n + 1);
    window.addEventListener("focus", reload);
    setSummary(undefined);
    setError(false);
    async function load() {
      const [sales, stock] = await Promise.all([
        supabase.rpc("sales_daily", { p_from: today, p_to: today }).abortSignal(abort.signal).returns<Day[]>(),
        supabase.from("items").select("id", { count: "exact", head: true }).eq("status","available").abortSignal(abort.signal),
      ]);
      if (abort.signal.aborted) return;
      if (sales.error || !Array.isArray(sales.data) || stock.error || stock.count === null) return setError(true);
      setSummary({ ...totals(sales.data), stock: stock.count });
    }
    load().catch(() => { if (!abort.signal.aborted) setError(true); });
    return () => { abort.abort(); window.removeEventListener("focus", reload); };
  }, [refresh, today]);

  return <div className="mx-auto max-w-xl space-y-5 px-4 py-5 text-teal-950">
    <AutoUpdate />
    <div className="flex items-center justify-between">
      <h1 className="text-3xl font-bold tracking-tight">{t("Today")}</h1>
      <button onClick={() => setRefresh(n => n+1)} aria-label={t("Refresh totals")} className="flex items-center gap-3 text-sm">
        {new Date(today + "T12:00Z").toLocaleDateString(lang === "en" ? "en-GB" : "ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "short" })} {t("· Cairo")}
        <Icon name="Refresh" />
      </button>
    </div>
    <section aria-live="polite" className="relative overflow-hidden rounded-3xl bg-teal-950 p-5 text-white">
      <svg className="absolute end-0 top-0 w-28" viewBox="0 0 110 112" fill="none" aria-hidden="true">
        <path d="M83 -6Q49 34 62 51T113 5M110 41Q59 82 47 51T64 -5" stroke="#115e59" strokeWidth="14"/>
        <g transform="rotate(23 66 56)">
          <path d="M34 43 56 21h20l20 22v44H34z" fill="#bef264"/>
          <circle cx="65" cy="34" r="5" fill="#042f2e"/>
          <path d="M65 34Q44 1 76 -12" stroke="white" strokeWidth="2.5"/>
          <path d="M46 55v20m5-20v20m8-20v20m5-20v20m4-20v20m9-20v20m6-20v20" stroke="#042f2e" strokeWidth="3"/>
        </g>
      </svg>
      <p className="text-sm font-medium text-teal-100">{t("Sales today")}</p>
      {error ? <p role="alert" className="me-20 py-3">{t("Totals unavailable. Check your connection and refresh.")}</p> :
        <p className="relative me-20 mt-2 text-3xl font-bold tracking-tight text-lime-300">{summary ? t(money(summary.revenue)) : t("Loading…")}</p>}
      <div className="mt-7 grid grid-cols-2 border-t border-teal-800 pt-4">
        <Link href="/dashboard" className="border-e border-teal-800"><b className="block text-xl">{summary?.count ?? "—"}</b>{t("Items sold")}</Link>
        <Link href="/inventory" className="ps-5"><b className="block text-xl">{summary?.stock ?? "—"}</b>{t("In stock")}</Link>
      </div>
    </section>
    <div className="grid grid-cols-2 gap-3">
      <Link href="/pos" className="flex flex-col gap-4 rounded-2xl bg-lime-300 p-4 font-bold"><Icon name="Checkout" />{t("Checkout")}</Link>
      <Link href="/intake" className="flex flex-col gap-4 rounded-2xl bg-teal-100 p-4 font-bold"><Icon name="Add" />{t("Add an item")}</Link>
    </div>
    <div className="divide-y rounded-2xl border bg-white">
      {([["Stock", "Inventory", "/inventory"], ["Labels","Barcode labels","/labels"], ["Sales","Sales reports","/dashboard"], ["Status","System status","/status"]] as const).map(([icon,label,url]) =>
        <Link key={url} className="flex items-center gap-4 p-4 font-semibold" href={url}>
          <Icon name={icon} /><span className="flex-1">{t(label)}</span><Icon name="Next" />
        </Link>)}
    </div>

  </div>;
}
