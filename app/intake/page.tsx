"use client";

import { useText, decimal } from "../mobile/language";
import Scale from "./Scale";
import { estimate } from "./collection";
import Collection from "./CollectionView";
import TouchUp from "./TouchUp";
import FitCheck from "./FitCheck";
import { sizes, normalizeTag } from "@/lib/sizeChart";
import { swatch } from "@/lib/garmentColor";
import Link from "next/link";
import StaffGate, { useShop } from "@/app/intake/StaffGate";
import { cameraJpeg, Preview } from "./Photo";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { suggestedName } from "./garmentHints";
import { proportions, garmentHints, cutoutAlternative, localCutout } from "./localCutout";
import { submitItem } from "@/lib/intake";
import { supabase } from "@/lib/supabase";
import { shouldAutoFillFit } from "./fitSize";
import type { Seller } from "@/lib/types";

const field = "mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-base font-normal focus:outline-teal-700";
const button = "w-full rounded-xl bg-teal-900 p-4 font-bold text-white disabled:opacity-50";

type PieceEdits = { color: string; size: string; manualSize: boolean; measured?: boolean };
export default function Page() {
  return <StaffGate><Intake /></StaffGate>;
}

function Intake() {
  const shop = useShop();
  const t = useText();
  const [sellers, setSellers] = useState<Seller[] | null>(null);
  const [batch,setBatch]=useState(false);
  const [sellerId, setSellerId] = useState(shop || "");
  const [scale,setScale]=useState(0);
  const [original, setOriginal] = useState<File>();
  const [pieces, setPieces] = useState<File[]>([]);
  const [draft, setDraft] = useState({name:"", price:"", category:""});
  const drafts = useRef(new WeakMap<File, typeof draft>());
  function updateDraft(patch: Partial<typeof draft>) {
    const next = {...draft, ...patch};
    if (photoRef.current) drafts.current.set(photoRef.current, next);
    setDraft(next);
  }
  const [photo, setPhoto] = useState<File>();
  const [colorText, setColorText] = useState("");
  const [pieceKey, setPieceKey] = useState(0);
  const [tag, setTag] = useState("");
  const [detected, setDetected] = useState(new Map<File,string>());
  const edits = useRef(new WeakMap<File, PieceEdits>());
  const photoRef = useRef<File>();
  const colorRef = useRef("");
  const sizeRef = useRef("");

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

  function selectPiece(file?: File, suggestions = detected) {
    if (photoRef.current !== file) {
      setPieceKey(key => key + 1);
      const next = file && drafts.current.get(file);
      setDraft(next ?? {name:"", price:"", category:""});
    }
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
    if (draft.category) updateDraft({name:suggestedName(value, t(draft.category))});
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
    drafts.current.set(next, draft);
    const currentEdits = edits.current.get(current);
    if (currentEdits) edits.current.set(next, currentEdits);
    const colorSuggestion = detected.get(current);
    if (colorSuggestion && !detected.has(next)) {
      const nextDetected = new Map(detected);
      nextDetected.set(next, colorSuggestion);
      setDetected(nextDetected);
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
      if (active) setSellers(shop ? data.filter(s=>s.id===shop) : data);
    }
    load().catch((e) => {
      if (active) {
        setSellers([]);
        setError("Could not load sellers. " + e.message);
      }
    });
    return () => { active = false; };
  }, [shop]);

  useEffect(() => () => controller.current?.abort(), []);

  // Client demo: warm the free cutout model while staff frame the garment, so the first cut is fast.
  useEffect(() => {
    void fetch("/cutout/u2netp.onnx", { method: "get" }).catch(() => {});
  }, []);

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
      const suggestions = new Map(results.map(p => [p.file, t(p.color)]));
      setDetected(suggestions);
      setPieces(results.map(p => p.file));
      const recutting = source === original && pieces.length === results.length;
      results.forEach(({file}, i) => {
        const from = recutting ? pieces[i] : results.length === 1 ? source : undefined;
        if (!from) return;
        const prior = drafts.current.get(from);
        if (prior) drafts.current.set(file, prior);
        const existing = edits.current.get(from);
        if (existing) edits.current.set(file, existing);
      });
      const index = recutting && photo ? Math.max(0, pieces.indexOf(photo)) : 0;
      selectPiece(results[index].file, suggestions);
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
    let jpeg: File;
    try {
      jpeg = await cameraJpeg(file);
    } catch {
      setProcessing("");
      setError("Could not open that photo. Try a JPEG or PNG under 24 MB.");
      return;
    }
    setPieces([]);
    if (!photo) drafts.current.set(jpeg, draft);
    setScale(0);
    setOriginal(jpeg);
    selectPiece(jpeg);
    // Start the free on-device cutout as soon as the photo is ready.
    await runCutout(jpeg);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editing || pending.current || processing) return;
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
      const sku = await submitItem({ shop, seller, photo, name, color, size, price });
      setSaved({ sku, name });
      photoRef.current = undefined;
      setDraft({name:"", price:"", category:""});
      setPhoto(undefined);
      setScale(0);
      setOriginal(undefined);
      setPieces(pieces.filter(piece => piece !== photo));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save item.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const seller=sellers?.find(s=>s.id===sellerId);
  if(batch && seller) return <Collection seller={seller} close={()=>setBatch(false)}/>;
  if (saved) return (
    <main className="grid min-h-dvh place-content-center gap-6 bg-teal-950 px-4 text-center text-white">
      <p className="font-bold text-lime-300">{t("✓ Item added")}</p>
      <Link className="text-2xl font-bold underline" href="/inventory">{t("View stock")}</Link>
      <p className="break-all text-xl">{saved.name}</p>
      {!shop && <Link className="text-xs underline" href={`/labels?sku=${encodeURIComponent(saved.sku)}`}>{t("Print label")}</Link>}
      <button autoFocus className="rounded-xl bg-lime-300 p-4 font-bold text-teal-950" onClick={() => {
        selectPiece(pieces[0]);
        setSaved(undefined);
      }}>{pieces.length ? `${t("Add next piece")} (${pieces.length} ${t("left")})` : t("Add another item")}</button>
    </main>
  );

  const fit=photo ? estimate(proportions(photo),scale) : undefined;
  const hints = photo && garmentHints(photo);
  const categories = Array.from(new Set([hints?.category, "Jacket", "Hoodie", "T-shirt", "Trousers", "Dress", "Set"].filter((x): x is string => !!x)));
  const alternative = photo ? cutoutAlternative(photo) : undefined;

  return (
    <main className="min-h-dvh bg-stone-100 px-4 py-7 text-stone-900">
      <form onSubmit={save} className="mx-auto max-w-lg space-y-4">
        <p className="text-sm font-bold tracking-widest text-teal-800">{t("WEKALA / INTAKE")}</p>
        <h1 className="text-3xl font-bold">{t("Add an item")}</h1>
        <fieldset disabled={busy || !!processing} className="space-y-4 text-sm font-semibold">
          <label className="block">{t("Seller")}
            <select required className={field} value={sellerId} onChange={e => setSellerId(e.target.value)} disabled={!!shop || !sellers?.length}>
              <option value="">{!sellers ? t("Loading sellers…") : sellers.length ? t("Select seller") : t("No sellers available")}</option>
              {sellers?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          {!photo && <p>{t("Lay tops flat with sleeves apart and a straight measuring tape alongside. Photograph from directly above.")}</p>}
          {!photo && <button type="button" className={button} disabled={!seller} onClick={()=>setBatch(true)}>{t("Add collection · One price per item")}</button>}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {["Take photo", "Choose photo"].map((title, i) =>
                <label key={title} className="cursor-pointer rounded-xl border border-teal-800 bg-teal-50 px-2 py-4 text-center text-teal-950 focus-within:ring-2">
                  {t(title)}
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
                  <figcaption className="mt-1 text-center text-xs font-bold text-stone-500">{t("Before")}</figcaption>
                </figure>
                <figure className="m-0">
                  {photo ? <Preview photo={photo} /> : <div className="flex h-56 w-full items-center justify-center rounded-xl bg-white text-sm text-stone-400">{t("Cutting out…")}</div>}
                  <figcaption className={`mt-1 text-center text-xs font-bold ${processing ? "text-stone-400" : "text-teal-700"}`}>
                    {processing ? t("Cutting out…") : t("After")}
                  </figcaption>
                </figure>
              </div>
            )}
            {!original && photo && <Preview photo={photo} />}
            {!original && !photo && <p className="text-xs font-normal text-stone-600">
              {t("Use a plain background and leave space between pieces. First use downloads about 16 MB.")}
            </p>}
            {hints?.warning && <p role="status" className="rounded-xl bg-amber-50 p-3 text-amber-950">{t(hints.warning)}</p>}
            {photo && !processing && <div className="flex items-center justify-center gap-3">
              <button type="button" className="shrink-0 py-2 text-teal-900 underline"
                onClick={() => setEditing(true)}>{t("Touch up edges")}</button>
              {alternative && <button type="button" className="w-full rounded-xl border border-teal-800 bg-teal-50 py-3 text-teal-900"
                onClick={switchCutoutVariant}>
                {alternative.gentler ? t("Use gentler cut") : t("Use stronger automatic cleanup")}
              </button>}
            </div>}
            {editing && photo && <TouchUp file={photo} close={() => setEditing(false)} apply={result => {
              const previous = photo;
              setPieces(pieces.length ? pieces.map(p => p === previous ? result : p) : [result]);
              const next = new Map(detected);
              next.set(result, next.get(previous) ?? "");
              next.delete(previous);
              setDetected(next);
              drafts.current.set(result, draft);
              const previousEdits = edits.current.get(previous);
              if (previousEdits) edits.current.set(result, previousEdits);
              photoRef.current = result;
              setPhoto(result);
              setEditing(false);
              setError("");
            }} />}
            {pieces.length > 0 && <>
              <p role="status">{t("Estimated pieces ·")} {pieces.length}</p>
              {pieces.length > 1 && <><p className="font-normal">{t("Check the cutout. Touching pieces may count as one. Each save creates one SKU.")}</p>
              <div className="grid grid-cols-3 gap-2">
                {pieces.map((piece, index) => <button key={index} type="button" aria-pressed={piece === photo}
                  className="rounded-xl border-2 bg-white p-1 aria-pressed:border-teal-800" onClick={() => selectPiece(piece)}>
                  <Preview small photo={piece} />{t("Piece")} {index + 1}
                </button>)}
              </div>
              </>}
              {original && pieces.length === 1 && <div className="flex justify-between">
                <button type="button" className="underline" onClick={() => original && runCutout(original)}>{t("Re-cut")}</button>
                <button type="button" className="underline" onClick={() => {
                  drafts.current.set(original, draft);
                  if (photo) rememberEdits(original, {color:colorText, size:tag, manualSize:true});
                  selectPiece(original);
                  setPieces([]);
                }}>{t("Use original instead")}</button>
              </div>}
            </>}
          </div>
          <label className="block">{t("Item name")}<input required name="name" maxLength={120} className={field}
            placeholder={t("Type a name or pick below")} value={draft.name}
            onChange={e => updateDraft({name:e.target.value, category:""})} /></label>
          {photo && <div role="group" aria-label={t("Quick names")} className="flex flex-wrap gap-2">
            {categories.map(category => <button key={category} type="button"
              aria-pressed={draft.category===category}
              className="min-h-11 rounded-full border border-stone-300 bg-white px-3 text-sm aria-pressed:bg-teal-950 aria-pressed:text-white"
              onClick={() => updateDraft({category, name:suggestedName(colorText,t(category))})}>
              {hints?.category===category ? suggestedName(colorText,t(category)) : t(category)}
            </button>)}
          </div>}
          <div className="grid grid-cols-2 gap-3">
            <label>{t("Color")}
              <span className="relative block">
                <input required maxLength={50} name="color" className={field + " pr-9"} value={colorText} onChange={e => changeColor(e.target.value)} />
                {swatch(colorText,t) && <span aria-hidden="true" className="absolute right-3 top-4 h-5 w-5 rounded-full border" style={{backgroundColor:swatch(colorText,t)}} />}
              </span>
              {photo && detected.get(photo) && <span className="text-xs font-normal text-teal-800">{t("Suggested ·")} {detected.get(photo)}</span>}
            </label>
            <label>{t("Size")}<select required name="size" className={field} value={tag} onChange={e => chooseSize(e.target.value)}>
              <option value="">{t("Select size")}</option>
              {sizes.map(size => <option key={size}>{size}</option>)}
            </select></label>
          </div>
          {hints && hints.colors.length > 1 && <div role="group" aria-label={t("Detected colors")} className="flex flex-wrap gap-2">
            {[...hints.colors, hints.colors.join(" / ")].map(color => <button type="button" key={color}
              className="min-h-11 rounded-full border border-stone-300 bg-white px-3 text-sm aria-pressed:border-teal-800 aria-pressed:bg-teal-50"
              aria-pressed={colorText===color.split(" / ").map(t).join(" / ")} onClick={() => changeColor(color.split(" / ").map(t).join(" / "))}>
              {swatch(color) && <span className="mr-2 inline-block h-3 w-3 rounded-full border" style={{backgroundColor:swatch(color)}}/>}
              {color.split(" / ").map(t).join(" / ")}
            </button>)}
          </div>}
          <div role="group" aria-label={t("Quick size choices")} className="grid grid-cols-4 gap-2">
            {sizes.map(size => (
              <button key={size} type="button" aria-pressed={tag === size} onClick={() => chooseSize(size)}
                className={`rounded-lg border px-2 min-h-12 text-sm font-bold ${tag === size ? "border-teal-900 bg-teal-900 text-white" : "border-stone-300 bg-white text-stone-900"}`}>
                {size}
              </button>
            ))}
          </div>
          {original && <Scale file={original} onScale={setScale}/>}
          {fit && <p>{t("Estimated chest width")} {fit.width.toFixed(1)} {t("cm · shoulder to hem")} {fit.length.toFixed(1)} {t("cm ·")} {fit.size || t("Check measurements")}</p>}
          {scale>0 && !fit && <p>{t("Outline unclear. Enter the flat measurements below.")}</p>}
          <FitCheck photoFit={fit} key={pieceKey} tag={tag} onAutoFit={applyFitSuggestion} onChooseFit={(size) => chooseSize(size)} />
          <label className="block">{t("Price (EGP)")}<input required type="text" pattern="[0-9]+([.][0-9]{1,2})?" name="price" value={draft.price} onChange={e => updateDraft({price:decimal(e.target.value)})} inputMode="decimal" className={field} /></label>
        </fieldset>
        {processing && <p role="status">{t(processing)}</p>}
        {error && <p role="alert" className="text-red-700">{t(error)}</p>}
        <button disabled={busy || !!processing || !photo || !sellers?.length} className={button}>{busy ? t("Saving…") : t("Add item")}</button>
      </form>
    </main>
  );
}
