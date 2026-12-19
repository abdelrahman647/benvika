"use client";

import StaffGate from "@/app/intake/StaffGate";
import Image from "next/image";
import { useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import type { Item } from "@/lib/types";

type Product = Pick<Item, "sku" | "name" | "color" | "size" | "price" | "image_url" | "status"> & {
  sellers: { name: string } | null;
};

const money = new Intl.NumberFormat("en-EG", { style: "currency", currency: "EGP" });

export default function Page() {
  return <StaffGate><POS /></StaffGate>;
}

function POS() {
  const scanner = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [sku, setSku] = useState("");
  const [item, setItem] = useState<Product | null>(null);
  const [sales, setSales] = useState<Product[]>([]);
  const [totalCents, setTotalCents] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() {
    setSku("");
    setItem(null);
    scanner.current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const code = sku.trim().toUpperCase();
    if (pending.current || !code) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (!supabase) throw new Error("Supabase is not configured.");
      if (!item) {
        const { data, error } = await supabase.from("items")
          .select("sku,name,color,size,price,image_url,status,sellers(name)")
          .eq("sku", code).maybeSingle<Product>();
        if (error) throw new Error(error.message);
        if (data?.status !== "available") {
          setMessage("Not found or already sold");
          reset();
          return;
        }
        setItem(data);
        setSku(code);
        scanner.current?.focus();
        scanner.current?.select();
        return;
      }
      const { data, error } = await supabase.rpc("sell_item", { p_sku: item.sku });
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
      scanner.current?.focus();
    }
  }

  return (
    <main className="min-h-dvh bg-stone-100 p-5 text-stone-950 lg:p-10">
      <div className="mx-auto grid max-w-7xl gap-7 lg:grid-cols-[3fr_2fr]">
        <form onSubmit={submit} className="space-y-5" onKeyDown={e => {
          if (e.key === "Enter" && e.repeat) e.preventDefault();
          if (e.key === "Escape" && !busy) { reset(); setMessage(""); }
        }}>
          <h1 className="font-bold tracking-widest text-teal-800">WEKALA / CHECKOUT</h1>
          <label className="block text-xl font-semibold">Scan or enter SKU
            <input autoFocus autoComplete="off" ref={scanner} value={sku} readOnly={busy}
              onChange={e => { setSku(e.target.value); setItem(null); setMessage(""); }}
              className="mt-2 w-full rounded-2xl border bg-white p-5 font-mono text-4xl uppercase focus:outline-4 focus:outline-teal-700" />
          </label>
          <p role="status" className={`text-3xl font-bold ${message === "Sold" ? "text-green-700" : "text-red-700"}`}>{message}</p>
          {item && <article className="space-y-3 rounded-2xl bg-white p-6 text-xl">
            {item.image_url && <Image unoptimized src={item.image_url} alt={item.name} width={480} height={320} className="h-64 w-full object-contain" />}
            <p className="text-teal-800">{item.sellers?.name}</p>
            <h2 className="text-3xl font-bold">{item.name}</h2>
            <p>Size {item.size} · {item.color}</p>
            <p className="text-4xl font-bold">{money.format(item.price)}</p>
          </article>}
          <button disabled={busy || !sku.trim()} className="w-full rounded-2xl bg-teal-900 p-5 text-3xl font-bold text-white disabled:opacity-50">
            {busy ? "Working…" : item ? "Sell" : "Find item"}
          </button>
          <p className="text-lg">{item ? "Enter to confirm sale · Esc to cancel" : "Press Enter to look up an item"}</p>
        </form>
        <aside className="self-start rounded-2xl bg-white p-6">
          <div className="rounded-xl bg-teal-950 p-5 text-white">Session total
            <p className="mt-2 text-4xl font-bold text-lime-300">{money.format(totalCents / 100)}</p>
          </div>
          <h2 className="my-5 text-xl font-bold">Last 10 sales</h2>
          {!sales.length && <p>No sales yet</p>}
          <ol className="divide-y divide-stone-200">
            {sales.map(sale => <li key={sale.sku} className="flex justify-between gap-3 py-3">
              <div>{sale.name}<p className="font-mono text-stone-600">{sale.sku}</p></div>
              <strong>{money.format(sale.price)}</strong>
            </li>)}
          </ol>
        </aside>
      </div>
    </main>
  );
}
