import {useEffect,useState} from "react";
import {frameWidth,type Point} from "./collection";

export default function Scale({file,onScale}:{file:File;onScale:(cm:number)=>void}){
  const [url,setUrl]=useState("");
  const [points,setPoints]=useState<Point[]>([]);
  const [length,setLength]=useState("30");
  const [aspect,setAspect]=useState(0);
  const [whole,setWhole]=useState(false);
  const cm=Number(length.replace(",","."));
  const scale=whole ? (cm>0 && cm<=1000?cm:0) : frameWidth(points,cm,aspect);
  useEffect(()=>{
    const src=URL.createObjectURL(file);
    setUrl(src);
    setPoints([]);
    setWhole(false);
    setLength("30");
    return ()=>URL.revokeObjectURL(src);
  },[file]);
  useEffect(()=>onScale(scale),[scale,onScale]);
  return <section className="space-y-2 rounded-xl bg-teal-50 p-3 text-sm text-teal-950">
    <strong>Measure tops in centimeters</strong>
    <p>{whole?"Enter the distance between the left and right edges of the photo at garment level.":"Tap two ruler marks on the photo, then enter the distance between them. Keep the ruler flat beside the clothes."}</p>
    {!whole && url && <div className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="block w-full cursor-crosshair rounded-lg" alt="Tap ruler marks to set scale" src={url}
        onClick={e=>{
          const r=e.currentTarget.getBoundingClientRect();
          setAspect(r.width/r.height);
          const point={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};
          setPoints(old=>old.length===2?[point]:[...old,point]);
        }}/>
      {points.map((p,i)=><span key={i} className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-teal-800 ring-1 ring-black" style={{left:p.x*100+"%",top:p.y*100+"%"}}/>)}
    </div>}
    <label className="block">{whole?"Full photo width":"Distance between marks"} (cm)
      <input className="mt-1 w-full rounded-lg border p-2 text-base" inputMode="decimal" value={length} onChange={e=>setLength(e.target.value)}/>
    </label>
    {points.length===2 && !whole && !scale && <p>Use marks farther apart and a positive distance.</p>}
    <button type="button" className="font-semibold underline" onClick={()=>{setWhole(!whole);setLength(whole?"30":"");setPoints([]);}}>
      {whole?"Use a ruler":"Enter full photo width instead"}
    </button>
  </section>;
}
