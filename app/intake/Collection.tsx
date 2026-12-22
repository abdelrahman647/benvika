import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {generateSku} from "@/lib/sku";
import {sizes} from "@/lib/sizeChart";
import {supabase} from "@/lib/supabase";
import type {Seller} from "@/lib/types";
import {cameraJpeg, Preview} from "./Photo";
import {localCutout,garmentHints,proportions} from "./localCutout";
import {estimate} from "./collection";
import {scanProductSize} from "./autoSize";

type Piece={file:File;color:string;name:string;size:string;source:string;sku:string;url?:string};
const field="block w-full rounded-xl border bg-white p-3 text-base";
const action="block w-full rounded-xl bg-teal-950 p-4 text-center font-bold text-white disabled:opacity-50";

export default function Collection({seller,close}:{seller:Seller;close:()=>void}){
  const [pieces,setPieces]=useState<Piece[]>([]);
  const [price,setPrice]=useState("");
  const [width,setWidth]=useState("");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [done,setDone]=useState(false);
  const [locked,setLocked]=useState(false);
  const controller=useRef<AbortController>();
  const saving=useRef(false);
  useEffect(()=>()=>controller.current?.abort(),[]);
  function patch(i:number,change:Partial<Piece>){
    setPieces(old=>old.map((p,j)=>j===i?{...p,...change}:p));
  }
  async function take(file:File){
    if(busy || locked)return;
    const request=new AbortController();
    controller.current=request;
    const timer=setTimeout(()=>request.abort(),120000);
    setBusy("Separating garments…");
    setError("");
    try{
      const crops=await localCutout(await cameraJpeg(file,true),request.signal);
      const rows:Piece[]=[];
      for(const {file:crop,color} of crops){
        setBusy("Reading labels · "+(rows.length+1)+" of "+crops.length);
        const tag=await scanProductSize(crop,request.signal).catch(()=>null);
        if(request.signal.aborted)throw Error("Scan cancelled. Try fewer items.");
        const size=tag?.size || "";
        rows.push({file:crop,color,size,source:size?"Label":"",sku:generateSku(seller.slug),
          name:[color,garmentHints(crop)?.category || "Top"].filter(Boolean).join(" ")});
      }
      setPieces(rows);
    }catch(e){setError(e instanceof Error?e.message:"Could not process photo.")}
    finally{clearTimeout(timer);setBusy("");}
  }
  const ready=pieces.map(p=>{
    const fit=estimate(proportions(p.file),Number(width));
    return {...p,fit,size:p.source?p.size:fit?.size||""};
  });
  const valid=ready.length>0 && ready.every(p=>p.name.trim() && p.color.trim() && sizes.includes(p.size))
    && /^\d+(\.\d{1,2})?$/.test(price) && +price>0 && +price<=99999999.99;
  async function publish(){
    if(!valid || saving.current || busy)return;
    saving.current=true;
    setLocked(true);
    setError("");
    try{
      const bucket=supabase.storage.from("item-images");
      const rows=[];
      for(let i=0;i<ready.length;i++){
        const p=ready[i];
        setBusy("Uploading "+(i+1)+" of "+ready.length);
        const path=p.sku+".jpg";
        if(!p.url){
          const {error}=await bucket.upload(path,p.file,{contentType:"image/jpeg",upsert:false});
          if(error)throw Error("Photo upload failed. Check your connection and retry.");
          p.url=bucket.getPublicUrl(path).data.publicUrl;
          patch(i,{url:p.url});
        }
        rows.push({seller_id:seller.id,sku:p.sku,image_url:p.url,name:p.name.trim(),size:p.size,color:p.color.trim(),price:Number(price)});
      }
      setBusy("Publishing collection…");
      // One database statement. Keep the same unique keys on ambiguous retries.
      const {error}=await supabase.from("items").insert(rows);
      if(error)throw Error("Could not confirm publication. Check Stock before retrying.");
      setDone(true);
    }catch(e){setError(e instanceof Error?e.message:"Check Stock before retrying.");}
    finally{setBusy("");saving.current=false;}
  }
  return <main className="mx-auto max-w-lg space-y-4 bg-stone-50 p-4">
    <p className="text-sm font-bold text-teal-800">{seller.name}</p>
    <h1 className="text-3xl font-bold">{done?pieces.length+" listed":"Add a collection"}</h1>
    {done?<Link className={action} href="/inventory">View stock</Link>:<>
      <p>Lay up to 8 tops upright with space between them. Shoot straight down. Keep tags visible.</p>
      <fieldset disabled={!!busy || locked} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {["Take photo","Choose photo"].map((title,i)=><label key={title} className={action}>{title}
            <input className="sr-only" type="file" capture={i===0?"environment":undefined} accept="image/*"
              onChange={e=>{const file=e.target.files?.[0];if(file)void take(file);e.target.value="";}}/>
          </label>)}
        </div>
        <label className="block font-semibold">Price per garment (EGP)
          <input className={field} inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value.replace(",","."))}/>
        </label>
        <details className="rounded-xl border bg-white p-3">
          <summary className="font-semibold">Estimate sizes without tags</summary>
          <p className="my-2 text-sm">Measure the full width of the scene from the left to right photo edge. Keep the camera level. Spread sleeves away from the body. Recheck estimates against your tops chart.</p>
          <label>Full photo width (cm)<input className={field} inputMode="decimal" value={width} onChange={e=>setWidth(e.target.value.replace(",","."))}/></label>
        </details>
        {!!ready.length && <p className="font-bold">{ready.length} detected · Check each cut and size</p>}
        {ready.map((p,i)=><section key={p.sku} className="space-y-2 rounded-2xl border bg-white p-3">
          <Preview photo={p.file}/>
          <p className="text-sm text-amber-900">{garmentHints(p.file)?.warning}</p>
          <label className="block">Name<input className={field} maxLength={120} value={p.name} onChange={e=>patch(i,{name:e.target.value})}/></label>
          <div className="grid grid-cols-2 gap-2">
            <label>Color<input className={field} maxLength={50} value={p.color} onChange={e=>patch(i,{color:e.target.value})}/></label>
            <label>Size<select className={field} value={p.size} onChange={e=>patch(i,{size:e.target.value,source:"Manual"})}>
              <option value="">Pick size</option>{sizes.map(s=><option key={s}>{s}</option>)}
            </select></label>
          </div>
          <div className="flex justify-between text-sm"><span>{p.source || (p.fit?"Estimate · "+p.fit.width.toFixed(1)+" × "+p.fit.length.toFixed(1)+" cm":"Check size")}</span>
          <button className="underline" onClick={()=>setPieces(old=>old.filter(x=>x.sku!==p.sku))}>Exclude</button></div>
        </section>)}
      </fieldset>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error} <Link className="underline" href="/inventory">View stock</Link></p>}
      {!!ready.length && <button className={action} disabled={!valid||!!busy} onClick={publish}>
        {locked?"Retry publication":"Publish "+ready.length+" · EGP "+(Number(price)||0).toFixed(2)+" each"}
      </button>}
    </>}
    <button className="py-3 font-bold text-teal-900" disabled={!!busy} onClick={close}>Back to intake</button>
  </main>;
}
