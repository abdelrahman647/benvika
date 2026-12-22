"use client";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { useText } from "./language";

const field = "mt-1 block w-full rounded-lg border border-stone-300 bg-white p-3";
export default function Accounts({owner, userId}:{owner:boolean; userId:string}) {
  const t = useText();
  const [shops,setShops] = useState<{id:string;name:string}[]>([]);
  const [action,setAction] = useState("shop");
  const [shop,setShop] = useState("");
  const [busy,setBusy] = useState(false);
  const [note,setNote] = useState("");
  const [revision,refresh] = useState(0);
  const assign = action==="promote" || action==="demote";
  useEffect(()=>{
    let active=true;
    supabase.from("sellers").select("id,name").order("name").then(({data,error})=>{
      if (!active) return;
      if (error) setNote("Could not load sellers.");
      else setShops(data || []);
    });
    return ()=>{active=false;};
  },[revision]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy) return;
    const form=event.currentTarget;
    const values=new FormData(form);
    const email=String(values.get("email")).trim();
    setBusy(true);
    setNote("");
    try {
      const {data:{session}}=await supabase.auth.getSession();
      if(!session || session.user.id!==userId) return setNote("Sign in again.");
      if(assign){
        const {data,error}=await supabase.rpc("wekala_appoint",{p_email:email,p_promote:action==="promote"});
        if(error || data!==true) return setNote("Check the coworker email and the second admin slot.");
        setNote("Access updated.");
      } else {
        const response=await fetch("/api/accounts",{
          method:"POST",redirect:"error",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},
          body:JSON.stringify({email,password:values.get("password"),kind:action,
            seller:action==="shop" && shop!=="new" ? shop : null,shop:values.get("shop")}),
        });
        if(response.status!==201) return setNote(response.status===409 ? "Check for an existing email, admin or invalid password." :
          response.status===403 ? "Access denied." : "Could not confirm creation. Check setup and accounts before retrying.");
        setNote("Account created. Share the login privately.");
        refresh(n=>n+1);
      }
      form.reset();
      setAction("shop");
      setShop("");
    } catch { setNote("Could not confirm creation. Check setup and accounts before retrying."); }
    finally {setBusy(false);}
  }
  return <details className="mx-auto my-3 max-w-xl rounded-xl border bg-white p-4 text-teal-950 print:hidden">
    <summary className="cursor-pointer font-bold">{t("Admin panel")}</summary>
    <form onSubmit={submit} autoComplete="off">
      <fieldset disabled={busy} className="mt-4 space-y-3 text-sm">
        <label className="block">{t("Account action")}
          <select className={field} value={action} onChange={e=>{setAction(e.target.value);setNote("");setShop("");}}>
            <option value="shop">{t("Add shop account")}</option>
            <option value="staff">{t("Add coworker")}</option>
            {owner && <option value="admin">{t("Create second admin")}</option>}
            {owner && <option value="promote">{t("Appoint existing coworker as admin")}</option>}
            {owner && <option value="demote">{t("Return second admin to staff")}</option>}
          </select>
        </label>
        {action==="shop" ? <>
          <label className="block">{t("Shop")}
            <select required className={field} value={shop} onChange={e=>setShop(e.target.value)}>
              <option value="">{t("Select seller")}</option>
              {shops.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}
              <option value="new">{t("New shop")}</option>
            </select>
          </label>
          {shop==="new" && <label className="block">{t("Shop name")}<input required name="shop" maxLength={80} className={field}/></label>}
          <p>{t("Can add and edit only this shop’s items.")}</p>
        </> : <p>{t(action==="staff" || action==="demote" ? "Staff can access all shops, checkout and sales." : "Admins can manage staff and shop accounts across all shops.")}</p>}
        <label className="block">{t("Email")}<input required type="email" name="email" autoCapitalize="none" className={field}/></label>
        {!assign && <label className="block">{t("New password (at least 12 characters)")}
          <input required type="password" autoComplete="new-password" name="password" minLength={12} maxLength={72} className={field}/>
        </label>}
        <button className="w-full rounded-lg bg-teal-950 p-3 font-bold text-white">{t(busy?"Please wait…":assign?"Apply changes":"Create account")}</button>
      </fieldset>
      {note && <p role="status" className="mt-3">{t(note)}</p>}
    </form>
  </details>;
}
