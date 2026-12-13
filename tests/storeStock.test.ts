import { describe, expect, it } from "vitest";
import { effectiveMinimum } from "@/lib/storeStock";

describe("store stock minimums", () => {
  it("uses 5 kits for pens and under one box (9) for vials for vial products by default", () => {
    expect(effectiveMinimum(0, "BPC-157 Pen")).toBe(5);
    expect(effectiveMinimum(0, "BPC-157")).toBe(9);
  });

  it("uses the store's custom reorder level for either product kind", () => {
    expect(effectiveMinimum(7, "BPC-157 Pen")).toBe(7);
    expect(effectiveMinimum(7, "BPC-157")).toBe(7);
  });
});
