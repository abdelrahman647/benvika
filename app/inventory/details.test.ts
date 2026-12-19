import { expect, it } from "vitest";
import { details } from "./details";

function form(overrides = {}) {
  const data = new FormData();
  Object.entries({ name: " Jacket ", color: "Blue", size: "L", price: "500.50",
    status: "sold", sku: "IGNORE", ...overrides }).forEach(([key,value]) => data.set(key, value));
  return data;
}

it("only sends editable fields and preserves piastres", () => {
  expect(details(form())).toEqual({ p_name: "Jacket", p_color: "Blue", p_size: "L", p_price: 500.5 });
});

it.each(["0", "-5", "1.001", "1e7", "100000000", ""])("rejects invalid price %s", price => {
  expect(details(form({ price }))).toBeNull();
});

it("rejects missing details and invalid sizes", () => {
  for (const values of [{ name: "  " }, { color: "" }, { size: "invalid" }])
    expect(details(form(values))).toBeNull();
});
