import { expect, it } from "vitest";
import { decimal, translate } from "./arabic";

it("normalizes Arabic prices and tape marks without stripping invalid characters", () => {
  expect(decimal("٨٥٠٫٥٠")).toBe("850.50");
  expect(decimal("۴۰,۵")).toBe("40.5");
  expect(decimal("١.٢.٣")).toBe("1.2.3");
});
it("keeps codes intact and translates counts and amounts", () => {
  expect(translate("CAI-BYJN9V")).toBe("CAI-BYJN9V");
  expect(translate("EGP 850.00")).toBe("850.00 ج.م");
  expect(translate("2 available items")).toBe("عدد القطع المتاحة 2");
  expect(translate("First mark (cm)")).toBe("العلامة الأولى (سم)");
});
