"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import StaffGate from "@/app/intake/StaffGate";
import JsBarcode from "jsbarcode";
import type { ItemWithSeller } from "./types";
import { canPrint, barcodeOptions } from "./labelUtils";

function useDebounce<T>(value: T, delay: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

function BarcodeLabel({ item }: { item: ItemWithSeller }) {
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
          <p className="text-[10px]">Size: {item.size} · Color: {item.color}</p>
          <p className="text-[10px] font-bold">{item.price.toFixed(2)} EGP</p>
        </div>
        <div>
          <svg ref={svgRef} />
          <p className="text-center text-[10px] font-mono tracking-widest">{item.sku}</p>
        </div>
      </div>
    </div>
  );
}

function LabelsContent() {
  const searchParams = useSearchParams();
  const initialSku = searchParams.get("sku") ?? "";
  const [query, setQuery] = useState(initialSku);
  const [results, setResults] = useState<ItemWithSeller[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [printItem, setPrintItem] = useState<ItemWithSeller | null>(null);
  const [verifying, setVerifying] = useState(false);

  const debouncedQuery = useDebounce(query, 300);

  useEffect(() => {
    if (!debouncedQuery.trim()) {
      setResults([]);
      return;
    }
    let active = true;
    setSearching(true);
    setError("");
    supabase
      .from("items")
      .select("id, sku, name, color, size, price, image_url, status, created_at, seller_id, seller: sellers!inner (name, slug)")
      .ilike("sku", debouncedQuery.trim())
      .limit(20)
      .then(({ data, error: e }) => {
        if (!active) return;
        setSearching(false);
        if (e) {
          setError(e.message);
          setResults([]);
        } else {
          setResults(
            (data ?? []).map((row) => {
              const sellerArr = row.seller as unknown as { name: string }[] | { name: string } | undefined;
              const sellerName = Array.isArray(sellerArr) ? sellerArr[0]?.name : sellerArr?.name;
              return {
                ...row,
                seller_name: sellerName ?? "Unknown",
              };
            }),
          );
        }
      });
    return () => { active = false; };
  }, [debouncedQuery]);

  const handlePrint = useCallback(async (item: ItemWithSeller) => {
    setVerifying(true);
    try {
      // Recheck availability and price before printing
      const { data, error: checkErr } = await supabase
        .from("items")
        .select("id, sku, name, color, size, price, status, seller_id, seller: sellers!inner (name)")
        .eq("id", item.id)
        .single();
      if (checkErr) {
        setError("Could not verify item before printing.");
        setPrintItem(null);
        return;
      }
      if (data.status !== "available") {
        setError("This item is no longer available. It may have been sold.");
        setPrintItem(null);
        return;
      }
      const sellerArr = (data as unknown as Record<string, unknown>).seller as unknown as { name: string }[] | { name: string } | undefined;
      const sellerName = Array.isArray(sellerArr) ? sellerArr[0]?.name : sellerArr?.name;
      setPrintItem({
        ...data,
        image_url: (data as unknown as Record<string, unknown>).image_url ?? null,
        created_at: (data as unknown as Record<string, unknown>).created_at ?? "",
        seller_name: sellerName ?? "Unknown",
      } as unknown as ItemWithSeller);
    } finally {
      setVerifying(false);
    }
  }, []);

  const handlePrintClick = useCallback(() => {
    window.print();
  }, []);

  return (
    <>
      <main className="min-h-[75vh] bg-stone-100 px-4 py-7">
        <div className="mx-auto max-w-lg space-y-6">
          <div>
            <p className="text-sm font-bold tracking-widest text-teal-800">WEKALA / LABELS</p>
            <h1 className="text-3xl font-bold text-stone-900">Printable Labels</h1>
            <p className="text-sm text-stone-500">Search by SKU to generate a scannable Code 128 label.</p>
          </div>

          <label className="block">
            <span className="text-sm font-semibold text-stone-700">Search SKU</span>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter SKU…"
              className="mt-1 block w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base focus:outline-teal-700"
              disabled={searching}
            />
          </label>

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">
              {error}
            </p>
          )}

          {searching && <p className="text-sm text-stone-500">Searching…</p>}

          {!searching && results.length === 0 && query.trim() && (
            <p className="text-sm text-stone-500">No items found for "{query}".</p>
          )}

          <div className="space-y-3">
            {results.map((item) => {
              const sold = item.status === "sold";
              const printable = canPrint(item);
              return (
                <div key={item.id} className="rounded-xl border border-stone-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-stone-900">{item.name}</p>
                      <p className="text-sm text-stone-500">
                        {item.seller_name} · {item.size} · {item.color} · {item.price.toFixed(2)} EGP
                      </p>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${sold ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>
                      {sold ? "SOLD" : "Available"}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-stone-400">{item.sku}</p>
                  {printable ? (
                    <button
                      onClick={() => handlePrint(item)}
                      disabled={verifying}
                      className="mt-2 w-full rounded-lg bg-teal-900 py-2 text-sm font-bold text-white disabled:opacity-50"
                    >
                      {verifying ? "Verifying…" : "Print Label"}
                    </button>
                  ) : (
                    <p className="mt-2 text-xs font-semibold text-red-600">
                      {sold ? "Sold — cannot print." : "Cannot print — missing price or invalid item."}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {/* Print-only section: visible only when printing */}
      {printItem && (
        <div id="print-area" className="hidden print:block">
          <BarcodeLabel item={printItem} />
        </div>
      )}

      {/* Controls hidden when printing */}
      {printItem && !verifying && (
        <div className="fixed inset-x-0 bottom-0 z-50 border-t border-stone-200 bg-white p-4 print:hidden">
          <div className="mx-auto flex max-w-lg items-center justify-between gap-4">
            <p className="text-sm font-semibold text-stone-700">Label ready for print</p>
            <div className="flex gap-3">
              <button
                onClick={() => setPrintItem(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-bold text-stone-700"
              >
                Cancel
              </button>
              <button
                onClick={handlePrintClick}
                className="rounded-lg bg-teal-900 px-4 py-2 text-sm font-bold text-white"
              >
                Print
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function LabelsPage() {
  return (
    <>
      <style>{`
        @media print {
          body > * { display: none !important; }
          #print-area { display: block !important; }
          #print-area .label-card {
            width: 60mm !important;
            height: 40mm !important;
          }
          @page { size: 60mm 40mm; margin: 2mm; }
        }
      `}</style>
      <StaffGate>
        <LabelsContent />
      </StaffGate>
    </>
  );
}