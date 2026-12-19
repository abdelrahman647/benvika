"use client";

import Link from "next/link";
import StaffGate from "@/app/intake/StaffGate";
import { cameraJpeg, Preview } from "./Photo";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { localCutout } from "./localCutout";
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
  const [original, setOriginal] = useState<File>();
  const [pieces, setPieces] = useState<File[]>([]);
  const [photo, setPhoto] = useState<File>();
  const [processing, setProcessing] = useState("");
  const controller = useRef<AbortController | null>(null);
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

  useEffect(() => () => controller.current?.abort(), []);

  async function choose(file?: File) {
    if (!file || processing || busy) return;
    setProcessing("Preparing photo…");
    setError("");
    try {
      const jpeg = await cameraJpeg(file);
      setOriginal(jpeg);
      setPhoto(jpeg);
      setPieces([]);
    } catch {
      setError("Could not open that photo. Try a JPEG or PNG under 24 MB.");
    } finally {
      setProcessing("");
    }
  }

  async function clean() {
    if (!original || processing || busy) return;
    const request = new AbortController();
    controller.current = request;
    const timer = setTimeout(() => request.abort(), 90000);
    setProcessing("Removing background and counting pieces…");
    setError("");
    setPhoto(undefined);
    try {
      const results = await localCutout(original, request.signal);
      setPieces(results);
      setPhoto(results.length === 1 ? results[0] : undefined);
    } catch (e) {
      setError(request.signal.aborted ? "Photo processing timed out." :
        e instanceof Error ? e.message : "Photo processing failed.");
    } finally {
      clearTimeout(timer);
      setProcessing("");
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || processing) return;
    const form = new FormData(event.currentTarget);
    const seller = sellers?.find((s) => s.id === sellerId);

    const name = String(form.get("name") ?? "").trim();
    const color = String(form.get("color") ?? "").trim();
    const size = String(form.get("size") ?? "");
    const price = Number(form.get("price"));
    if (!seller || !name || !color || !size || !Number.isFinite(price) || price <= 0)
      return setError("Complete every field and enter a positive price.");
    if (!(photo instanceof File) || !photo.size || !photo.type.startsWith("image/"))
      return setError("Select a piece or choose a photo first.");
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const sku = await submitItem({ seller, photo, name, color, size, price });
      setSaved({ sku, name });
      setPhoto(undefined);
      setOriginal(undefined);
      setPieces(pieces.filter(piece => piece !== photo));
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
      <button autoFocus className="rounded-xl bg-lime-300 p-4 font-bold text-teal-950" onClick={() => {
        setPhoto(pieces[0]);
        setSaved(undefined);
      }}>{pieces.length ? `Add next piece (${pieces.length} left)` : "Add another item"}</button>
    </main>
  );

  return (
    <main className="min-h-dvh bg-stone-100 px-4 py-7 text-stone-900">
      <form onSubmit={save} className="mx-auto max-w-lg space-y-4">
        <p className="text-sm font-bold tracking-widest text-teal-800">WEKALA / INTAKE</p>
        <h1 className="text-3xl font-bold">Add an item</h1>
        <fieldset disabled={busy || !!processing} className="space-y-4 text-sm font-semibold">
          <label className="block">Seller
            <select required className={field} value={sellerId} onChange={e => setSellerId(e.target.value)} disabled={!sellers?.length}>
              <option value="">{!sellers ? "Loading sellers…" : sellers.length ? "Select seller" : "No sellers available"}</option>
              {sellers?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {["Take photo", "Choose photo"].map((title, i) =>
                <label key={title} className="cursor-pointer rounded-xl border border-teal-800 bg-teal-50 px-2 py-4 text-center text-teal-950 focus-within:ring-2">
                  {title}
                  <input className="sr-only" type="file" accept="image/*" capture={i === 0 ? "environment" : undefined}
                    onChange={event => {
                      void choose(event.target.files?.[0]);
                      event.target.value = "";
                    }} />
                </label>)}
            </div>
            {photo && <Preview photo={photo} />}
            {original && !pieces.length && <>
              <button type="button" onClick={clean} className="w-full rounded-xl bg-lime-300 p-3 font-bold text-teal-950">
                Remove background &amp; count pieces
              </button>
              <p className="text-xs font-normal text-stone-600">Free on this device. The first use downloads about 16 MB. Space items apart on a contrasting background.</p>
              {!photo && !processing && <button type="button" className="underline" onClick={() => { setPhoto(original); setError(""); }}>Use original photo</button>}
            </>}
            {pieces.length > 0 && <>
              <p role="status">{original ? "Estimated pieces" : "Remaining pieces"} · {pieces.length}</p>
              <p className="font-normal">Check the cutout. Touching pieces may count as one. Each save creates one SKU.</p>
              <div className="grid grid-cols-3 gap-2">
                {pieces.map((piece, index) => <button key={index} type="button" aria-pressed={piece === photo}
                  className="rounded-xl border-2 bg-white p-1 aria-pressed:border-teal-800" onClick={() => setPhoto(piece)}>
                  <Preview small photo={piece} />Piece {index + 1}
                </button>)}
              </div>
              {original && <button type="button" className="underline" onClick={() => { setPhoto(original); setPieces([]); }}>Discard cutouts and use original</button>}
            </>}
          </div>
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
        {processing && <p role="status">{processing}</p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={busy || !!processing || !photo || !sellers?.length} className={button}>{busy ? "Saving…" : "Add item"}</button>
      </form>
    </main>
  );
}
