"use client";

import { useText } from "../mobile/language";
import FitCheck from "../intake/FitCheck";
import Camera from "./Camera";
import StaffGate from "@/app/intake/StaffGate";
import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { payments } from "@/app/dashboard/report";
import type { Item, PaymentMethod } from "@/lib/types";

type Product = Pick<Item, "sku" | "name" | "color" | "size" | "price" | "image_url" | "status"> & {
  inventory_version?: number;
  sellers: { name: string } | null;
};

const money = new Intl.NumberFormat("en-EG", { style: "currency", currency: "EGP" });

export default function Page() {
  return <StaffGate><POS /></StaffGate>;
}

function POS() {
  const t = useText();
  const scanner = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [sku, setSku] = useState("");
  const [item, setItem] = useState<Product | null>(null);
  const [sales, setSales] = useState<Product[]>([]);
  const [totalCents, setTotalCents] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const [ledger, setLedger] = useState<boolean | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>("cash");

  useEffect(() => {
    let active = true;
    async function checkLedger() {
      const { error } = await supabase.from("sales").select("id", { head: true }).limit(1);
      if (!active) return;
      setLedger(!error);
      const saved = sessionStorage.getItem("wekala.payment");
      if (!error && saved && Object.hasOwn(payments, saved)) setPayment(saved as PaymentMethod);
    }
    if (window.matchMedia("(pointer: fine)").matches) scanner.current?.focus();
    void checkLedger();
    const selected = new URLSearchParams(window.location.search).get("stock");
    if (selected && /^[A-Z]{3}-[A-HJ-NP-Z2-9]{6}$/.test(selected)) {
      void checkout(selected, true);
    }
    return () => { active = false; };
  }, []);

  function reset() {
    setSku("");
    setItem(null);
    if (window.matchMedia("(pointer: fine)").matches) scanner.current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    await checkout(sku.trim().toUpperCase());
  }

  async function checkout(code: string, fromCamera = false) {
    if (fromCamera && item) return;
    if (pending.current || !code) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (!supabase) throw new Error("Supabase is not configured.");
      if (!item) {
        const { data, error } = await supabase.from("items")
          .select("*,sellers(name)")
          .eq("sku", code).maybeSingle<Product>();
        if (error) throw new Error(error.message);
        if (data?.status !== "available") {
          setMessage("Not found or already sold");
          reset();
          return;
        }
        setItem(data);
        setSku(code);
        if (window.matchMedia("(pointer: fine)").matches) scanner.current?.focus();
        if (window.matchMedia("(pointer: fine)").matches) scanner.current?.select();
        else scanner.current?.blur();
        return;
      }
      if (ledger === null) return;
      // The pre-ledger function accepts only p_sku. Never retry an uncertain sale.
      const args = item.inventory_version !== undefined
        ? { p_sku: item.sku, p_payment_method: payment, p_version: item.inventory_version }
        : ledger ? { p_sku: item.sku, p_payment_method: payment } : { p_sku: item.sku };
      const { data, error } = await supabase.rpc("sell_item", args);
      if (error) throw new Error(error.message);
      if (data === true) {
        setSales(previous => [item, ...previous].slice(0, 10));
        setTotalCents(total => total + Math.round(item.price * 100));
        setMessage("Sold");
      } else {
        setMessage("Already sold");
      }
      reset();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Request failed. Scan again.");
      reset();
    } finally {
      pending.current = false;
      setBusy(false);
      if (window.matchMedia("(pointer: fine)").matches) scanner.current?.focus();
    }
  }

  return (
    <main className="min-h-dvh bg-stone-100 p-5 text-stone-950 lg:p-10">
      <div className="mx-auto grid max-w-7xl gap-7 lg:grid-cols-[3fr_2fr]">
        <form onSubmit={submit} className="space-y-5" onKeyDown={e => {
          if (e.key === "Enter" && e.repeat) e.preventDefault();
          if (e.key === "Escape" && !busy) { reset(); setMessage(""); }
        }}>
          <h1 className="font-bold tracking-widest text-teal-800">{t("WEKALA / CHECKOUT")}</h1>
          {!item && <a className="block rounded-xl bg-teal-950 p-4 text-center font-bold text-white" href="/inventory/">{t("Choose from stock")}</a>}
          {!item && !busy && <Camera onScan={code => void checkout(code, true)} />}
          <label className="block text-xl font-semibold">{t("Scan or enter SKU")}
            <input autoComplete="off" ref={scanner} value={sku} readOnly={busy}
              onChange={e => { setSku(e.target.value); setItem(null); setMessage(""); }}
              className="mt-2 w-full rounded-2xl border bg-white p-4 font-mono text-2xl sm:text-4xl uppercase focus:outline-4 focus:outline-teal-700" />
          </label>
          <p role="status" className={`text-3xl font-bold ${message === "Sold" ? "text-green-700" : "text-red-700"}`}>{t(message)}</p>
          {item && <article className="space-y-3 rounded-2xl bg-white p-6 text-xl">
            {item.image_url && <Image unoptimized src={item.image_url} alt={item.name} width={480} height={320} className="h-36 sm:h-64 w-full object-contain" />}
            <p className="text-teal-800">{item.sellers?.name}</p>
            <h2 className="text-3xl font-bold">{item.name}</h2>
            <p>{t("Size")} {item.size} · {item.color}</p>
            <FitCheck key={item.sku} tag={item.size} />
            <p className="text-4xl font-bold">{t(money.format(item.price))}</p>
          </article>}
          {item && (ledger ? (
            <fieldset disabled={busy}>
              <legend className="mb-2 text-lg font-semibold">{t("Payment method")}</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {Object.entries(payments).map(([method, label]) => (
                  <button key={method} type="button" aria-pressed={payment === method}
                    className="rounded-xl border bg-white py-3 font-bold aria-pressed:border-teal-900 aria-pressed:bg-teal-900 aria-pressed:text-white"
                    onClick={() => {
                      setPayment(method as PaymentMethod);
                      sessionStorage.setItem("wekala.payment", method);
                      if (window.matchMedia("(pointer: fine)").matches) scanner.current?.focus();
                    }}>{t(label)}</button>
                ))}
              </div>
            </fieldset>
          ) : <p role="note">{ledger === null ? t("Checking payment options…") : t("Cash only · Sales ledger unavailable. Check the dashboard before relying on reports.")}</p>)}
          <button disabled={busy || !sku.trim() || (!!item && ledger === null)} className="w-full rounded-2xl bg-teal-900 p-5 text-3xl font-bold text-white disabled:opacity-50">
            {busy ? t("Working…") : item ? t("Sell") : t("Find item")}
          </button>
          {item && <button type="button" disabled={busy} className="w-full rounded-xl border bg-white p-3 font-semibold" onClick={reset}>{t("Cancel checkout")}</button>}
          <p className="hidden text-lg md:block">{item ? t("Enter to confirm sale · Esc to cancel") : t("Press Enter to look up an item")}</p>
        </form>
        <aside className="self-start rounded-2xl bg-white p-6">
          <div className="rounded-xl bg-teal-950 p-5 text-white">{t("Session total")}
            <p className="mt-2 text-4xl font-bold text-lime-300">{t(money.format(totalCents / 100))}</p>
          </div>
          <h2 className="my-5 text-xl font-bold">{t("Last 10 sales")}</h2>
          {!sales.length && <p>{t("No sales yet")}</p>}
          <ol className="divide-y divide-stone-200">
            {sales.map(sale => <li key={sale.sku} className="flex justify-between gap-3 py-3">
              <div>{sale.name}<p className="font-mono text-stone-600">{sale.sku}</p></div>
              <strong>{t(money.format(sale.price))}</strong>
            </li>)}
          </ol>
        </aside>
      </div>
    </main>
  );
}
