"use client";

import Link from "next/link";
import StaffGate from "@/app/intake/StaffGate";
import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { submitItem } from "@/lib/intake";
import { supabase } from "@/lib/supabase";
import type { Seller } from "@/lib/types";

const field = "mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-base font-normal focus:outline-teal-700";
const button = "w-full rounded-xl bg-teal-900 p-4 font-bold text-white disabled:opacity-50";

export default function Page() {
  return <StaffGate><Intake /></StaffGate>;
}

function Intake() {
  const [sellers, setSellers] = useState<Seller[] | null>(null);
  const [sellerId, setSellerId] = useState("");
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ sku: string; name: string }>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) throw new Error("Supabase is not configured.");
      const { data, error } = await supabase.from("sellers").select("id,name,slug").order("name");
      if (error) throw new Error(error.message);
      if (active) setSellers(data);
    }
    load().catch((e) => {
      if (active) {
        setSellers([]);
        setError("Could not load sellers. " + e.message);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const form = new FormData(event.currentTarget);
    const seller = sellers?.find((s) => s.id === sellerId);
    const photo = form.get("photo");
    const name = String(form.get("name") ?? "").trim();
    const color = String(form.get("color") ?? "").trim();
    const size = String(form.get("size") ?? "");
    const price = Number(form.get("price"));
    if (!seller || !name || !color || !size || !Number.isFinite(price) || price <= 0)
      return setError("Complete every field and enter a positive price.");
    if (!(photo instanceof File) || !photo.size || !photo.type.startsWith("image/"))
      return setError("Choose an image file.");
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const sku = await submitItem({ seller, photo, name, color, size, price });
      setSaved({ sku, name });
      setPreview("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save item.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (saved) return (
    <main className="grid min-h-dvh place-content-center gap-6 bg-teal-950 px-4 text-center text-white">
      <p className="font-bold text-lime-300">✓ Item added</p>
      <h1 className="font-mono text-[min(14vw,7rem)] font-bold">{saved.sku}</h1>
      <p className="break-all text-xl">{saved.name}</p>
      <Link className="rounded-xl border border-teal-600 p-3 font-bold" href={`/labels?sku=${encodeURIComponent(saved.sku)}`}>Print label</Link>
      <button autoFocus className="rounded-xl bg-lime-300 p-4 font-bold text-teal-950" onClick={() => setSaved(undefined)}>Add another item</button>
    </main>
  );

  return (
    <main className="min-h-dvh bg-stone-100 px-4 py-7 text-stone-900">
      <form onSubmit={save} className="mx-auto max-w-lg space-y-4">
        <p className="text-sm font-bold tracking-widest text-teal-800">WEKALA / INTAKE</p>
        <h1 className="text-3xl font-bold">Add an item</h1>
        <fieldset disabled={busy} className="space-y-4 text-sm font-semibold">
          <label className="block">Seller
            <select required className={field} value={sellerId} onChange={e => setSellerId(e.target.value)} disabled={!sellers?.length}>
              <option value="">{!sellers ? "Loading sellers…" : sellers.length ? "Select seller" : "No sellers available"}</option>
              {sellers?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="relative flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-teal-700 bg-teal-50 p-3 text-teal-900 focus-within:ring-2">
            {preview && <Image unoptimized src={preview} alt="Item preview" width={240} height={200} className="h-48 object-contain" />}
            {preview ? "Replace photo" : "+ Take or choose a photo"}
            <input className="sr-only" required name="photo" type="file" accept="image/*" capture="environment"
              onChange={e => {
                const file = e.target.files?.[0];
                setPreview(file?.type.startsWith("image/") ? URL.createObjectURL(file) : "");
              }} />
          </label>
          <label className="block">Item name<input required name="name" className={field} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label>Color<input required name="color" className={field} /></label>
            <label>Size<select required name="size" className={field}>
              <option value="">Select size</option>
              {["S","M","L","XL","XXL"].map(size => <option key={size}>{size}</option>)}
            </select></label>
          </div>
          <label className="block">Price (EGP)<input required type="number" name="price" inputMode="decimal" min="0.01" step="0.01" className={field} /></label>
        </fieldset>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={busy || !sellers?.length} className={button}>{busy ? "Saving…" : "Add item"}</button>
      </form>
    </main>
  );
}
