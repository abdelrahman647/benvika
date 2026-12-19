import { describe, expect, it } from "vitest";
import { csv, groupBy, money, preset, timestamp, totals, type Transaction } from "./report";

const sale: Transaction = {
  id: "1", item_id: "item", sku: "CAI-234567", seller_id: "seller",
  item_name: 'قميص, "L"', sellers: { name: "Cairo" }, sale_price: 350,
  sold_by: "user", sold_by_email: "test@example.invalid",
  payment_method: "instapay", sold_at: "2026-01-31T22:30:00Z",
};

describe("Cairo reports", () => {
  it("uses Cairo days in winter and summer", () => {
    expect(timestamp(sale.sold_at)).toBe("2026-02-01 00:30:00");
    expect(timestamp("2026-07-01T21:15:00Z")).toBe("2026-07-02 00:15:00");
  });
  it("includes today in each preset across calendar boundaries", () => {
    expect(preset(7, "2026-01-02")).toEqual({ from: "2025-12-27", to: "2026-01-02" });
    expect(preset(1, "2024-02-29").from).toBe("2024-02-29");
    expect(preset(30, "2024-03-01").from).toBe("2024-02-01");
  });
  it("formats EGP with two decimal places", () => {
    expect(money(1234.5)).toMatch(/EGP\s*1,234\.50/);
  });
  it("adds in piastres and handles an empty ledger", () => {
    expect(totals([])).toEqual({ revenue: 0, count: 0, average: 0 });
    expect(totals([{ revenue: 0.1, items_sold: 1 }, { revenue: 0.2, items_sold: 1 }]))
      .toEqual({ revenue: 0.3, count: 2, average: 0.15 });
  });
  it("uses cashier IDs even if display emails match", () => {
    const rows = [sale, { ...sale, sold_by: "other", sale_price: 50 }];
    expect(groupBy(rows, "sold_by")).toHaveLength(2);
    expect(groupBy(rows, "payment_method")[0]).toMatchObject({ count: 2, revenue: 400, label: "InstaPay" });
  });
  it("exports Arabic names, embedded quotes and all rows with a UTF-8 BOM", () => {
    const text = csv(Array(51).fill(sale));
    expect(text.startsWith("\uFEFF")).toBe(true);
    expect(text.split("\r\n")).toHaveLength(52);
    expect(text).toContain('"قميص, ""L"""');
    expect(text).toContain('"350.00","InstaPay"');
  });
  it("neutralizes spreadsheet formulas in untrusted text", () => {
    expect(csv([{ ...sale, item_name: " =1+2" }])).toContain("\"' =1+2\"");
  });
});
