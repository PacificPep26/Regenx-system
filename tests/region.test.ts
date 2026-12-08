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
