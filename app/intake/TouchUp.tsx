"use client";

import { useText } from "../mobile/language";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { openLayer, saveLayer } from "./localCutout";

type Point = {x:number; y:number};
type Stroke = {restore:boolean; width:number; points:Point[]};

function paint(ctx:CanvasRenderingContext2D, pattern:CanvasPattern, stroke:Stroke, start:Point, end:Point) {
  ctx.globalCompositeOperation = stroke.restore ? "source-over" : "destination-out";
  ctx.strokeStyle = stroke.restore ? pattern : "black";
  ctx.lineCap = "round";
  ctx.lineWidth = stroke.width;
  ctx.beginPath();
  if (start === end) {
    ctx.fillStyle = ctx.strokeStyle;
    ctx.arc(start.x,start.y,stroke.width/2,0,2*Math.PI);
    ctx.fill();
    return;
  }
  ctx.moveTo(start.x,start.y);
  ctx.lineTo(end.x,end.y);
  ctx.stroke();
}

export default function TouchUp({file, close, apply}: {
  file:File; close:()=>void; apply:(result:File)=>void;
}) {
  const t = useText();
  const dialog=useRef<HTMLDialogElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const original=useRef<File>();
  const pattern=useRef<CanvasPattern>();
  const base=useRef<ImageData>();
  const history=useRef<Stroke[]>([]);
  const active=useRef<number>();
  const [count,setCount]=useState(0);
  const [restore,setRestore]=useState(false);
  const [size,setSize]=useState(18);
  const [ready,setReady]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");

  useEffect(()=>{
    const panel=dialog.current!;
    panel.showModal();
    let disposed=false;
    const target=canvas.current!;
    openLayer(file,target).then(({source,image})=>{
      try {
        if(disposed) return;
        const ctx=target.getContext("2d")!;
        original.current=source;
        pattern.current=ctx.createPattern(image,"no-repeat")!;
        base.current=ctx.getImageData(0,0,image.width,image.height);
        setReady(true);
      } finally { image.close(); }
    }).catch(()=>setError("Could not open the photo. Try a smaller image."));
    return ()=>{ disposed=true; panel.close(); };
  },[file]);

  function draw(e:PointerEvent<HTMLCanvasElement>, start:boolean) {
    if(!ready || saving || !e.isPrimary) return;
    const target=e.currentTarget;
    const rect=target.getBoundingClientRect();
    const scale=target.width/rect.width;
    const point={x:(e.clientX-rect.left)*scale,y:(e.clientY-rect.top)*scale};
    if(start) {
      target.setPointerCapture(e.pointerId);
      active.current=e.pointerId;
      history.current.push({restore,width:size*scale,points:[]});
      setCount(history.current.length);
    }
    if(active.current!==e.pointerId) return;
    const stroke=history.current[history.current.length-1];
    paint(target.getContext("2d")!,pattern.current!,stroke,stroke.points.at(-1)??point,point);
    stroke.points.push(point);
  }

  function undo() {
    active.current=undefined;
    history.current.pop();
    const ctx=canvas.current!.getContext("2d")!;
    ctx.putImageData(base.current!,0,0);
    for(const stroke of history.current) {
      stroke.points.forEach((p,i)=>paint(ctx,pattern.current!,stroke,stroke.points[i-1]??p,p));
    }
    setCount(history.current.length);
    setError("");
  }

  async function save() {
    setSaving(true);
    try { apply(await saveLayer(original.current!,canvas.current!)); }
    catch(e) { setError(e instanceof Error ? e.message : "Could not save changes."); setSaving(false); }
  }

  const button="rounded-xl border px-3 py-3 aria-pressed:bg-teal-900 aria-pressed:text-white disabled:opacity-50";
  return <dialog ref={dialog} aria-label={t("Clean up cutout")} onCancel={e=>{e.preventDefault(); if(!saving) close();}}
    className="m-auto w-[96vw] max-w-lg rounded-2xl p-4 text-stone-900 backdrop:bg-black/60">
    <h2 className="text-lg font-bold">{t("Clean up cutout")}</h2>
    <p className="my-2 font-normal">{restore ? t("Brush over missing fabric to bring it back.") : t("Brush away shadows, hangers or extra objects.")}</p>
    <canvas ref={canvas} onPointerDown={e=>draw(e,true)} onPointerMove={e=>draw(e,false)}
      onLostPointerCapture={()=>{active.current=undefined;}}
      className="mx-auto max-h-[49dvh] max-w-full touch-none rounded-lg bg-white ring-1 ring-stone-200" />
    {error && <p role="alert" className="my-2 text-red-800">{t(error)}</p>}
    <fieldset className="mt-3 space-y-3" disabled={!ready || saving}>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={button} aria-pressed={!restore} onClick={()=>setRestore(false)}>{t("Erase")}</button>
        <button type="button" className={button} aria-pressed={restore} onClick={()=>setRestore(true)}>{t("Restore")}</button>
        <button type="button" className={button} disabled={!count} onClick={undo}>{t("Undo")}</button>
      </div>
      <label className="flex items-center gap-3">{t("Brush")}
        <input type="range" min="3" max="60" value={size} onChange={e=>setSize(Number(e.target.value))} className="h-9 min-w-0 flex-1 accent-teal-800" />
        {size} px
      </label>
    </fieldset>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={button} disabled={saving} onClick={close}>{t("Cancel")}</button>
      <button type="button" className={button+" bg-teal-950 text-white"} disabled={!count || saving} onClick={save}>{t("Apply changes")}</button>
    </div>
  </dialog>;
}
