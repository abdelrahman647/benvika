"use client";

import { useText, decimal } from "../mobile/language";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import StaffGate, { useShop } from "@/app/intake/StaffGate";
import { supabase } from "@/lib/supabase";
import type { Item } from "@/lib/types";
import { details, sizes } from "./details";

type Stock = Item & { sellers: { name: string } | null; inventory_version?: number };
const limit = 24;
const filterPunctuation = new RegExp(String.raw`[^\p{L}\p{N} -]`, "gu");
const field = "block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base font-normal";
const button = "rounded-lg border bg-white px-4 py-2 text-sm font-semibold hover:bg-teal-50 disabled:opacity-50";
const primary = "rounded-lg bg-teal-950 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50";

export default function Page() {
  return <StaffGate><Inventory /></StaffGate>;
}

function Inventory() {
  const shop = useShop();
  const t = useText();
  const [rows, setRows] = useState<Stock[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Stock | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    const timer = setTimeout(async () => {
      let request = supabase.from("items").select("*,sellers(name)", { count: "exact" })
        .eq("status", "available").order("created_at", { ascending: false }).order("sku");
      if (shop) request=request.eq("seller_id",shop);
      // Only interpolate literal letters, numbers, spaces and hyphens into PostgREST filters.
      const term = query.replace(filterPunctuation, " ").trim();
      if (term) request = request.or(`sku.ilike.*${term}*,name.ilike.*${term}*`);
      const result = await request.range(page * limit, (page + 1) * limit - 1)
        .abortSignal(abort.signal).returns<Stock[]>();
      if (abort.signal.aborted) return;
      if (page && (result.error?.code === "PGRST103" || result.data?.length === 0)) {
        setPage(0);
        return;
      }
      if (result.error) setError("Could not load stock. Check your connection and refresh.");
      setRows(result.data ?? []);
      setCount(result.count ?? 0);
      setLoading(false);
    }, 200);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query, page, revision, shop]);

  function refresh() {
    setEditing(null);
    setRevision(value => value + 1);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || saving || editing.inventory_version === undefined) return;
    const values = details(new FormData(event.currentTarget));
    if (!values) return setError("Check the fields and enter a positive price with up to two decimal places.");
    setSaving(true);
    setError("");
    try {
      const { data, error } = await supabase.rpc("edit_inventory_item", {
        p_sku: editing.sku, p_version: editing.inventory_version, ...values,
      });
      if (error) return setError("Could not confirm the update. Cancel and refresh before retrying.");
      if (data !== true) return setError("This item changed or sold on another register. Cancel and refresh.");
      setNotice(`Saved ${editing.sku}.`);
      refresh();
    } catch {
      setError("Connection lost. Cancel and refresh to check the saved details.");
    } finally {
      setSaving(false);
    }
  }

  return <main className="min-h-screen bg-stone-50 p-4 text-stone-950 sm:p-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-teal-800">{t("Wekala / Available stock")}</p>
        <h1 className="mt-1 text-3xl font-bold">{t("Inventory")}</h1>
      </div>
      {!editing && <button className={button} onClick={() => { setNotice(""); refresh(); }}>{t("Refresh")}</button>}
    </header>
    {error && <p role="alert" className="my-4 text-red-800">{t(error)}</p>}
    {notice && <p role="status" className="my-4 text-teal-800">{t(notice)}</p>}
    {editing ? <form onSubmit={save} className="mx-auto mt-6 max-w-lg rounded-2xl border bg-white p-5">
      <h2 className="text-xl font-bold">{t("Edit")} {editing.sku}</h2>
      <p className="mb-5 text-sm text-stone-600">{editing.sellers?.name}</p>
      <fieldset disabled={saving} className="space-y-4 text-sm font-semibold">
        <label className="block">{t("Item name")}<input className={field} name="name" required maxLength={120} defaultValue={editing.name} /></label>
        <label className="block">{t("Color")}<input className={field} name="color" required maxLength={50} defaultValue={editing.color} /></label>
        <label className="block">{t("Size")}<select className={field} name="size" required defaultValue={sizes.includes(editing.size) ? editing.size : ""}>
          <option value="">{t("Select size")}</option>
          {sizes.map(size => <option key={size}>{size}</option>)}
        </select></label>
        <label className="block">{t("Price (EGP)")}<input className={field} name="price" inputMode="decimal" required pattern="[0-9]+([.][0-9]{1,2})?" onChange={e => { e.target.value = decimal(e.target.value); }} defaultValue={editing.price} /></label>
        <div className="flex justify-end gap-2">
          <button type="button" className={button} onClick={refresh}>{t("Cancel")}</button>
          <button className={primary}>{saving ? t("Saving…") : t("Save changes")}</button>
        </div>
      </fieldset>
    </form> : <>
      <div className="my-6 flex flex-wrap items-center gap-4">
        <input type="search" aria-label={t("Search by SKU or item name")} placeholder={t("Search by SKU or item name")}
          className={field + " max-w-md"} value={query} maxLength={120}
          onChange={event => { setQuery(event.target.value); setPage(0); setNotice(""); }} />
        {!error && <p role="status" className="text-sm text-stone-600">{loading ? t("Loading stock…") : count ? `${count} ${t("available")}` : query ? t("No matches") : t("No available items")}</p>}
      </div>
      {!loading && rows.some(row => row.inventory_version === undefined) &&
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm">{t("Read only. Apply the inventory database update to enable editing.")}</p>}
      {!loading && <ul className="grid gap-3 lg:grid-cols-2">
        {rows.map(row => <li key={row.sku} className="flex items-center gap-4 rounded-xl border bg-white p-4">
          {row.image_url && <Image unoptimized src={row.image_url} alt="" width={96} height={112} className="h-28 w-20 rounded-lg object-contain" />}
          <div className="min-w-0 flex-1 break-words">
            <h2 className="font-bold">{row.name}</h2>
            <p className="text-sm text-stone-600">{row.sellers?.name} · {row.size} · {row.color}</p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <strong>{t("EGP")} {Number(row.price).toFixed(2)}</strong>
              {!shop && <><a className="rounded-xl bg-teal-950 px-4 py-3 font-bold text-white" href={`/pos/?stock=${encodeURIComponent(row.sku)}`}>{t("Checkout")}</a>
              <Link className="hidden lg:block" aria-label={`${t("Barcode")} ${row.sku}`} href={`/labels?sku=${encodeURIComponent(row.sku)}`}>{t("Barcode")}</Link></>}
              {row.inventory_version !== undefined && <button className={button} aria-label={`${t("Edit")} ${row.sku}`}
                onClick={() => { setNotice(""); setEditing(row); }}>{t("Edit")}</button>}
            </div>
          </div>
        </li>)}
      </ul>}
      {count > limit && <div className="mt-5 flex items-center justify-center gap-3">
        <button className={button} disabled={!page || loading} onClick={() => setPage(page - 1)}>{t("Previous")}</button>
        {page + 1} / {Math.ceil(count / limit)}
        <button className={button} disabled={(page + 1) * limit >= count || loading} onClick={() => setPage(page + 1)}>{t("Next")}</button>
      </div>}
    </>}
  </main>;
}
