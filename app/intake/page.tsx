"use client";

import TouchUp from "./TouchUp";
import SizeScanner from "@/app/size-scanner/SizeScanner";
import FitCheck from "./FitCheck";
import { sizes, normalizeTag } from "@/lib/sizeChart";
import { swatch } from "@/lib/garmentColor";
import Link from "next/link";
import StaffGate from "@/app/intake/StaffGate";
import { cameraJpeg, Preview } from "./Photo";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { cutoutAlternative, localCutout } from "./localCutout";
import {
  decideAutoSize,
  scanProductSize,
  type AutoSizeToken,
  type IntakeSizeResult,
} from "./autoSize";
import { submitItem } from "@/lib/intake";
import { supabase } from "@/lib/supabase";
import { shouldAutoFillFit } from "./fitSize";
import type { Seller } from "@/lib/types";

const field = "mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-base font-normal focus:outline-teal-700";
const button = "w-full rounded-xl bg-teal-900 p-4 font-bold text-white disabled:opacity-50";

type PieceEdits = { color: string; size: string; manualSize: boolean; measured?: boolean };
type AutoScanEntry =
  | { status: "scanning" }
  | { status: "done"; result: IntakeSizeResult }
  | { status: "error" };

export default function Page() {
  return <StaffGate><Intake /></StaffGate>;
}

function Intake() {
  const [sellers, setSellers] = useState<Seller[] | null>(null);
  const [sellerId, setSellerId] = useState("");
  const [original, setOriginal] = useState<File>();
  const [pieces, setPieces] = useState<File[]>([]);
  const [photo, setPhoto] = useState<File>();
  const [colorText, setColorText] = useState("");
  const [scanning, setScanning] = useState(false);
  const [pieceKey, setPieceKey] = useState(0);
  const [tag, setTag] = useState("");
  const [detected, setDetected] = useState(new Map<File,string>());
  const [autoScans, setAutoScans] = useState<Map<File, AutoScanEntry>>(() => new Map());
  const edits = useRef(new WeakMap<File, PieceEdits>());
  const photoRef = useRef<File>();
  const colorRef = useRef("");
  const sizeRef = useRef("");
  const autoScansRef = useRef(autoScans);
  const scanRequest = useRef(0);
  const activeScan = useRef<AutoSizeToken | null>(null);
  const mounted = useRef(false);

  function rememberEdits(file: File | undefined, patch: Partial<PieceEdits>) {
    if (!file) return;
    const previous = edits.current.get(file);
    edits.current.set(file, {
      color: previous?.color ?? colorRef.current,
      size: previous?.size ?? sizeRef.current,
      manualSize: previous?.manualSize ?? false,
      measured: previous?.measured,
      ...patch,
    });
  }

  function updateAutoScans(update: (next: Map<File, AutoScanEntry>) => void) {
    if (!mounted.current) return;
    const next = new Map(autoScansRef.current);
    update(next);
    autoScansRef.current = next;
    setAutoScans(next);
  }

  function selectPiece(file?: File, suggestions = detected) {
    if (photoRef.current !== file) setPieceKey(key => key + 1);
    setScanning(false);
    const previous = file ? edits.current.get(file) : undefined;
    const color = previous?.color ?? (file ? suggestions.get(file) : undefined) ?? "";
    const size = previous?.size ?? "";
    setColorText(color);
    colorRef.current = color;
    setTag(size);
    sizeRef.current = size;
    photoRef.current = file;
    setPhoto(file);
  }

  function changeColor(value: string) {
    setColorText(value);
    colorRef.current = value;
    rememberEdits(photoRef.current, { color: value });
  }

  function chooseSize(value: string) {
    const next = normalizeTag(value);
    setTag(next);
    sizeRef.current = next;
    rememberEdits(photoRef.current, { size: next, manualSize: true, measured: false });
  }

  function applyAutoSize(file: File, size: string) {
    if (photoRef.current !== file) return;
    setTag(size);
    sizeRef.current = size;
    const previous = edits.current.get(file);
    edits.current.set(file, {
      color: previous?.color ?? colorRef.current,
      size,
      manualSize: previous?.manualSize ?? false,
    });
  }

  const applyFitSuggestion = useCallback((size: string | null) => {
    const file = photoRef.current;
    if (!file) return;
    const previous = edits.current.get(file);
    if (previous?.manualSize) return;
    if (!previous?.measured && !shouldAutoFillFit({ auto: size, options: [] },
      { size: sizeRef.current, manual: false })) return;
    const next = size ?? "";
    sizeRef.current = next;
    setTag(next);
    edits.current.set(file, {
      color: previous?.color ?? colorRef.current, manualSize: false, size: next, measured: !!next,
    });
  }, []);

  function switchCutoutVariant() {
    const current = photoRef.current;
    if (!current) return;
    const alternative = cutoutAlternative(current);
    if (!alternative) return;
    const next = alternative.file;
    const currentEdits = edits.current.get(current);
    if (currentEdits) edits.current.set(next, currentEdits);
    const colorSuggestion = detected.get(current);
    if (colorSuggestion && !detected.has(next)) {
      const nextDetected = new Map(detected);
      nextDetected.set(next, colorSuggestion);
      setDetected(nextDetected);
    }
    const currentScan = autoScansRef.current.get(current);
    if (currentScan?.status === "done") {
      updateAutoScans((map) => { map.set(next, currentScan); });
    }
    setPieces((currentPieces) => currentPieces.map((piece) => piece === current ? next : piece));
    photoRef.current = next;
    setPhoto(next);
    setError("");
  }
  const [editing, setEditing] = useState(false);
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

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => () => controller.current?.abort(), []);

  // Client demo: warm the free cutout model while staff frame the garment, so the first cut is fast.
  useEffect(() => {
    void fetch("/cutout/u2netp.onnx", { method: "get" }).catch(() => {});
  }, []);

  // Read a size from each finished piece photo automatically, once per File.
  // Cleanup variants and edited cutouts are new Files; finished reads can be
  // carried over so a late result never overwrites a seller's manual choice.
  useEffect(() => {
    if (!photo || processing || busy) return;
    if (!photo.type.startsWith("image/")) return;
    if (autoScansRef.current.has(photo)) return;
    const token: AutoSizeToken = { file: photo, request: ++scanRequest.current };
    activeScan.current = token;
    const request = new AbortController();
    updateAutoScans((next) => { next.set(photo, { status: "scanning" }); });
    scanProductSize(photo, request.signal)
      .then((result) => {
        if (request.signal.aborted || photoRef.current !== photo) return;
        const decision = decideAutoSize(token, activeScan.current, result, {
          size: edits.current.get(photo)?.measured ? "" : sizeRef.current,
          manual: edits.current.get(photo)?.manualSize === true,
        });
        if (!decision.commit) return;
        updateAutoScans((next) => { next.set(photo, { status: "done", result }); });
        if (decision.apply) applyAutoSize(photo, decision.size);
      })
      .catch(() => {
        if (request.signal.aborted || photoRef.current !== photo) return;
        if (activeScan.current !== token) return;
        updateAutoScans((next) => { next.set(photo, { status: "error" }); });
      });
    return () => {
      request.abort();
      if (activeScan.current === token) activeScan.current = null;
      if (autoScansRef.current.get(photo)?.status === "scanning") {
        updateAutoScans((next) => { next.delete(photo); });
      }
    };
    // Only the active photo or temporarily disabled processing should restart OCR.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, processing, busy]);

  async function runCutout(source: File) {
    if (processing || busy) return;
    const request = new AbortController();
    controller.current = request;
    const timer = setTimeout(() => request.abort(), 90000);
    setProcessing("Removing background and counting pieces…");
    setError("");
    try {
      const results = await localCutout(source, request.signal);
      if (request.signal.aborted) return;
      const suggestions = new Map(results.map(p => [p.file, p.color]));
      setDetected(suggestions);
      setPieces(results.map(p => p.file));
      selectPiece(results[0].file, suggestions);
    } catch (e) {
      if (request.signal.aborted) { setError("Photo processing timed out."); return; }
      setError(e instanceof Error ? e.message : "Photo processing failed.");
    } finally {
      clearTimeout(timer);
      setProcessing("");
    }
  }

  async function choose(file?: File) {
    if (!file || processing || busy) return;
    setProcessing("Preparing photo…");
    setError("");
    setPieces([]);
    let jpeg: File;
    try {
      jpeg = await cameraJpeg(file);
    } catch {
      setProcessing("");
      setError("Could not open that photo. Try a JPEG or PNG under 24 MB.");
      return;
    }
    updateAutoScans(map => map.clear());
    setOriginal(jpeg);
    selectPiece(jpeg);
    // Start the free on-device cutout as soon as the photo is ready.
    await runCutout(jpeg);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (scanning || editing || pending.current || processing) return;
    const form = new FormData(event.currentTarget);
    const seller = sellers?.find((s) => s.id === sellerId);

    const name = String(form.get("name") ?? "").trim();
    const color = String(form.get("color") ?? "").trim();
    const size = String(form.get("size") ?? "");
    const price = Number(form.get("price"));
    if (!seller || !name || !color || color.length > 50 || !sizes.includes(size) || !Number.isFinite(price) || price <= 0)
      return setError("Complete every field and enter a positive price.");
    if (!(photo instanceof File) || !photo.size || !photo.type.startsWith("image/"))
      return setError("Select a piece or choose a photo first.");
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const sku = await submitItem({ seller, photo, name, color, size, price });
      setSaved({ sku, name });
      photoRef.current = undefined;
      activeScan.current = null;
      updateAutoScans((next) => { next.delete(photo); });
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
        selectPiece(pieces[0]);
        setSaved(undefined);
      }}>{pieces.length ? `Add next piece (${pieces.length} left)` : "Add another item"}</button>
    </main>
  );

  const photoScan = photo ? autoScans.get(photo) : undefined;
  const scanResult = photoScan?.status === "done" ? photoScan.result : undefined;
  const alternative = photo ? cutoutAlternative(photo) : undefined;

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
            {original && (
              <div className="grid grid-cols-2 gap-2">
                <figure className="m-0">
                  <Preview photo={original} />
                  <figcaption className="mt-1 text-center text-xs font-bold text-stone-500">Before</figcaption>
                </figure>
                <figure className="m-0">
                  {photo ? <Preview photo={photo} /> : <div className="flex h-56 w-full items-center justify-center rounded-xl bg-white text-sm text-stone-400">Cutting out…</div>}
                  <figcaption className={`mt-1 text-center text-xs font-bold ${processing ? "text-stone-400" : "text-teal-700"}`}>
                    {processing ? "Cutting out…" : "After"}
                  </figcaption>
                </figure>
              </div>
            )}
            <p className="text-xs font-normal text-stone-600">
              Background removal is free on this device. The first use downloads about 16 MB.
              Check the edges after automatic cleanup. Try the gentler cut if details are missing.
              Space items apart on a contrasting background for the cleanest cut.
            </p>
            {photo && !processing && <div className="grid gap-2">
              <button type="button" className="w-full rounded-xl border border-teal-800 bg-white py-3 text-teal-900"
                onClick={() => setEditing(true)}>Clean up cutout · Erase / Restore</button>
              {alternative && <button type="button" className="w-full rounded-xl border border-teal-800 bg-teal-50 py-3 text-teal-900"
                onClick={switchCutoutVariant}>
                {alternative.gentler ? "Use gentler cut · keep more details" : "Use stronger automatic cleanup"}
              </button>}
            </div>}
            {editing && photo && <TouchUp file={photo} close={() => setEditing(false)} apply={result => {
              const previous = photo;
              setPieces(pieces.length ? pieces.map(p => p === previous ? result : p) : [result]);
              const next = new Map(detected);
              next.set(result, next.get(previous) ?? "");
              next.delete(previous);
              setDetected(next);
              const previousEdits = edits.current.get(previous);
              if (previousEdits) edits.current.set(result, previousEdits);
              const previousScan = autoScansRef.current.get(previous);
              if (previousScan?.status === "done") {
                updateAutoScans(map => { map.set(result, previousScan); });
              }
              photoRef.current = result;
              setPhoto(result);
              setEditing(false);
              setError("");
            }} />}
            {pieces.length > 0 && <>
              <p role="status">Estimated pieces · {pieces.length}</p>
              <p className="font-normal">Check the cutout. Touching pieces may count as one. Each save creates one SKU.</p>
              <div className="grid grid-cols-3 gap-2">
                {pieces.map((piece, index) => <button key={index} type="button" aria-pressed={piece === photo}
                  className="rounded-xl border-2 bg-white p-1 aria-pressed:border-teal-800" onClick={() => selectPiece(piece)}>
                  <Preview small photo={piece} />Piece {index + 1}
                </button>)}
              </div>
              {original && <div className="flex justify-between">
                <button type="button" className="underline" onClick={() => original && runCutout(original)}>Re-cut</button>
                <button type="button" className="underline" onClick={() => { selectPiece(original); setPieces([]); }}>Use original instead</button>
              </div>}
            </>}
          </div>
          <label className="block">Item name<input required name="name" className={field} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label>Color
              <span className="relative block">
                <input required maxLength={50} name="color" className={field + " pr-9"} value={colorText} onChange={e => changeColor(e.target.value)} />
                {swatch(colorText) && <span aria-hidden="true" className="absolute right-3 top-4 h-5 w-5 rounded-full border" style={{backgroundColor:swatch(colorText)}} />}
              </span>
              {photo && detected.get(photo) && <span className="text-xs font-normal text-teal-800">Suggested · {detected.get(photo)}</span>}
            </label>
            <label>Size<select required name="size" className={field} value={tag} onChange={e => chooseSize(e.target.value)}>
              <option value="">Select size</option>
              {sizes.map(size => <option key={size}>{size}</option>)}
            </select></label>
          </div>
          <div role="group" aria-label="Quick size choices" className="grid grid-cols-4 gap-2">
            {sizes.map(size => (
              <button key={size} type="button" aria-pressed={tag === size} onClick={() => chooseSize(size)}
                className={`rounded-lg border px-2 min-h-12 text-sm font-bold ${tag === size ? "border-teal-900 bg-teal-900 text-white" : "border-stone-300 bg-white text-stone-900"}`}>
                {size}
              </button>
            ))}
          </div>
          {photo && !processing && (
            <div className="space-y-2 text-sm font-normal">
              {(!photoScan || photoScan.status === "scanning") && (
                <p role="status" className="text-xs text-stone-600">Reading the size from the photo…</p>
              )}
              {photoScan?.status === "error" && (
                <p className="text-xs text-stone-600">Could not read a size tag from this photo. Choose a size or use “Read size from tag”.</p>
              )}
              {scanResult?.status === "confident" && scanResult.size && (
                scanResult.size === tag
                  ? <p role="status" className="text-xs text-teal-800">Size read from photo: <strong>{scanResult.size}</strong>. Check the label before saving.</p>
                  : <div className="flex flex-wrap items-center gap-2 rounded-xl border border-teal-700 bg-teal-50 p-2">
                      <span>Photo shows size <strong>{scanResult.size}</strong></span>
                      <button type="button" onClick={() => chooseSize(scanResult.size!)} className="rounded-lg border border-teal-800 bg-white px-3 py-1 font-bold text-teal-900">Use {scanResult.size}</button>
                    </div>
              )}
              {scanResult && scanResult.status !== "confident" && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-2 text-stone-800">
                  {scanResult.candidates.length > 0 ? <>
                    <p className="font-bold text-amber-900">Possible size from photo — tap to use</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {scanResult.candidates.map(candidate => (
                        <button key={candidate.size} type="button" aria-pressed={tag === candidate.size} onClick={() => chooseSize(candidate.size)}
                          className={`rounded-full border px-3 py-2 text-sm font-bold ${tag === candidate.size ? "border-teal-900 bg-teal-900 text-white" : "border-amber-400 bg-white text-stone-900"}`}>
                          {candidate.size} <span className="text-xs font-normal">{candidate.confidence}%</span>
                        </button>
                      ))}
                    </div>
                  </> : <p>{scanResult.outOfChart ? "The size on the photo tag is outside the XXS–XXL chart. Choose the size below or use “Read size from tag”." : "No readable label. Pick a size, scan the tag up close or enter measurements."}</p>}
                </div>
              )}
            </div>
          )}
          {photo && <div className="space-y-2">
            <button type="button" className="w-full rounded-xl border border-teal-800 bg-white py-3 text-teal-900"
              aria-expanded={scanning} onClick={() => setScanning(!scanning)}>
              {scanning ? "Cancel tag scan" : "Read size from tag"}
            </button>
            {scanning && <div onKeyDown={e => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
              <SizeScanner onConfirm={size => {
                chooseSize(size);
                setScanning(false);
              }} />
            </div>}
          </div>}
          <FitCheck key={pieceKey} tag={tag} onAutoFit={applyFitSuggestion} onChooseFit={(size) => chooseSize(size)} />
          <label className="block">Price (EGP)<input required type="number" name="price" inputMode="decimal" min="0.01" step="0.01" className={field} /></label>
        </fieldset>
        {processing && <p role="status">{processing}</p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={scanning || busy || !!processing || !photo || !sellers?.length} className={button}>{busy ? "Saving…" : "Add item"}</button>
      </form>
    </main>
  );
}
