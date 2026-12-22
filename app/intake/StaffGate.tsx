"use client";

import { useText, LanguageSwitch } from "../mobile/language";
import Accounts from "@/app/mobile/Accounts";
import { usePathname } from "next/navigation";
import Navigation from "@/app/mobile/Navigation";
import "@/app/mobile/staff.css";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";

type Access = {kind:"owner"|"admin"|"staff"|"shop";seller_id:string|null};
const Shop = createContext<string|null>(null);
export const useShop = () => useContext(Shop);

export default function StaffGate({ children }: { children: ReactNode }) {
  const t = useText();
  const [account, setAccount] = useState<string | null | undefined>();
  const [verified, setVerified] = useState<(Access & {id:string})|null>(null);
  const path = usePathname().replace(/\/$/,"");
  const access = account && verified?.id === account ? verified : null;
  const shop = access?.kind === "shop" ? access.seller_id : null;
  const home = !path || path === "/mobile";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let version = 0;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const current = ++version;
      setAccount(session?.user.id ?? null);
      if (!session) {
        setVerified(null);
        return;
      }
      // Run the RPC outside the auth callback's session lock.
      setTimeout(async () => {
        if (current !== version) return;
        const {data, error} = await supabase.rpc("wekala_access");
        if (current !== version) return;
        const allowed = !error && data && (["owner","admin","staff"].includes(data.kind)
          || (data.kind === "shop" && !!data.seller_id));
        setVerified(allowed ? {...data,id:session.user.id} : null);
        setMessage(error ? "Could not verify staff access. Reload to retry."
          : allowed ? "" : "This account is not authorized for staff access.");
      }, 0);
    });
    return () => { version++; data.subscription.unsubscribe(); };
  }, []);

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const credentials = {
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    };
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword(credentials);
      if (error || !data.session) setMessage("Sign-in failed. Check your credentials or contact your admin.");
    } catch {
      setMessage("Connection failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (account === undefined) return <p role="status" className="staff-shell p-8">…</p>;
  if (account) return <>
    <div className="staff-shell flex flex-wrap items-center justify-between gap-3 bg-teal-950 px-4 py-2 text-sm text-white">
      <Link className="flex items-center gap-2 text-lg font-bold md:hidden" href="/mobile">
        <span className="rounded-lg bg-lime-300 px-2 py-0.5 font-black text-teal-950">W</span> WekalaOS
      </Link>
      <nav aria-label={t("Staff")} className="hidden flex-wrap gap-4 md:flex">
        <Link href="/mobile">{t("Staff home")}</Link>
        <Link href="/intake">{t("Intake")}</Link>
        <Link href="/inventory">{t("Inventory")}</Link>
        {access && !shop && <>
        <Link href="/labels">{t("Labels")}</Link>
        <Link href="/pos">{t("Checkout")}</Link>
        <Link href="/dashboard">{t("Dashboard")}</Link>
        <Link href="/status">{t("Status")}</Link></>}
      </nav>
      <LanguageSwitch />
      <button className="underline" onClick={async () => {
        setMessage("");
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) setMessage(error.message);
      }}>{t("Sign out")}</button>
    </div>
    {access && <Navigation shop={!!shop}/>}
    {home && (access?.kind==="owner" || access?.kind==="admin") &&
      <Accounts key={account} owner={access.kind==="owner"} userId={account}/>}
    {access ? <Shop.Provider key={account} value={shop}>
      {shop && !home && !["/intake","/inventory"].includes(path)
        ? <p className="p-6">{t("Access denied.")} <Link className="underline" href="/mobile">{t("Home")}</Link></p>
        : children}
    </Shop.Provider> : <p className="p-8" role="status">{t(message || "Checking staff access…")}</p>}
  </>;

  return (
    <main className="staff-shell grid min-h-[75vh] place-items-center bg-stone-100 p-4">
      <form onSubmit={authenticate} className="w-full max-w-sm space-y-5 rounded-2xl bg-white p-7 text-stone-900 shadow-sm">
        <LanguageSwitch />
        <p className="text-sm font-bold tracking-widest text-teal-800">{t("WEKALA / STAFF")}</p>
        <h1 className="text-3xl font-bold">{t("Staff sign in")}</h1>
        <p className="text-sm">{t("Use the account provided by your admin.")}</p>
        <label className="block">{t("Email")}
          <input required type="email" autoComplete="email" name="email" className="mt-1 block w-full rounded-lg border p-3" />
        </label>
        <label className="block">{t("Password")}
          <input required type="password" name="password"
            autoComplete="current-password" className="mt-1 block w-full rounded-lg border p-3" />
        </label>
        {message && <p role="status">{t(message)}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-teal-900 p-3 font-bold text-white">
          {busy ? t("Please wait…") : t("Sign in")}
        </button>
      </form>
    </main>
  );
}
