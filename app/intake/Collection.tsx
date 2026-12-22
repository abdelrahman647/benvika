import { useText, decimal } from "../mobile/language";
import { useShop } from "./StaffGate";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {generateSku} from "@/lib/sku";
import {sizes} from "@/lib/sizeChart";
import {supabase} from "@/lib/supabase";
import type {Seller} from "@/lib/types";
import {cameraJpeg, Preview} from "./Photo";
import {localCutout,garmentHints,proportions} from "./localCutout";
import {estimate} from "./collection";
import Scale from "./Scale";

type Piece={file:File;color:string;name:string;size:string;source:string;sku:string;url?:string};
const field="block w-full rounded-xl border bg-white p-3 text-base";
const action="block w-full rounded-xl bg-teal-950 p-4 text-center font-bold text-white disabled:opacity-50";

export default function Collection({seller,close}:{seller:Seller;close:()=>void}){
  const t = useText();
  const shop = useShop();
  const [pieces,setPieces]=useState<Piece[]>([]);
  const [price,setPrice]=useState("");
  const [original,setOriginal]=useState<File>();
  const [width,setWidth]=useState(0);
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
      const image=await cameraJpeg(file,true);
      const crops=await localCutout(image,request.signal);
      const rows:Piece[]=[];
      for(const {file:crop,color} of crops){
        rows.push({file:crop,color:t(color),size:"",source:"",sku:generateSku(seller.slug),
          name:[t(color),t(garmentHints(crop)?.category || "Top")].filter(Boolean).join(" ")});
      }
      setWidth(0);
      setOriginal(image);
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
        const path=(shop ? shop+"/" : "")+p.sku+".jpg";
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
    <h1 className="text-3xl font-bold">{done?pieces.length+t(" listed"):t("Add a collection")}</h1>
    {done?<Link className={action} href="/inventory">{t("View stock")}</Link>:<>
      <p>{t("Lay up to 8 tops upright with space between them. Shoot straight down. Spread sleeves away from the body and lay a measuring tape straight and flat beside the garments. Exclude the tape if detected as an item.")}</p>
      <fieldset disabled={!!busy || locked} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {["Take photo","Choose photo"].map((title,i)=><label key={title} className={action}>{t(title)}
            <input className="sr-only" type="file" capture={i===0?"environment":undefined} accept="image/*"
              onChange={e=>{const file=e.target.files?.[0];if(file)void take(file);e.target.value="";}}/>
          </label>)}
        </div>
        <label className="block font-semibold">{t("Price per garment (EGP)")}
          <input className={field} inputMode="decimal" value={price} onChange={e=>setPrice(decimal(e.target.value))}/>
        </label>
        {original && <Scale file={original} onScale={setWidth}/>}
        {!!ready.length && <p className="font-bold">{ready.length} {t("detected · Check each cut and size")}</p>}
        {ready.map((p,i)=><section key={p.sku} className="space-y-2 rounded-2xl border bg-white p-3">
          <Preview photo={p.file}/>
          <p className="text-sm text-amber-900">{t(garmentHints(p.file)?.warning || "")}</p>
          <label className="block">{t("Name")}<input className={field} maxLength={120} value={p.name} onChange={e=>patch(i,{name:e.target.value})}/></label>
          <div className="grid grid-cols-2 gap-2">
            <label>{t("Color")}<input className={field} maxLength={50} value={p.color} onChange={e=>patch(i,{color:e.target.value})}/></label>
            <label>{t("Size")}<select className={field} value={p.size} onChange={e=>patch(i,{size:e.target.value,source:e.target.value?"Manual":""})}>
              <option value="">{t("Pick size")}</option>{sizes.map(s=><option key={s}>{s}</option>)}
            </select></label>
          </div>
          <div className="flex justify-between text-sm"><span>{p.fit ? t("Chest ")+p.fit.width.toFixed(1)+t(" cm · Length ")+p.fit.length.toFixed(1)+t(" cm · ")+t(p.source || p.fit.size || "Check size") : t(p.source || (width?"Check fit manually":"Set photo scale"))}</span>
          <button className="underline" onClick={()=>setPieces(old=>old.filter(x=>x.sku!==p.sku))}>{t("Exclude")}</button></div>
        </section>)}
      </fieldset>
      {busy && <p role="status">{t(busy)}</p>}
      {error && <p role="alert">{t(error)} <Link className="underline" href="/inventory">{t("View stock")}</Link></p>}
      {!!ready.length && <button className={action} disabled={!valid||!!busy} onClick={publish}>
        {locked?t("Retry publication"):t("Publish ")+ready.length+t(" · EGP ")+(Number(price)||0).toFixed(2)+t(" each")}
      </button>}
    </>}
    <button className="py-3 font-bold text-teal-900" disabled={!!busy} onClick={close}>{t("Back to intake")}</button>
  </main>;
}
