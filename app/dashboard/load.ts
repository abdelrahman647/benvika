import { supabase } from "@/lib/supabase";
import { shift, totals, type Day, type Range, type SellerTotal, type Transaction } from "./report";

function failure(error: { code: string; message: string }) {
  if (["PGRST202", "PGRST205", "42P01", "42883"].includes(error.code)) {
    return new Error("The sales ledger isn’t installed yet. Reports will be available after the database migration.");
  }
  return new Error(error.message);
}

export async function loadReport(range: Range, signal: AbortSignal) {
  const args = { p_from: range.from, p_to: range.to };
  const [daily, sellers] = await Promise.all([
    supabase.rpc("sales_daily", args).abortSignal(signal).returns<Day[]>(),
    supabase.rpc("sales_by_seller", args).abortSignal(signal).returns<SellerTotal[]>(),
  ]);
  if (daily.error) throw failure(daily.error);
  if (sellers.error) throw failure(sellers.error);
  if (!Array.isArray(daily.data) || !Array.isArray(sellers.data)) throw new Error("Invalid sales report response.");

  // Ask Postgres to interpret both local midnights using the same timezone as the RPCs.
  const rows: Transaction[] = [];
  let expected = 0;
  do {
    const page = await supabase.from("sales")
      .select("id,item_id,sku,seller_id,item_name,sale_price,sold_by,sold_by_email,payment_method,sold_at,sellers(name)", { count: "exact" })
      .gte("sold_at", range.from + " 00:00:00 Africa/Cairo")
      .lt("sold_at", shift(range.to, 1) + " 00:00:00 Africa/Cairo")
      .order("sold_at", { ascending: false }).order("id", { ascending: false })
      .range(rows.length, rows.length + 499).abortSignal(signal).returns<Transaction[]>();
    if (page.error) throw failure(page.error);
    if (page.count === null || (!page.data.length && rows.length < page.count)) {
      throw new Error("Incomplete sales data. Refresh to try again.");
    }
    expected = page.count;
    rows.push(...page.data);
  } while (rows.length < expected);

  const summary = totals(daily.data);
  const sellerTotals = totals(sellers.data);
  const cents = rows.reduce((sum, row) => sum + Math.round(row.sale_price * 100), 0);
  if (rows.length !== summary.count || new Set(rows.map(r => r.id)).size !== rows.length ||
      sellerTotals.count !== summary.count || sellerTotals.revenue !== summary.revenue ||
      cents / 100 !== summary.revenue) {
    throw new Error("The totals and transaction list don’t match. Refresh before exporting.");
  }
  return { rows, days: daily.data, sellers: sellers.data, summary };
}
