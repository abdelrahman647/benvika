import type { PaymentMethod, Sale } from "@/lib/types";

export const payments: Record<PaymentMethod, string> = {
  cash: "Cash", card: "Card", instapay: "InstaPay", other: "Other",
};

export type Transaction = Sale & { sellers: { name: string } | null };
export type Range = { from: string; to: string };
export type Day = { day: string; revenue: number; items_sold: number };
export type SellerTotal = Omit<Day, "day"> & { seller_id: string; seller_name: string };

const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Cairo" });
const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const currency = new Intl.NumberFormat("en-EG", { style: "currency", currency: "EGP" });

export const money = (value: number) => currency.format(value);
export const cairoDay = (instant = new Date()) => date.format(instant);
export const timestamp = (iso: string) => cairoDay(new Date(iso)) + " " + time.format(new Date(iso));

// Work in calendar dates. Cairo's daylight saving transitions can shorten or extend a day.
export function shift(day: string, days: number) {
  const value = new Date(day + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function preset(length: number, today = cairoDay()): Range {
  return { from: shift(today, 1 - length), to: today };
}

export function totals(rows: { revenue: number; items_sold: number }[]) {
  const cents = rows.reduce((sum, row) => sum + Math.round(row.revenue * 100), 0);
  const count = rows.reduce((sum, row) => sum + Number(row.items_sold), 0);
  return { revenue: cents / 100, count, average: count ? Math.round(cents / count) / 100 : 0 };
}

export function groupBy(rows: Transaction[], field: "sold_by" | "payment_method") {
  const groups = new Map<string, { name: string; count: number; cents: number }>();
  for (const row of rows) {
    const key = row[field];
    const name = field === "sold_by" ? row.sold_by_email || key : payments[row.payment_method];
    const group = groups.get(key) ?? { name, count: 0, cents: 0 };
    group.count++;
    group.cents += Math.round(row.sale_price * 100);
    groups.set(key, group);
  }
  return Array.from(groups, ([id, g]) => ({
    id, label: g.name, count: g.count, revenue: g.cents / 100,
  })).sort((a, b) => b.revenue - a.revenue);
}

function cell(value: string) {
  // Quoting alone does not prevent spreadsheet formula evaluation.
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function csv(rows: Transaction[]) {
  const header = ["Time (Cairo)", "SKU", "Item", "Seller", "Price (EGP)", "Payment", "Cashier"];
  const lines = rows.map(row => [
    timestamp(row.sold_at), row.sku, row.item_name, row.sellers?.name ?? row.seller_id,
    Number(row.sale_price).toFixed(2), payments[row.payment_method], row.sold_by_email || row.sold_by,
  ]);
  return "\uFEFF" + [header, ...lines].map(line => line.map(cell).join(",")).join("\r\n");
}
