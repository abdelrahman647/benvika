"use client";

import { useText } from "../mobile/language";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import StaffGate from "@/app/intake/StaffGate";
import JsBarcode from "jsbarcode";
import type { ItemWithSeller } from "./types";
import { canPrint, barcodeOptions, detectPriceChange, shouldBlockPrint } from "./labelUtils";

function BarcodeLabel({ item }: { item: ItemWithSeller }) {
  const t = useText();
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (svgRef.current) {
      JsBarcode(svgRef.current, item.sku, barcodeOptions(item.sku));
    }
  }, [item.sku]);

  return (
    <div className="label-card border-2 border-stone-400 rounded bg-white p-3 text-stone-900" style={{ width: "60mm", height: "40mm", breakInside: "avoid" }}>
      <div className="flex h-full flex-col justify-between">
        <div className="text-[10px] leading-tight">
          <p className="font-bold text-teal-900">{item.seller_name}</p>
          <p className="truncate text-xs font-semibold">{item.name}</p>
          <p className="text-[10px]">{t("Size:")} {item.size} {t("· Color:")} {item.color}</p>
          <p className="text-[10px] font-bold">{item.price.toFixed(2)} {t("EGP")}</p>
        </div>
        <div>
          <svg ref={svgRef} />
          <p className="text-center text-[10px] font-mono tracking-widest">{item.sku}</p>
        </div>
      </div>
    </div>
  );
}

type LabelRow = Omit<ItemWithSeller, "seller_name"> & { seller: { name: string } | null };

async function lookup(sku: string, signal: AbortSignal) {
  const { data, error } = await supabase.from("items")
    .select("id,sku,name,color,size,price,image_url,status,created_at,seller_id,seller:sellers!inner(name)")
    .eq("sku", sku).eq("status", "available").abortSignal(signal).maybeSingle<LabelRow>();
  if (error) throw new Error("Unable to verify this label. Check your connection and retry.");
  if (!data) throw new Error("Item not found or already sold.");
  const item = { ...data, seller_name: data.seller?.name ?? "Unknown" };
  if (!canPrint(item)) throw new Error(shouldBlockPrint(item) ?? "Cannot print this item.");
  return item;
}

function LabelsContent({ initial }: { initial: string }) {
  const t = useText();
  const [query, setQuery] = useState(initial);
  const [item, setItem] = useState<ItemWithSeller | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [retry, setRetry] = useState(0);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(async () => {
      const sku = query.trim().toUpperCase();
      if (!sku) return;
      if (!/^[A-Z]{3}-[A-HJ-NP-Z2-9]{6}$/.test(sku)) {
        setError("Enter a complete SKU like NAF-7K3M9Q.");
        return;
      }
      try {
        const result = await lookup(sku, controller.signal);
        if (!controller.signal.aborted) setItem(result);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Lookup failed.");
      }
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [query, retry]);

  async function print() {
    const signal = request.current?.signal;
    if (!signal || signal.aborted || !item || verifying) return;
    setVerifying(true);
    try {
      const fresh = await lookup(item.sku, signal);
      if (signal.aborted) return;
      if (detectPriceChange(item, fresh) || item.name !== fresh.name || item.color !== fresh.color ||
          item.size !== fresh.size || item.seller_name !== fresh.seller_name || item.id !== fresh.id) {
        setItem(fresh);
        setNotice("Item updated. Review the new label before printing again.");
        return;
      }
      if (navigator.userAgent.includes("WekalaAndroid/")) window.prompt("wekala-print");
      else window.print();
    } catch (e) {
      if (signal.aborted) return;
      setItem(null);
      setError(e instanceof Error ? e.message : "Unable to verify this label.");
    } finally {
      if (!signal.aborted) setVerifying(false);
    }
  }

  return <>
    <section className="mx-auto max-w-lg space-y-4 px-4 pt-6">
      <h1 className="text-3xl font-bold text-teal-950">{t("Barcode labels")}</h1>
      <label className="block font-semibold">{t("Search SKU")}
        <input type="search" autoComplete="off" autoCapitalize="characters" value={query}
          onChange={event => {
            request.current?.abort();
            setQuery(event.target.value);
            setItem(null);
            setVerifying(false);
            setNotice("");
            setError("");
          }} placeholder={t("Enter SKU…")} className="mt-2 block w-full rounded-xl border px-4 py-3 font-mono uppercase" />
      </label>
      {error ? <p role="alert" className="text-red-800">{t(error)} <button className="underline"
        onClick={() => { setError(""); setRetry(n => n+1); }}>{t("Retry")}</button></p>
        : query.trim() && !item ? <p role="status">{t("Finding item…")}</p> : null}
    </section>
    {item && <>
      <div id="print-area"><BarcodeLabel item={item} /></div>
      <div className="mx-auto max-w-lg space-y-3 px-4 text-center">
        {notice && <p role="status" className="rounded-xl bg-amber-50 p-3 text-amber-900">{t(notice)}</p>}
        <button disabled={verifying} onClick={print} className="w-full rounded-xl bg-teal-950 p-4 font-bold text-white">
          {verifying ? t("Verifying…") : t("Print label")}
        </button>
        <p className="text-sm text-stone-600">{t("60 × 40 mm · Code 128")}</p>
      </div>
    </>}
  </>;
}

function SearchLabel() {
  const sku = useSearchParams().get("sku") ?? "";
  return <LabelsContent key={sku} initial={sku} />;
}

export default function LabelsPage() {
  return <StaffGate><SearchLabel /></StaffGate>;
}
