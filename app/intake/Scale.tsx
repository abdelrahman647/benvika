import { useText, decimal } from "../mobile/language";
import {useEffect,useState} from "react";
import {frameWidth,type Point} from "./collection";

export default function Scale({file,onScale}:{file:File;onScale:(cm:number)=>void}){
  const t = useText();
  const [url,setUrl]=useState("");
  const [points,setPoints]=useState<Point[]>([]);
  const [length,setLength]=useState("");
  const [marks,setMarks]=useState(["",""]);
  const [aspect,setAspect]=useState(0);
  const [whole,setWhole]=useState(false);
  const readings=marks.map(v=>Number(v.replace(",",".")));
  const cm=whole ? Number(length.replace(",",".")) :
    marks.every(v=>v.trim()!=="") && readings.every(n=>Number.isFinite(n) && n>=0)
      ? Math.abs(readings[1]-readings[0]) : 0;
  const scale=whole ? (cm>0 && cm<=1000?cm:0) : frameWidth(points,cm,aspect);
  useEffect(()=>{
    const src=URL.createObjectURL(file);
    setUrl(src);
    setPoints([]);
    setWhole(false);
    setLength("");
    setMarks(["",""]);
    return ()=>URL.revokeObjectURL(src);
  },[file]);
  useEffect(()=>onScale(scale),[scale,onScale]);
  return <section className="space-y-2 rounded-xl bg-teal-50 p-3 text-sm text-teal-950">
    <strong>{t("Measure tops in centimeters")}</strong>
    <p>{whole?t("Enter the distance between the left and right edges of the photo at garment level."):t("Tap two widely spaced marks on a straight, flat measuring tape. Enter the two cm readings, for example 10 and 60.")}</p>
    {!whole && url && <div className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="block w-full cursor-crosshair rounded-lg" alt={t("Tap measuring tape marks to set scale")} src={url}
        onClick={e=>{
          const r=e.currentTarget.getBoundingClientRect();
          setAspect(r.width/r.height);
          const point={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};
          setPoints(old=>old.length===2?[point]:[...old,point]);
        }}/>
      {points.map((p,i)=><span key={i} className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-teal-800 ring-1 ring-black" style={{left:p.x*100+"%",top:p.y*100+"%"}}/>)}
    </div>}
    {whole ? <label className="block">{t("Full photo width (cm)")}
      <input className="mt-1 w-full rounded-lg border p-2 text-base" inputMode="decimal" value={length} onChange={e=>setLength(decimal(e.target.value))}/>
    </label> : <div className="grid grid-cols-2 gap-2">
      {marks.map((v,i)=><label key={i}>{i?t("Second mark (cm)"):t("First mark (cm)")}
        <input className="mt-1 w-full rounded-lg border p-2 text-base" inputMode="decimal" placeholder={i?"60":"10"} value={v}
          onChange={e=>setMarks(marks.map((old,j)=>i===j?decimal(e.target.value):old))}/>
      </label>)}
      {cm>0 && <p className="col-span-2">{t("Tape span ·")} {Number(cm.toFixed(2))} {t("cm")}</p>}
    </div>}
    {points.length===2 && !whole && marks.every(Boolean) && !scale && <p>{t("Use marks farther apart and a positive distance.")}</p>}
    <button type="button" className="font-semibold underline" onClick={()=>{setWhole(!whole);setLength("");setMarks(["",""]);setPoints([]);}}>
      {whole?t("Use a measuring tape"):t("Enter full photo width instead")}
    </button>
  </section>;
}
