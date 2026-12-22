"use client";

import { useText, LanguageSwitch } from "../mobile/language";
import Link from "next/link";
import { useEffect, useState } from "react";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const labels = ["Environment", "Database", "Public read", "Storage", "Staff authentication", "Sell function"];
const probe = "STATUS-CHECK-DOES-NOT-EXIST";
type Result = { ok: boolean; message: string };

async function check(run: () => Promise<string>): Promise<Result> {
  try {
    return { ok: true, message: await run() };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Check failed" };
  }
}

// Use only the publishable key, even when the browser has a staff session.
async function publicRead(path: string, options: RequestInit = {}) {
  const response = await fetch(url + path, {
    ...options, credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(12000),
    headers: { apikey: key!, ...options.headers },
  });
  if (!response.ok) throw new Error("Public request failed (HTTP " + response.status + ")");
  return response;
}

async function count(path: string) {
  const response = await publicRead("/rest/v1/" + path, {
    method: "HEAD", headers: { Prefer: "count=exact" },
  });
  const total = response.headers.get("content-range")?.split("/")[1];
  if (!total || !/^\d+$/.test(total)) throw new Error("No count returned");
  return total;
}

async function storage() {
  const base = "/storage/v1/object/public/item-images/";
  const response = await publicRead("/rest/v1/items?select=image_url&status=eq.available&image_url=not.is.null&limit=1");
  const [item] = await response.json();
  const prefix = url + base;
  if (item?.image_url?.startsWith(prefix)) {
    const image = await publicRead(base + encodeURIComponent(item.image_url.slice(prefix.length)), { method: "HEAD" });
    if (!image.headers.get("content-type")?.startsWith("image/")) throw new Error("Expected an image");
    return "Public item image accessible";
  }
  await publicRead("/storage/v1/object/list/item-images", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefix: "", limit: 1 }),
  });
  // An empty list alone also succeeds for a private or missing bucket.
  const test = await fetch(url + base + probe + ".jpg", {
    cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(12000),
  });
  if (!test.ok && (await test.json()).code !== "NoSuchKey") {
    throw new Error("Public bucket unavailable");
  }
  return "Public bucket reachable · no catalog photo to test";
}

async function diagnose() {
  if (!url || !key) return labels.map((_, i) => ({
    ok: false, message: i ? "Missing configuration" : "Set both public Supabase variables",
  }));
  const client = import("@/lib/supabase").then(module => module.supabase);
  const staffCheck = check(async () => {
    const supabase = await client;
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error(error?.name === "AuthSessionMissingError" ? "Signed out" : "Could not verify session");
    const staff = await supabase.rpc("is_wekala_staff");
    if (staff.error) throw new Error("Staff check failed");
    if (staff.data !== true) throw new Error("Not staff · " + user.email);
    return "Signed in · " + user.email;
  });
  return Promise.all([
    check(async () => "Both public variables set"),
    check(async () => await count("sellers?select=id") + " sellers"),
    check(async () => await count("items?select=id&status=eq.available") + " available items"),
    check(storage),
    staffCheck,
    check(async () => {
      const verified = await staffCheck;
      if (!verified.ok) throw new Error("Staff verification required");
      const supabase = await client;
      const { data, error } = await supabase.rpc("sell_item", { p_sku: probe });
      if (error?.code === "42501") {
        throw new Error("Sale permission denied · " + error.message);
      }
      if (error) throw new Error("RPC failed · " + (error.code || "connection error"));
      if (data !== false) throw new Error("Unexpected result for test SKU");
      return "Nonexistent SKU correctly rejected";
    }),
  ]);
}

export default function StatusPage() {
  const t = useText();
  const [results, setResults] = useState<Result[]>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    diagnose().then(rows => { if (active) setResults(rows); });
    return () => { active = false; };
  }, [attempt]);

  const failures = results?.filter(row => !row.ok).length;
  return (
    <section className="mx-auto max-w-2xl space-y-6 text-stone-900">
      <LanguageSwitch />
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-teal-950 p-6 text-white">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-teal-200">{t("WekalaOS / System status")}</p>
          <h1 aria-live="polite" className="mt-2 text-3xl font-bold">
            {!results ? t("Checking systems…") : failures === 1 ? t("1 check failing") : failures ? failures + t(" checks failing") : t("All systems OK")}
          </h1>
        </div>
        <button disabled={!results} onClick={() => { setResults(undefined); setAttempt(n => n + 1); }}
          className="rounded-lg bg-lime-300 px-4 py-3 font-bold text-teal-950 disabled:opacity-50">{t("Run again")}</button>
      </header>
      <ul className="divide-y rounded-2xl border bg-white">
        {labels.map((label, i) => {
          const row = results?.[i];
          return <li key={label} className="flex items-center gap-4 p-5">
            <span aria-label={t(!row ? "Checking" : row.ok ? "Passed" : "Failed")} role="img">{!row ? "…" : row.ok ? "✅" : "❌"}</span>
            <div className="min-w-0">
              <h2 className="font-semibold">{t(label)}</h2>
              <p className={row && !row.ok ? "break-words text-red-700" : "break-words text-stone-600"}>{t(row?.message ?? "Checking…")}</p>
            </div>
          </li>;
        })}
      </ul>
      <nav className="flex flex-wrap gap-6 font-semibold text-teal-800 underline">
        <Link href="/intake">{t("Staff sign-in / Intake")}</Link><Link href="/pos">{t("Checkout")}</Link><Link href="/dashboard">{t("Dashboard")}</Link>
      </nav>
    </section>
  );
}
