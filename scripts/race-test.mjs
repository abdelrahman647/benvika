// Node 24. See scripts/sales-testing.md. Run manually against a disposable test project only.
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { generateSku } from "../lib/sku.ts";

async function main() {
  const {
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
    TEST_STAFF_EMAIL: email,
    TEST_STAFF_PASSWORD: password,
  } = process.env;
  if (!url || !key || !email || !password) throw new Error("Missing staging settings or test staff credentials.");
  const target = new URL(url);
  if (target.protocol !== "https:" || !/^[a-z0-9]+\.supabase\.co$/.test(target.hostname) ||
      target.hostname === "sgrczblikkftyjipnyic.supabase.co" ||
      process.argv[2] !== "--staging=" + target.hostname) {
    throw new Error("Refusing to write. Confirm a separate test project with --staging=<project>.supabase.co.");
  }

  // Keep test sessions isolated from one another and from the application client.
  const sessions = Array.from({ length: 4 }, (_, i) => createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: "race-" + i },
  }));
  try {
    for (const session of sessions) {
      const login = await session.auth.signInWithPassword({ email, password });
      if (login.error) throw login.error;
      const staff = await session.rpc("is_wekala_staff");
      if (staff.error || staff.data !== true) throw new Error("Verified staging staff account required.");
    }
    const db = sessions[0];
    const seller = await db.from("sellers").select("id").order("id").limit(1).single();
    if (seller.error) throw seller.error;
    const ledger = await db.from("sales").select("sku").limit(1);
    if (ledger.error) throw ledger.error;

    const sku = generateSku("tst");
    console.log("Test SKU:", sku);
    const item = await db.from("items").insert({
      sku, name: "RACE TEST", seller_id: seller.data.id, price: 1, size: "M", color: "Test",
    });
    if (item.error) throw item.error;
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) =>
      sessions[i % sessions.length].rpc("sell_item", { p_sku: sku })));
    const failed = results.find(result => result.error);
    if (failed) throw failed.error;
    assert.equal(results.filter(result => result.data === true).length, 1);
    assert.equal(results.filter(result => result.data === false).length, 19);
    const sales = await db.from("sales").select("sku,sale_price,payment_method").eq("sku", sku);
    if (sales.error) throw sales.error;
    assert.equal(sales.data.length, 1);
    assert.equal(Number(sales.data[0].sale_price), 1);
    assert.equal(sales.data[0].payment_method, "cash");
    console.log("PASS: 1 success, 19 rejections, 1 cash ledger entry. Test rows retained.");
  } finally {
    await Promise.allSettled(sessions.map(session => session.auth.signOut({ scope: "local" })));
  }
}

main().catch(error => {
  console.error("FAIL:", error.message);
  process.exitCode = 1;
});
