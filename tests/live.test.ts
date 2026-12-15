import { describe, it, expect, vi, afterEach } from "vitest";
import { emit, subscribe, topicsForNotification, topicsForUser } from "@/lib/live";

describe("realtime topics", () => {
  afterEach(() => vi.useRealTimers());

  it("each person listens only to what their role can see", () => {
    expect(topicsForUser({ id: "a", role: "ADMIN" })).toEqual(["admin", "user:a", "catalog"]);
    expect(topicsForUser({ id: "p", role: "FULFILLMENT", itemKind: "pen" })).toEqual(["kind:pen", "user:p", "catalog"]);
    expect(topicsForUser({ id: "v", role: "FULFILLMENT", itemKind: "vial" })).toEqual(["kind:vial", "user:v", "catalog"]);
    expect(topicsForUser({ id: "o", role: "PARTNER_OWNER", storeId: "s1" })).toEqual(["store:s1", "user:o", "catalog"]);
    expect(topicsForUser({ id: "o", role: "PARTNER_OWNER", storeId: "s1" })).not.toContain("admin");
  });

  it("notifications reach the same audience as the bell", () => {
    expect(topicsForNotification({ audience: "ADMIN" })).toEqual(["admin"]);
    expect(topicsForNotification({ audience: "STORE", storeId: "s1" })).toEqual(["store:s1"]);
    expect(topicsForNotification({ audience: "FULFILLMENT", userId: "u1", kind: "pen" })).toEqual(["user:u1"]);
    expect(topicsForNotification({ audience: "FULFILLMENT", kind: "pen" })).toEqual(["kind:pen", "ops"]);
  });

  it("emit ticks subscribers after the commit delay, once, and stops after unsubscribe", () => {
    vi.useFakeTimers();
    const got: string[][] = [];
    const off = subscribe((t) => got.push(t));
    emit(["admin", "admin", "kind:pen"]);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(400);
    expect(got).toEqual([["admin", "kind:pen"]]);
    off();
    emit(["admin"]);
    vi.advanceTimersByTime(400);
    expect(got.length).toBe(1);
  });
});
