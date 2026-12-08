import { describe, it, expect } from "vitest";

describe("ship-to rules", async () => {
  const { regionAllowed } = await import("@/lib/orders");
  it("* allows every country, a list restricts to the countries or states named", () => {
    expect(regionAllowed(["*"], "VN", "Hanoi")).toBe(true);
    expect(regionAllowed(["US"], "VN", "Hanoi")).toBe(false);
    expect(regionAllowed(["US", "VN"], "vn", "Hanoi")).toBe(true);
    expect(regionAllowed(["US-TX"], "US", "TX")).toBe(true);
    expect(regionAllowed(["US-TX"], "US", "CA")).toBe(false);
    expect(regionAllowed([], "US", "TX")).toBe(false);
  });
});

describe("product kinds", async () => {
  const { isPen } = await import("@/lib/productKind");
  it("tells pens and kits from vials by name", () => {
    expect(isPen("Retatrutide Pen")).toBe(true);
    expect(isPen("Retatrutide Pen (Black Box)")).toBe(true);
    expect(isPen("Starter Kit")).toBe(true);
    expect(isPen("Retatrutide")).toBe(false);
    expect(isPen("Pentosan")).toBe(false);
    expect(isPen("BPC-157+TB-500")).toBe(false);
  });
  it("vials are bought by the box of 10, pens by the kit", async () => {
    const { boxSize } = await import("@/lib/productKind");
    expect(boxSize("Retatrutide")).toBe(10);
    expect(boxSize("NAD+ Pen")).toBe(1);
  });
});
